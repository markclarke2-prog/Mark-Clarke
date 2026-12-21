import type { BoardPointMm, DartSegment, Multiplier, RingType } from '../types/darts';

/**
 * Official WDF / PDC / BDO regulation steel-tip dartboard dimensions in millimeters.
 * Origin (0, 0) is center of bullseye. +X is right, +Y is down (matching screen/canvas axes).
 */
export const BOARD_DIMENSIONS = {
  R_DOUBLE_BULL: 6.35, // Inner bull (50) — 12.7mm diameter
  R_SINGLE_BULL: 15.9, // Outer bull (25) — 31.8mm diameter
  R_TREBLE_INNER: 99.0, // Inner edge of treble ring
  R_TREBLE_OUTER: 107.0, // Outer edge of treble ring (8.0mm band)
  R_DOUBLE_INNER: 162.0, // Inner edge of double ring
  R_DOUBLE_OUTER: 170.0, // Outer edge of double ring (8.0mm band, 340mm diameter)
  R_NUMBER_RING: 196.0, // Radius where sector numbers sit
  R_BOARD_OUTER: 225.0, // Outer physical edge of bristle board (450mm diameter)
} as const;

/**
 * Standard dartboard sector sequence clockwise starting from 12 o'clock (20).
 */
export const SECTOR_ORDER: readonly number[] = [
  20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5,
];

/**
 * The 5 precision calibration anchor points (Autodarts + Scolia hybrid):
 * 0: 20 | 1  Outer Double (R=170mm, +9° clockwise from 12 o'clock)
 * 1:  6 | 10 Outer Double (R=170mm, +99° clockwise from 12 o'clock)
 * 2:  3 | 19 Outer Double (R=170mm, +189° clockwise from 12 o'clock)
 * 3: 11 | 14 Outer Double (R=170mm, +279° clockwise from 12 o'clock)
 * 4: Bullseye Center      (R=0mm, exact center for true overdetermined residual + k1 validation)
 */
export interface CalibrationAnchorDef {
  index: 0 | 1 | 2 | 3 | 4;
  label: string;
  shortLabel: string;
  color: string;
  xMm: number;
  yMm: number;
  clockDeg: number;
}

function clockDegToMm(clockDeg: number, radiusMm: number): BoardPointMm {
  const rad = ((clockDeg - 90) * Math.PI) / 180;
  return {
    x: Math.cos(rad) * radiusMm,
    y: Math.sin(rad) * radiusMm,
  };
}

export const CALIBRATION_ANCHORS: readonly CalibrationAnchorDef[] = [
  {
    index: 0,
    label: 'Outer Double 20 / 1',
    shortLabel: '20/1',
    color: '#10B981',
    clockDeg: 9,
    ...(() => {
      const p = clockDegToMm(9, BOARD_DIMENSIONS.R_DOUBLE_OUTER);
      return { xMm: p.x, yMm: p.y };
    })(),
  },
  {
    index: 1,
    label: 'Outer Double 6 / 10',
    shortLabel: '6/10',
    color: '#38BDF8',
    clockDeg: 99,
    ...(() => {
      const p = clockDegToMm(99, BOARD_DIMENSIONS.R_DOUBLE_OUTER);
      return { xMm: p.x, yMm: p.y };
    })(),
  },
  {
    index: 2,
    label: 'Outer Double 3 / 19',
    shortLabel: '3/19',
    color: '#F59E0B',
    clockDeg: 189,
    ...(() => {
      const p = clockDegToMm(189, BOARD_DIMENSIONS.R_DOUBLE_OUTER);
      return { xMm: p.x, yMm: p.y };
    })(),
  },
  {
    index: 3,
    label: 'Outer Double 11 / 14',
    shortLabel: '11/14',
    color: '#F43F5E',
    clockDeg: 279,
    ...(() => {
      const p = clockDegToMm(279, BOARD_DIMENSIONS.R_DOUBLE_OUTER);
      return { xMm: p.x, yMm: p.y };
    })(),
  },
  {
    index: 4,
    label: 'Bullseye Center',
    shortLabel: 'BULL',
    color: '#E2E8F0',
    clockDeg: 0,
    xMm: 0,
    yMm: 0,
  },
];

/**
 * Convert a dart impact position in millimeters (origin at bullseye, +X right, +Y down)
 * into its exact DartSegment score, with optional board rotation offset trim (deg).
 */
