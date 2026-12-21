import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crosshair,
  Gauge,
  Play,
  RotateCcw,
  Target,
  XCircle,
} from 'lucide-react';
import { parseSegmentLabel, segmentToCoords } from '../game/boardGeometry';
import type {
  AccuracyBenchmarkReport,
  BoardPointMm,
  CameraSlotConfig,
  DartSegment,
  DartThrow,
  MatchState,
  VisionSettings,
} from '../types/darts';
import { runOpticalAccuracyBenchmark } from '../vision/accuracyBenchmark';
import { PrecisionDartboard } from './PrecisionDartboard';

interface BoardAnalyticsViewProps {
  match: MatchState;
  cameras: CameraSlotConfig[];
  settings: VisionSettings;
  isVisionRunning: boolean;
  lastCameraDart: DartThrow | null;
  onStartVision: () => void;
  onSimulateCameraDartAt: (pt: BoardPointMm) => void;
  onSimulateTakeout: () => void;
}

const PLAY_TEST_TARGETS = [
  { label: 'BULL', desc: 'Inner Bullseye (R = 6.35 mm)' },
  { label: 'T20', desc: 'Treble 20 (8.0 mm band)' },
  { label: 'T19', desc: 'Treble 19 (bottom-left)' },
  { label: 'T18', desc: 'Treble 18 (top-right)' },
  { label: 'D20', desc: 'Double 20 (top wire edge)' },
  { label: 'D16', desc: 'Double 16 (left checkout)' },
  { label: 'D8', desc: 'Double 8 (bottom-left)' },
  { label: '25', desc: 'Outer Bull (R = 15.9 mm)' },
  { label: 'S6', desc: 'Single 6 (right quadrant)' },
  { label: 'MISS', desc: 'Outside Double Wire (>170 mm)' },
] as const;

interface PlayTestRecord {
  expectedLabel: string;
  expectedMm: BoardPointMm;
  detectedLabel: string;
  detectedMm: BoardPointMm;
  errorMm: number;
  matched: boolean;
  source: DartThrow['source'];
}

