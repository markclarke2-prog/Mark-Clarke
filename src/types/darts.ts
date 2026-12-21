export type RingType =
  | 'DBULL'
  | 'SBULL'
  | 'SINGLE_INNER'
  | 'TREBLE'
  | 'SINGLE_OUTER'
  | 'DOUBLE'
  | 'MISS';

export type Multiplier = 0 | 1 | 2 | 3;

export interface BoardPointMm {
  x: number; // mm, +right, 0 at bullseye
  y: number; // mm, +down (screen coords), 0 at bullseye
}

export interface NormalizedPoint {
  x: number; // 0..1 normalized image coordinate
  y: number; // 0..1 normalized image coordinate
}

export interface DartSegment {
  label: string; // e.g., "T20", "D16", "S5", "BULL", "25", "MISS"
  baseValue: number; // 1..20, 25, or 0
  multiplier: Multiplier;
  points: number; // 0..60
  ring: RingType;
}

export interface CameraVote {
  cameraId: number;
  point: BoardPointMm;
  confidence: number;
  accepted: boolean;
}

export interface DartThrow {
  id: string;
  segment: DartSegment;
  coords: BoardPointMm;
  source: 'camera' | 'board' | 'keypad' | 'bot' | 'bridge';
  timestamp: number;
  confidence?: number;
  cameraVotes?: CameraVote[];
  corrected?: boolean;
}

export type GameMode = 'x01' | 'cricket' | 'atc' | 'bobs27' | 'shanghai' | 'killer' | 'practice';
export type X01StartScore = 301 | 501 | 701 | 1001;
export type InMode = 'straight' | 'double';
export type OutMode = 'straight' | 'double' | 'master';
export type CricketVariant = 'standard' | 'cutthroat';

export interface GameConfig {
  mode: GameMode;
  x01Start: X01StartScore;
  inMode: InMode;
  outMode: OutMode;
  legsToWin: number;
  cricketVariant: CricketVariant;
  atcFastTrack: boolean; // doubles skip 2, trebles skip 3
  bobs27IncludeBull: boolean;
  shanghaiMaxRounds: number; // 7 or 20
}

export interface PlayerConfig {
  id: string;
  name: string;
  isBot: boolean;
  botAverage: number; // target 3-dart average (e.g., 45, 60, 75, 90)
}

export interface CricketMarks {
  20: number;
  19: number;
  18: number;
  17: number;
  16: number;
  15: number;
  25: number;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  botAverage: number;
  score: number; // remaining in X01, points in Cricket/Shanghai/Bob's 27, target in ATC, lives in Killer
  hasCheckedIn: boolean;
  legsWon: number;
  cricketMarks: CricketMarks;
  // Bob's 27 & Shanghai & Killer state
  trainingRound: number; // Bob's 27 (1..21), Shanghai (1..20)
  eliminated: boolean;
  killerTarget: number; // assigned sector 1..20 in Killer
  killerLives: number; // 0..3
  isKiller: boolean;
  // Stats
  dartsThrown: number;
  totalPointsScored: number;
  firstNinePoints: number;
  firstNineDarts: number;
  tons: number; // 100-139
  tonForties: number; // 140-179
  oneEighties: number; // 180
  highestTurn: number;
  highestCheckout: number;
  checkoutAttempts: number;
  checkoutsHit: number;
  doublesAttempted: number;
  doublesHit: number;
  throwsHistory: DartThrow[];
}

export interface TurnRecord {
  id: string;
  playerId: string;
  playerName: string;
  turnNumber: number;
  legNumber: number;
  darts: DartThrow[];
  totalPoints: number;
  busted: boolean;
  remainingAfter: number;
  timestamp: number;
}

export interface MatchState {
  id: string;
  startedAt: number;
  config: GameConfig;
  players: PlayerState[];
  currentPlayerIndex: number;
  legNumber: number;
  legStarterIndex: number;
  currentTurnDarts: DartThrow[];
  turnBusted: boolean;
  turnComplete: boolean;
  waitingForTakeout: boolean;
  winnerId: string | null;
  legWinnerId: string | null;
  turnHistory: TurnRecord[];
  lastAnnouncement: string;
}

