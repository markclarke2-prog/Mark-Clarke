import { BOARD_DIMENSIONS, CALIBRATION_ANCHORS } from '../game/boardGeometry';
import type { BoardPointMm, NormalizedPoint } from '../types/darts';

/**
 * 3x3 row-major projective homography matrix:
 * [ h0 h1 h2 ]
 * [ h3 h4 h5 ]
 * [ h6 h7 h8 ]
 */
export type Matrix3x3 = [
  number, number, number,
  number, number, number,
  number, number, number
];

/**
 * Radial Brown-Conrady lens undistortion for wide-angle USB dartboard cameras
 * (e.g. OV9732 100-deg modules used in Autodarts / Target Omni).
 * Image coordinates are normalized [0..1] around optical center (0.5, 0.5).
 * Negative k1 corrects barrel distortion; 0 = rectilinear pinhole lens.
 */
export function undistortPoint(pt: NormalizedPoint, k1: number): NormalizedPoint {
  if (Math.abs(k1) < 1e-5) return pt;
  const dx = pt.x - 0.5;
  const dy = pt.y - 0.5;
  const r2 = dx * dx + dy * dy;
  // Iterative Newton-Raphson inversion of r_dist = r_undist * (1 + k1 * r_undist^2)
  let scale = 1 / (1 + k1 * r2);
  for (let iter = 0; iter < 4; iter++) {
    const ux = dx * scale;
    const uy = dy * scale;
    const ur2 = ux * ux + uy * uy;
    const f = 1 + k1 * ur2;
    scale = 1 / Math.max(0.25, f);
  }
  return {
    x: 0.5 + dx * scale,
    y: 0.5 + dy * scale,
  };
}

/**
 * Forward radial distortion (undistorted normalized -> distorted raw camera pixel).
 */
export function distortPoint(pt: NormalizedPoint, k1: number): NormalizedPoint {
  if (Math.abs(k1) < 1e-5) return pt;
  const dx = pt.x - 0.5;
  const dy = pt.y - 0.5;
  const r2 = dx * dx + dy * dy;
  const factor = 1 + k1 * r2;
  return {
    x: 0.5 + dx * factor,
    y: 0.5 + dy * factor,
  };
}

/**
 * Solve an 8x8 linear system M * x = b using Gaussian elimination with partial pivoting.
 */
function solveLinearSystem8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) return null;

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-15) continue;
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Solve overdetermined (N >= 4) 2D projective Homography using Normal Equations
 * (A^T A) h = A^T b with coordinate normalization for numerical stability.
 *
 * With 5 calibration points (4 outer double wires + bullseye center), this provides
 * 10 equations for 8 unknowns -> true least-squares fit & genuine geometric residual error!
 */
export function solveHomography(
  src: readonly { x: number; y: number }[],
  dst: readonly { x: number; y: number }[]
): Matrix3x3 | null {
  const n = src.length;
  if (n < 4 || dst.length !== n) return null;

  // Build 2N x 8 design matrix A and 2N vector b
  // Give the Bullseye center (index 4 if present) slightly higher weight (1.35) since it anchors inner rings
  const rowsA: number[][] = [];
  const rowsB: number[] = [];

  for (let i = 0; i < n; i++) {
    const sx = src[i].x;
    const sy = src[i].y;
    const dx = dst[i].x;
    const dy = dst[i].y;
    const w = i === 4 ? 1.35 : 1.0;

    rowsA.push([
      sx * w,
      sy * w,
      1 * w,
      0,
      0,
      0,
      -dx * sx * w,
      -dx * sy * w,
    ]);
    rowsB.push(dx * w);

    rowsA.push([
      0,
      0,
      0,
      sx * w,
      sy * w,
      1 * w,
      -dy * sx * w,
      -dy * sy * w,
    ]);
    rowsB.push(dy * w);
  }

  // Compute normal equations: ATA (8x8) and ATb (8)
  const ATA: number[][] = Array.from({ length: 8 }, () => new Array(8).fill(0));
  const ATb: number[] = new Array(8).fill(0);

  for (let r = 0; r < rowsA.length; r++) {
    const row = rowsA[r];
    const br = rowsB[r];
    for (let i = 0; i < 8; i++) {
      ATb[i] += row[i] * br;
      for (let j = i; j < 8; j++) {
        ATA[i][j] += row[i] * row[j];
      }
    }
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < i; j++) {
      ATA[i][j] = ATA[j][i];
    }
  }

  const h = solveLinearSystem8(ATA, ATb);
  if (!h) return null;

  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Compute exact analytic inverse of a 3x3 homography matrix.
 */
