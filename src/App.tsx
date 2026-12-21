/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { BoardAnalyticsView } from './components/BoardAnalyticsView';
import { CallerVoiceModal } from './components/CallerVoiceModal';
import { CameraWorkbenchView } from './components/CameraWorkbenchView';
import { HistoryView } from './components/HistoryView';
import { LiveScoringView } from './components/LiveScoringView';
import { NewMatchModal } from './components/NewMatchModal';
import {
  OfflineIndicator,
  StandaloneInstallModal,
} from './components/StandaloneInstallModal';
import {
  buildMatchSummary,
  commitTurn,
  correctTurnDart,
  createMatch,
  evaluateTurnPreview,
  generateBotThrow,
  recordDart,
  undoLastDart,
} from './game/scoringEngine';
import { usePWAInstall } from './hooks/usePWAInstall';
import type {
  CameraSlotConfig,
  CameraSlotId,
  DartThrow,
  GameConfig,
  MatchState,
  NormalizedPoint,
  PlayerConfig,
  SavedMatchSummary,
  VisionSettings,
} from './types/darts';
import { playDartSound, speakCallerEvent } from './utils/audioCaller';
import type { CallerEventType } from './utils/callerVoiceBank';
import {
  createDefaultCameras,
  loadCameras,
  loadMatchHistory,
  loadVisionSettings,
  saveCameras,
  saveMatchHistory,
  saveVisionSettings,
} from './utils/storage';
import { buildBoardHomographies, defaultCalibrationPoints } from './vision/homography';
import { useVisionSystem } from './vision/useVisionSystem';

type ActiveTab = 'play' | 'cameras' | 'board' | 'history';

const DEFAULT_GAME_CONFIG: GameConfig = {
  mode: 'x01',
  x01Start: 501,
  inMode: 'straight',
  outMode: 'double',
  legsToWin: 3,
  cricketVariant: 'standard',
  atcFastTrack: false,
  bobs27IncludeBull: false,
  shanghaiMaxRounds: 20,
};

