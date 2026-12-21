import { useCallback, useEffect, useRef, useState } from 'react';
import { coordsToDartSegment, parseSegmentLabel, segmentToCoords } from '../game/boardGeometry';
import type {
  BoardPointMm,
  BoardVisionStatus,
  CameraLiveTelemetry,
  CameraSlotConfig,
  CameraSlotId,
  DartThrow,
  VisionSettings,
} from '../types/darts';
import {
  ANALYSIS_HEIGHT,
  ANALYSIS_WIDTH,
  buildRoiMask,
  computeEmptyBoardDiffRatio,
  computeMotionLevel,
  createCameraAnalyzerState,
  detectDartTipInFrame,
  triangulateCameraDetections,
  type CameraAnalyzerState,
  type SingleCameraDetection,
} from './dartDetector';
import {
  buildBoardHomographies,
  defaultCalibrationPoints,
  drawCalibratedWireOverlay,
  type CameraProjectionModel,
} from './homography';
import { renderVirtualCameraFrame, type SimulatedDart } from './virtualCamRenderer';

export interface VideoDeviceOption {
  deviceId: string;
  label: string;
}

interface UseVisionSystemOptions {
  cameras: CameraSlotConfig[];
  settings: VisionSettings;
  previewActive: boolean; // true on Cameras tab so live USB feeds stream immediately during calibration!
  onDartDetected: (dart: DartThrow) => void;
  onTakeoutDetected: () => void;
  waitingForTakeout: boolean;
  currentTurnDartCount: number;
}

const ALL_SLOTS: readonly CameraSlotId[] = [0, 1, 2, 3];
const FLIGHT_COLORS = ['#10B981', '#38BDF8', '#F59E0B'];