export interface SavedMatchSummary {
  id: string;
  date: number;
  mode: GameMode;
  modeLabel: string;
  winnerName: string;
  players: Array<{
    name: string;
    isBot: boolean;
    legsWon: number;
    threeDartAvg: number;
    highestTurn: number;
    oneEighties: number;
    dartsThrown: number;
    highestCheckout: number;
  }>;
  totalDarts: number;
}

// Vision & Camera System Types (Supports 3-Cam Autodarts & 4-Cam Target Omni Ring layouts)
export type CameraSlotId = 0 | 1 | 2 | 3;

export type BoardVisionStatus =
  | 'stopped'
  | 'ready'
  | 'motion'
  | 'stabilizing'
  | 'takeout'
  | 'calibrating';

export interface CameraCalibration {
  // 5 calibration points in normalized [0..1] image space:
  // [0]: 20/1 outer double, [1]: 6/10 outer double, [2]: 3/19 outer double,
  // [3]: 11/14 outer double, [4]: Bullseye center (0, 0)
  points: [
    NormalizedPoint,
    NormalizedPoint,
    NormalizedPoint,
    NormalizedPoint,
    NormalizedPoint
  ];
  lensK1: number; // radial barrel distortion coefficient (-0.35..+0.15; 0 = rectilinear, -0.18 = OV9732 wide-angle)
  calibrated: boolean;
  reprojectionErrorMm: number;
  updatedAt: number;
}

export interface CameraSlotConfig {
  slotId: CameraSlotId;
  label: string;
  mountAngleDeg: number; // 15/135/255 (3-cam offset) or 45/135/225/315 (4-cam Omni)
  deviceId: string | null; // null = unassigned, "sim-0".."sim-3" = simulated rig
  enabled: boolean;
  resolution: '640x480' | '1280x720';
  mirror: boolean;
  calibration: CameraCalibration;
}

export interface VisionSettings {
  motionThreshold: number; // pixel diff threshold (16..70)
  minBlobPixels: number; // minimum changed pixels to count as a dart (15..250)
  settleTimeMs: number; // ms to wait after motion stops before scoring (180..900)
  takeoutMotionRatio: number; // % of board ROI in motion to trigger takeout awareness
  shadowSuppression: boolean; // chromatic ratio shadow rejection (Scolia/OpenCV style)
  boardRotationOffsetDeg: number; // fine spider rotation trim (-5..+5 deg)
  autoNextTurnOnTakeout: boolean;
  showWireOverlay: boolean;
  showDiffMask: boolean;
  voiceCallerEnabled: boolean;
  callerProfileId: string;
  callerSystemVoiceName: string; // '' = auto-match best voice for character
  soundEffectsEnabled: boolean;
  localBridgeUrl: string; // e.g., http://localhost:3180
  localBridgeEnabled: boolean;
}

export interface CameraLiveTelemetry {
  slotId: CameraSlotId;
  connected: boolean;
  fps: number;
  motionLevel: number; // 0..100
  diffPixels: number;
  lastTipMm: BoardPointMm | null;
  lastConfidence: number;
  error: string | null;
}

export interface AccuracyBenchmarkSample {
  targetLabel: string;
  expectedMm: BoardPointMm;
  detectedMm: BoardPointMm | null;
  detectedLabel: string;
  errorMm: number | null;
  segmentMatched: boolean;
  agreeingCameras: number;
  confidence: number;
}

export interface AccuracyBenchmarkReport {
  timestamp: number;
  activeCameras: number;
  totalTests: number;
  exactSegmentMatches: number;
  segmentAccuracyPct: number;
  meanErrorMm: number;
  medianErrorMm: number;
  maxErrorMm: number;
  wireEdgeMatches: number;
  wireEdgeTotal: number;
  samples: AccuracyBenchmarkSample[];
}
