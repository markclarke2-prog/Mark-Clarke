import {
  BOARD_DIMENSIONS,
  coordsToDartSegment,
  parseSegmentLabel,
  segmentToCoords,
} from '../game/boardGeometry';
import type {
  AccuracyBenchmarkReport,
  AccuracyBenchmarkSample,
  BoardPointMm,
  CameraSlotConfig,
  VisionSettings,
} from '../types/darts';
import {
  ANALYSIS_HEIGHT,
  ANALYSIS_WIDTH,
  buildRoiMask,
  detectDartTipInFrame,
  triangulateCameraDetections,
  type SingleCameraDetection,
} from './dartDetector';
import { buildBoardHomographies } from './homography';
import { renderVirtualCameraFrame } from './virtualCamRenderer';

interface BenchmarkTarget {
  label: string;
  point: BoardPointMm;
  isWireEdge?: boolean;
}

function buildRegulationTestSuite(): BenchmarkTarget[] {
  const segPt = (lbl: string) => segmentToCoords(parseSegmentLabel(lbl), 0);

  return [
    // Center bulls (tightest radii on the board: 6.35mm and 15.9mm)
    { label: 'BULL', point: { x: 0.0, y: 0.0 } },
    { label: 'BULL', point: { x: 2.5, y: -2.0 }, isWireEdge: true },
    { label: '25', point: { x: 10.5, y: -3.5 } },
    { label: '25', point: { x: -9.8, y: 5.2 } },

    // High-value Treble beds (8.0mm narrow band: 99mm to 107mm!)
    { label: 'T20', point: segPt('T20') },
    { label: 'T20', point: { x: 0, y: -100.8 }, isWireEdge: true }, // 1.8mm inside inner treble wire
    { label: 'T20', point: { x: 0, y: -105.2 }, isWireEdge: true }, // 1.8mm inside outer treble wire
    { label: 'T19', point: segPt('T19') },
    { label: 'T18', point: segPt('T18') },
    { label: 'T17', point: segPt('T17') },
    { label: 'T16', point: segPt('T16') },
    { label: 'T15', point: segPt('T15') },

    // Critical Checkout Double beds (8.0mm narrow band: 162mm to 170mm!)
    { label: 'D20', point: segPt('D20') },
    { label: 'D20', point: { x: 0, y: -168.0 }, isWireEdge: true }, // 2.0mm inside outer double wire
    { label: 'D16', point: segPt('D16') },
    { label: 'D10', point: segPt('D10') },
    { label: 'D8', point: segPt('D8') },
    { label: 'D4', point: segPt('D4') },
    { label: 'D1', point: segPt('D1') },

    // Inner & Outer Singles across all 4 board quadrants
    { label: 'S20', point: { x: 2.0, y: -62.0 } },
    { label: 'S1', point: segPt('S1') },
    { label: 'S5', point: segPt('S5') },
    { label: 'S6', point: { x: 132.0, y: 0.0 } },
    { label: 'S11', point: { x: -132.0, y: 0.0 } },

    // Out-of-bounds Miss just outside R = 170mm double wire
    {
      label: 'MISS',
      point: { x: 0, y: -(BOARD_DIMENSIONS.R_DOUBLE_OUTER + 5.5) },
      isWireEdge: true,
    },
  ];
}

/**
 * Runs a genuine end-to-end computer-vision position accuracy benchmark across 25 regulation
 * targets (including narrow 8mm Treble/Double rings and Bullseye) using the real canvas renderer,
 * shadow-resistant frame differencing, sub-pixel shaft-line tip extraction, radial undistortion,
 * 5-point homography projection, and multi-camera triangulation.
 */
