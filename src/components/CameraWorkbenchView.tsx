import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  CheckCircle2,
  Crosshair,
  Gauge,
  Link2,
  Play,
  RefreshCw,
  RotateCcw,
  Sliders,
  Square,
  Usb,
  Wand2,
} from 'lucide-react';
import { CALIBRATION_ANCHORS } from '../game/boardGeometry';
import type {
  BoardVisionStatus,
  CameraLiveTelemetry,
  CameraSlotConfig,
  CameraSlotId,
  NormalizedPoint,
  VisionSettings,
} from '../types/darts';
import type { VideoDeviceOption } from '../vision/useVisionSystem';

interface CameraWorkbenchViewProps {
  cameras: CameraSlotConfig[];
  devices: VideoDeviceOption[];
  telemetry: CameraLiveTelemetry[];
  settings: VisionSettings;
  permissionError: string | null;
  isVisionRunning: boolean;
  visionStatus: BoardVisionStatus;
  bridgeStatus: 'disconnected' | 'connected' | 'error';
  onUpdateCamera: (slotId: CameraSlotId, patch: Partial<CameraSlotConfig>) => void;
  onUpdateCalibrationPoint: (
    slotId: CameraSlotId,
    anchorIndex: 0 | 1 | 2 | 3 | 4,
    point: NormalizedPoint
  ) => void;
  onUpdateLensK1: (slotId: CameraSlotId, k1: number) => void;
  onResetCalibration: (slotId: CameraSlotId) => void;
  onUpdateSettings: (patch: Partial<VisionSettings>) => void;
  onScanPhysicalCameras: () => Promise<VideoDeviceOption[]>;
  onStartVision: () => void;
  onStopVision: () => void;
  onResetEmptyBoard: () => void;
  onRegisterPreviewCanvas: (slotId: CameraSlotId, el: HTMLCanvasElement | null, key?: string) => void;
  onSimulateThrow: () => void;
  onSimulateTakeout: () => void;
  onApplyVirtualRig: (layout: '3cam' | '4cam') => void;
  onOpenPlayTest: () => void;
}

const ALL_SLOTS: readonly CameraSlotId[] = [0, 1, 2, 3];
const GUIDED_ORDER: readonly (0 | 1 | 2 | 3 | 4)[] = [4, 0, 1, 2, 3]; // Bullseye first, then 4 cardinal outer doubles!

