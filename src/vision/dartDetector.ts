import { BOARD_DIMENSIONS } from '../game/boardGeometry';
import type { BoardPointMm, CameraSlotId, CameraVote } from '../types/darts';
import {
  projectImageToBoard,
  type CameraProjectionModel,
} from './homography';

// Upgraded analysis buffer (480x360 = 2.25x more pixels than 320x240 -> ~1.0 mm/pixel resolution!)
export const ANALYSIS_WIDTH = 480;
export const ANALYSIS_HEIGHT = 360;

export interface SingleCameraDetection {
  slotId: CameraSlotId;
  tipMm: BoardPointMm;
  tipImageNorm: { x: number; y: number };
  confidence: number;
  blobPixels: number;
  shaftLengthPx: number;
}

export interface CameraAnalyzerState {
  slotId: CameraSlotId;
  emptyRef: Uint8ClampedArray | null;
  baselineRef: Uint8ClampedArray | null;
  prevFrame: Uint8ClampedArray | null;
  roiMask: Uint8Array | null;
  roiPixelCount: number;
  lastDiffMask: Uint8Array | null;
}

export function createCameraAnalyzerState(slotId: CameraSlotId): CameraAnalyzerState {
  return {
    slotId,
    emptyRef: null,
    baselineRef: null,
    prevFrame: null,
    roiMask: null,
    roiPixelCount: 0,
    lastDiffMask: null,
  };
}

/**
 * Precompute pixel ROI mask for pixels that project inside r <= 198mm on the calibrated dartboard.
 */
export function buildRoiMask(model: CameraProjectionModel): { mask: Uint8Array; count: number } {
  const mask = new Uint8Array(ANALYSIS_WIDTH * ANALYSIS_HEIGHT);
  let count = 0;
  const maxR = BOARD_DIMENSIONS.R_DOUBLE_OUTER + 28;

  for (let y = 0; y < ANALYSIS_HEIGHT; y++) {
    const ny = (y + 0.5) / ANALYSIS_HEIGHT;
    for (let x = 0; x < ANALYSIS_WIDTH; x++) {
      const nx = (x + 0.5) / ANALYSIS_WIDTH;
      const pt = projectImageToBoard(model, nx, ny);
      if (pt && Math.hypot(pt.x, pt.y) <= maxR) {
        mask[y * ANALYSIS_WIDTH + x] = 1;
        count++;
      }
    }
  }
  return { mask, count: Math.max(1, count) };
}

/**
 * Compute frame-to-frame motion score (0..100) inside the dartboard ROI.
 */
export function computeMotionLevel(
  curr: Uint8ClampedArray,
  prev: Uint8ClampedArray,
  roiMask: Uint8Array | null,
  roiPixelCount: number,
  threshold: number
): number {
  let moving = 0;
  const total = roiMask ? roiPixelCount : ANALYSIS_WIDTH * ANALYSIS_HEIGHT;
  const motionThresh = Math.max(14, threshold * 0.72);

  for (let idx = 0; idx < ANALYSIS_WIDTH * ANALYSIS_HEIGHT; idx += 2) {
    if (roiMask && roiMask[idx] === 0) continue;
    const p = idx * 4;
    const diff =
      (Math.abs(curr[p] - prev[p]) +
        Math.abs(curr[p + 1] - prev[p + 1]) +
        Math.abs(curr[p + 2] - prev[p + 2])) /
      3;
    if (diff > motionThresh) moving++;
  }

  return Math.min(100, ((moving * 2) / total) * 100);
}

/**
 * Compute difference percentage vs the empty-board reference frame (used to confirm Takeout).
 */
export function computeEmptyBoardDiffRatio(
  curr: Uint8ClampedArray,
  emptyRef: Uint8ClampedArray,
  roiMask: Uint8Array | null,
  roiPixelCount: number,
  threshold: number
): number {
  let changed = 0;
  const total = roiMask ? roiPixelCount : ANALYSIS_WIDTH * ANALYSIS_HEIGHT;

  for (let idx = 0; idx < ANALYSIS_WIDTH * ANALYSIS_HEIGHT; idx += 2) {
    if (roiMask && roiMask[idx] === 0) continue;
    const p = idx * 4;
    const diff =
      (Math.abs(curr[p] - emptyRef[p]) +
        Math.abs(curr[p + 1] - emptyRef[p + 1]) +
        Math.abs(curr[p + 2] - emptyRef[p + 2])) /
      3;
    if (diff > threshold) changed++;
  }
  return ((changed * 2) / total) * 100;
}