export function runOpticalAccuracyBenchmark(
  cameras: CameraSlotConfig[],
  settings: VisionSettings
): AccuracyBenchmarkReport {
  const activeCams = cameras.filter((c) => c.enabled);
  const targets = buildRegulationTestSuite();

  const canvas = document.createElement('canvas');
  canvas.width = ANALYSIS_WIDTH;
  canvas.height = ANALYSIS_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  if (!ctx || activeCams.length === 0) {
    return {
      timestamp: Date.now(),
      activeCameras: 0,
      totalTests: targets.length,
      exactSegmentMatches: 0,
      segmentAccuracyPct: 0,
      meanErrorMm: 0,
      medianErrorMm: 0,
      maxErrorMm: 0,
      wireEdgeMatches: 0,
      wireEdgeTotal: targets.filter((t) => t.isWireEdge).length,
      samples: [],
    };
  }

  // Precompute models, ROI masks, and empty-board baselines per enabled camera
  const camSetups = activeCams
    .map((cam) => {
      const model = buildBoardHomographies(cam.calibration.points, cam.calibration.lensK1);
      if (!model) return null;
      const roi = buildRoiMask(model);
      renderVirtualCameraFrame(ctx, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, model, [], cam.mountAngleDeg, false);
      const emptyFrame = new Uint8ClampedArray(
        ctx.getImageData(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT).data
      );
      return { cam, model, roi, emptyFrame };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const samples: AccuracyBenchmarkSample[] = [];
  const errors: number[] = [];
  let exactMatches = 0;
  let wireEdgeMatches = 0;
  const wireEdgeTotal = targets.filter((t) => t.isWireEdge).length;

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    const detections: SingleCameraDetection[] = [];

    for (const setup of camSetups) {
      renderVirtualCameraFrame(
        ctx,
        ANALYSIS_WIDTH,
        ANALYSIS_HEIGHT,
        setup.model,
        [{ id: `bench-${i}`, pointMm: target.point, flightColor: '#10B981' }],
        setup.cam.mountAngleDeg,
        false
      );
      const currFrame = ctx.getImageData(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT).data;
      const res = detectDartTipInFrame(
        currFrame,
        setup.emptyFrame,
        setup.roi.mask,
        setup.model,
        setup.cam.slotId,
        setup.cam.mountAngleDeg,
        settings.motionThreshold,
        settings.minBlobPixels,
        settings.shadowSuppression
      );
      if (res.detection) {
        detections.push(res.detection);
      }
    }

    const fused = triangulateCameraDetections(detections);
    if (!fused) {
      samples.push({
        targetLabel: target.label,
        expectedMm: target.point,
        detectedMm: null,
        detectedLabel: 'NONE',
        errorMm: null,
        segmentMatched: false,
        agreeingCameras: 0,
        confidence: 0,
      });
      continue;
    }

    const detectedSeg = coordsToDartSegment(
      fused.point.x,
      fused.point.y,
      settings.boardRotationOffsetDeg
    );
    const errMm = Number(
      Math.hypot(fused.point.x - target.point.x, fused.point.y - target.point.y).toFixed(2)
    );
    const matched = detectedSeg.label === target.label;

    errors.push(errMm);
    if (matched) {
      exactMatches++;
      if (target.isWireEdge) wireEdgeMatches++;
    }

    samples.push({
      targetLabel: target.label,
      expectedMm: target.point,
      detectedMm: fused.point,
      detectedLabel: detectedSeg.label,
      errorMm: errMm,
      segmentMatched: matched,
      agreeingCameras: fused.votes.filter((v) => v.accepted).length,
      confidence: fused.confidence,
    });
  }

  errors.sort((a, b) => a - b);
  const meanErrorMm =
    errors.length > 0
      ? Number((errors.reduce((s, e) => s + e, 0) / errors.length).toFixed(2))
      : 0;
  const medianErrorMm =
    errors.length > 0 ? errors[Math.floor(errors.length / 2)] : 0;
  const maxErrorMm = errors.length > 0 ? errors[errors.length - 1] : 0;

  return {
    timestamp: Date.now(),
    activeCameras: camSetups.length,
    totalTests: targets.length,
    exactSegmentMatches: exactMatches,
    segmentAccuracyPct: Number(((exactMatches / targets.length) * 100).toFixed(1)),
    meanErrorMm,
    medianErrorMm,
    maxErrorMm,
    wireEdgeMatches,
    wireEdgeTotal,
    samples,
  };
}