export function invertHomography(H: Matrix3x3): Matrix3x3 | null {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const Hc = -(a * f - c * d);
  const I = a * e - b * d;

  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;

  const invDet = 1 / det;
  return [
    A * invDet, D * invDet, G * invDet,
    B * invDet, E * invDet, Hc * invDet,
    C * invDet, F * invDet, I * invDet,
  ];
}

export function applyHomography(
  H: Matrix3x3,
  x: number,
  y: number
): { x: number; y: number } | null {
  const w = H[6] * x + H[7] * y + H[8];
  if (Math.abs(w) < 1e-9) return null;
  return {
    x: (H[0] * x + H[1] * y + H[2]) / w,
    y: (H[3] * x + H[4] * y + H[5]) / w,
  };
}

export interface CameraProjectionModel {
  imgToBoard: Matrix3x3;
  boardToImg: Matrix3x3;
  lensK1: number;
  reprojectionErrorMm: number;
}

/**
 * Project raw normalized camera image pixel -> physical dartboard millimeters (xMm, yMm),
 * applying wide-angle radial undistortion before homography.
 */
export function projectImageToBoard(
  model: CameraProjectionModel,
  normX: number,
  normY: number
): BoardPointMm | null {
  const u = undistortPoint({ x: normX, y: normY }, model.lensK1);
  return applyHomography(model.imgToBoard, u.x, u.y);
}

/**
 * Project physical dartboard millimeters (xMm, yMm) -> raw normalized camera image pixel,
 * applying homography followed by radial lens distortion.
 */
export function projectBoardToImage(
  model: CameraProjectionModel,
  xMm: number,
  yMm: number
): NormalizedPoint | null {
  const u = applyHomography(model.boardToImg, xMm, yMm);
  if (!u) return null;
  return distortPoint(u, model.lensK1);
}

/**
 * Build overdetermined 5-point (4 outer double wires + bullseye) projection model with lens k1.
 */
export function buildBoardHomographies(
  imagePoints: readonly NormalizedPoint[],
  lensK1 = 0
): CameraProjectionModel | null {
  const count = Math.min(imagePoints.length, CALIBRATION_ANCHORS.length);
  if (count < 4) return null;

  const undistortedSrc = imagePoints.slice(0, count).map((p) => undistortPoint(p, lensK1));
  const boardAnchors = CALIBRATION_ANCHORS.slice(0, count).map((a) => ({ x: a.xMm, y: a.yMm }));

  // Normalize board coordinates by 1/170 during solve for crisp matrix conditioning, then rescale
  const scale = 1 / BOARD_DIMENSIONS.R_DOUBLE_OUTER;
  const scaledDst = boardAnchors.map((a) => ({ x: a.x * scale, y: a.y * scale }));

  const Hnorm = solveHomography(undistortedSrc, scaledDst);
  if (!Hnorm) return null;

  // Unscale rows 0 and 1 back to millimeters
  const invScale = BOARD_DIMENSIONS.R_DOUBLE_OUTER;
  const imgToBoard: Matrix3x3 = [
    Hnorm[0] * invScale, Hnorm[1] * invScale, Hnorm[2] * invScale,
    Hnorm[3] * invScale, Hnorm[4] * invScale, Hnorm[5] * invScale,
    Hnorm[6],            Hnorm[7],            Hnorm[8],
  ];

  const boardToImg = invertHomography(imgToBoard);
  if (!boardToImg) return null;

  // True geometric RMS reprojection error across all calibration anchors (mm)
  let sqErrSum = 0;
  for (let i = 0; i < count; i++) {
    const p = applyHomography(imgToBoard, undistortedSrc[i].x, undistortedSrc[i].y);
    if (!p) return null;
    const dx = p.x - boardAnchors[i].x;
    const dy = p.y - boardAnchors[i].y;
    sqErrSum += dx * dx + dy * dy;
  }

  return {
    imgToBoard,
    boardToImg,
    lensK1,
    reprojectionErrorMm: Number(Math.sqrt(sqErrSum / count).toFixed(2)),
  };
}

/**
 * Draw perspective-warped + lens-distorted dartboard spider wire overlay onto a camera canvas.
 */
