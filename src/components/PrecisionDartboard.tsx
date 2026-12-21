import React, { useMemo, useRef, useState } from 'react';
import {
  BOARD_DIMENSIONS,
  SECTOR_ORDER,
  coordsToDartSegment,
  parseSegmentLabel,
} from '../game/boardGeometry';
import type { BoardPointMm, DartSegment, DartThrow } from '../types/darts';

interface PrecisionDartboardProps {
  currentTurnDarts: DartThrow[];
  heatmapDarts?: DartThrow[];
  showHeatmap?: boolean;
  showCameraVotes?: boolean;
  highlightSegmentLabel?: string | null;
  interactive?: boolean;
  correctingSlot?: number | null;
  onBoardHit?: (point: BoardPointMm, segment: DartSegment) => void;
  sizeClassName?: string;
}

function polarToCartesian(radius: number, clockDeg: number): { x: number; y: number } {
  const rad = ((clockDeg - 90) * Math.PI) / 180;
  return {
    x: Math.cos(rad) * radius,
    y: Math.sin(rad) * radius,
  };
}

function describeRingArc(
  rInner: number,
  rOuter: number,
  startClockDeg: number,
  endClockDeg: number
): string {
  const p1 = polarToCartesian(rOuter, startClockDeg);
  const p2 = polarToCartesian(rOuter, endClockDeg);
  const p3 = polarToCartesian(rInner, endClockDeg);
  const p4 = polarToCartesian(rInner, startClockDeg);

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 0 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export const PrecisionDartboard: React.FC<PrecisionDartboardProps> = ({
  currentTurnDarts,
  heatmapDarts = [],
  showHeatmap = false,
  showCameraVotes = true,
  highlightSegmentLabel = null,
  interactive = true,
  correctingSlot = null,
  onBoardHit,
  sizeClassName = 'w-full max-w-[460px]',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    point: BoardPointMm;
    segment: DartSegment;
  } | null>(null);

  const highlightSeg = useMemo(
    () => (highlightSegmentLabel ? parseSegmentLabel(highlightSegmentLabel) : null),
    [highlightSegmentLabel]
  );

  // Precompute all 20 sectors' SVG arc paths once
  const sectors = useMemo(() => {
    return SECTOR_ORDER.map((value, idx) => {
      const startDeg = idx * 18 - 9;
      const endDeg = idx * 18 + 9;
      const isDark = idx % 2 === 0;
      const numPos = polarToCartesian(BOARD_DIMENSIONS.R_NUMBER_RING, idx * 18);

      return {
        value,
        isDark,
        numPos,
        innerSingle: describeRingArc(
          BOARD_DIMENSIONS.R_SINGLE_BULL,
          BOARD_DIMENSIONS.R_TREBLE_INNER,
          startDeg,
          endDeg
        ),
        treble: describeRingArc(
          BOARD_DIMENSIONS.R_TREBLE_INNER,
          BOARD_DIMENSIONS.R_TREBLE_OUTER,
          startDeg,
          endDeg
        ),
        outerSingle: describeRingArc(
          BOARD_DIMENSIONS.R_TREBLE_OUTER,
          BOARD_DIMENSIONS.R_DOUBLE_INNER,
          startDeg,
          endDeg
        ),
        double: describeRingArc(
          BOARD_DIMENSIONS.R_DOUBLE_INNER,
          BOARD_DIMENSIONS.R_DOUBLE_OUTER,
          startDeg,
          endDeg
        ),
      };
    });
  }, []);

  const clientToBoardMm = (clientX: number, clientY: number): BoardPointMm | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    // ViewBox is -230 -230 460 460
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const x = -230 + nx * 460;
    const y = -230 + ny * 460;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  };

  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const pt = clientToBoardMm(e.clientX, e.clientY);
    if (!pt) return;
    setHoverInfo({ point: pt, segment: coordsToDartSegment(pt.x, pt.y) });
  };

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive || !onBoardHit) return;
    const pt = clientToBoardMm(e.clientX, e.clientY);
    if (!pt) return;
    const seg = coordsToDartSegment(pt.x, pt.y);
    onBoardHit(pt, seg);
  };

  const isHighlighted = (val: number, ring: 'SINGLE' | 'DOUBLE' | 'TREBLE' | 'SBULL' | 'DBULL') => {
    if (!highlightSeg) return false;
    if (ring === 'DBULL') return highlightSeg.ring === 'DBULL';
    if (ring === 'SBULL') return highlightSeg.ring === 'SBULL';
    if (highlightSeg.baseValue !== val) return false;
    if (ring === 'DOUBLE') return highlightSeg.ring === 'DOUBLE';
    if (ring === 'TREBLE') return highlightSeg.ring === 'TREBLE';
    return highlightSeg.ring === 'SINGLE_INNER' || highlightSeg.ring === 'SINGLE_OUTER';
  };

  return (
    <div className={`relative mx-auto select-none ${sizeClassName}`}>
      <svg
        ref={svgRef}
        viewBox="-230 -230 460 460"
        onMouseMove={handlePointerMove}
        onMouseLeave={() => setHoverInfo(null)}
        onClick={handleClick}
        className={`w-full h-auto block ${
          interactive ? 'cursor-crosshair' : 'cursor-default'
        }`}
        role="img"
        aria-label="Interactive regulation dartboard"
      >
        <defs>
          <radialGradient id="boardSurroundGrad" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#1b222c" />
            <stop offset="85%" stopColor="#11161d" />
            <stop offset="100%" stopColor="#0a0d12" />
          </radialGradient>
        </defs>

        {/* Outer Surround Ring */}
        <circle
          cx="0"
          cy="0"
          r={BOARD_DIMENSIONS.R_BOARD_OUTER}
          fill="url(#boardSurroundGrad)"
          stroke={correctingSlot !== null ? '#F59E0B' : '#26303d'}
          strokeWidth={correctingSlot !== null ? 3 : 2}
        />

        {/* Subtle outer number wire ring */}
        <circle
          cx="0"
          cy="0"
          r="212"
          fill="none"
          stroke="rgba(148, 163, 184, 0.14)"
          strokeWidth="1"
        />

        {/* 20 Sectors */}
        {sectors.map((sec) => {
          const singleFill = sec.isDark ? '#14171D' : '#E7DEC8';
          const ringFill = sec.isDark ? '#C82333' : '#147A4B';
          const singleHi = isHighlighted(sec.value, 'SINGLE');
          const trebleHi = isHighlighted(sec.value, 'TREBLE');
          const doubleHi = isHighlighted(sec.value, 'DOUBLE');

          return (
            <g key={sec.value}>
              <path
                d={sec.innerSingle}
                fill={singleFill}
                stroke="#8b95a5"
                strokeWidth="0.65"
                className="transition-opacity duration-100 hover:opacity-85"
              />
              {singleHi && (
                <path
                  d={sec.innerSingle}
                  fill="rgba(16, 185, 129, 0.22)"
                  stroke="#10B981"
                  strokeWidth="1.4"
                  pointerEvents="none"
                />
              )}

              <path
                d={sec.treble}
                fill={ringFill}
                stroke="#9ca6b5"
                strokeWidth="0.7"
                className="transition-opacity duration-100 hover:opacity-85"
              />
              {trebleHi && (
                <path
                  d={sec.treble}
                  fill="rgba(250, 204, 21, 0.35)"
                  stroke="#FACC15"
                  strokeWidth="1.8"
                  pointerEvents="none"
                />
              )}

              <path
                d={sec.outerSingle}
                fill={singleFill}
                stroke="#8b95a5"
                strokeWidth="0.65"
                className="transition-opacity duration-100 hover:opacity-85"
              />
              {singleHi && (
                <path
                  d={sec.outerSingle}
                  fill="rgba(16, 185, 129, 0.22)"
                  stroke="#10B981"
                  strokeWidth="1.4"
                  pointerEvents="none"
                />
              )}

              <path
                d={sec.double}
                fill={ringFill}
                stroke="#9ca6b5"
                strokeWidth="0.7"
                className="transition-opacity duration-100 hover:opacity-85"
              />
              {doubleHi && (
                <path
                  d={sec.double}
                  fill="rgba(250, 204, 21, 0.35)"
                  stroke="#FACC15"
                  strokeWidth="1.8"
                  pointerEvents="none"
                />
              )}

              {/* Sector Number */}
              <text
                x={sec.numPos.x}
                y={sec.numPos.y}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#CBD5E1"
                fontSize="16"
                fontWeight="600"
                fontFamily="Outfit, sans-serif"
                pointerEvents="none"
              >
                {sec.value}
              </text>
            </g>
          );
        })}

        {/* Outer Bull (25) */}
        <circle
          cx="0"
          cy="0"
          r={BOARD_DIMENSIONS.R_SINGLE_BULL}
          fill="#147A4B"
          stroke={isHighlighted(25, 'SBULL') ? '#FACC15' : '#9ca6b5'}
          strokeWidth={isHighlighted(25, 'SBULL') ? 1.8 : 0.9}
        />

        {/* Inner Bull (50) */}
        <circle
          cx="0"
          cy="0"
          r={BOARD_DIMENSIONS.R_DOUBLE_BULL}
          fill="#C82333"
          stroke={isHighlighted(25, 'DBULL') ? '#FACC15' : '#cbd5e1'}
          strokeWidth={isHighlighted(25, 'DBULL') ? 1.8 : 0.9}
        />

        {/* Historical Throw Heatmap Overlay */}
        {showHeatmap &&
          heatmapDarts.map((d) => (
            <circle
              key={`hm-${d.id}`}
              cx={d.coords.x}
              cy={d.coords.y}
              r="5.5"
              fill="rgba(56, 189, 248, 0.24)"
              stroke="rgba(56, 189, 248, 0.5)"
              strokeWidth="0.8"
              pointerEvents="none"
            />
          ))}

        {/* Current Turn Darts + Multi-Camera Triangulation Votes */}
        {currentTurnDarts.map((dart, idx) => {
          const isEditing = correctingSlot === idx;
          return (
            <g key={dart.id} pointerEvents="none">
              {/* Individual camera candidate votes converging to triangulated point */}
              {showCameraVotes &&
                dart.cameraVotes &&
                dart.cameraVotes.map((v) => (
                  <g key={`${dart.id}-cam-${v.cameraId}`}>
                    <line
                      x1={v.point.x}
                      y1={v.point.y}
                      x2={dart.coords.x}
                      y2={dart.coords.y}
                      stroke={v.accepted ? 'rgba(56, 189, 248, 0.7)' : 'rgba(244, 63, 94, 0.55)'}
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                    <circle
                      cx={v.point.x}
                      cy={v.point.y}
                      r="2.4"
                      fill={v.accepted ? '#38BDF8' : '#F43F5E'}
                    />
                  </g>
                ))}

              {/* Pin Halo */}
              <circle
                cx={dart.coords.x}
                cy={dart.coords.y}
                r={isEditing ? 11.5 : 8.5}
                fill={isEditing ? 'rgba(245, 158, 11, 0.28)' : 'rgba(16, 185, 129, 0.24)'}
                stroke={isEditing ? '#F59E0B' : '#10B981'}
                strokeWidth="1.6"
              />
              {/* Steel Tip Center */}
              <circle
                cx={dart.coords.x}
                cy={dart.coords.y}
                r="3.2"
                fill="#FFFFFF"
                stroke="#0B0E11"
                strokeWidth="1.2"
              />
              {/* Dart Index Label */}
              <g transform={`translate(${dart.coords.x + 11}, ${dart.coords.y - 11})`}>
                <rect
                  x="-9"
                  y="-7"
                  width="18"
                  height="14"
                  rx="3"
                  fill="#0B0E11"
                  stroke={isEditing ? '#F59E0B' : '#10B981'}
                  strokeWidth="1"
                />
                <text
                  x="0"
                  y="0.5"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#F8FAFC"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {idx + 1}
                </text>
              </g>
            </g>
          );
        })}

        {/* Hover Crosshair */}
        {hoverInfo && interactive && (
          <g pointerEvents="none">
            <line
              x1={hoverInfo.point.x - 8}
              y1={hoverInfo.point.y}
              x2={hoverInfo.point.x + 8}
              y2={hoverInfo.point.y}
              stroke="#F8FAFC"
              strokeWidth="1.1"
              opacity="0.75"
            />
            <line
              x1={hoverInfo.point.x}
              y1={hoverInfo.point.y - 8}
              x2={hoverInfo.point.x}
              y2={hoverInfo.point.y + 8}
              stroke="#F8FAFC"
              strokeWidth="1.1"
              opacity="0.75"
            />
          </g>
        )}
      </svg>

      {/* Clean single-line telemetry bar under board */}
      <div className="mt-2.5 flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums px-1">
        <span>
          {correctingSlot !== null
            ? `Correcting Dart ${correctingSlot + 1} — click target segment`
            : interactive
              ? 'Click board to score manually or test'
              : 'Live optical impact map'}
        </span>
        <span className="text-slate-200">
          {hoverInfo
            ? `${hoverInfo.segment.label} (${hoverInfo.segment.points}) · ${hoverInfo.point.x}, ${hoverInfo.point.y} mm`
            : 'R = 170.0 mm'}
        </span>
      </div>
    </div>
  );
};
