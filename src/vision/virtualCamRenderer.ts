import { BOARD_DIMENSIONS, SECTOR_ORDER } from '../game/boardGeometry';
import type { BoardPointMm } from '../types/darts';
import { projectBoardToImage, type CameraProjectionModel } from './homography';

export interface SimulatedDart {
  id: string;
  pointMm: BoardPointMm;
  flightColor: string;
}

/**
 * Renders a realistic perspective-angled bristle dartboard as seen from a ring-mounted USB camera
 * (supporting both 3-Cam Autodarts and 4-Cam Target Omni ring layouts, plus optional wide-angle k1),
 * with protruding steel-tip darts whose needle point is precisely anchored at `pointMm`.
 */
export function renderVirtualCameraFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  model: CameraProjectionModel,
  darts: SimulatedDart[],
  mountAngleDeg: number,
  simHandActive: boolean
): void {
  ctx.fillStyle = '#0d1015';
  ctx.fillRect(0, 0, width, height);

  const project = (xMm: number, yMm: number): { x: number; y: number } | null => {
    const n = projectBoardToImage(model, xMm, yMm);
    if (!n) return null;
    return { x: n.x * width, y: n.y * height };
  };

  const drawPolyCircle = (radiusMm: number, fill: string, stroke?: string, lineWidth = 1) => {
    ctx.beginPath();
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const p = project(Math.cos(a) * radiusMm, Math.sin(a) * radiusMm);
      if (!p) continue;
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  };

  drawPolyCircle(BOARD_DIMENSIONS.R_BOARD_OUTER, '#181c24', '#2a3140', 2);

  const drawSectorRing = (
    rInner: number,
    rOuter: number,
    aStartRad: number,
    aEndRad: number,
    color: string
  ) => {
    ctx.beginPath();
    const arcSteps = 6;
    for (let i = 0; i <= arcSteps; i++) {
      const a = aStartRad + (i / arcSteps) * (aEndRad - aStartRad);
      const p = project(Math.cos(a) * rOuter, Math.sin(a) * rOuter);
      if (!p) continue;
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = arcSteps; i >= 0; i--) {
      const a = aStartRad + (i / arcSteps) * (aEndRad - aStartRad);
      const p = project(Math.cos(a) * rInner, Math.sin(a) * rInner);
      if (!p) continue;
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };

  for (let i = 0; i < 20; i++) {
    const startClockDeg = i * 18 - 9;
    const endClockDeg = i * 18 + 9;
    const a0 = ((startClockDeg - 90) * Math.PI) / 180;
    const a1 = ((endClockDeg - 90) * Math.PI) / 180;
    const isEven = i % 2 === 0;

    const singleColor = isEven ? '#15171c' : '#e6dcc8';
    const ringColor = isEven ? '#cc2b31' : '#1b7a4c';

    drawSectorRing(BOARD_DIMENSIONS.R_SINGLE_BULL, BOARD_DIMENSIONS.R_TREBLE_INNER, a0, a1, singleColor);
    drawSectorRing(BOARD_DIMENSIONS.R_TREBLE_INNER, BOARD_DIMENSIONS.R_TREBLE_OUTER, a0, a1, ringColor);
    drawSectorRing(BOARD_DIMENSIONS.R_TREBLE_OUTER, BOARD_DIMENSIONS.R_DOUBLE_INNER, a0, a1, singleColor);
    drawSectorRing(BOARD_DIMENSIONS.R_DOUBLE_INNER, BOARD_DIMENSIONS.R_DOUBLE_OUTER, a0, a1, ringColor);
  }

  drawPolyCircle(BOARD_DIMENSIONS.R_SINGLE_BULL, '#1b7a4c', '#b6bcc8', 0.9);
  drawPolyCircle(BOARD_DIMENSIONS.R_DOUBLE_BULL, '#cc2b31', '#b6bcc8', 0.9);

  ctx.strokeStyle = 'rgba(210, 218, 228, 0.5)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 20; i++) {
    const rad = ((i * 18 + 9 - 90) * Math.PI) / 180;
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

  ctx.fillStyle = '#cbd5e1';
  ctx.font = `600 ${Math.max(8, Math.round(width * 0.025))}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 20; i++) {
    const rad = ((i * 18 - 90) * Math.PI) / 180;
    const p = project(
      Math.cos(rad) * BOARD_DIMENSIONS.R_NUMBER_RING,
      Math.sin(rad) * BOARD_DIMENSIONS.R_NUMBER_RING
    );
    if (p) {
      ctx.fillText(String(SECTOR_ORDER[i]), p.x, p.y);
    }
  }

  // Render landed darts protruding out of the board plane toward camera perspective:
  // Narrow steel needle precisely starts at `tip`, barrel thickens slightly, wide flight sits at tail.
  const shaftLengthPx = height * 0.14;
  const tiltX = Math.sin((mountAngleDeg * Math.PI) / 180) * (width * 0.025);

  for (const dart of darts) {
    const tip = project(dart.pointMm.x, dart.pointMm.y);
    if (!tip) continue;

    const tailX = tip.x + tiltX;
    const tailY = tip.y - shaftLengthPx;

    // Steel needle point (sharp, high-contrast metallic entry point)
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = Math.max(1.8, width * 0.005);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(tip.x + tiltX * 0.25, tip.y - shaftLengthPx * 0.25);
    ctx.stroke();

    // Tungsten barrel
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(2.6, width * 0.008);
    ctx.beginPath();
    ctx.moveTo(tip.x + tiltX * 0.22, tip.y - shaftLengthPx * 0.22);
    ctx.lineTo(tip.x + tiltX * 0.62, tip.y - shaftLengthPx * 0.62);
    ctx.stroke();

    // Stem
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = Math.max(2.0, width * 0.0055);
    ctx.beginPath();
    ctx.moveTo(tip.x + tiltX * 0.6, tip.y - shaftLengthPx * 0.6);
    ctx.lineTo(tailX, tailY);
    ctx.stroke();

    // Wide Flight
    const flightW = Math.max(8, width * 0.026);
    const flightH = Math.max(10, height * 0.044);
    ctx.fillStyle = dart.flightColor;
    ctx.beginPath();
    ctx.moveTo(tailX, tailY + flightH * 0.45);
    ctx.lineTo(tailX - flightW, tailY - flightH * 0.2);
    ctx.lineTo(tailX, tailY - flightH * 0.9);
    ctx.lineTo(tailX + flightW, tailY - flightH * 0.2);
    ctx.closePath();
    ctx.fill();
  }

  if (simHandActive) {
    ctx.fillStyle = 'rgba(226, 179, 146, 0.88)';
    ctx.beginPath();
    ctx.ellipse(width * 0.52, height * 0.52, width * 0.16, height * 0.12, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }
}