export function drawCalibratedWireOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  model: CameraProjectionModel,
  rotationOffsetDeg = 0,
  detectedTip?: BoardPointMm | null
): void {
  const rotRad = (rotationOffsetDeg * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  const project = (xMm: number, yMm: number): { x: number; y: number } | null => {
    const rx = xMm * cosR - yMm * sinR;
    const ry = xMm * sinR + yMm * cosR;
    const n = projectBoardToImage(model, rx, ry);
    if (!n) return null;
    return { x: n.x * width, y: n.y * height };
  };

  ctx.save();

  const rings = [
    { r: BOARD_DIMENSIONS.R_DOUBLE_OUTER, color: 'rgba(16, 185, 129, 0.9)', width: 1.8 },
    { r: BOARD_DIMENSIONS.R_DOUBLE_INNER, color: 'rgba(16, 185, 129, 0.55)', width: 1.2 },
    { r: BOARD_DIMENSIONS.R_TREBLE_OUTER, color: 'rgba(56, 189, 248, 0.85)', width: 1.4 },
    { r: BOARD_DIMENSIONS.R_TREBLE_INNER, color: 'rgba(56, 189, 248, 0.55)', width: 1.1 },
    { r: BOARD_DIMENSIONS.R_SINGLE_BULL, color: 'rgba(245, 158, 11, 0.8)', width: 1.2 },
    { r: BOARD_DIMENSIONS.R_DOUBLE_BULL, color: 'rgba(244, 63, 94, 0.9)', width: 1.4 },
  ];

  const segments = 72;
  for (const ring of rings) {
    ctx.beginPath();
    let started = false;
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const pt = project(Math.cos(a) * ring.r, Math.sin(a) * ring.r);
      if (!pt) continue;
      if (!started) {
        ctx.moveTo(pt.x, pt.y);
        started = true;
      } else {
        ctx.lineTo(pt.x, pt.y);
      }
    }
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.width;
    ctx.stroke();
  }

  // 20 radial sector boundary wires
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 20; i++) {
    const clockDeg = 9 + i * 18;
    const rad = ((clockDeg - 90) * Math.PI) / 180;
    const pIn = project(
      Math.cos(rad) * BOARD_DIMENSIONS.R_SINGLE_BULL,
      Math.sin(rad) * BOARD_DIMENSIONS.R_SINGLE_BULL
    );
    const pOut = project(
      Math.cos(rad) * BOARD_DIMENSIONS.R_DOUBLE_OUTER,
      Math.sin(rad) * BOARD_DIMENSIONS.R_DOUBLE_OUTER
    );
    if (pIn && pOut) {
      ctx.beginPath();
      ctx.moveTo(pIn.x, pIn.y);
      ctx.lineTo(pOut.x, pOut.y);
      ctx.stroke();
    }
  }

  // Highlight detected dart tip crosshair if present
  if (detectedTip) {
    const p = project(detectedTip.x, detectedTip.y);
    if (p) {
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(p.x - 11, p.y);
      ctx.lineTo(p.x + 11, p.y);
      ctx.moveTo(p.x, p.y - 11);
      ctx.lineTo(p.x, p.y + 11);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Default mathematically exact 5-point perspective projection for an angled ring camera
 * mounted at `mountAngleDeg` around the dartboard lighting ring.
 * Note: Because all 5 points come from an exact pinhole perspective projection,
 * their initial homography reprojection error is ~0.00 mm!
 */
export function defaultCalibrationPoints(mountAngleDeg: number): [
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint
] {
  const rad = (mountAngleDeg * Math.PI) / 180;
  const rx = 0.33;
  const ry = 0.27;
  const tilt = 0.22;

  const projectAnchor = (xMm: number, yMm: number): NormalizedPoint => {
    const ax = xMm / BOARD_DIMENSIONS.R_DOUBLE_OUTER;
    const ay = yMm / BOARD_DIMENSIONS.R_DOUBLE_OUTER;
    const rxp = ax * Math.cos(rad) - ay * Math.sin(rad);
    const ryp = ax * Math.sin(rad) + ay * Math.cos(rad);
    const denom = 1 - ryp * tilt;
    return {
      x: Number((0.5 + (rxp * rx) / denom).toFixed(4)),
      y: Number((0.52 + (ryp * ry) / denom).toFixed(4)),
    };
  };

  return CALIBRATION_ANCHORS.map((a) => projectAnchor(a.xMm, a.yMm)) as [
    NormalizedPoint,
    NormalizedPoint,
    NormalizedPoint,
    NormalizedPoint,
    NormalizedPoint
  ];
}
