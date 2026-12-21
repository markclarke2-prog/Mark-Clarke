import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Camera,
  Check,
  Crosshair,
  Download,
  Grid2x2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { buildSegment, segmentToCoords } from '../game/boardGeometry';
import { getCheckoutSuggestion } from '../game/checkouts';
import {
  CRICKET_TARGETS,
  computeFirstNineAvg,
  computeThreeDartAvg,
  evaluateTurnPreview,
} from '../game/scoringEngine';
import type {
  BoardPointMm,
  BoardVisionStatus,
  CameraLiveTelemetry,
  CameraSlotConfig,
  CameraSlotId,
  DartSegment,
  DartThrow,
  MatchState,
  Multiplier,
  VisionSettings,
} from '../types/darts';
import { getCallerProfile } from '../utils/callerVoiceBank';
import { PrecisionDartboard } from './PrecisionDartboard';

interface LiveScoringViewProps {
  match: MatchState;
  cameras: CameraSlotConfig[];
  telemetry: CameraLiveTelemetry[];
  settings: VisionSettings;
  isVisionRunning: boolean;
  visionStatus: BoardVisionStatus;
  bridgeStatus: 'disconnected' | 'connected' | 'error';
  isStandaloneInstalled: boolean;
  onStartVision: () => void;
  onStopVision: () => void;
  onResetEmptyBoard: () => void;
  onRegisterPreviewCanvas: (slotId: CameraSlotId, el: HTMLCanvasElement | null, key?: string) => void;
  onSimulateThrow: () => void;
  onSimulateTakeout: () => void;
  onRecordDart: (dart: DartThrow) => void;
  onCorrectDart: (slotIndex: number, dart: DartThrow) => void;
  onUndoDart: () => void;
  onNextTurn: () => void;
  onOpenCallerVoices: () => void;
  onOpenInstallModal: () => void;
  onOpenNewMatch: () => void;
  onOpenCamerasTab: () => void;
}

const VISION_STATUS_META: Record<
  BoardVisionStatus,
  { label: string; colorClass: string }
> = {
  stopped: { label: 'Cameras Stopped', colorClass: 'text-slate-400' },
  ready: { label: 'Ready — Throw', colorClass: 'text-emerald-400' },
  motion: { label: 'Motion Detected', colorClass: 'text-sky-400' },
  stabilizing: { label: 'Stabilizing...', colorClass: 'text-amber-400' },
  takeout: { label: 'Takeout Detected', colorClass: 'text-amber-400' },
  calibrating: { label: 'Calibrating', colorClass: 'text-sky-400' },
};

function renderCricketMarkGlyph(count: number): string {
  if (count <= 0) return '—';
  if (count === 1) return '/';
  if (count === 2) return 'X';
  return '⊗';
}