export const CameraWorkbenchView: React.FC<CameraWorkbenchViewProps> = ({
  cameras,
  devices,
  telemetry,
  settings,
  permissionError,
  isVisionRunning,
  visionStatus,
  bridgeStatus,
  onUpdateCamera,
  onUpdateCalibrationPoint,
  onUpdateLensK1,
  onResetCalibration,
  onUpdateSettings,
  onScanPhysicalCameras,
  onStartVision,
  onStopVision,
  onResetEmptyBoard,
  onRegisterPreviewCanvas,
  onSimulateThrow,
  onSimulateTakeout,
  onApplyVirtualRig,
  onOpenPlayTest,
}) => {
  const [activeSlot, setActiveSlot] = useState<CameraSlotId>(0);
  const [selectedAnchor, setSelectedAnchor] = useState<0 | 1 | 2 | 3 | 4>(4);
  const [draggingAnchor, setDraggingAnchor] = useState<0 | 1 | 2 | 3 | 4 | null>(null);
  const [guidedStep, setGuidedStep] = useState<number | null>(null);
  const [scanning, setScanning] = useState(false);

  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gridCanvasRefs = useRef<(HTMLCanvasElement | null)[]>([null, null, null, null]);

  // Register BOTH the All-Cameras Live Grid canvases AND the large active Calibration Stage canvas simultaneously!
  useEffect(() => {
    ALL_SLOTS.forEach((id) => {
      onRegisterPreviewCanvas(id, gridCanvasRefs.current[id], 'cal-grid');
    });
    return () => {
      ALL_SLOTS.forEach((id) => {
        onRegisterPreviewCanvas(id, null, 'cal-grid');
      });
    };
  }, [onRegisterPreviewCanvas]);

  useEffect(() => {
    onRegisterPreviewCanvas(activeSlot, stageCanvasRef.current, 'cal-stage');
    return () => {
      onRegisterPreviewCanvas(activeSlot, null, 'cal-stage');
    };
  }, [activeSlot, onRegisterPreviewCanvas]);

  // Real-time 3.5x magnified precision calibration loupe while dragging any anchor
  useEffect(() => {
    if (draggingAnchor === null) return;
    let rafId = 0;
    const drawLoupe = () => {
      rafId = requestAnimationFrame(drawLoupe);
      const src = stageCanvasRef.current;
      const dst = loupeCanvasRef.current;
      if (!src || !dst) return;
      const ctx = dst.getContext('2d');
      if (!ctx) return;
      const pt = cameras[activeSlot].calibration.points[draggingAnchor];
      const sx = pt.x * src.width;
      const sy = pt.y * src.height;
      const cropW = 70;
      const cropH = 70;
      ctx.clearRect(0, 0, dst.width, dst.height);
      ctx.drawImage(
        src,
        sx - cropW / 2,
        sy - cropH / 2,
        cropW,
        cropH,
        0,
        0,
        dst.width,
        dst.height
      );
      ctx.strokeStyle = CALIBRATION_ANCHORS[draggingAnchor].color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(dst.width / 2 - 14, dst.height / 2);
      ctx.lineTo(dst.width / 2 + 14, dst.height / 2);
      ctx.moveTo(dst.width / 2, dst.height / 2 - 14);
      ctx.lineTo(dst.width / 2, dst.height / 2 + 14);
      ctx.stroke();
    };
    rafId = requestAnimationFrame(drawLoupe);
    return () => cancelAnimationFrame(rafId);
  }, [draggingAnchor, activeSlot, cameras]);

  const activeCamera = cameras[activeSlot];
  const activeTelemetry = telemetry[activeSlot];

  const handleScan = async () => {
    setScanning(true);
    const found = await onScanPhysicalCameras();
    setScanning(false);
    if (found.length > 0 && cameras.every((c) => !c.deviceId || c.deviceId.startsWith('sim-'))) {
      found.slice(0, 4).forEach((dev, idx) => {
        const slot = idx as CameraSlotId;
        onUpdateCamera(slot, { deviceId: dev.deviceId, enabled: true });
      });
    }
  };

  const getNormPointFromPointer = (clientX: number, clientY: number): NormalizedPoint | null => {
    const wrap = stageWrapperRef.current;
    if (!wrap) return null;
    const rect = wrap.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: Number(Math.max(0.02, Math.min(0.98, (clientX - rect.left) / rect.width)).toFixed(4)),
      y: Number(Math.max(0.02, Math.min(0.98, (clientY - rect.top) / rect.height)).toFixed(4)),
    };
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (guidedStep === null) return;
    const pt = getNormPointFromPointer(e.clientX, e.clientY);
    if (!pt) return;
    const anchorIdx = GUIDED_ORDER[guidedStep];
    onUpdateCalibrationPoint(activeSlot, anchorIdx, pt);
    setSelectedAnchor(anchorIdx);
    if (guidedStep + 1 < GUIDED_ORDER.length) {
      setGuidedStep(guidedStep + 1);
    } else {
      setGuidedStep(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingAnchor === null) return;
    const pt = getNormPointFromPointer(e.clientX, e.clientY);
    if (pt) onUpdateCalibrationPoint(activeSlot, draggingAnchor, pt);
  };

  const nudgeSelectedAnchor = (dxPx: number, dyPx: number) => {
    const cur = activeCamera.calibration.points[selectedAnchor];
    const next: NormalizedPoint = {
      x: Number(Math.max(0.02, Math.min(0.98, cur.x + dxPx / 800)).toFixed(4)),
      y: Number(Math.max(0.02, Math.min(0.98, cur.y + dyPx / 600)).toFixed(4)),
    };
    onUpdateCalibrationPoint(activeSlot, selectedAnchor, next);
  };

  return (
    <div className="space-y-6">
      {/* Header Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#222B36]">
        <div>
          <h1 className="text-xl font-display font-semibold text-white">
            Live Multi-Camera Calibration Workbench
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            All assigned USB &amp; virtual cameras stream live below. Align 5 points (Bullseye + 4
            outer double wires) and lens distortion k1 for sub-millimeter dart tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleScan}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#18202B] border border-[#2C3747] text-slate-100 hover:bg-[#212B3A] transition-colors whitespace-nowrap shrink-0"
          >
            <Usb className="w-3.5 h-3.5 text-sky-400" />
            {scanning ? 'Scanning USB...' : `Connect USB Cameras (${devices.length})`}
          </button>

          <button
            type="button"
            onClick={() => onApplyVirtualRig('3cam')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#26303D] bg-[#131820] text-slate-300 hover:text-white hover:border-[#364457] transition-colors whitespace-nowrap shrink-0"
          >
            <Camera className="w-3.5 h-3.5" /> 3-Cam Rig
          </button>

          <button
            type="button"
            onClick={() => onApplyVirtualRig('4cam')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#26303D] bg-[#131820] text-slate-300 hover:text-white hover:border-[#364457] transition-colors whitespace-nowrap shrink-0"
          >
            <Camera className="w-3.5 h-3.5 text-sky-400" /> 4-Cam Omni Rig
          </button>

          <button
            type="button"
            onClick={onOpenPlayTest}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0"
          >
            <Gauge className="w-3.5 h-3.5" /> Accuracy Play Test
          </button>

          <button
            type="button"
            onClick={isVisionRunning ? onStopVision : onStartVision}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              isVisionRunning
                ? 'bg-rose-600/20 text-rose-300 border border-rose-500/40 hover:bg-rose-600/30'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }`}
          >
            {isVisionRunning ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" /> Stop Scoring
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" /> Start Auto-Score
              </>
            )}
          </button>
        </div>
      </div>

      {permissionError && (
        <div className="px-4 py-3 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
          Camera Access Notice: {permissionError}. Allow camera access in your browser bar after
          plugging in USB webcams, or use the 3-Cam / 4-Cam Virtual Rig to test.
        </div>
      )}

      {/* LIVE ALL-CAMERAS OVERVIEW WALL (Always streaming live video in calibration!) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-200">
            All Live Camera Feeds — Click any camera to calibrate
          </span>
          <span className="font-mono text-slate-400 tabular-nums">
            {cameras.filter((c) => c.enabled).length} of 4 enabled · Live preview active
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {cameras.map((cam, idx) => {
            const slotId = idx as CameraSlotId;
            const tel = telemetry[slotId];
            const isSel = activeSlot === slotId;
            return (
              <div
                key={cam.slotId}
                onClick={() => {
                  setActiveSlot(slotId);
                  setGuidedStep(null);
                }}
                className={`rounded-xl overflow-hidden border cursor-pointer transition-colors bg-[#12171F] ${
                  isSel
                    ? 'border-emerald-500 ring-1 ring-emerald-500/40'
                    : 'border-[#222B36] hover:border-[#344457]'
                }`}
              >
                <div className="relative aspect-[4/3] bg-[#0A0D12]">
                  <canvas
                    ref={(el) => {
                      gridCanvasRefs.current[slotId] = el;
                      onRegisterPreviewCanvas(slotId, el, 'cal-grid');
                    }}
                    width={360}
                    height={270}
                    className="w-full h-full object-cover block"
                  />
                  <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-black/90 via-black/45 to-transparent flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-white font-semibold">Cam {idx + 1}</span>
                    <span
                      className={
                        !cam.enabled
                          ? 'text-slate-500'
                          : tel?.connected
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                      }
                    >
                      {!cam.enabled
                        ? 'OFF'
                        : tel?.connected
                          ? `LIVE · ${tel.fps}fps`
                          : 'CONNECTING'}
                    </span>
                  </div>
                </div>
                <div className="px-2.5 py-2 flex items-center justify-between text-[11px]">
                  <span className="text-slate-300 truncate">{cam.label}</span>
                  <span className="font-mono text-slate-400 tabular-nums shrink-0 ml-2">
                    ±{cam.calibration.reprojectionErrorMm.toFixed(2)}mm
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main 12-Col Large Calibration Stage + Tuning Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT 8 COLS: Live 5-Point Homography Calibration Stage */}
        <div className="xl:col-span-8 p-4 bg-[#12171F] border border-[#222B36] rounded-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-white">{activeCamera.label}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono text-slate-400 tabular-nums">
                {activeTelemetry?.fps ?? 0} fps · Motion{' '}
                {(activeTelemetry?.motionLevel ?? 0).toFixed(1)}%
              </span>
              <span className="text-slate-600">·</span>
              <span
                className={`font-mono tabular-nums ${
                  activeCamera.calibration.reprojectionErrorMm <= 1.5
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }`}
              >
                5-Pt RMS Error {activeCamera.calibration.reprojectionErrorMm.toFixed(2)} mm
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setGuidedStep(guidedStep === null ? 0 : null)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  guidedStep !== null
                    ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : 'bg-[#18202B] border-[#2A3544] text-slate-200 hover:bg-[#202B3A]'
                }`}
              >
                <Wand2 className="w-3 h-3" />
                {guidedStep !== null ? 'Cancel Guided Click' : 'Guided 5-Click Wizard'}
              </button>

              <button
                type="button"
                onClick={onResetEmptyBoard}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#18202B] border border-[#2A3544] text-slate-200 hover:bg-[#202B3A] whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3 h-3" /> Capture Empty Ref
              </button>

              <button
                type="button"
                onClick={() => onResetCalibration(activeSlot)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#18202B] border border-[#2A3544] text-slate-300 hover:text-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" /> Reset Points
              </button>
            </div>
          </div>

          {guidedStep !== null && (
            <div className="px-3.5 py-2.5 rounded-lg bg-sky-950/50 border border-sky-500/40 text-xs text-sky-200 flex items-center justify-between">
              <span>
                Step {guidedStep + 1} of 5: Click directly on{' '}
                <strong>{CALIBRATION_ANCHORS[GUIDED_ORDER[guidedStep]].label}</strong> in the live
                camera view below.
              </span>
              <span className="font-mono text-sky-300">
                Target: {CALIBRATION_ANCHORS[GUIDED_ORDER[guidedStep]].shortLabel}
              </span>
            </div>
          )}

          {/* Live Video + Projected Spider Wires + 5 Draggable Handles */}
          <div
            ref={stageWrapperRef}
            onClick={handleStageClick}
            onPointerMove={handlePointerMove}
            onPointerUp={() => setDraggingAnchor(null)}
            onPointerLeave={() => setDraggingAnchor(null)}
            className={`relative w-full aspect-[4/3] rounded-lg overflow-hidden bg-[#090C10] border border-[#242D38] select-none touch-none ${
              guidedStep !== null ? 'cursor-crosshair' : ''
            }`}
          >
            <canvas
              ref={stageCanvasRef}
              width={800}
              height={600}
              className="w-full h-full object-cover block"
            />

            {/* 5 Calibration Handles (4 Outer Double Intersections + Bullseye Center) */}
            {CALIBRATION_ANCHORS.map((anchor) => {
              const pt = activeCamera.calibration.points[anchor.index];
              const isDragging = draggingAnchor === anchor.index;
              const isSelected = selectedAnchor === anchor.index;
              return (
                <div
                  key={anchor.index}
                  onPointerDown={(e) => {
                    if (guidedStep !== null) return;
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setSelectedAnchor(anchor.index);
                    setDraggingAnchor(anchor.index);
                  }}
                  style={{
                    left: `${pt.x * 100}%`,
                    top: `${pt.y * 100}%`,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab active:cursor-grabbing z-10"
                >
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${
                      isDragging ? 'scale-125' : isSelected ? 'scale-110' : 'hover:scale-110'
                    }`}
                    style={{
                      border: `2px solid ${anchor.color}`,
                      backgroundColor: isSelected
                        ? 'rgba(11, 14, 17, 0.78)'
                        : 'rgba(11, 14, 17, 0.45)',
                    }}
                  >
                    <div
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: anchor.color }}
                    />
                  </div>
                  <div
                    className="mt-1 px-1.5 py-0.5 rounded bg-[#0B0E11]/90 border text-[10px] font-mono font-semibold whitespace-nowrap text-center"
                    style={{ borderColor: anchor.color, color: anchor.color }}
                  >
                    {anchor.shortLabel}
                  </div>
                </div>
              );
            })}

            {/* 3.5x Precision Magnifier Loupe */}
            {draggingAnchor !== null && (
              <div className="absolute top-3 right-3 z-20 rounded-lg overflow-hidden border-2 border-emerald-400 bg-[#0B0E11] shadow-xl pointer-events-none">
                <canvas ref={loupeCanvasRef} width={140} height={140} className="block" />
                <div className="px-2 py-1 text-[10px] font-mono text-center text-slate-200 bg-[#0B0E11]">
                  {CALIBRATION_ANCHORS[draggingAnchor].label}
                </div>
              </div>
            )}

            <div className="absolute inset-x-0 bottom-0 px-3 py-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-200">
                Drag Bullseye + 4 outer double handles until projected wires lock onto your board.
              </span>
              <span className="font-mono text-emerald-300">Status: {visionStatus}</span>
            </div>
          </div>

          {/* Fine 1-Pixel Nudge Bar & Wide-Angle Lens Distortion k1 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-lg bg-[#0D1117] border border-[#202935] flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <div className="text-slate-300 font-medium">
                  Fine Nudge: {CALIBRATION_ANCHORS[selectedAnchor].shortLabel}
                </div>
                <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                  ({activeCamera.calibration.points[selectedAnchor].x.toFixed(3)},{' '}
                  {activeCamera.calibration.points[selectedAnchor].y.toFixed(3)})
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => nudgeSelectedAnchor(-1, 0)}
                  aria-label="Nudge left"
                  className="p-1.5 rounded bg-[#18202B] border border-[#2A3545] text-slate-200 hover:bg-[#222D3C]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelectedAnchor(0, -1)}
                  aria-label="Nudge up"
                  className="p-1.5 rounded bg-[#18202B] border border-[#2A3545] text-slate-200 hover:bg-[#222D3C]"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelectedAnchor(0, 1)}
                  aria-label="Nudge down"
                  className="p-1.5 rounded bg-[#18202B] border border-[#2A3545] text-slate-200 hover:bg-[#222D3C]"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelectedAnchor(1, 0)}
                  aria-label="Nudge right"
                  className="p-1.5 rounded bg-[#18202B] border border-[#2A3545] text-slate-200 hover:bg-[#222D3C]"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#0D1117] border border-[#202935] space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium">Wide-Angle Lens k1</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateLensK1(activeSlot, 0)}
                    className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#18202B] text-slate-300 hover:text-white"
                  >
                    0.00
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateLensK1(activeSlot, -0.18)}
                    className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#18202B] text-sky-300 hover:text-white"
                  >
                    OV9732 (-0.18)
                  </button>
                  <span className="font-mono text-emerald-400 tabular-nums w-11 text-right">
                    {activeCamera.calibration.lensK1.toFixed(2)}
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={-0.35}
                max={0.15}
                step={0.01}
                value={activeCamera.calibration.lensK1}
                onChange={(e) => onUpdateLensK1(activeSlot, Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>
          </div>

          {/* Camera Hardware Assignment Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1">Video Source</label>
              <select
                value={activeCamera.deviceId ?? ''}
                onChange={(e) =>
                  onUpdateCamera(activeSlot, {
                    deviceId: e.target.value || null,
                    enabled: Boolean(e.target.value),
                  })
                }
                className="w-full px-2.5 py-2 text-xs bg-[#0B0E11] border border-[#242D38] rounded-lg text-slate-100 outline-none focus:border-emerald-500"
              >
                <option value="">Unassigned (Disabled)</option>
                <option value={`sim-${activeSlot}`}>
                  Virtual Rig Camera {activeSlot + 1} ({activeCamera.mountAngleDeg}°)
                </option>
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Resolution</label>
              <select
                value={activeCamera.resolution}
                onChange={(e) =>
                  onUpdateCamera(activeSlot, {
                    resolution: e.target.value as '640x480' | '1280x720',
                  })
                }
                className="w-full px-2.5 py-2 text-xs font-mono bg-[#0B0E11] border border-[#242D38] rounded-lg text-slate-100 outline-none focus:border-emerald-500"
              >
                <option value="640x480">640×480 (Fast)</option>
                <option value="1280x720">1280×720 (HD)</option>
              </select>
            </div>

            <div className="flex items-end gap-2">
              <label className="flex-1 flex items-center justify-between px-2.5 py-2 text-xs bg-[#0B0E11] border border-[#242D38] rounded-lg cursor-pointer">
                <span className="text-slate-300">Enabled</span>
                <input
                  type="checkbox"
                  checked={activeCamera.enabled}
                  onChange={(e) => onUpdateCamera(activeSlot, { enabled: e.target.checked })}
                  className="accent-emerald-500"
                />
              </label>
              <label className="flex items-center gap-1.5 px-2.5 py-2 text-xs bg-[#0B0E11] border border-[#242D38] rounded-lg cursor-pointer">
                <span className="text-slate-300">Flip</span>
                <input
                  type="checkbox"
                  checked={activeCamera.mirror}
                  onChange={(e) => onUpdateCamera(activeSlot, { mirror: e.target.checked })}
                  className="accent-emerald-500"
                />
              </label>
            </div>
          </div>
        </div>

        {/* RIGHT 4 COLS: Vision Parameters & Local Desktop Bridge */}
        <div className="xl:col-span-4 space-y-5">
          <div className="p-5 bg-[#12171F] border border-[#222B36] rounded-xl space-y-4">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-display font-semibold text-white">
                Optical Engine Tuning
              </h2>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-300">Pixel Diff Threshold</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {settings.motionThreshold}
                  </span>
                </div>
                <input
                  type="range"
                  min={16}
                  max={70}
                  value={settings.motionThreshold}
                  onChange={(e) =>
                    onUpdateSettings({ motionThreshold: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-300">Min Dart Blob Area</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {settings.minBlobPixels} px
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={250}
                  step={5}
                  value={settings.minBlobPixels}
                  onChange={(e) =>
                    onUpdateSettings({ minBlobPixels: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-300">Settle Delay</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {settings.settleTimeMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={180}
                  max={900}
                  step={20}
                  value={settings.settleTimeMs}
                  onChange={(e) =>
                    onUpdateSettings({ settleTimeMs: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-300">Board Rotation Trim</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {settings.boardRotationOffsetDeg >= 0 ? '+' : ''}
                    {settings.boardRotationOffsetDeg.toFixed(1)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-5}
                  max={5}
                  step={0.2}
                  value={settings.boardRotationOffsetDeg}
                  onChange={(e) =>
                    onUpdateSettings({ boardRotationOffsetDeg: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-500"
                />
              </div>

              <div className="pt-3 border-t border-[#1E2632] space-y-2.5">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-300">Chromatic Shadow Suppression</span>
                  <input
                    type="checkbox"
                    checked={settings.shadowSuppression}
                    onChange={(e) => onUpdateSettings({ shadowSuppression: e.target.checked })}
                    className="accent-emerald-500"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-300">Show Calibrated Wire Overlay</span>
                  <input
                    type="checkbox"
                    checked={settings.showWireOverlay}
                    onChange={(e) => onUpdateSettings({ showWireOverlay: e.target.checked })}
                    className="accent-emerald-500"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-300">Show Live Difference Mask</span>
                  <input
                    type="checkbox"
                    checked={settings.showDiffMask}
                    onChange={(e) => onUpdateSettings({ showDiffMask: e.target.checked })}
                    className="accent-emerald-500"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-300">Auto Next Turn on Takeout</span>
                  <input
                    type="checkbox"
                    checked={settings.autoNextTurnOnTakeout}
                    onChange={(e) =>
                      onUpdateSettings({ autoNextTurnOnTakeout: e.target.checked })
                    }
                    className="accent-emerald-500"
                  />
                </label>
              </div>
            </div>

            <div className="pt-3 border-t border-[#1E2632] space-y-2">
              <div className="text-[11px] font-medium text-slate-400">
                Virtual Rig Throw Test (Requires Auto-Score Active)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!isVisionRunning}
                  onClick={onSimulateThrow}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600/20 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-600/30 disabled:opacity-35 transition-colors"
                >
                  <Crosshair className="w-3.5 h-3.5" /> Throw Dart
                </button>
                <button
                  type="button"
                  disabled={!isVisionRunning}
                  onClick={onSimulateTakeout}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25 disabled:opacity-35 transition-colors"
                >
                  Pull Darts
                </button>
              </div>
            </div>
          </div>

          {/* Local Autodarts Desktop Bridge */}
          <div className="p-5 bg-[#12171F] border border-[#222B36] rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-sky-400" />
                <h2 className="text-sm font-display font-semibold text-white">
                  Local Autodarts Bridge
                </h2>
              </div>
              <span
                className={`text-[11px] font-mono ${
                  bridgeStatus === 'connected'
                    ? 'text-emerald-400'
                    : bridgeStatus === 'error'
                      ? 'text-amber-400'
                      : 'text-slate-500'
                }`}
              >
                {bridgeStatus}
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Connect to an existing local <code className="text-slate-200">autodarts-desktop</code>{' '}
              Board Manager daemon on this PC, or run directly on browser USB cameras above.
            </p>

            <div className="space-y-2.5">
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span className="text-slate-200 font-medium">Enable Local Board Manager API</span>
                <input
                  type="checkbox"
                  checked={settings.localBridgeEnabled}
                  onChange={(e) => onUpdateSettings({ localBridgeEnabled: e.target.checked })}
                  className="accent-emerald-500"
                />
              </label>

              <input
                type="url"
                value={settings.localBridgeUrl}
                onChange={(e) => onUpdateSettings({ localBridgeUrl: e.target.value })}
                placeholder="http://localhost:3180"
                className="w-full px-3 py-2 text-xs font-mono bg-[#0B0E11] border border-[#242D38] focus:border-emerald-500 rounded-lg text-slate-100 outline-none"
              />
            </div>
          </div>

          <div className="p-4 bg-[#10141B] border border-[#1E2632] rounded-xl space-y-1.5 text-xs text-slate-400">
            <div className="flex items-center gap-1.5 text-slate-200 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Best Mounting Geometry
            </div>
            <p className="leading-relaxed">
              Mount 3 cameras offset from 12 o&apos;clock (15° / 135° / 255°) or 4 cameras Omni-style
              (45° / 135° / 225° / 315°) with a 360° shadow-free LED ring. Keep 5-Pt RMS Error under
              1.5 mm for 99%+ Treble/Double accuracy.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