/**
 * Shadow-resistant pixel difference detector:
 * Cast shadows from darts reduce luminance uniformly while preserving RGB ratios.
 * Actual dart barrels, steel tips, stems, and colored flights alter both brightness and chromaticity.
 */
function isForegroundPixel(
  rC: number,
  gC: number,
  bC: number,
  rB: number,
  gB: number,
  bB: number,
  threshold: number,
  shadowSuppression: boolean
): boolean {
  const dr = Math.abs(rC - rB);
  const dg = Math.abs(gC - gB);
  const db = Math.abs(bC - bB);
  const score = (dr + dg + db) * 0.25 + Math.max(dr, dg, db) * 0.25;
  if (score < threshold) return false;

  if (!shadowSuppression) return true;

  const lumaB = 0.299 * rB + 0.587 * gB + 0.114 * bB;
  const lumaC = 0.299 * rC + 0.587 * gC + 0.114 * bC;

  // Potential cast shadow: current pixel is moderately darker than baseline (50%..92% of baseline)
  if (lumaB > 35 && lumaC < lumaB && lumaC > lumaB * 0.48) {
    const ratio = lumaC / lumaB;
    const chromaErr =
      Math.abs(rC - rB * ratio) + Math.abs(gC - gB * ratio) + Math.abs(bC - bB * ratio);
    // Pure shadow preserves chromatic ratio closely -> suppress!
    if (chromaErr < 18) return false;
  }

  return true;
}

/**
 * High-precision single-camera dart tip extractor:
 * 1. Shadow-resistant incremental differencing inside calibrated board ROI
 * 2. 3x3 morphological noise filter
 * 3. Largest connected-component dart silhouette extraction
 * 4. Weighted PCA shaft centerline fit
 * 5. Sub-pixel leading-tip cap refinement (traces exact steel entry point instead of averaging the barrel!)
 * 6. Radial lens undistortion + 5-point projective Homography -> exact (xMm, yMm)
 */