export function useVisionSystem({
  cameras,
  settings,
  previewActive,
  onDartDetected,
  onTakeoutDetected,
  waitingForTakeout,
  currentTurnDartCount,
}: UseVisionSystemOptions) {
  const [devices, setDevices] = useState<VideoDeviceOption[]>([]);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [visionStatus, setVisionStatus] = useState<BoardVisionStatus>('stopped');
  const [bridgeStatus, setBridgeStatus] = useState<'disconnected' | 'connected' | 'error'>(
    'disconnected'
  );
  const [telemetry, setTelemetry] = useState<CameraLiveTelemetry[]>(
    ALL_SLOTS.map((slotId) => ({
      slotId,
      connected: false,
      fps: 0,
      motionLevel: 0,
      diffPixels: 0,
      lastTipMm: null,
      lastConfidence: 0,
      error: null,
    }))
  );

  // Refs for stable access inside RAF loop
  const camerasRef = useRef(cameras);
  const settingsRef = useRef(settings);
  const previewActiveRef = useRef(previewActive);
  const onDartRef = useRef(onDartDetected);
  const onTakeoutRef = useRef(onTakeoutDetected);
  const waitingTakeoutRef = useRef(waitingForTakeout);
  const turnDartCountRef = useRef(currentTurnDartCount);

  camerasRef.current = cameras;
  settingsRef.current = settings;
  previewActiveRef.current = previewActive;
  onDartRef.current = onDartDetected;
  onTakeoutRef.current = onTakeoutDetected;
  waitingTakeoutRef.current = waitingForTakeout;
  turnDartCountRef.current = currentTurnDartCount;

  // Live HTMLVideoElements & MediaStreams per slot (4 slots)
  const streamsRef = useRef<(MediaStream | null)[]>([null, null, null, null]);
  const videosRef = useRef<(HTMLVideoElement | null)[]>([null, null, null, null]);
  const openDeviceIdsRef = useRef<(string | null)[]>([null, null, null, null]);

  // Offscreen analysis canvases (480x360)
  const analysisCanvasRef = useRef<(HTMLCanvasElement | null)[]>([null, null, null, null]);
  // Multi-canvas registry per slot so BOTH the calibration stage AND the all-cameras live grid
  // can render live video for the same camera simultaneously!
  const displayCanvasMapRef = useRef<Array<Map<string, HTMLCanvasElement>>>([
    new Map(),
    new Map(),
    new Map(),
    new Map(),
  ]);

  // Projection models (5-pt homography + k1) & analyzer states per slot
  const modelsRef = useRef<(CameraProjectionModel | null)[]>([null, null, null, null]);
  const analyzersRef = useRef<CameraAnalyzerState[]>(
    ALL_SLOTS.map((id) => createCameraAnalyzerState(id))
  );

  const simDartsRef = useRef<SimulatedDart[]>([]);
  const simHandUntilRef = useRef<number>(0);

  const stateRef = useRef<{
    phase: BoardVisionStatus;
    motionEndedAt: number;
    lastDetectionAt: number;
    hadLargeMotion: boolean;
    dartsOnBoard: number;
    frameCounter: number;
    lastFpsTick: number;
    fps: number;
    lastTelemetryEmit: number;
  }>({
    phase: 'stopped',
    motionEndedAt: 0,
    lastDetectionAt: 0,
    hadLargeMotion: false,
    dartsOnBoard: 0,
    frameCounter: 0,
    lastFpsTick: performance.now(),
    fps: 0,
    lastTelemetryEmit: 0,
  });

  // Sync 5-point homography models + lens k1 + ROI masks whenever camera calibration changes
  useEffect(() => {
    cameras.forEach((cam, idx) => {
      const model = buildBoardHomographies(cam.calibration.points, cam.calibration.lensK1);
      modelsRef.current[idx] = model;
      if (model) {
        const roi = buildRoiMask(model);
        analyzersRef.current[idx].roiMask = roi.mask;
        analyzersRef.current[idx].roiPixelCount = roi.count;
      } else {
        analyzersRef.current[idx].roiMask = null;
        analyzersRef.current[idx].roiPixelCount = ANALYSIS_WIDTH * ANALYSIS_HEIGHT;
      }
    });
  }, [cameras]);

  // Enumerate connected physical USB webcams on this PC
  const scanPhysicalCameras = useCallback(async () => {
    setPermissionError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPermissionError('Camera API is not supported in this browser context.');
      return [];
    }
    try {
      const tempStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      tempStream.getTracks().forEach((t) => t.stop());

      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `USB Camera ${i + 1}`,
        }));
      setDevices(videoInputs);
      return videoInputs;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Camera permission was denied or no webcam found.';
      setPermissionError(msg);
      return [];
    }
  }, []);

  // Passive device check on mount
  useEffect(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((all) => {
        const videoInputs = all
          .filter((d) => d.kind === 'videoinput' && d.deviceId)
          .map((d, i) => ({
            deviceId: d.deviceId,
            label: d.label || `USB Camera ${i + 1}`,
          }));
        if (videoInputs.length > 0) setDevices(videoInputs);
      })
      .catch(() => {});
  }, []);

  const stopStreams = useCallback(() => {
    streamsRef.current.forEach((stream, idx) => {
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        streamsRef.current[idx] = null;
      }
      openDeviceIdsRef.current[idx] = null;
      if (videosRef.current[idx]) {
        videosRef.current[idx]!.srcObject = null;
      }
    });
  }, []);

  // Open physical USB camera streams cleanly (reusing already-open matching streams to avoid flicker)
  const syncCameraStreams = useCallback(async () => {
    const shouldStream = isRunning || previewActiveRef.current;
    if (!shouldStream) {
      stopStreams();
      return;
    }

    const cams = camerasRef.current;
    const nextErrors: (string | null)[] = [null, null, null, null];

    for (let i = 0; i < 4; i++) {
      const cam = cams[i];
      const desiredKey =
        cam.enabled && cam.deviceId && !cam.deviceId.startsWith('sim-')
          ? `${cam.deviceId}::${cam.resolution}`
          : null;

      if (openDeviceIdsRef.current[i] === desiredKey) {
        continue; // Already streaming the exact requested USB camera & resolution!
      }

      // Close previous stream on this slot if changed
      if (streamsRef.current[i]) {
        streamsRef.current[i]!.getTracks().forEach((t) => t.stop());
        streamsRef.current[i] = null;
        openDeviceIdsRef.current[i] = null;
        if (videosRef.current[i]) videosRef.current[i]!.srcObject = null;
      }

      if (!desiredKey || !cam.deviceId) continue;

      const [w, h] = cam.resolution === '1280x720' ? [1280, 720] : [640, 480];
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: { exact: cam.deviceId },
            width: { ideal: w },
            height: { ideal: h },
            frameRate: { ideal: 30 },
          },
          audio: false,
        });
        streamsRef.current[i] = stream;
        openDeviceIdsRef.current[i] = desiredKey;
        if (!videosRef.current[i]) {
          const vid = document.createElement('video');
          vid.playsInline = true;
          vid.muted = true;
          videosRef.current[i] = vid;
        }
        videosRef.current[i]!.srcObject = stream;
        await videosRef.current[i]!.play().catch(() => {});
      } catch (err) {
        nextErrors[i] = err instanceof Error ? err.message : 'Unable to open USB camera stream';
      }
    }

    setTelemetry((prev) =>
      prev.map((t, idx) => ({
        ...t,
        error: nextErrors[idx],
        connected:
          cams[idx].enabled &&
          (Boolean(cams[idx].deviceId?.startsWith('sim-')) || Boolean(streamsRef.current[idx])),
      }))
    );
  }, [isRunning, stopStreams]);

  // Automatically open/close physical USB streams when entering Calibration tab, starting vision, or changing devices
  const deviceSignature = cameras
    .map((c) => `${c.enabled}:${c.deviceId}:${c.resolution}`)
    .join('|');
  useEffect(() => {
    syncCameraStreams();
  }, [deviceSignature, isRunning, previewActive, syncCameraStreams]);

  useEffect(() => {
    return () => stopStreams();
  }, [stopStreams]);

  // Capture clean empty-board reference across all active cameras
  const resetEmptyBoardReference = useCallback(() => {
    simDartsRef.current = [];
    analyzersRef.current.forEach((a) => {
      a.emptyRef = null;
      a.baselineRef = null;
      a.prevFrame = null;
      a.lastDiffMask = null;
    });
    stateRef.current.dartsOnBoard = 0;
    stateRef.current.hadLargeMotion = false;
    stateRef.current.phase = isRunning ? 'ready' : previewActiveRef.current ? 'calibrating' : 'stopped';
    setVisionStatus(stateRef.current.phase);
  }, [isRunning]);

  const startVision = useCallback(async () => {
    setPermissionError(null);
    analyzersRef.current.forEach((a) => {
      a.emptyRef = null;
      a.baselineRef = null;
      a.prevFrame = null;
    });
    stateRef.current.phase = 'ready';
    stateRef.current.dartsOnBoard = 0;
    stateRef.current.hadLargeMotion = false;
    setIsRunning(true);
    setVisionStatus('ready');
  }, []);

  const stopVision = useCallback(() => {
    setIsRunning(false);
    stateRef.current.phase = previewActiveRef.current ? 'calibrating' : 'stopped';
    setVisionStatus(stateRef.current.phase);
    if (!previewActiveRef.current) {
      stopStreams();
    }
  }, [stopStreams]);

  // Update status cleanly when toggling into/out of Calibration tab while auto-scoring is stopped
  useEffect(() => {
    if (!isRunning) {
      const next: BoardVisionStatus = previewActive ? 'calibrating' : 'stopped';
      stateRef.current.phase = next;
      setVisionStatus(next);
    }
  }, [previewActive, isRunning]);

  // Register one or multiple display canvases per camera slot (keyed e.g. 'stage', 'grid', 'mini')
  const registerPreviewCanvas = useCallback(
    (slotId: CameraSlotId, el: HTMLCanvasElement | null, key = 'default') => {
      const map = displayCanvasMapRef.current[slotId];
      if (el) {
        map.set(key, el);
      } else {
        map.delete(key);
      }
    },
    []
  );

  // Trigger a simulated dart landing on the virtual camera rig (processed by the REAL vision detector!)
  const simulateCameraDartThrow = useCallback(
    (targetPointMm?: BoardPointMm) => {
      if (!isRunning) return;
      if (simDartsRef.current.length >= 3) return;
      const pt: BoardPointMm = targetPointMm ?? {
        x: (Math.random() - 0.5) * 34,
        y: -103 + (Math.random() - 0.5) * 24,
      };
      const idx = simDartsRef.current.length;
      simDartsRef.current = [
        ...simDartsRef.current,
        {
          id: `sim-dart-${Date.now()}`,
          pointMm: pt,
          flightColor: FLIGHT_COLORS[idx % FLIGHT_COLORS.length],
        },
      ];
    },
    [isRunning]
  );

  const simulateCameraTakeout = useCallback(() => {
    if (!isRunning) return;
    simHandUntilRef.current = performance.now() + 260;
    window.setTimeout(() => {
      simDartsRef.current = [];
    }, 180);
  }, [isRunning]);

  // Main real-time vision & multi-canvas rendering loop
  useEffect(() => {
    let rafId = 0;

    for (let i = 0; i < 4; i++) {
      if (!analysisCanvasRef.current[i]) {
        const c = document.createElement('canvas');
        c.width = ANALYSIS_WIDTH;
        c.height = ANALYSIS_HEIGHT;
        analysisCanvasRef.current[i] = c;
      }
    }

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);

      const cams = camerasRef.current;
      const cfg = settingsRef.current;
      const st = stateRef.current;
      st.frameCounter++;

      if (now - st.lastFpsTick >= 1000) {
        st.fps = Math.round((st.frameCounter * 1000) / (now - st.lastFpsTick));
        st.frameCounter = 0;
        st.lastFpsTick = now;
      }

      const simHandActive = now < simHandUntilRef.current;
      const activeIndices: CameraSlotId[] = [];
      let maxMotion = 0;
      let avgEmptyDiff = 0;
      let emptyDiffCount = 0;

      const motionLevels: number[] = [0, 0, 0, 0];
      const diffCounts: number[] = [0, 0, 0, 0];
      const tips: (BoardPointMm | null)[] = [null, null, null, null];
      const confs: number[] = [0, 0, 0, 0];
      const currentFrames: (Uint8ClampedArray | null)[] = [null, null, null, null];

      // 1. Capture frame per camera & render to every registered preview canvas for that slot
      for (let i = 0; i < 4; i++) {
        const slotId = i as CameraSlotId;
        const cam = cams[slotId];
        const aCanvas = analysisCanvasRef.current[slotId]!;
        const aCtx = aCanvas.getContext('2d', { willReadFrequently: true });
        if (!aCtx) continue;

        const isSim = Boolean(cam.deviceId?.startsWith('sim-'));
        const vid = videosRef.current[slotId];
        const hasPhysicalFrame =
          !isSim && vid && vid.readyState >= 2 && vid.videoWidth > 0 && Boolean(streamsRef.current[slotId]);

        const model =
          modelsRef.current[slotId] ??
          buildBoardHomographies(defaultCalibrationPoints(cam.mountAngleDeg), cam.calibration.lensK1);

        let drewFrame = false;

        if (cam.enabled && (isSim || hasPhysicalFrame)) {
          activeIndices.push(slotId);
          // Only read pixels onto offscreen analysis canvas when vision engine is running (saves CPU in calibration!)
          if (isRunning) {
            aCtx.save();
            if (cam.mirror) {
              aCtx.translate(ANALYSIS_WIDTH, 0);
              aCtx.scale(-1, 1);
            }
            if (isSim && model) {
              renderVirtualCameraFrame(
                aCtx,
                ANALYSIS_WIDTH,
                ANALYSIS_HEIGHT,
                model,
                simDartsRef.current,
                cam.mountAngleDeg,
                simHandActive
              );
              drewFrame = true;
            } else if (vid && hasPhysicalFrame) {
              aCtx.drawImage(vid, 0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
              drewFrame = true;
            }
            aCtx.restore();

            if (drewFrame) {
              const imgData = aCtx.getImageData(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
              currentFrames[slotId] = imgData.data;

              const analyzer = analyzersRef.current[slotId];
              if (!analyzer.emptyRef) {
                analyzer.emptyRef = new Uint8ClampedArray(imgData.data);
                analyzer.baselineRef = new Uint8ClampedArray(imgData.data);
                analyzer.prevFrame = new Uint8ClampedArray(imgData.data);
              } else {
                const m = computeMotionLevel(
                  imgData.data,
                  analyzer.prevFrame!,
                  analyzer.roiMask,
                  analyzer.roiPixelCount,
                  cfg.motionThreshold
                );
                motionLevels[slotId] = m;
                if (m > maxMotion) maxMotion = m;

                const ed = computeEmptyBoardDiffRatio(
                  imgData.data,
                  analyzer.emptyRef,
                  analyzer.roiMask,
                  analyzer.roiPixelCount,
                  cfg.motionThreshold
                );
                avgEmptyDiff += ed;
                emptyDiffCount++;

                analyzer.prevFrame = new Uint8ClampedArray(imgData.data);
              }
            }
          } else {
            drewFrame = true;
          }
        }

        // Render to ALL mounted preview canvases for this camera slot (Calibration Stage + All-Cam Live Grid + Play Mini Strip)
        const canvasMap = displayCanvasMapRef.current[slotId];
        canvasMap.forEach((dCanvas) => {
          const dCtx = dCanvas.getContext('2d');
          if (!dCtx) return;
          const dw = dCanvas.width;
          const dh = dCanvas.height;
          dCtx.clearRect(0, 0, dw, dh);

          if (drewFrame && cam.enabled) {
            if (!isSim && vid && hasPhysicalFrame) {
              dCtx.save();
              if (cam.mirror) {
                dCtx.translate(dw, 0);
                dCtx.scale(-1, 1);
              }
              dCtx.drawImage(vid, 0, 0, dw, dh);
              dCtx.restore();
            } else if (isSim && model) {
              renderVirtualCameraFrame(
                dCtx,
                dw,
                dh,
                model,
                simDartsRef.current,
                cam.mountAngleDeg,
                simHandActive
              );
            }

            // Optional live difference mask overlay
            const mask = analyzersRef.current[slotId].lastDiffMask;
            if (cfg.showDiffMask && mask) {
              const scaleX = dw / ANALYSIS_WIDTH;
              const scaleY = dh / ANALYSIS_HEIGHT;
              dCtx.fillStyle = 'rgba(16, 185, 129, 0.55)';
              for (let my = 0; my < ANALYSIS_HEIGHT; my += 2) {
                for (let mx = 0; mx < ANALYSIS_WIDTH; mx += 2) {
                  if (mask[my * ANALYSIS_WIDTH + mx] === 1) {
                    dCtx.fillRect(mx * scaleX, my * scaleY, scaleX * 2, scaleY * 2);
                  }
                }
              }
            }

            // Perspective + lens-distorted dartboard wire overlay
            if (cfg.showWireOverlay && model) {
              drawCalibratedWireOverlay(
                dCtx,
                dw,
                dh,
                model,
                cfg.boardRotationOffsetDeg,
                tips[slotId]
              );
            }
          } else {
            dCtx.fillStyle = '#0f1319';
            dCtx.fillRect(0, 0, dw, dh);
            dCtx.fillStyle = '#64748b';
            dCtx.font = '500 13px "DM Sans", sans-serif';
            dCtx.textAlign = 'center';
            dCtx.fillText(
              !cam.enabled
                ? 'Camera slot disabled'
                : cam.deviceId
                  ? 'Connecting USB stream...'
                  : 'Assign a USB camera or Virtual Rig',
              dw / 2,
              dh / 2
            );
          }
        });
      }

      // 2. Run Autodarts Vision State Machine when auto-scoring is active
      if (isRunning && activeIndices.length > 0 && emptyDiffCount > 0) {
        avgEmptyDiff /= emptyDiffCount;
        const motionActive = maxMotion >= 0.08;
        const bigMotion = maxMotion >= cfg.takeoutMotionRatio;

        if (bigMotion) {
          st.hadLargeMotion = true;
        }

        if (motionActive) {
          if (st.phase !== 'motion' && st.phase !== 'takeout') {
            st.phase = st.hadLargeMotion && st.dartsOnBoard > 0 ? 'takeout' : 'motion';
            setVisionStatus(st.phase);
          }
          st.motionEndedAt = 0;
        } else {
          if (st.phase === 'motion' || st.phase === 'takeout') {
            st.phase = 'stabilizing';
            st.motionEndedAt = now;
            setVisionStatus('stabilizing');
          } else if (st.phase === 'stabilizing') {
            if (now - st.motionEndedAt >= cfg.settleTimeMs) {
              const boardReturnedEmpty =
                avgEmptyDiff < 0.06 &&
                (st.dartsOnBoard > 0 ||
                  waitingTakeoutRef.current ||
                  turnDartCountRef.current > 0);

              if (boardReturnedEmpty) {
                activeIndices.forEach((slotId) => {
                  const frame = currentFrames[slotId];
                  if (frame) {
                    analyzersRef.current[slotId].emptyRef = new Uint8ClampedArray(frame);
                    analyzersRef.current[slotId].baselineRef = new Uint8ClampedArray(frame);
                    analyzersRef.current[slotId].lastDiffMask = null;
                  }
                });
                st.dartsOnBoard = 0;
                st.hadLargeMotion = false;
                st.phase = 'ready';
                setVisionStatus('ready');
                if (cfg.autoNextTurnOnTakeout) {
                  onTakeoutRef.current();
                }
              } else if (!waitingTakeoutRef.current && turnDartCountRef.current < 3) {
                const detections: SingleCameraDetection[] = [];

                activeIndices.forEach((slotId) => {
                  const frame = currentFrames[slotId];
                  const analyzer = analyzersRef.current[slotId];
                  const model = modelsRef.current[slotId];
                  const cam = cams[slotId];
                  if (!frame || !analyzer.baselineRef || !analyzer.roiMask || !model) return;

                  const res = detectDartTipInFrame(
                    frame,
                    analyzer.baselineRef,
                    analyzer.roiMask,
                    model,
                    slotId,
                    cam.mountAngleDeg,
                    cfg.motionThreshold,
                    cfg.minBlobPixels,
                    cfg.shadowSuppression
                  );
                  analyzer.lastDiffMask = res.diffMask;
                  diffCounts[slotId] = res.totalDiffPixels;
                  if (res.detection) {
                    detections.push(res.detection);
                    tips[slotId] = res.detection.tipMm;
                    confs[slotId] = res.detection.confidence;
                  }
                });

                const fused = triangulateCameraDetections(detections);
                if (fused && now - st.lastDetectionAt > 350) {
                  st.lastDetectionAt = now;
                  st.dartsOnBoard += 1;
                  activeIndices.forEach((slotId) => {
                    const frame = currentFrames[slotId];
                    if (frame) {
                      analyzersRef.current[slotId].baselineRef = new Uint8ClampedArray(frame);
                    }
                  });

                  const segment = coordsToDartSegment(
                    fused.point.x,
                    fused.point.y,
                    cfg.boardRotationOffsetDeg
                  );
                  const dartThrow: DartThrow = {
                    id: `cam-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    segment,
                    coords: fused.point,
                    source: 'camera',
                    timestamp: Date.now(),
                    confidence: fused.confidence,
                    cameraVotes: fused.votes,
                  };
                  onDartRef.current(dartThrow);
                }

                st.hadLargeMotion = false;
                st.phase = 'ready';
                setVisionStatus('ready');
              } else {
                st.hadLargeMotion = false;
                st.phase = 'ready';
                setVisionStatus('ready');
              }
            }
          }
        }
      }

      // 3. Throttled UI telemetry updates (~6Hz)
      if (now - st.lastTelemetryEmit >= 160) {
        st.lastTelemetryEmit = now;
        const streamingNow = isRunning || previewActiveRef.current;
        setTelemetry((prev) =>
          prev.map((t, idx) => ({
            ...t,
            connected:
              cams[idx].enabled &&
              (Boolean(cams[idx].deviceId?.startsWith('sim-')) || Boolean(streamsRef.current[idx])),
            fps: streamingNow && cams[idx].enabled ? st.fps : 0,
            motionLevel: Number(motionLevels[idx].toFixed(1)),
            diffPixels: diffCounts[idx] || t.diffPixels,
            lastTipMm: tips[idx] ?? t.lastTipMm,
            lastConfidence: confs[idx] || t.lastConfidence,
          }))
        );
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning]);

  // Optional Local Autodarts Desktop Bridge (`http://localhost:3180/api/state`)
  useEffect(() => {
    if (!settings.localBridgeEnabled || !settings.localBridgeUrl) {
      setBridgeStatus('disconnected');
      return;
    }

    let cancelled = false;
    let lastThrowCount = 0;
    let lastStatus = '';

    const poll = async () => {
      try {
        const base = settings.localBridgeUrl.replace(/\/+$/, '');
        const res = await fetch(`${base}/api/state`, { mode: 'cors' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          status?: string;
          throws?: Array<{
            segment?: { name?: string };
            coords?: { x?: number; y?: number };
          }>;
        };
        if (cancelled) return;
        setBridgeStatus('connected');

        const throwsList = Array.isArray(data.throws) ? data.throws : [];
        if (throwsList.length > lastThrowCount) {
          for (let i = lastThrowCount; i < throwsList.length; i++) {
            const raw = throwsList[i];
            const seg = raw.segment?.name
              ? parseSegmentLabel(raw.segment.name)
              : raw.coords
                ? coordsToDartSegment((raw.coords.x ?? 0) * 170, -(raw.coords.y ?? 0) * 170)
                : parseSegmentLabel('MISS');
            const coords = raw.coords
              ? {
                  x: Number(((raw.coords.x ?? 0) * 170).toFixed(1)),
                  y: Number((-(raw.coords.y ?? 0) * 170).toFixed(1)),
                }
              : segmentToCoords(seg);

            onDartRef.current({
              id: `bridge-${Date.now()}-${i}`,
              segment: seg,
              coords,
              source: 'bridge',
              timestamp: Date.now(),
              confidence: 0.99,
            });
          }
          lastThrowCount = throwsList.length;
        } else if (
          throwsList.length === 0 &&
          (lastThrowCount > 0 || lastStatus === 'Takeout') &&
          data.status === 'Throw'
        ) {
          lastThrowCount = 0;
          if (settingsRef.current.autoNextTurnOnTakeout) {
            onTakeoutRef.current();
          }
        }
        lastStatus = data.status || '';
      } catch {
        if (!cancelled) setBridgeStatus('error');
      }
    };

    const timer = window.setInterval(poll, 350);
    poll();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [settings.localBridgeEnabled, settings.localBridgeUrl]);

  return {
    devices,
    permissionError,
    isRunning,
    visionStatus,
    bridgeStatus,
    telemetry,
    scanPhysicalCameras,
    startVision,
    stopVision,
    resetEmptyBoardReference,
    registerPreviewCanvas,
    simulateCameraDartThrow,
    simulateCameraTakeout,
  };
}