export const LiveScoringView: React.FC<LiveScoringViewProps> = ({
  match,
  cameras,
  telemetry,
  settings,
  isVisionRunning,
  visionStatus,
  bridgeStatus,
  isStandaloneInstalled,
  onStartVision,
  onStopVision,
  onResetEmptyBoard,
  onRegisterPreviewCanvas,
  onSimulateThrow,
  onSimulateTakeout,
  onRecordDart,
  onCorrectDart,
  onUndoDart,
  onNextTurn,
  onOpenCallerVoices,
  onOpenInstallModal,
  onOpenNewMatch,
  onOpenCamerasTab,
}) => {
  const [correctingSlot, setCorrectingSlot] = useState<number | null>(null);
  const [showKeypad, setShowKeypad] = useState<boolean>(false);
  const [keypadMult, setKeypadMult] = useState<Multiplier>(1);
  const [showHeatmap, setShowHeatmap] = useState<boolean>(false);
  const [showCameraVotes, setShowCameraVotes] = useState<boolean>(true);

  const miniCanvasRefs = useRef<(HTMLCanvasElement | null)[]>([null, null, null, null]);
  const enabledCameras = useMemo(() => cameras.filter((c) => c.enabled), [cameras]);

  useEffect(() => {
    ([0, 1, 2, 3] as const).forEach((id) => {
      onRegisterPreviewCanvas(id, miniCanvasRefs.current[id], 'play-mini');
    });
    return () => {
      ([0, 1, 2, 3] as const).forEach((id) => {
        onRegisterPreviewCanvas(id, null, 'play-mini');
      });
    };
  }, [onRegisterPreviewCanvas, enabledCameras.length]);

  useEffect(() => {
    if (correctingSlot !== null && correctingSlot >= match.currentTurnDarts.length) {
      setCorrectingSlot(null);
    }
  }, [match.currentTurnDarts.length, correctingSlot]);

  const activePlayer = match.players[match.currentPlayerIndex];
  const livePreview = useMemo(
    () => evaluateTurnPreview(match, activePlayer, match.currentTurnDarts),
    [match, activePlayer]
  );

  const dartsLeft = Math.max(0, 3 - match.currentTurnDarts.length);
  const activeCheckout =
    match.config.mode === 'x01' && !livePreview.busted && !livePreview.legWon
      ? getCheckoutSuggestion(livePreview.previewScore, Math.max(1, dartsLeft), match.config.outMode)
      : null;

  // Target highlight for dartboard across X01, Bob's 27, Shanghai, ATC, Killer
  const boardTargetHighlight = useMemo(() => {
    if (activeCheckout?.[0]) return activeCheckout[0];
    if (match.config.mode === 'bobs27') {
      return activePlayer.trainingRound >= 21 ? 'BULL' : `D${activePlayer.trainingRound}`;
    }
    if (match.config.mode === 'shanghai') {
      return `T${activePlayer.trainingRound}`;
    }
    if (match.config.mode === 'atc') {
      return livePreview.previewScore >= 21 ? 'BULL' : `S${livePreview.previewScore}`;
    }
    if (match.config.mode === 'killer') {
      return `D${activePlayer.killerTarget}`;
    }
    return null;
  }, [activeCheckout, match.config.mode, activePlayer, livePreview.previewScore]);

  const allSessionDarts = useMemo(
    () => [
      ...match.players.flatMap((p) => p.throwsHistory),
      ...match.currentTurnDarts,
    ],
    [match.players, match.currentTurnDarts]
  );

  const hasSimulatedCam = cameras.some((c) => c.enabled && c.deviceId?.startsWith('sim-'));
  const callerProfile = getCallerProfile(settings.callerProfileId);

  const handleBoardHit = (point: BoardPointMm, segment: DartSegment) => {
    const dart: DartThrow = {
      id: `board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      segment,
      coords: point,
      source: 'board',
      timestamp: Date.now(),
    };
    if (correctingSlot !== null) {
      onCorrectDart(correctingSlot, dart);
      setCorrectingSlot(null);
    } else {
      onRecordDart(dart);
    }
  };

  const handleKeypadScore = (baseValue: number, explicitMult?: Multiplier) => {
    const mult = explicitMult ?? (baseValue === 25 ? (keypadMult >= 2 ? 2 : 1) : keypadMult);
    const segment = buildSegment(baseValue, mult);
    const coords = segmentToCoords(segment, 3);
    const dart: DartThrow = {
      id: `key-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      segment,
      coords,
      source: 'keypad',
      timestamp: Date.now(),
    };
    if (correctingSlot !== null) {
      onCorrectDart(correctingSlot, dart);
      setCorrectingSlot(null);
    } else {
      onRecordDart(dart);
    }
    setKeypadMult(1);
  };

  const modeSummary =
    match.config.mode === 'x01'
      ? `${match.config.x01Start} · ${
          match.config.outMode === 'double'
            ? 'Double Out'
            : match.config.outMode === 'master'
              ? 'Master Out'
              : 'Straight Out'
        } · First to ${match.config.legsToWin}`
      : match.config.mode === 'cricket'
        ? `${match.config.cricketVariant === 'cutthroat' ? 'Cut-Throat' : 'Standard'} Cricket`
        : match.config.mode === 'bobs27'
          ? `Bob's 27 Double Training · Round ${activePlayer.trainingRound}`
          : match.config.mode === 'shanghai'
            ? `Shanghai · Round ${activePlayer.trainingRound}/${match.config.shanghaiMaxRounds}`
            : match.config.mode === 'killer'
              ? 'Killer · Build 3 Lives'
              : match.config.mode === 'atc'
                ? `Around the Clock${match.config.atcFastTrack ? ' · Fast Track' : ''}`
                : 'Free Practice Session';

  const statusMeta = VISION_STATUS_META[visionStatus];
  const winnerPlayer = match.winnerId
    ? match.players.find((p) => p.id === match.winnerId)
    : null;
  const legWinnerPlayer =
    !winnerPlayer && match.legWinnerId
      ? match.players.find((p) => p.id === match.legWinnerId)
      : null;

  return (
    <div className="space-y-5">
      {/* Contextual Workspace Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#222B36]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="font-display font-semibold text-slate-100">{modeSummary}</span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className={`text-xs font-medium font-mono ${statusMeta.colorClass}`}>
            {statusMeta.label}
          </span>
          {settings.localBridgeEnabled && (
            <>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span
                className={`text-xs font-mono ${
                  bridgeStatus === 'connected' ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                Bridge {bridgeStatus}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={isVisionRunning ? onStopVision : onStartVision}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              isVisionRunning
                ? 'bg-rose-600/15 text-rose-300 border border-rose-500/35 hover:bg-rose-600/25'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }`}
          >
            {isVisionRunning ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" /> Stop Cameras
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" /> Start Auto-Score
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onResetEmptyBoard}
            title="Recapture empty board background reference"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-[#131820] border border-[#242D38] hover:border-[#344152] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Board
          </button>

          <button
            type="button"
            onClick={onOpenCallerVoices}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#131820] border border-[#242D38] hover:border-emerald-500/50 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {settings.voiceCallerEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>Caller: {callerProfile.name}</span>
          </button>

          <button
            type="button"
            onClick={onOpenCamerasTab}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-[#131820] border border-[#242D38] hover:border-[#344152] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Calibrate
          </button>

          {!isStandaloneInstalled && (
            <button
              type="button"
              onClick={onOpenInstallModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-sky-300 bg-sky-950/35 border border-sky-500/35 hover:bg-sky-950/60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> Install PC App
            </button>
          )}
        </div>
      </div>

      {/* Winner / Leg Complete Banner */}
      {(winnerPlayer || legWinnerPlayer) && (
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 bg-emerald-950/35 border border-emerald-500/40 rounded-xl">
          <div className="flex items-center gap-3">
            <Trophy className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <div className="text-base font-display font-semibold text-white">
                {winnerPlayer
                  ? `${winnerPlayer.name} wins the match!`
                  : `${legWinnerPlayer?.name} wins Leg ${match.legNumber}!`}
              </div>
              <div className="text-xs text-emerald-200/80">
                {match.lastAnnouncement}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {legWinnerPlayer && (
              <button
                type="button"
                onClick={onNextTurn}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Start Leg {match.legNumber + 1}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewMatch}
              className="px-4 py-2 text-xs font-semibold text-slate-100 bg-[#19212C] hover:bg-[#222D3B] border border-[#2D3A4B] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              New Match
            </button>
          </div>
        </div>
      )}

      {/* Main Two-Column Arena Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT 7 COLUMNS: Scorecards, Active 3-Dart Turn Strip, Keypad & Turn Log */}
        <div className="xl:col-span-7 space-y-5">
          {/* Player Scoreboard Grid */}
          <div
            className={`grid gap-4 ${
              match.players.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {match.players.map((player, idx) => {
              const isActive = idx === match.currentPlayerIndex && !match.winnerId;
              const displayedScore = isActive ? livePreview.previewScore : player.score;
              const threeDA = computeThreeDartAvg(player);
              const firstNine = computeFirstNineAvg(player);
              const checkoutList =
                isActive && match.config.mode === 'x01'
                  ? activeCheckout
                  : match.config.mode === 'x01'
                    ? getCheckoutSuggestion(player.score, 3, match.config.outMode)
                    : null;

              const killerLives = isActive ? livePreview.previewKillerLives : player.killerLives;
              const isKillerStatus = isActive ? livePreview.previewIsKiller : player.isKiller;
              const dblPct =
                player.doublesAttempted > 0
                  ? `${Math.round((player.doublesHit / player.doublesAttempted) * 100)}%`
                  : '—';

              return (
                <div
                  key={player.id}
                  className={`p-5 rounded-xl border transition-colors ${
                    player.eliminated
                      ? 'bg-[#101319] border-[#1E242E] opacity-55'
                      : isActive
                        ? 'bg-[#151D26] border-emerald-500/70'
                        : 'bg-[#12171F] border-[#222B36]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`text-base font-display font-semibold truncate ${
                          isActive ? 'text-white' : 'text-slate-300'
                        }`}
                      >
                        {player.name}
                      </span>
                      {player.isBot && (
                        <Bot className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-label="AI Bot" />
                      )}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                      {player.eliminated ? (
                        <span className="text-rose-400">Eliminated</span>
                      ) : isActive ? (
                        <span className="text-emerald-400 font-semibold">Throwing</span>
                      ) : (
                        <span>Waiting</span>
                      )}
                      {match.config.mode === 'x01' || match.config.mode === 'cricket' ? (
                        <>
                          <span className="mx-1.5 text-slate-600">·</span>
                          <span className="text-slate-200">
                            Legs {player.legsWon}/{match.config.legsToWin}
                          </span>
                        </>
                      ) : match.config.mode === 'killer' ? (
                        <>
                          <span className="mx-1.5 text-slate-600">·</span>
                          <span className={isKillerStatus ? 'text-rose-400 font-semibold' : 'text-slate-300'}>
                            {isKillerStatus ? 'KILLER' : `Target #${player.killerTarget}`}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  {/* Primary Broadcast Numeral */}
                  <div className="flex items-baseline justify-between gap-4">
                    <div className="font-display font-bold tabular-nums tracking-tight text-6xl sm:text-7xl leading-none text-white">
                      {match.config.mode === 'atc'
                        ? displayedScore >= 22
                          ? 'DONE'
                          : displayedScore === 21
                            ? 'BULL'
                            : displayedScore
                        : match.config.mode === 'killer'
                          ? `${killerLives}/3`
                          : displayedScore}
                    </div>

                    {checkoutList && checkoutList.length > 0 && (
                      <div className="text-right">
                        <div className="text-[11px] text-slate-400 mb-0.5">Checkout</div>
                        <div className="font-mono text-sm font-semibold text-amber-300 tabular-nums">
                          {checkoutList.join(' → ')}
                        </div>
                      </div>
                    )}

                    {match.config.mode === 'bobs27' && (
                      <div className="text-right">
                        <div className="text-[11px] text-slate-400 mb-0.5">Target Double</div>
                        <div className="font-mono text-base font-bold text-amber-300 tabular-nums">
                          {player.trainingRound >= 21 ? 'BULL' : `D${player.trainingRound}`}
                        </div>
                      </div>
                    )}

                    {match.config.mode === 'shanghai' && (
                      <div className="text-right">
                        <div className="text-[11px] text-slate-400 mb-0.5">Round Target</div>
                        <div className="font-mono text-base font-bold text-amber-300 tabular-nums">
                          #{player.trainingRound}
                        </div>
                      </div>
                    )}

                    {match.config.mode === 'killer' && (
                      <div className="text-right">
                        <div className="text-[11px] text-slate-400 mb-0.5">Assigned Sector</div>
                        <div className="font-mono text-base font-bold text-sky-300 tabular-nums">
                          #{player.killerTarget}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Clean Unboxed Metadata Strip */}
                  <div className="mt-4 pt-3 border-t border-[#222B36] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-400">
                    <span>
                      3DA <strong className="text-slate-200">{threeDA.toFixed(1)}</strong>
                    </span>
                    {match.config.mode === 'x01' && (
                      <span>
                        F9 <strong className="text-slate-200">{firstNine.toFixed(1)}</strong>
                      </span>
                    )}
                    {(match.config.mode === 'x01' || match.config.mode === 'bobs27') && (
                      <span>
                        Dbl% <strong className="text-slate-200">{dblPct}</strong>
                      </span>
                    )}
                    <span>
                      Darts <strong className="text-slate-200">{player.dartsThrown}</strong>
                    </span>
                    <span>
                      High <strong className="text-slate-200">{player.highestTurn}</strong>
                    </span>
                    {player.oneEighties > 0 && (
                      <span className="text-emerald-400">180s {player.oneEighties}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Cricket Matrix Table */}
          {match.config.mode === 'cricket' && (
            <div className="bg-[#12171F] border border-[#222B36] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#222B36] text-xs font-medium text-slate-400">
                Cricket Marks Board
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[#222B36] text-xs text-slate-400">
                      <th className="py-2 px-4 text-left font-medium">Target</th>
                      {match.players.map((p) => (
                        <th key={p.id} className="py-2 px-4 text-center font-medium">
                          {p.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {CRICKET_TARGETS.map((target) => {
                      const allClosed = match.players.every((p, idx) => {
                        const marks =
                          idx === match.currentPlayerIndex
                            ? livePreview.previewMarks[target]
                            : p.cricketMarks[target];
                        return marks >= 3;
                      });
                      return (
                        <tr
                          key={target}
                          className={`border-b border-[#1D2530] last:border-b-0 ${
                            allClosed ? 'opacity-45' : ''
                          }`}
                        >
                          <td className="py-2 px-4 font-semibold text-slate-200">
                            {target === 25 ? 'BULL' : target}
                          </td>
                          {match.players.map((p, idx) => {
                            const m =
                              idx === match.currentPlayerIndex
                                ? livePreview.previewMarks[target]
                                : p.cricketMarks[target];
                            return (
                              <td
                                key={p.id}
                                className={`py-2 px-4 text-center text-base font-bold ${
                                  m >= 3
                                    ? 'text-emerald-400'
                                    : m > 0
                                      ? 'text-sky-300'
                                      : 'text-slate-600'
                                }`}
                              >
                                {renderCricketMarkGlyph(m)}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Active 3-Dart Turn Strip + Correction Controls */}
          <div className="p-5 bg-[#12171F] border border-[#222B36] rounded-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-medium text-slate-200">
                Current Turn — <span className="text-emerald-400">{activePlayer.name}</span>
                {match.turnBusted && (
                  <span className="ml-2 text-rose-400 font-semibold">
                    {match.config.mode === 'bobs27' ? 'ELIMINATED' : 'BUST'}
                  </span>
                )}
                {match.waitingForTakeout && !match.turnBusted && !match.legWinnerId && (
                  <span className="ml-2 text-amber-300 text-xs font-mono">
                    Pull darts for next turn
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400">
                {correctingSlot !== null
                  ? `Editing Dart ${correctingSlot + 1} — click board or keypad`
                  : 'Click any dart slot to correct a camera read'}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-3">
              {[0, 1, 2].map((slotIdx) => {
                const dart = match.currentTurnDarts[slotIdx];
                const isEditing = correctingSlot === slotIdx;
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    disabled={!dart}
                    onClick={() => setCorrectingSlot(isEditing ? null : slotIdx)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      isEditing
                        ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                        : dart
                          ? 'bg-[#18202B] border-[#2C3747] hover:border-slate-400 text-white'
                          : 'bg-[#0E1218] border-[#1E2631] text-slate-600 cursor-default'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-1">
                      <span>Dart {slotIdx + 1}</span>
                      {dart?.corrected && <span className="text-amber-400">Edited</span>}
                      {dart && !dart.corrected && dart.source === 'camera' && dart.confidence && (
                        <span className="text-emerald-400">
                          {Math.round(dart.confidence * 100)}%
                        </span>
                      )}
                    </div>
                    <div className="font-display font-bold text-2xl tabular-nums leading-tight">
                      {dart ? dart.segment.label : '—'}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-400 mt-0.5">
                      {dart ? `${dart.segment.points} pts` : 'Waiting'}
                    </div>
                  </button>
                );
              })}

              <div className="p-3 rounded-lg border border-[#242D38] bg-[#0D1117] flex flex-col justify-between">
                <div className="text-[11px] font-mono text-slate-400">Turn Total</div>
                <div
                  className={`font-display font-bold text-3xl tabular-nums leading-tight ${
                    match.turnBusted
                      ? 'text-rose-400'
                      : livePreview.turnPoints >= 100
                        ? 'text-emerald-400'
                        : livePreview.turnPoints < 0
                          ? 'text-rose-400'
                          : 'text-white'
                  }`}
                >
                  {match.turnBusted && match.config.mode === 'x01'
                    ? 'BUST'
                    : livePreview.turnPoints}
                </div>
                <div className="text-xs font-mono text-slate-500">
                  {match.currentTurnDarts.length}/3 thrown
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onUndoDart}
                  disabled={match.currentTurnDarts.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#26303D] bg-[#161C26] text-slate-200 hover:bg-[#1E2633] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Undo Dart
                </button>
                <button
                  type="button"
                  onClick={() => handleKeypadScore(0, 0)}
                  disabled={
                    (match.turnComplete && correctingSlot === null) ||
                    Boolean(match.winnerId || match.legWinnerId)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#26303D] bg-[#161C26] text-slate-200 hover:bg-[#1E2633] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
                >
                  Miss / Bounce
                </button>
                <button
                  type="button"
                  onClick={() => setShowKeypad((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    showKeypad
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-[#26303D] bg-[#161C26] text-slate-200 hover:bg-[#1E2633]'
                  }`}
                >
                  <Grid2x2 className="w-3.5 h-3.5" /> {showKeypad ? 'Hide Keypad' : 'Manual Keypad'}
                </button>
                {correctingSlot !== null && (
                  <button
                    type="button"
                    onClick={() => setCorrectingSlot(null)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg bg-amber-500/20 text-amber-200 border border-amber-500/40 whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" /> Done Editing
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onNextTurn}
                disabled={Boolean(match.winnerId)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  match.waitingForTakeout || match.turnComplete
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-[#1D2633] hover:bg-[#263244] text-slate-100 border border-[#303E52]'
                }`}
              >
                {match.legWinnerId ? `Start Leg ${match.legNumber + 1}` : 'Next Turn'}{' '}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {(showKeypad || correctingSlot !== null) && (
              <div className="pt-4 border-t border-[#222B36] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 bg-[#0B0E11] border border-[#242D38] rounded-lg">
                    {(
                      [
                        { m: 1, label: 'Single' },
                        { m: 2, label: 'Double' },
                        { m: 3, label: 'Treble' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.m}
                        type="button"
                        onClick={() => setKeypadMult(item.m)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          keypadMult === item.m
                            ? item.m === 3
                              ? 'bg-emerald-600 text-white'
                              : item.m === 2
                                ? 'bg-sky-600 text-white'
                                : 'bg-[#263140] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleKeypadScore(25, 1)}
                      className="px-3 py-1.5 text-xs font-mono font-semibold rounded-md bg-emerald-950/60 border border-emerald-700/50 text-emerald-200 hover:bg-emerald-900/60"
                    >
                      25
                    </button>
                    <button
                      type="button"
                      onClick={() => handleKeypadScore(25, 2)}
                      className="px-3 py-1.5 text-xs font-mono font-semibold rounded-md bg-rose-950/60 border border-rose-700/50 text-rose-200 hover:bg-rose-900/60"
                    >
                      BULL
                    </button>
                    <button
                      type="button"
                      onClick={() => handleKeypadScore(0, 0)}
                      className="px-3 py-1.5 text-xs font-mono font-semibold rounded-md bg-[#18202B] border border-[#2A3545] text-slate-300 hover:bg-[#222C3A]"
                    >
                      MISS
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                  {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => handleKeypadScore(n)}
                      className="py-2 text-xs font-mono font-semibold rounded-md bg-[#171E28] border border-[#253040] text-slate-100 hover:border-emerald-500/60 hover:bg-[#1E2836] transition-colors tabular-nums"
                    >
                      {keypadMult === 3 ? `T${n}` : keypadMult === 2 ? `D${n}` : n}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Recent Turn Log */}
          <div className="bg-[#12171F] border border-[#222B36] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#222B36] flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-300">Recent Turns</h3>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {match.turnHistory.length} recorded
              </span>
            </div>
            {match.turnHistory.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                No completed turns yet. Start auto-scoring with cameras, click the dartboard, or
                simulate a camera throw.
              </div>
            ) : (
              <div className="max-h-52 overflow-y-auto">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[#1D2530] text-slate-500">
                      <th className="py-2 px-4 text-left font-medium">Player</th>
                      <th className="py-2 px-3 text-left font-medium">Darts</th>
                      <th className="py-2 px-3 text-right font-medium">Score</th>
                      <th className="py-2 px-4 text-right font-medium">Left / Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {match.turnHistory.slice(0, 12).map((t) => (
                      <tr
                        key={t.id}
                        className="border-b border-[#1A212C] last:border-b-0 hover:bg-[#171E28]/70"
                      >
                        <td className="py-2 px-4 font-sans text-slate-200">{t.playerName}</td>
                        <td className="py-2 px-3 text-slate-400">
                          {t.darts.map((d) => d.segment.label).join(' · ') || '—'}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-semibold ${
                            t.busted
                              ? 'text-rose-400'
                              : t.totalPoints >= 100
                                ? 'text-emerald-400'
                                : 'text-slate-100'
                          }`}
                        >
                          {t.busted && match.config.mode === 'x01' ? 'BUST' : t.totalPoints}
                        </td>
                        <td className="py-2 px-4 text-right text-slate-300">{t.remainingAfter}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT 5 COLUMNS: Precision SVG Dartboard + Live Multi-Camera Monitor Strip */}
        <div className="xl:col-span-5 space-y-5">
          <div className="p-5 bg-[#12171F] border border-[#222B36] rounded-xl">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="text-xs font-semibold text-slate-200">Optical Dartboard</div>
              <div className="flex items-center gap-1 p-0.5 bg-[#0B0E11] border border-[#222B36] rounded-lg">
                <button
                  type="button"
                  onClick={() => setShowCameraVotes((v) => !v)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    showCameraVotes
                      ? 'bg-[#222C3A] text-sky-300'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  Cam Rays
                </button>
                <button
                  type="button"
                  onClick={() => setShowHeatmap((v) => !v)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    showHeatmap
                      ? 'bg-[#222C3A] text-emerald-300'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  Heatmap ({allSessionDarts.length})
                </button>
              </div>
            </div>

            <PrecisionDartboard
              currentTurnDarts={match.currentTurnDarts}
              heatmapDarts={allSessionDarts}
              showHeatmap={showHeatmap}
              showCameraVotes={showCameraVotes}
              highlightSegmentLabel={boardTargetHighlight}
              interactive={!match.winnerId && !match.legWinnerId}
              correctingSlot={correctingSlot}
              onBoardHit={handleBoardHit}
            />
          </div>

          {/* Live Multi-Camera Strip (3-Cam Autodarts or 4-Cam Target Omni) */}
          <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <Camera className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-semibold text-slate-200">
                  Live Cameras ({enabledCameras.length} active)
                </span>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-slate-400 tabular-nums">
                  {isVisionRunning ? `${telemetry[0]?.fps ?? 0} fps` : 'Idle'}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenCamerasTab}
                className="text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
              >
                Open Live Calibration →
              </button>
            </div>

            <div
              className={`grid gap-2 ${
                enabledCameras.length >= 4 ? 'grid-cols-2' : 'grid-cols-3'
              }`}
            >
              {enabledCameras.map((cam) => {
                const slotId = cam.slotId;
                const tel = telemetry[slotId];
                return (
                  <div
                    key={slotId}
                    className="relative rounded-lg overflow-hidden bg-[#0A0D12] border border-[#222B36] aspect-[4/3]"
                  >
                    <canvas
                      ref={(el) => {
                        miniCanvasRefs.current[slotId] = el;
                        onRegisterPreviewCanvas(slotId, el, 'play-mini');
                      }}
                      width={320}
                      height={240}
                      className="w-full h-full object-cover block"
                    />
                    <div className="absolute inset-x-0 bottom-0 px-2 py-1 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span className="text-slate-200">Cam {slotId + 1}</span>
                      <span className={tel?.connected ? 'text-emerald-400' : 'text-slate-500'}>
                        {cam.deviceId?.startsWith('sim-')
                          ? 'SIM'
                          : tel?.connected
                            ? `${tel.motionLevel.toFixed(0)}%`
                            : 'OFF'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {hasSimulatedCam && (
              <div className="pt-2 border-t border-[#1E2632] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  Virtual Rig active — test real vision pipeline:
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!isVisionRunning || match.turnComplete}
                    onClick={onSimulateThrow}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-emerald-600/20 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-600/30 disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Crosshair className="w-3 h-3" /> Sim Cam Throw
                  </button>
                  <button
                    type="button"
                    disabled={!isVisionRunning}
                    onClick={onSimulateTakeout}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25 disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
                  >
                    Sim Takeout
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