const DEFAULT_PLAYERS: PlayerConfig[] = [
  { id: 'p1', name: 'Player 1', isBot: false, botAverage: 60 },
  { id: 'p2', name: 'Autodart Bot', isBot: true, botAverage: 60 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('play');
  const [showNewMatchModal, setShowNewMatchModal] = useState<boolean>(false);
  const [showCallerModal, setShowCallerModal] = useState<boolean>(false);
  const [showInstallModal, setShowInstallModal] = useState<boolean>(false);

  const [cameras, setCameras] = useState<CameraSlotConfig[]>(() => loadCameras());
  const [settings, setSettings] = useState<VisionSettings>(() => loadVisionSettings());
  const [history, setHistory] = useState<SavedMatchSummary[]>(() => loadMatchHistory());

  const [lastPlayerConfigs, setLastPlayerConfigs] = useState<PlayerConfig[]>(DEFAULT_PLAYERS);
  const [match, setMatch] = useState<MatchState>(() =>
    createMatch(DEFAULT_GAME_CONFIG, DEFAULT_PLAYERS)
  );
  const [lastCameraDart, setLastCameraDart] = useState<DartThrow | null>(null);

  const { isInstalled } = usePWAInstall();
  const savedMatchIdsRef = useRef<Set<string>>(new Set());
  const activeTabRef = useRef<ActiveTab>(activeTab);
  activeTabRef.current = activeTab;

  useEffect(() => {
    saveCameras(cameras);
  }, [cameras]);

  useEffect(() => {
    saveVisionSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveMatchHistory(history);
  }, [history]);

  useEffect(() => {
    if (match.winnerId && !savedMatchIdsRef.current.has(match.id)) {
      savedMatchIdsRef.current.add(match.id);
      const summary = buildMatchSummary(match);
      setHistory((prev) => [summary, ...prev]);
    }
  }, [match]);

  // Drive Simpsons / Comedy / Mastercaller voice bank + SFX on dart throws
  const announceDartOutcome = useCallback(
    (nextState: MatchState, dart: DartThrow) => {
      if (settings.soundEffectsEnabled) {
        if (nextState.winnerId || nextState.legWinnerId) {
          playDartSound('checkout');
        } else if (nextState.turnBusted) {
          playDartSound('bust');
        } else if (dart.segment.ring === 'DBULL' || dart.segment.ring === 'SBULL') {
          playDartSound('bull');
        } else if (dart.segment.ring === 'TREBLE') {
          playDartSound('treble');
        } else {
          playDartSound('hit');
        }
      }

      if (!settings.voiceCallerEnabled) return;

      const activePlayer = nextState.players[nextState.currentPlayerIndex];
      const evalTurn = evaluateTurnPreview(nextState, activePlayer, nextState.currentTurnDarts);

      let event: CallerEventType | null = null;
      if (evalTurn.instantShanghai) {
        event = 'shanghai';
      } else if (nextState.winnerId) {
        event = 'match_win';
      } else if (nextState.legWinnerId) {
        event = 'leg_win';
      } else if (nextState.turnBusted) {
        event = 'bust';
      } else if (nextState.currentTurnDarts.length === 3) {
        const pts = evalTurn.turnPoints;
        if (pts === 180) event = 'score_180';
        else if (pts >= 140) event = 'score_140_plus';
        else if (pts >= 100) event = 'score_100_plus';
        else if (pts === 26) event = 'score_26';
        else if (pts >= 60) event = 'score_60_plus';
        else if (pts === 0) event = 'score_zero';
        else event = 'score_low';
      } else if (dart.segment.ring === 'DBULL') {
        event = 'bull';
      } else if (dart.segment.ring === 'SBULL') {
        event = 'outer_bull';
      } else if (dart.segment.ring === 'MISS') {
        event = 'miss';
      }

      if (event) {
        speakCallerEvent(event, settings.callerProfileId, settings.callerSystemVoiceName, {
          score: evalTurn.turnPoints,
          player: activePlayer.name,
        });
      }
    },
    [
      settings.soundEffectsEnabled,
      settings.voiceCallerEnabled,
      settings.callerProfileId,
      settings.callerSystemVoiceName,
    ]
  );

  const handleRecordDart = useCallback(
    (dart: DartThrow) => {
      if (dart.source === 'camera' || dart.source === 'bridge') {
        setLastCameraDart(dart);
      }
      // If user is on the Board Accuracy Play Test tab, feed camera throws to Play Test without polluting the active match
      if (activeTabRef.current === 'board' && dart.source === 'camera') {
        if (settings.soundEffectsEnabled) playDartSound('hit');
        return;
      }
      setMatch((prev) => {
        const next = recordDart(prev, dart);
        if (next !== prev) {
          announceDartOutcome(next, dart);
        }
        return next;
      });
    },
    [announceDartOutcome, settings.soundEffectsEnabled]
  );

  const handleCorrectDart = useCallback((slotIndex: number, replacement: DartThrow) => {
    setMatch((prev) => correctTurnDart(prev, slotIndex, replacement));
  }, []);

  const handleUndoDart = useCallback(() => {
    setMatch((prev) => undoLastDart(prev));
  }, []);

  const handleNextTurn = useCallback(() => {
    if (settings.soundEffectsEnabled) {
      playDartSound('takeout');
    }
    setMatch((prev) => commitTurn(prev));
  }, [settings.soundEffectsEnabled]);

  // Real-time Multi-Camera Computer Vision Engine (live USB feeds open immediately in Calibration!)
  const vision = useVisionSystem({
    cameras,
    settings,
    previewActive: activeTab === 'cameras',
    onDartDetected: handleRecordDart,
    onTakeoutDetected: handleNextTurn,
    waitingForTakeout: match.waitingForTakeout,
    currentTurnDartCount: match.currentTurnDarts.length,
  });

  // Automatic AI Bot turn progression
  useEffect(() => {
    const activePlayer = match.players[match.currentPlayerIndex];
    if (!activePlayer?.isBot || match.winnerId || match.legWinnerId) return;

    if (match.turnComplete) {
      const t = window.setTimeout(() => {
        setMatch((prev) => commitTurn(prev));
      }, 950);
      return () => window.clearTimeout(t);
    }

    const t = window.setTimeout(() => {
      setMatch((prev) => {
        const cur = prev.players[prev.currentPlayerIndex];
        if (!cur?.isBot || prev.turnComplete || prev.winnerId || prev.legWinnerId) return prev;
        const botDart = generateBotThrow(prev, cur);
        const next = recordDart(prev, botDart);
        announceDartOutcome(next, botDart);
        return next;
      });
    }, 680);

    return () => window.clearTimeout(t);
  }, [match, announceDartOutcome]);

  // Camera & 5-Point Calibration state updaters
  const handleUpdateCamera = useCallback(
    (slotId: CameraSlotId, patch: Partial<CameraSlotConfig>) => {
      setCameras((prev) =>
        prev.map((cam) => (cam.slotId === slotId ? { ...cam, ...patch } : cam))
      );
    },
    []
  );

  const handleUpdateCalibrationPoint = useCallback(
    (slotId: CameraSlotId, anchorIndex: 0 | 1 | 2 | 3 | 4, point: NormalizedPoint) => {
      setCameras((prev) =>
        prev.map((cam) => {
          if (cam.slotId !== slotId) return cam;
          const nextPoints = [...cam.calibration.points] as [
            NormalizedPoint,
            NormalizedPoint,
            NormalizedPoint,
            NormalizedPoint,
            NormalizedPoint
          ];
          nextPoints[anchorIndex] = point;
          const h = buildBoardHomographies(nextPoints, cam.calibration.lensK1);
          return {
            ...cam,
            calibration: {
              ...cam.calibration,
              points: nextPoints,
              calibrated: Boolean(h),
              reprojectionErrorMm: h ? h.reprojectionErrorMm : 99.9,
              updatedAt: Date.now(),
            },
          };
        })
      );
    },
    []
  );

  const handleUpdateLensK1 = useCallback((slotId: CameraSlotId, lensK1: number) => {
    setCameras((prev) =>
      prev.map((cam) => {
        if (cam.slotId !== slotId) return cam;
        const h = buildBoardHomographies(cam.calibration.points, lensK1);
        return {
          ...cam,
          calibration: {
            ...cam.calibration,
            lensK1,
            calibrated: Boolean(h),
            reprojectionErrorMm: h ? h.reprojectionErrorMm : 99.9,
            updatedAt: Date.now(),
          },
        };
      })
    );
  }, []);

  const handleResetCalibration = useCallback((slotId: CameraSlotId) => {
    setCameras((prev) =>
      prev.map((cam) => {
        if (cam.slotId !== slotId) return cam;
        const pts = defaultCalibrationPoints(cam.mountAngleDeg);
        const h = buildBoardHomographies(pts, 0);
        return {
          ...cam,
          calibration: {
            points: pts,
            lensK1: 0,
            calibrated: Boolean(h),
            reprojectionErrorMm: h ? h.reprojectionErrorMm : 0,
            updatedAt: Date.now(),
          },
        };
      })
    );
  }, []);

  const handleApplyVirtualRig = useCallback((layout: '3cam' | '4cam') => {
    setCameras(createDefaultCameras(layout));
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<VisionSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleStartNewMatch = (config: GameConfig, playerConfigs: PlayerConfig[]) => {
    setLastPlayerConfigs(playerConfigs);
    setMatch(createMatch(config, playerConfigs));
    setShowNewMatchModal(false);
    setActiveTab('play');
    vision.resetEmptyBoardReference();
    if (settings.voiceCallerEnabled) {
      speakCallerEvent('game_on', settings.callerProfileId, settings.callerSystemVoiceName);
    }
  };

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'play', label: 'Play' },
    { id: 'cameras', label: 'Cameras' },
    { id: 'board', label: 'Play Test' },
    { id: 'history', label: 'History' },
  ];

  return (
    <div className="min-h-screen bg-[#0B0E11] text-[#F1F5F9] flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#0B0E11]/95 backdrop-blur-sm border-b border-[#1E2631]">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('play')}
            className="text-lg font-display font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            AutoDart Vision
          </button>

          {/* Zone 2: 4 Clean Single-Line Navigation Links */}
          <nav aria-label="Primary navigation" className="flex items-center gap-6 sm:gap-8">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[19px] h-0.5 bg-emerald-500" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setShowNewMatchModal(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Match
            </button>
          </div>
        </div>
      </header>

      {/* Main Desktop Viewport Container */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 py-6">
        {activeTab === 'play' && (
          <LiveScoringView
            match={match}
            cameras={cameras}
            telemetry={vision.telemetry}
            settings={settings}
            isVisionRunning={vision.isRunning}
            visionStatus={vision.visionStatus}
            bridgeStatus={vision.bridgeStatus}
            isStandaloneInstalled={isInstalled}
            onStartVision={vision.startVision}
            onStopVision={vision.stopVision}
            onResetEmptyBoard={vision.resetEmptyBoardReference}
            onRegisterPreviewCanvas={vision.registerPreviewCanvas}
            onSimulateThrow={() => vision.simulateCameraDartThrow()}
            onSimulateTakeout={vision.simulateCameraTakeout}
            onRecordDart={handleRecordDart}
            onCorrectDart={handleCorrectDart}
            onUndoDart={handleUndoDart}
            onNextTurn={handleNextTurn}
            onOpenCallerVoices={() => setShowCallerModal(true)}
            onOpenInstallModal={() => setShowInstallModal(true)}
            onOpenNewMatch={() => setShowNewMatchModal(true)}
            onOpenCamerasTab={() => setActiveTab('cameras')}
          />
        )}

        {activeTab === 'cameras' && (
          <CameraWorkbenchView
            cameras={cameras}
            devices={vision.devices}
            telemetry={vision.telemetry}
            settings={settings}
            permissionError={vision.permissionError}
            isVisionRunning={vision.isRunning}
            visionStatus={vision.visionStatus}
            bridgeStatus={vision.bridgeStatus}
            onUpdateCamera={handleUpdateCamera}
            onUpdateCalibrationPoint={handleUpdateCalibrationPoint}
            onUpdateLensK1={handleUpdateLensK1}
            onResetCalibration={handleResetCalibration}
            onUpdateSettings={handleUpdateSettings}
            onScanPhysicalCameras={vision.scanPhysicalCameras}
            onStartVision={vision.startVision}
            onStopVision={vision.stopVision}
            onResetEmptyBoard={vision.resetEmptyBoardReference}
            onRegisterPreviewCanvas={vision.registerPreviewCanvas}
            onSimulateThrow={() => vision.simulateCameraDartThrow()}
            onSimulateTakeout={vision.simulateCameraTakeout}
            onApplyVirtualRig={handleApplyVirtualRig}
            onOpenPlayTest={() => setActiveTab('board')}
          />
        )}

        {activeTab === 'board' && (
          <BoardAnalyticsView
            match={match}
            cameras={cameras}
            settings={settings}
            isVisionRunning={vision.isRunning}
            lastCameraDart={lastCameraDart}
            onStartVision={vision.startVision}
            onSimulateCameraDartAt={(pt) => vision.simulateCameraDartThrow(pt)}
            onSimulateTakeout={vision.simulateCameraTakeout}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            history={history}
            onClearHistory={() => setHistory([])}
            onStartNewMatch={() => setShowNewMatchModal(true)}
          />
        )}
      </main>

      {/* Modals */}
      {showNewMatchModal && (
        <NewMatchModal
          initialConfig={match.config}
          initialPlayers={lastPlayerConfigs}
          onStartMatch={handleStartNewMatch}
          onClose={() => setShowNewMatchModal(false)}
        />
      )}

      {showCallerModal && (
        <CallerVoiceModal
          selectedProfileId={settings.callerProfileId}
          selectedSystemVoice={settings.callerSystemVoiceName}
          voiceEnabled={settings.voiceCallerEnabled}
          sfxEnabled={settings.soundEffectsEnabled}
          onSelectProfile={(callerProfileId) => handleUpdateSettings({ callerProfileId })}
          onSelectSystemVoice={(callerSystemVoiceName) =>
            handleUpdateSettings({ callerSystemVoiceName })
          }
          onToggleVoice={(voiceCallerEnabled) => handleUpdateSettings({ voiceCallerEnabled })}
          onToggleSfx={(soundEffectsEnabled) => handleUpdateSettings({ soundEffectsEnabled })}
          onClose={() => setShowCallerModal(false)}
        />
      )}

      {showInstallModal && (
        <StandaloneInstallModal
          cameras={cameras}
          settings={settings}
          onImportBackup={(nextCams, nextSettings) => {
            setCameras(nextCams);
            setSettings(nextSettings);
          }}
          onClose={() => setShowInstallModal(false)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