export const BoardAnalyticsView: React.FC<BoardAnalyticsViewProps> = ({
  match,
  cameras,
  settings,
  isVisionRunning,
  lastCameraDart,
  onStartVision,
  onSimulateCameraDartAt,
  onSimulateTakeout,
}) => {
  const [subMode, setSubMode] = useState<'playtest' | 'benchmark' | 'heatmap'>('playtest');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('all');

  // Interactive Play Test state
  const [playTestActive, setPlayTestActive] = useState<boolean>(true);
  const [playTestIndex, setPlayTestIndex] = useState<number>(0);
  const [playTestRecords, setPlayTestRecords] = useState<PlayTestRecord[]>([]);
  const lastConsumedIdRef = useRef<string | null>(lastCameraDart?.id ?? null);

  // Automated 25-target benchmark report
  const [benchmarkReport, setBenchmarkReport] = useState<AccuracyBenchmarkReport | null>(null);
  const [runningBenchmark, setRunningBenchmark] = useState<boolean>(false);

  const currentTestTarget = PLAY_TEST_TARGETS[playTestIndex] ?? null;

  // Capture live camera throws automatically during Play Test!
  useEffect(() => {
    if (!playTestActive || !currentTestTarget || !lastCameraDart) return;
    if (lastConsumedIdRef.current === lastCameraDart.id) return;
    lastConsumedIdRef.current = lastCameraDart.id;

    const expectedSeg = parseSegmentLabel(currentTestTarget.label);
    const expectedMm = segmentToCoords(expectedSeg, 0);
    const errMm = Number(
      Math.hypot(
        lastCameraDart.coords.x - expectedMm.x,
        lastCameraDart.coords.y - expectedMm.y
      ).toFixed(2)
    );
    const matched = lastCameraDart.segment.label === currentTestTarget.label;

    setPlayTestRecords((prev) => [
      ...prev,
      {
        expectedLabel: currentTestTarget.label,
        expectedMm,
        detectedLabel: lastCameraDart.segment.label,
        detectedMm: lastCameraDart.coords,
        errorMm: errMm,
        matched,
        source: lastCameraDart.source,
      },
    ]);
    setPlayTestIndex((idx) => idx + 1);
  }, [lastCameraDart, playTestActive, currentTestTarget]);

  const handleManualPlayTestBoardClick = (pt: BoardPointMm, seg: DartSegment) => {
    if (!currentTestTarget) return;
    const expectedSeg = parseSegmentLabel(currentTestTarget.label);
    const expectedMm = segmentToCoords(expectedSeg, 0);
    const errMm = Number(Math.hypot(pt.x - expectedMm.x, pt.y - expectedMm.y).toFixed(2));
    setPlayTestRecords((prev) => [
      ...prev,
      {
        expectedLabel: currentTestTarget.label,
        expectedMm,
        detectedLabel: seg.label,
        detectedMm: pt,
        errorMm: errMm,
        matched: seg.label === currentTestTarget.label,
        source: 'board',
      },
    ]);
    setPlayTestIndex((idx) => idx + 1);
  };

  const handleVirtualCamTestThrow = () => {
    if (!currentTestTarget) return;
    if (!isVisionRunning) {
      onStartVision();
      return;
    }
    const targetPt = segmentToCoords(parseSegmentLabel(currentTestTarget.label), 0);
    // Clear board first if 3 darts accumulated so virtual rig can throw cleanly
    if (playTestRecords.length > 0 && playTestRecords.length % 3 === 0) {
      onSimulateTakeout();
      window.setTimeout(() => onSimulateCameraDartAt(targetPt), 650);
    } else {
      onSimulateCameraDartAt(targetPt);
    }
  };

  const resetPlayTest = () => {
    setPlayTestRecords([]);
    setPlayTestIndex(0);
    setPlayTestActive(true);
    onSimulateTakeout();
  };

  const handleRunBenchmark = () => {
    setRunningBenchmark(true);
    window.setTimeout(() => {
      const report = runOpticalAccuracyBenchmark(cameras, settings);
      setBenchmarkReport(report);
      setRunningBenchmark(false);
    }, 40);
  };

  // Run automated 25-point benchmark once when user switches to benchmark tab
  useEffect(() => {
    if (subMode === 'benchmark' && !benchmarkReport) {
      handleRunBenchmark();
    }
  }, [subMode]);

  const playTestStats = useMemo(() => {
    if (playTestRecords.length === 0) {
      return { matched: 0, pct: 0, meanErr: 0 };
    }
    const matched = playTestRecords.filter((r) => r.matched).length;
    const meanErr =
      playTestRecords.reduce((s, r) => s + r.errorMm, 0) / playTestRecords.length;
    return {
      matched,
      pct: Number(((matched / playTestRecords.length) * 100).toFixed(1)),
      meanErr: Number(meanErr.toFixed(2)),
    };
  }, [playTestRecords]);

  // Session Heatmap throws
  const filteredThrows: DartThrow[] = useMemo(() => {
    const current = match.currentTurnDarts;
    if (selectedPlayerId === 'all') {
      return [...match.players.flatMap((p) => p.throwsHistory), ...current];
    }
    const p = match.players.find((pl) => pl.id === selectedPlayerId);
    if (!p) return [];
    const isActive = match.players[match.currentPlayerIndex]?.id === p.id;
    return isActive ? [...p.throwsHistory, ...current] : p.throwsHistory;
  }, [match, selectedPlayerId]);

  const metrics = useMemo(() => {
    if (filteredThrows.length === 0) {
      return { count: 0, meanX: 0, meanY: 0, groupingRadiusMm: 0, trebles: 0, doubles: 0 };
    }
    const count = filteredThrows.length;
    const meanX = filteredThrows.reduce((s, d) => s + d.coords.x, 0) / count;
    const meanY = filteredThrows.reduce((s, d) => s + d.coords.y, 0) / count;
    const avgDist =
      filteredThrows.reduce(
        (s, d) => s + Math.hypot(d.coords.x - meanX, d.coords.y - meanY),
        0
      ) / count;
    return {
      count,
      meanX,
      meanY,
      groupingRadiusMm: avgDist,
      trebles: filteredThrows.filter((d) => d.segment.ring === 'TREBLE').length,
      doubles: filteredThrows.filter((d) => d.segment.ring === 'DOUBLE').length,
    };
  }, [filteredThrows]);

  const playTestOverlayDarts: DartThrow[] = useMemo(
    () =>
      playTestRecords.map((r, i) => ({
        id: `pt-${i}`,
        segment: parseSegmentLabel(r.detectedLabel),
        coords: r.detectedMm,
        source: r.source,
        timestamp: i,
      })),
    [playTestRecords]
  );

  return (
    <div className="space-y-6">
      {/* Header & Sub-Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#222B36]">
        <div>
          <h1 className="text-xl font-display font-semibold text-white">
            Dart Reading Accuracy Play Test &amp; Board Analytics
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Verify your camera calibration with a live guided Play Test, run the 25-target optical
            precision benchmark, or inspect session heatmaps.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#12171F] border border-[#222B36] rounded-lg">
          <button
            type="button"
            onClick={() => setSubMode('playtest')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subMode === 'playtest'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Guided Play Test
          </button>
          <button
            type="button"
            onClick={() => setSubMode('benchmark')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subMode === 'benchmark'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            25-Target CV Benchmark
          </button>
          <button
            type="button"
            onClick={() => setSubMode('heatmap')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subMode === 'heatmap'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Session Heatmap
          </button>
        </div>
      </div>

      {/* MODE 1: INTERACTIVE GUIDED PLAY TEST */}
      {subMode === 'playtest' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-6 p-5 bg-[#12171F] border border-[#222B36] rounded-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-400" />
                <span className="text-sm font-display font-semibold text-white">
                  {currentTestTarget
                    ? `Target ${playTestIndex + 1} of ${PLAY_TEST_TARGETS.length}: Throw at ${currentTestTarget.label}`
                    : 'Play Test Complete!'}
                </span>
              </div>
              <button
                type="button"
                onClick={resetPlayTest}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#18202B] border border-[#2A3544] text-slate-300 hover:text-white"
              >
                <RotateCcw className="w-3 h-3" /> Restart Test
              </button>
            </div>

            {currentTestTarget && (
              <div className="p-3.5 rounded-lg bg-[#0D1117] border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-400">{currentTestTarget.desc}</div>
                  <div className="font-display font-bold text-2xl text-emerald-400 mt-0.5">
                    Aim: {currentTestTarget.label}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!isVisionRunning ? (
                    <button
                      type="button"
                      onClick={onStartVision}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Start Cameras
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleVirtualCamTestThrow}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30 whitespace-nowrap shrink-0"
                    >
                      <Crosshair className="w-3.5 h-3.5" /> Test via Virtual Cam
                    </button>
                  )}
                </div>
              </div>
            )}

            <PrecisionDartboard
              currentTurnDarts={playTestOverlayDarts.slice(-3)}
              heatmapDarts={playTestOverlayDarts}
              showHeatmap={true}
              showCameraVotes={true}
              highlightSegmentLabel={currentTestTarget?.label ?? null}
              interactive={Boolean(currentTestTarget)}
              onBoardHit={handleManualPlayTestBoardClick}
            />
          </div>

          <div className="xl:col-span-6 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
                <div className="text-xs text-slate-400">Read Accuracy</div>
                <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-emerald-400">
                  {playTestRecords.length > 0 ? `${playTestStats.pct}%` : '—'}
                </div>
                <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {playTestStats.matched}/{playTestRecords.length} exact
                </div>
              </div>
              <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
                <div className="text-xs text-slate-400">Mean Offset</div>
                <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-white">
                  {playTestRecords.length > 0 ? `${playTestStats.meanErr} mm` : '—'}
                </div>
                <div className="text-[11px] font-mono text-slate-500">Target &lt; 2.0 mm</div>
              </div>
              <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
                <div className="text-xs text-slate-400">Progress</div>
                <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-white">
                  {playTestRecords.length}/{PLAY_TEST_TARGETS.length}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  {isVisionRunning ? 'Listening to cams' : 'Cameras idle'}
                </div>
              </div>
            </div>

            <div className="bg-[#12171F] border border-[#222B36] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#222B36] flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  Play Test Verification Log
                </span>
                <span className="text-[11px] text-slate-400">
                  Throw real darts at your board or click Test via Virtual Cam
                </span>
              </div>

              {playTestRecords.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Ready for Target #1 (<strong>BULL</strong>). Throw a dart at the highlighted
                  segment on your physical board with cameras running, or click{' '}
                  <strong>Test via Virtual Cam</strong> to verify the full optical pipeline.
                </div>
              ) : (
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[#1E2632] text-slate-500">
                      <th className="py-2 px-4 text-left font-medium">Expected</th>
                      <th className="py-2 px-3 text-left font-medium">Camera Read</th>
                      <th className="py-2 px-3 text-right font-medium">Offset (mm)</th>
                      <th className="py-2 px-4 text-right font-medium">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {playTestRecords.map((rec, i) => (
                      <tr key={i} className="border-b border-[#1A212C] last:border-b-0">
                        <td className="py-2 px-4 font-semibold text-slate-200">
                          {rec.expectedLabel}
                        </td>
                        <td className="py-2 px-3 text-slate-300">{rec.detectedLabel}</td>
                        <td className="py-2 px-3 text-right text-slate-300">
                          {rec.errorMm.toFixed(2)} mm
                        </td>
                        <td className="py-2 px-4 text-right">
                          {rec.matched ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Match
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-400">
                              <XCircle className="w-3.5 h-3.5" /> Diff
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: AUTOMATED 25-TARGET OPTICAL CV BENCHMARK */}
      {subMode === 'benchmark' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
            <div>
              <div className="text-sm font-display font-semibold text-white">
                End-to-End 25-Target Regulation Computer Vision Benchmark
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Renders 25 physical dart impacts (Bulls, narrow 8mm Trebles/Doubles, wire-edge
                throws 1.8mm from wires, and outer misses) across all enabled calibrated cameras
                and measures exact tip localization error.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunBenchmark}
              disabled={runningBenchmark}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Gauge className="w-3.5 h-3.5" />
              {runningBenchmark ? 'Testing 25 Targets...' : 'Run 25-Target Benchmark'}
            </button>
          </div>

          {benchmarkReport && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
                  <div className="text-xs text-slate-400">Exact Segment Accuracy</div>
                  <div className="mt-1 text-3xl font-display font-bold font-mono tabular-nums text-emerald-400">
                    {benchmarkReport.segmentAccuracyPct}%
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
                    {benchmarkReport.exactSegmentMatches}/{benchmarkReport.totalTests} segments
                    exact
                  </div>
                </div>
                <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
                  <div className="text-xs text-slate-400">Mean / Median Tip Error</div>
                  <div className="mt-1 text-3xl font-display font-bold font-mono tabular-nums text-white">
                    {benchmarkReport.meanErrorMm.toFixed(2)} mm
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
                    Median {benchmarkReport.medianErrorMm.toFixed(2)} mm · Max{' '}
                    {benchmarkReport.maxErrorMm.toFixed(2)} mm
                  </div>
                </div>
                <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
                  <div className="text-xs text-slate-400">Wire-Edge Stress Tests</div>
                  <div className="mt-1 text-3xl font-display font-bold font-mono tabular-nums text-sky-400">
                    {benchmarkReport.wireEdgeMatches}/{benchmarkReport.wireEdgeTotal}
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500">
                    1.8 mm from Treble/Double wire
                  </div>
                </div>
                <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
                  <div className="text-xs text-slate-400">Triangulation Rig</div>
                  <div className="mt-1 text-3xl font-display font-bold font-mono tabular-nums text-white">
                    {benchmarkReport.activeCameras} Cams
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500">
                    480×360 Sub-Pixel PCA + RANSAC
                  </div>
                </div>
              </div>

              <div className="bg-[#12171F] border border-[#222B36] rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                  <table className="w-full text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-[#222B36] text-slate-400">
                        <th className="py-2.5 px-4 text-left font-medium">#</th>
                        <th className="py-2.5 px-3 text-left font-medium">Expected</th>
                        <th className="py-2.5 px-3 text-left font-medium">Detected</th>
                        <th className="py-2.5 px-3 text-right font-medium">Ground Truth (mm)</th>
                        <th className="py-2.5 px-3 text-right font-medium">Detected (mm)</th>
                        <th className="py-2.5 px-3 text-right font-medium">Error (mm)</th>
                        <th className="py-2.5 px-3 text-right font-medium">Cams</th>
                        <th className="py-2.5 px-4 text-right font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {benchmarkReport.samples.map((s, idx) => (
                        <tr
                          key={idx}
                          className="border-b border-[#1A212C] last:border-b-0 hover:bg-[#171E28]"
                        >
                          <td className="py-2 px-4 text-slate-500">{idx + 1}</td>
                          <td className="py-2 px-3 font-semibold text-slate-100">
                            {s.targetLabel}
                          </td>
                          <td className="py-2 px-3 text-slate-200">{s.detectedLabel}</td>
                          <td className="py-2 px-3 text-right text-slate-400">
                            ({s.expectedMm.x.toFixed(1)}, {s.expectedMm.y.toFixed(1)})
                          </td>
                          <td className="py-2 px-3 text-right text-slate-300">
                            {s.detectedMm
                              ? `(${s.detectedMm.x.toFixed(1)}, ${s.detectedMm.y.toFixed(1)})`
                              : '—'}
                          </td>
                          <td
                            className={`py-2 px-3 text-right ${
                              s.errorMm !== null && s.errorMm <= 2.0
                                ? 'text-emerald-400'
                                : 'text-amber-300'
                            }`}
                          >
                            {s.errorMm !== null ? `${s.errorMm.toFixed(2)} mm` : '—'}
                          </td>
                          <td className="py-2 px-3 text-right text-slate-400">
                            {s.agreeingCameras}/{benchmarkReport.activeCameras}
                          </td>
                          <td className="py-2 px-4 text-right">
                            {s.segmentMatched ? (
                              <span className="text-emerald-400">PASS</span>
                            ) : (
                              <span className="text-rose-400">FAIL</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODE 3: SESSION GROUPING HEATMAP */}
      {subMode === 'heatmap' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#12171F] border border-[#222B36] rounded-lg">
              <button
                type="button"
                onClick={() => setSelectedPlayerId('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  selectedPlayerId === 'all'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                All Players
              </button>
              {match.players.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlayerId(p.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    selectedPlayerId === p.id
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <div className="text-xs font-mono text-slate-400 tabular-nums">
              Mean Spread: {metrics.groupingRadiusMm.toFixed(1)} mm · {metrics.trebles} Trebles ·{' '}
              {metrics.doubles} Doubles
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-6 p-6 bg-[#12171F] border border-[#222B36] rounded-xl">
              <PrecisionDartboard
                currentTurnDarts={match.currentTurnDarts}
                heatmapDarts={filteredThrows}
                showHeatmap={true}
                showCameraVotes={true}
                interactive={false}
                sizeClassName="w-full max-w-[500px]"
              />
            </div>

            <div className="xl:col-span-6 bg-[#12171F] border border-[#222B36] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#222B36] flex items-center justify-between">
                <h2 className="text-sm font-display font-semibold text-white">
                  Session Impact Coordinates (mm)
                </h2>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {filteredThrows.length} darts
                </span>
              </div>
              {filteredThrows.length === 0 ? (
                <div className="px-6 py-12 text-center text-xs text-slate-500">
                  No session darts logged yet. Throw darts in the Play tab to build your heatmap.
                </div>
              ) : (
                <div className="max-h-[460px] overflow-y-auto">
                  <table className="w-full text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-[#1E2632] text-slate-500">
                        <th className="py-2.5 px-4 text-left font-medium">#</th>
                        <th className="py-2.5 px-3 text-left font-medium">Segment</th>
                        <th className="py-2.5 px-3 text-right font-medium">X (mm)</th>
                        <th className="py-2.5 px-3 text-right font-medium">Y (mm)</th>
                        <th className="py-2.5 px-4 text-right font-medium">Conf</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...filteredThrows]
                        .reverse()
                        .slice(0, 30)
                        .map((d, idx) => (
                          <tr
                            key={d.id}
                            className="border-b border-[#1A212C] last:border-b-0 hover:bg-[#171E28]"
                          >
                            <td className="py-2 px-4 text-slate-500">
                              {filteredThrows.length - idx}
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-100">
                              {d.segment.label}
                            </td>
                            <td className="py-2 px-3 text-right text-slate-300">
                              {d.coords.x.toFixed(1)}
                            </td>
                            <td className="py-2 px-3 text-right text-slate-300">
                              {d.coords.y.toFixed(1)}
                            </td>
                            <td className="py-2 px-4 text-right text-emerald-400">
                              {d.confidence ? `${Math.round(d.confidence * 100)}%` : '100%'}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