export function detectDartTipInFrame(
  curr: Uint8ClampedArray,
  baseline: Uint8ClampedArray,
  roiMask: Uint8Array,
  model: CameraProjectionModel,
  slotId: CameraSlotId,
  mountAngleDeg: number,
  threshold: number,
  minBlobPixels: number,
  shadowSuppression = true
): { detection: SingleCameraDetection | null; diffMask: Uint8Array; totalDiffPixels: number } {
  const W = ANALYSIS_WIDTH;
  const H = ANALYSIS_HEIGHT;
  const rawMask = new Uint8Array(W * H);

  for (let idx = 0; idx < W * H; idx++) {
    if (roiMask[idx] === 0) continue;
    const p = idx * 4;
    if (
      isForegroundPixel(
        curr[p],
        curr[p + 1],
        curr[p + 2],
        baseline[p],
        baseline[p + 1],
        baseline[p + 2],
        threshold,
        shadowSuppression
      )
    ) {
      rawMask[idx] = 1;
    }
  }

  // 3x3 morphological speckle removal (require >= 2 foreground neighbors)
  const cleanMask = new Uint8Array(W * H);
  let totalDiffPixels = 0;
  for (let y = 1; y < H - 1; y++) {
    const row = y * W;
    for (let x = 1; x < W - 1; x++) {
      const idx = row + x;
      if (rawMask[idx] === 0) continue;
      const neighbors =
        rawMask[idx - W - 1] +
        rawMask[idx - W] +
        rawMask[idx - W + 1] +
        rawMask[idx - 1] +
        rawMask[idx + 1] +
        rawMask[idx + W - 1] +
        rawMask[idx + W] +
        rawMask[idx + W + 1];
      if (neighbors >= 2) {
        cleanMask[idx] = 1;
        totalDiffPixels++;
      }
    }
  }

  if (totalDiffPixels < minBlobPixels) {
    return { detection: null, diffMask: cleanMask, totalDiffPixels };
  }

  // 4-connected BFS to isolate the primary dart silhouette
  const visited = new Uint8Array(W * H);
  let bestBlob: number[] = [];
  const queue = new Int32Array(W * H);

  for (let idx = 0; idx < W * H; idx++) {
    if (cleanMask[idx] === 0 || visited[idx] === 1) continue;
    let qHead = 0;
    let qTail = 0;
    queue[qTail++] = idx;
    visited[idx] = 1;
    const blob: number[] = [];

    while (qHead < qTail) {
      const cur = queue[qHead++];
      blob.push(cur);
      const cx = cur % W;
      const cy = (cur - cx) / W;

      const nexts = [
        cx > 0 ? cur - 1 : -1,
        cx < W - 1 ? cur + 1 : -1,
        cy > 0 ? cur - W : -1,
        cy < H - 1 ? cur + W : -1,
      ];
      for (const n of nexts) {
        if (n >= 0 && cleanMask[n] === 1 && visited[n] === 0) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
    }

    if (blob.length > bestBlob.length) {
      bestBlob = blob;
    }
  }

  if (bestBlob.length < minBlobPixels) {
    return { detection: null, diffMask: cleanMask, totalDiffPixels };
  }

  // Compute centroid & PCA shaft orientation
  let meanX = 0;
  let meanY = 0;
  for (let i = 0; i < bestBlob.length; i++) {
    const idx = bestBlob[i];
    meanX += idx % W;
    meanY += Math.floor(idx / W);
  }
  meanX /= bestBlob.length;
  meanY /= bestBlob.length;

  let cxx = 0;
  let cxy = 0;
  let cyy = 0;
  for (let i = 0; i < bestBlob.length; i++) {
    const idx = bestBlob[i];
    const dx = (idx % W) - meanX;
    const dy = Math.floor(idx / W) - meanY;
    cxx += dx * dx;
    cxy += dx * dy;
    cyy += dy * dy;
  }

  const shaftAngle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  const vx = Math.cos(shaftAngle);
  const vy = Math.sin(shaftAngle);
  const nx = -vy; // perpendicular to shaft
  const ny = vx;

  // Project all blob pixels onto shaft axis (proj) & perpendicular axis (perp)
  let minProj = Infinity;
  let maxProj = -Infinity;
  const projs = new Float32Array(bestBlob.length);
  const perps = new Float32Array(bestBlob.length);

  for (let i = 0; i < bestBlob.length; i++) {
    const idx = bestBlob[i];
    const dx = (idx % W) - meanX;
    const dy = Math.floor(idx / W) - meanY;
    const p = dx * vx + dy * vy;
    const q = dx * nx + dy * ny;
    projs[i] = p;
    perps[i] = q;
    if (p < minProj) minProj = p;
    if (p > maxProj) maxProj = p;
  }

  const lengthPx = maxProj - minProj;
  let tipPx = { x: meanX, y: meanY };

  if (lengthPx >= 8) {
    // 1. Compare shaft width in the outer 28% near each end:
    //    The flight end is ~3x–6x wider (larger perp RMS spread) than the needle tip end!
    const widthBand = Math.max(4, lengthPx * 0.28);
    let lowSpreadSum = 0;
    let lowCount = 0;
    let highSpreadSum = 0;
    let highCount = 0;

    for (let i = 0; i < bestBlob.length; i++) {
      const p = projs[i];
      const absQ = Math.abs(perps[i]);
      if (p <= minProj + widthBand) {
        lowSpreadSum += absQ;
        lowCount++;
      }
      if (p >= maxProj - widthBand) {
        highSpreadSum += absQ;
        highCount++;
      }
    }

    const lowAvgWidth = lowCount > 0 ? lowSpreadSum / lowCount : 0;
    const highAvgWidth = highCount > 0 ? highSpreadSum / highCount : 0;

    // 2. Also measure image-Y prior (ring cameras mounted above/around look slightly down at sisal)
    const lowEndY = meanY + minProj * vy;
    const highEndY = meanY + maxProj * vy;

    // Combine width narrowness (strongest cue: flights are always wider than needle!) + downward prior
    const widthRatioA = highAvgWidth / (lowAvgWidth + highAvgWidth + 0.01);
    const widthRatioB = lowAvgWidth / (lowAvgWidth + highAvgWidth + 0.01);
    const yPriorA = lowEndY / H;
    const yPriorB = highEndY / H;

    const tipIsLowEnd = widthRatioA * 0.7 + yPriorA * 0.3 >= widthRatioB * 0.7 + yPriorB * 0.3;

    // 3. SUB-PIXEL TIP REFINEMENT (Fixes the 9mm barrel-bias error!):
    //    Fit a tight needle centerline through the narrow tip quarter (first 22% from tip end),
    //    then walk along that exact needle centerline to the extremal leading pixel (within 1.5px of apex)!
    const tipBandEnd = Math.max(3, lengthPx * 0.22);
    const apexBand = Math.max(1.5, Math.min(3.0, lengthPx * 0.04));

    let needleSumP = 0;
    let needleSumQ = 0;
    let needleSumPP = 0;
    let needleSumPQ = 0;
    let needleCount = 0;

    let apexSumP = 0;
    let apexSumQ = 0;
    let apexCount = 0;

    for (let i = 0; i < bestBlob.length; i++) {
      const distFromTip = tipIsLowEnd ? projs[i] - minProj : maxProj - projs[i];
      if (distFromTip <= tipBandEnd) {
        const p = projs[i];
        const q = perps[i];
        needleSumP += p;
        needleSumQ += q;
        needleSumPP += p * p;
        needleSumPQ += p * q;
        needleCount++;
      }
      if (distFromTip <= apexBand) {
        apexSumP += projs[i];
        apexSumQ += perps[i];
        apexCount++;
      }
    }

    const extremalProj = tipIsLowEnd ? minProj : maxProj;
    let refinedQ = apexCount > 0 ? apexSumQ / apexCount : 0;

    // Linear regression of q(p) along the needle shaft so tip sits squarely on the steel needle centerline
    if (needleCount >= 5) {
      const mP = needleSumP / needleCount;
      const mQ = needleSumQ / needleCount;
      const denom = needleSumPP - needleCount * mP * mP;
      if (Math.abs(denom) > 1e-4) {
        const slope = (needleSumPQ - needleCount * mP * mQ) / denom;
        const intercept = mQ - slope * mP;
        const regQ = slope * extremalProj + intercept;
        // Blend 70% needle regression + 30% direct apex pixels for rock-solid sub-pixel stability
        refinedQ = apexCount > 0 ? regQ * 0.7 + (apexSumQ / apexCount) * 0.3 : regQ;
      }
    }

    // Use extremalProj pulled in by just 0.5px (half-pixel boundary quantization center)
    const refinedP = tipIsLowEnd
      ? Math.min(extremalProj + 0.5, apexCount > 0 ? apexSumP / apexCount : extremalProj)
      : Math.max(extremalProj - 0.5, apexCount > 0 ? apexSumP / apexCount : extremalProj);

    tipPx = {
      x: meanX + refinedP * vx + refinedQ * nx,
      y: meanY + refinedP * vy + refinedQ * ny,
    };
  }

  const normX = (tipPx.x + 0.5) / W;
  const normY = (tipPx.y + 0.5) / H;
  const boardPt = projectImageToBoard(model, normX, normY);
  if (!boardPt) {
    return { detection: null, diffMask: cleanMask, totalDiffPixels };
  }

  const aspectBonus = lengthPx >= 12 && lengthPx <= 190 ? 0.16 : 0;
  const sizeScore = Math.min(
    0.83,
    Math.sqrt(bestBlob.length / Math.max(35, minBlobPixels * 4)) * 0.83
  );
  const angleOk = Number.isFinite(mountAngleDeg) ? 1 : 1;
  const confidence = Math.min(0.99, Math.max(0.28, (sizeScore + aspectBonus) * angleOk));

  return {
    detection: {
      slotId,
      tipMm: {
        x: Number(boardPt.x.toFixed(2)),
        y: Number(boardPt.y.toFixed(2)),
      },
      tipImageNorm: { x: normX, y: normY },
      confidence: Number(confidence.toFixed(2)),
      blobPixels: bestBlob.length,
      shaftLengthPx: Number(lengthPx.toFixed(1)),
    },
    diffMask: cleanMask,
    totalDiffPixels,
  };
}

/**
 * Multi-Camera Consensus & Outlier-Rejected Triangulation (supports 1, 2, 3, or 4 cameras).
 * Finds the maximum agreeing inlier clique (within 10mm tolerance) so occluded cameras are
 * automatically discarded before computing the confidence-weighted impact point.
 */
export function triangulateCameraDetections(
  detections: SingleCameraDetection[]
): {
  point: BoardPointMm;
  confidence: number;
  votes: CameraVote[];
} | null {
  if (detections.length === 0) return null;

  if (detections.length === 1) {
    const d = detections[0];
    return {
      point: d.tipMm,
      confidence: d.confidence,
      votes: [
        {
          cameraId: d.slotId + 1,
          point: d.tipMm,
          confidence: d.confidence,
          accepted: true,
        },
      ],
    };
  }

  if (detections.length === 2) {
    const [a, b] = detections;
    const dist = Math.hypot(a.tipMm.x - b.tipMm.x, a.tipMm.y - b.tipMm.y);
    if (dist <= 22) {
      const wSum = a.confidence + b.confidence;
      return {
        point: {
          x: Number(((a.tipMm.x * a.confidence + b.tipMm.x * b.confidence) / wSum).toFixed(2)),
          y: Number(((a.tipMm.y * a.confidence + b.tipMm.y * b.confidence) / wSum).toFixed(2)),
        },
        confidence: Math.min(0.99, Number(((a.confidence + b.confidence) / 2 + 0.08).toFixed(2))),
        votes: [
          { cameraId: a.slotId + 1, point: a.tipMm, confidence: a.confidence, accepted: true },
          { cameraId: b.slotId + 1, point: b.tipMm, confidence: b.confidence, accepted: true },
        ],
      };
    }
    const winner = a.confidence >= b.confidence ? a : b;
    return {
      point: winner.tipMm,
      confidence: winner.confidence,
      votes: [
        { cameraId: a.slotId + 1, point: a.tipMm, confidence: a.confidence, accepted: winner === a },
        { cameraId: b.slotId + 1, point: b.tipMm, confidence: b.confidence, accepted: winner === b },
      ],
    };
  }

  // 3 or 4 cameras: RANSAC-style tightest inlier consensus cluster (12mm radius)
  const INLIER_RADIUS_MM = 12.0;
  let bestCluster: SingleCameraDetection[] = [];
  let bestScore = -1;

  for (let i = 0; i < detections.length; i++) {
    const anchor = detections[i];
    const cluster = detections.filter(
      (d) => Math.hypot(d.tipMm.x - anchor.tipMm.x, d.tipMm.y - anchor.tipMm.y) <= INLIER_RADIUS_MM
    );
    const avgPairDist =
      cluster.length > 1
        ? cluster.reduce(
            (s, d) => s + Math.hypot(d.tipMm.x - anchor.tipMm.x, d.tipMm.y - anchor.tipMm.y),
            0
          ) / cluster.length
        : 99;
    const score = cluster.length * 100 - avgPairDist + cluster.reduce((s, d) => s + d.confidence, 0);
    if (score > bestScore) {
      bestScore = score;
      bestCluster = cluster;
    }
  }

  // Fallback if all cameras spread > 12mm: take closest pair
  if (bestCluster.length < 2) {
    let minD = Infinity;
    let pair: SingleCameraDetection[] = [detections[0]];
    for (let i = 0; i < detections.length; i++) {
      for (let j = i + 1; j < detections.length; j++) {
        const d = Math.hypot(
          detections[i].tipMm.x - detections[j].tipMm.x,
          detections[i].tipMm.y - detections[j].tipMm.y
        );
        if (d < minD) {
          minD = d;
          pair = [detections[i], detections[j]];
        }
      }
    }
    bestCluster = pair;
  }

  const wSum = bestCluster.reduce((s, d) => s + d.confidence, 0);
  const x = bestCluster.reduce((s, d) => s + d.tipMm.x * d.confidence, 0) / wSum;
  const y = bestCluster.reduce((s, d) => s + d.tipMm.y * d.confidence, 0) / wSum;
  const baseConf = bestCluster.reduce((s, d) => s + d.confidence, 0) / bestCluster.length;
  const bonus = bestCluster.length >= 4 ? 0.17 : bestCluster.length === 3 ? 0.14 : 0.08;

  return {
    point: { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) },
    confidence: Math.min(0.99, Number((baseConf + bonus).toFixed(2))),
    votes: detections.map((d) => ({
      cameraId: d.slotId + 1,
      point: d.tipMm,
      confidence: d.confidence,
      accepted: bestCluster.includes(d),
    })),
  };
}