export function coordsToDartSegment(
  xMm: number,
  yMm: number,
  rotationOffsetDeg = 0
): DartSegment {
  const r = Math.hypot(xMm, yMm);

  if (r <= BOARD_DIMENSIONS.R_DOUBLE_BULL) {
    return {
      label: 'BULL',
      baseValue: 25,
      multiplier: 2,
      points: 50,
      ring: 'DBULL',
    };
  }

  if (r <= BOARD_DIMENSIONS.R_SINGLE_BULL) {
    return {
      label: '25',
      baseValue: 25,
      multiplier: 1,
      points: 25,
      ring: 'SBULL',
    };
  }

  if (r > BOARD_DIMENSIONS.R_DOUBLE_OUTER) {
    return {
      label: 'MISS',
      baseValue: 0,
      multiplier: 0,
      points: 0,
      ring: 'MISS',
    };
  }

  // Angle clockwise from 12 o'clock (0..360), applying fine board rotation trim
  let angleDeg = (Math.atan2(yMm, xMm) * 180) / Math.PI + 90 - rotationOffsetDeg;
  angleDeg = ((angleDeg % 360) + 360) % 360;

  // Sector 20 spans [-9°, +9°), so shift by +9° before dividing by 18°
  const sectorIndex = Math.floor(((angleDeg + 9) % 360) / 18);
  const baseValue = SECTOR_ORDER[sectorIndex] ?? 20;

  let ring: RingType = 'SINGLE_INNER';
  let multiplier: Multiplier = 1;
  let prefix = 'S';

  if (r >= BOARD_DIMENSIONS.R_DOUBLE_INNER && r <= BOARD_DIMENSIONS.R_DOUBLE_OUTER) {
    ring = 'DOUBLE';
    multiplier = 2;
    prefix = 'D';
  } else if (r >= BOARD_DIMENSIONS.R_TREBLE_INNER && r <= BOARD_DIMENSIONS.R_TREBLE_OUTER) {
    ring = 'TREBLE';
    multiplier = 3;
    prefix = 'T';
  } else if (r > BOARD_DIMENSIONS.R_TREBLE_OUTER) {
    ring = 'SINGLE_OUTER';
    multiplier = 1;
    prefix = 'S';
  }

  return {
    label: `${prefix}${baseValue}`,
    baseValue,
    multiplier,
    points: baseValue * multiplier,
    ring,
  };
}

/**
 * Build a DartSegment from explicit base value and multiplier (e.g. from keypad or correction).
 */
export function buildSegment(baseValue: number, multiplier: Multiplier): DartSegment {
  if (baseValue === 0 || multiplier === 0) {
    return { label: 'MISS', baseValue: 0, multiplier: 0, points: 0, ring: 'MISS' };
  }
  if (baseValue === 25) {
    if (multiplier >= 2) {
      return { label: 'BULL', baseValue: 25, multiplier: 2, points: 50, ring: 'DBULL' };
    }
    return { label: '25', baseValue: 25, multiplier: 1, points: 25, ring: 'SBULL' };
  }
  const ring: RingType =
    multiplier === 3 ? 'TREBLE' : multiplier === 2 ? 'DOUBLE' : 'SINGLE_OUTER';
  const prefix = multiplier === 3 ? 'T' : multiplier === 2 ? 'D' : 'S';
  return {
    label: `${prefix}${baseValue}`,
    baseValue,
    multiplier,
    points: baseValue * multiplier,
    ring,
  };
}

/**
 * Convert a DartSegment back to a representative (xMm, yMm) coordinate on the dartboard.
 */
export function segmentToCoords(segment: DartSegment, jitterMm = 0): BoardPointMm {
  const jx = jitterMm > 0 ? (Math.random() - 0.5) * 2 * jitterMm : 0;
  const jy = jitterMm > 0 ? (Math.random() - 0.5) * 2 * jitterMm : 0;

  if (segment.ring === 'MISS') {
    return { x: 185 + jx, y: -115 + jy };
  }
  if (segment.ring === 'DBULL') {
    return { x: jx * 0.4, y: jy * 0.4 };
  }
  if (segment.ring === 'SBULL') {
    const a = jitterMm > 0 ? Math.random() * Math.PI * 2 : -Math.PI / 4;
    return { x: Math.cos(a) * 11, y: Math.sin(a) * 11 };
  }

  const sectorIndex = SECTOR_ORDER.indexOf(segment.baseValue);
  const centerClockDeg = (sectorIndex >= 0 ? sectorIndex : 0) * 18;
  const radius =
    segment.ring === 'DOUBLE'
      ? (BOARD_DIMENSIONS.R_DOUBLE_INNER + BOARD_DIMENSIONS.R_DOUBLE_OUTER) / 2
      : segment.ring === 'TREBLE'
        ? (BOARD_DIMENSIONS.R_TREBLE_INNER + BOARD_DIMENSIONS.R_TREBLE_OUTER) / 2
        : segment.ring === 'SINGLE_INNER'
          ? 58
          : 134;

  const base = clockDegToMm(centerClockDeg, radius);
  return { x: base.x + jx, y: base.y + jy };
}

/**
 * Parse a shorthand segment label like "T20", "D16", "S5", "BULL", "DBULL", "25", "MISS"
 */
export function parseSegmentLabel(raw: string): DartSegment {
  const s = raw.trim().toUpperCase();
  if (s === 'MISS' || s === 'M' || s === '0' || s === 'OUT') {
    return buildSegment(0, 0);
  }
  if (s === 'BULL' || s === 'DBULL' || s === 'D25' || s === '50') {
    return buildSegment(25, 2);
  }
  if (s === '25' || s === 'SBULL' || s === 'S25' || s === 'OBULL') {
    return buildSegment(25, 1);
  }
  const match = /^([SDT]?)(\d{1,2})$/.exec(s);
  if (!match) return buildSegment(0, 0);
  const prefix = match[1] || 'S';
  const num = Number(match[2]);
  if (num < 1 || num > 20) return buildSegment(0, 0);
  const mult: Multiplier = prefix === 'T' ? 3 : prefix === 'D' ? 2 : 1;
  return buildSegment(num, mult);
}
