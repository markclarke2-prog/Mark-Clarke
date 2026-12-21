import type {
  CricketMarks,
  DartThrow,
  GameConfig,
  MatchState,
  PlayerConfig,
  PlayerState,
  SavedMatchSummary,
  TurnRecord,
} from '../types/darts';
import { coordsToDartSegment, parseSegmentLabel, segmentToCoords } from './boardGeometry';
import { getCheckoutSuggestion } from './checkouts';

export const CRICKET_TARGETS = [20, 19, 18, 17, 16, 15, 25] as const;
export type CricketTarget = (typeof CRICKET_TARGETS)[number];

export function emptyCricketMarks(): CricketMarks {
  return { 20: 0, 19: 0, 18: 0, 17: 0, 16: 0, 15: 0, 25: 0 };
}

function initialPlayerScore(config: GameConfig): number {
  switch (config.mode) {
    case 'x01':
      return config.x01Start;
    case 'bobs27':
      return 27;
    case 'cricket':
    case 'shanghai':
    case 'practice':
      return 0;
    case 'atc':
      return 1;
    case 'killer':
      return 0; // lives tracked in killerLives (0..3)
  }
}

/**
 * Assign distinct Killer sector numbers evenly spaced around the board (e.g. 20, 14, 15, 16)
 */
const KILLER_DEFAULT_SECTORS = [20, 19, 18, 17];

export function createMatch(config: GameConfig, playerConfigs: PlayerConfig[]): MatchState {
  const players: PlayerState[] = playerConfigs.map((p, idx) => ({
    id: p.id,
    name: p.name.trim() || 'Player',
    isBot: p.isBot,
    botAverage: p.botAverage,
    score: initialPlayerScore(config),
    hasCheckedIn: config.inMode === 'straight',
    legsWon: 0,
    cricketMarks: emptyCricketMarks(),
    trainingRound: 1,
    eliminated: false,
    killerTarget: KILLER_DEFAULT_SECTORS[idx % KILLER_DEFAULT_SECTORS.length],
    killerLives: 0,
    isKiller: false,
    dartsThrown: 0,
    totalPointsScored: 0,
    firstNinePoints: 0,
    firstNineDarts: 0,
    tons: 0,
    tonForties: 0,
    oneEighties: 0,
    highestTurn: 0,
    highestCheckout: 0,
    checkoutAttempts: 0,
    checkoutsHit: 0,
    doublesAttempted: 0,
    doublesHit: 0,
    throwsHistory: [],
  }));

  return {
    id: `match-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    startedAt: Date.now(),
    config,
    players,
    currentPlayerIndex: 0,
    legNumber: 1,
    legStarterIndex: 0,
    currentTurnDarts: [],
    turnBusted: false,
    turnComplete: false,
    waitingForTakeout: false,
    winnerId: null,
    legWinnerId: null,
    turnHistory: [],
    lastAnnouncement: 'Game on!',
  };
}

function isFinishingOutDartValid(dart: DartThrow, outMode: GameConfig['outMode']): boolean {
  if (outMode === 'straight') return true;
  if (outMode === 'double') {
    return dart.segment.ring === 'DOUBLE' || dart.segment.ring === 'DBULL';
  }
  return (
    dart.segment.ring === 'DOUBLE' ||
    dart.segment.ring === 'TREBLE' ||
    dart.segment.ring === 'DBULL'
  );
}

export interface TurnEvaluation {
  previewScore: number;
  previewCheckedIn: boolean;
  previewMarks: CricketMarks;
  opponentPointsAdded: Record<string, number>;
  opponentKillerLivesDelta: Record<string, number>;
  previewKillerLives: number;
  previewIsKiller: boolean;
  previewRound: number;
  previewEliminated: boolean;
  turnPoints: number;
  busted: boolean;
  legWon: boolean;
  instantShanghai: boolean;
  checkoutAttemptsInTurn: number;
  doublesAttemptedInTurn: number;
  doublesHitInTurn: number;
}

/**
 * Pure turn evaluator across all 7 game modes:
 * X01, Cricket, Around the Clock, Bob's 27, Shanghai, Killer, and Practice.
 */
export function evaluateTurnPreview(
  state: MatchState,
  player: PlayerState,
  darts: DartThrow[]
): TurnEvaluation {
  const { config } = state;

  const baseResult: TurnEvaluation = {
    previewScore: player.score,
    previewCheckedIn: player.hasCheckedIn,
    previewMarks: { ...player.cricketMarks },
    opponentPointsAdded: {},
    opponentKillerLivesDelta: {},
    previewKillerLives: player.killerLives,
    previewIsKiller: player.isKiller,
    previewRound: player.trainingRound,
    previewEliminated: player.eliminated,
    turnPoints: 0,
    busted: false,
    legWon: false,
    instantShanghai: false,
    checkoutAttemptsInTurn: 0,
    doublesAttemptedInTurn: 0,
    doublesHitInTurn: 0,
  };

  if (config.mode === 'x01') {
    let remaining = player.score;
    let checkedIn = player.hasCheckedIn;
    let busted = false;
    let legWon = false;
    let turnPoints = 0;
    let checkoutAttemptsInTurn = 0;
    let doublesAttemptedInTurn = 0;
    let doublesHitInTurn = 0;

    for (const dart of darts) {
      if (busted || legWon) break;

      if (remaining <= 50 && getCheckoutSuggestion(remaining, 1, config.outMode)) {
        checkoutAttemptsInTurn += 1;
        doublesAttemptedInTurn += 1;
      }

      if (!checkedIn) {
        if (dart.segment.ring === 'DOUBLE' || dart.segment.ring === 'DBULL') {
          checkedIn = true;
          doublesHitInTurn += 1;
        } else {
          continue;
        }
      }

      const nextRem = remaining - dart.segment.points;
      if (nextRem < 0) {
        busted = true;
        break;
      }
      if (nextRem === 0) {
        if (isFinishingOutDartValid(dart, config.outMode)) {
          remaining = 0;
          turnPoints += dart.segment.points;
          doublesHitInTurn += 1;
          legWon = true;
        } else {
          busted = true;
        }
        break;
      }
      if (nextRem === 1 && config.outMode !== 'straight') {
        busted = true;
        break;
      }

      remaining = nextRem;
      turnPoints += dart.segment.points;
    }

    return {
      ...baseResult,
      previewScore: busted ? player.score : remaining,
      previewCheckedIn: busted ? player.hasCheckedIn : checkedIn,
      turnPoints: busted ? 0 : turnPoints,
      busted,
      legWon,
      checkoutAttemptsInTurn,
      doublesAttemptedInTurn,
      doublesHitInTurn,
    };
  }

  if (config.mode === 'cricket') {
    const marks: CricketMarks = { ...player.cricketMarks };
    let score = player.score;
    const opponentPointsAdded: Record<string, number> = {};
    let turnPoints = 0;

    for (const dart of darts) {
      const target = dart.segment.baseValue as CricketTarget;
      if (!CRICKET_TARGETS.includes(target)) continue;

      const added = dart.segment.multiplier;
      const before = marks[target];
      const after = before + added;
      marks[target] = Math.min(3, after);

      const overflow = Math.max(0, after - 3);
      if (overflow > 0) {
        const otherPlayers = state.players.filter((p) => p.id !== player.id);
        const allOthersClosed =
          otherPlayers.length > 0 && otherPlayers.every((op) => op.cricketMarks[target] >= 3);

        if (!allOthersClosed) {
          const pts = overflow * target;
          if (config.cricketVariant === 'standard') {
            score += pts;
            turnPoints += pts;
          } else {
            for (const op of otherPlayers) {
              if (op.cricketMarks[target] < 3) {
                opponentPointsAdded[op.id] = (opponentPointsAdded[op.id] || 0) + pts;
              }
            }
            turnPoints += pts;
          }
        }
      }
    }

    const allClosed = CRICKET_TARGETS.every((t) => marks[t] >= 3);
    let legWon = false;
    if (allClosed) {
      if (state.players.length === 1) {
        legWon = true;
      } else if (config.cricketVariant === 'standard') {
        const maxOpp = Math.max(
          ...state.players.filter((p) => p.id !== player.id).map((p) => p.score)
        );
        legWon = score >= maxOpp;
      } else {
        const minOpp = Math.min(
          ...state.players
            .filter((p) => p.id !== player.id)
            .map((p) => p.score + (opponentPointsAdded[p.id] || 0))
        );
        legWon = score <= minOpp;
      }
    }

    return {
      ...baseResult,
      previewScore: score,
      previewMarks: marks,
      opponentPointsAdded,
      turnPoints,
      legWon,
    };
  }

  if (config.mode === 'atc') {
    let target = player.score;
    let hits = 0;
    let legWon = false;

    for (const dart of darts) {
      if (legWon) break;
      if (target <= 20) {
        if (dart.segment.baseValue === target) {
          const step = config.atcFastTrack ? dart.segment.multiplier : 1;
          target = Math.min(21, target + step);
          hits += step;
        }
      } else if (target === 21) {
        if (dart.segment.baseValue === 25) {
          target = 22;
          hits += 1;
          legWon = true;
        }
      }
    }

    return {
      ...baseResult,
      previewScore: target,
      turnPoints: hits,
      legWon,
    };
  }

  // BOB'S 27 (Pro Double Training from Scolia / Target DartCounter)
  if (config.mode === 'bobs27') {
    const round = player.trainingRound; // 1..20, or 21 = DBULL
    const maxRounds = config.bobs27IncludeBull ? 21 : 20;
    const targetVal = round <= 20 ? round : 25;
    const doublePts = targetVal * 2;

    let hits = 0;
    for (const dart of darts) {
      if (round <= 20 && dart.segment.ring === 'DOUBLE' && dart.segment.baseValue === round) {
        hits++;
      } else if (round === 21 && dart.segment.ring === 'DBULL') {
        hits++;
      }
    }

    // Add double value for each hit; if all 3 darts missed, subtract double value!
    let delta = hits * doublePts;
    if (darts.length >= 3 && hits === 0) {
      delta = -doublePts;
    }

    const nextScore = player.score + delta;
    const eliminated = darts.length >= 3 && nextScore <= 0;
    const completedAll = darts.length >= 3 && !eliminated && round >= maxRounds;

    return {
      ...baseResult,
      previewScore: nextScore,
      previewRound: darts.length >= 3 ? Math.min(maxRounds + 1, round + 1) : round,
      previewEliminated: eliminated,
      turnPoints: delta,
      busted: eliminated,
      legWon: completedAll,
      doublesAttemptedInTurn: darts.length,
      doublesHitInTurn: hits,
    };
  }

  // SHANGHAI (Rounds 1..7 or 1..20; S+D+T on target number in 1 visit = instant win!)
  if (config.mode === 'shanghai') {
    const round = player.trainingRound;
    let pts = 0;
    let hitS = false;
    let hitD = false;
    let hitT = false;

    for (const dart of darts) {
      if (dart.segment.baseValue === round) {
        pts += dart.segment.points;
        if (dart.segment.multiplier === 1) hitS = true;
        if (dart.segment.multiplier === 2) hitD = true;
        if (dart.segment.multiplier === 3) hitT = true;
      }
    }

    const instantShanghai = hitS && hitD && hitT;
    const nextScore = player.score + pts;
    const maxRounds = config.shanghaiMaxRounds || 20;
    const finishedLastRound = darts.length >= 3 && round >= maxRounds;

    let legWon = instantShanghai;
    if (finishedLastRound && !legWon) {
      if (state.players.length === 1) {
        legWon = true;
      } else {
        const allOthersDone = state.players
          .filter((p) => p.id !== player.id)
          .every((p) => p.trainingRound > maxRounds);
        if (allOthersDone) {
          const maxOther = Math.max(
            ...state.players.filter((p) => p.id !== player.id).map((p) => p.score)
          );
          legWon = nextScore >= maxOther;
        }
      }
    }

    return {
      ...baseResult,
      previewScore: nextScore,
      previewRound: darts.length >= 3 ? round + 1 : round,
      turnPoints: pts,
      instantShanghai,
      legWon,
    };
  }

  // KILLER (Target DartCounter / Omni pub & multiplayer favorite)
  if (config.mode === 'killer') {
    let myLives = player.killerLives;
    let isKiller = player.isKiller;
    const oppDelta: Record<string, number> = {};
    let hitsScored = 0;

    for (const dart of darts) {
      if (dart.segment.baseValue === player.killerTarget) {
        // Hitting own number builds up to 3 lives -> becomes Killer!
        const gain = dart.segment.multiplier;
        myLives = Math.min(3, myLives + gain);
        if (myLives >= 3) isKiller = true;
        hitsScored += gain;
      } else if (isKiller) {
        // As a Killer, hitting an opponent's number knocks off their lives!
        const victim = state.players.find(
          (p) => p.id !== player.id && !p.eliminated && p.killerTarget === dart.segment.baseValue
        );
        if (victim) {
          const dmg = dart.segment.multiplier;
          oppDelta[victim.id] = (oppDelta[victim.id] || 0) - dmg;
          hitsScored += dmg;
        }
      }
    }

    // Check if all other players are knocked out (lives <= 0 after having started or knocked down)
    const remainingOpponents = state.players.filter((p) => {
      if (p.id === player.id) return false;
      if (p.eliminated) return false;
      const newLives = p.killerLives + (oppDelta[p.id] || 0);
      return !(p.killerLives > 0 && newLives <= 0);
    });

    const legWon =
      state.players.length > 1 && isKiller && remainingOpponents.length === 0;

    return {
      ...baseResult,
      previewScore: myLives,
      previewKillerLives: myLives,
      previewIsKiller: isKiller,
      opponentKillerLivesDelta: oppDelta,
      turnPoints: hitsScored,
      legWon,
    };
  }

  // Practice mode
  const turnPoints = darts.reduce((acc, d) => acc + d.segment.points, 0);
  return {
    ...baseResult,
    previewScore: player.score + turnPoints,
    turnPoints,
  };
}

export function recordDart(state: MatchState, dart: DartThrow): MatchState {
  if (state.winnerId || state.legWinnerId) return state;
  if (state.turnComplete || state.currentTurnDarts.length >= 3) return state;

  const player = state.players[state.currentPlayerIndex];
  const nextDarts = [...state.currentTurnDarts, dart];
  const evalResult = evaluateTurnPreview(state, player, nextDarts);

  const isComplete =
    evalResult.busted || evalResult.legWon || evalResult.instantShanghai || nextDarts.length >= 3;

  let announcement = '';
  if (evalResult.instantShanghai) {
    announcement = `Shanghai! Game shot, ${player.name}!`;
  } else if (evalResult.legWon) {
    announcement =
      player.legsWon + 1 >= state.config.legsToWin
        ? `Game shot and the match, ${player.name}!`
        : `Game shot and the leg, ${player.name}!`;
  } else if (evalResult.busted) {
    announcement =
      state.config.mode === 'bobs27' ? `${player.name} eliminated!` : 'No score! Bust!';
  } else if (nextDarts.length === 3) {
    if (evalResult.turnPoints === 180) {
      announcement = 'One hundred and eighty!';
    } else if (evalResult.turnPoints === 0) {
      announcement = 'No score';
    } else {
      announcement = `${evalResult.turnPoints}`;
    }
  } else {
    announcement = dart.segment.label === 'MISS' ? 'Miss' : dart.segment.label;
  }

  return {
    ...state,
    currentTurnDarts: nextDarts,
    turnBusted: evalResult.busted,
    turnComplete: isComplete,
    waitingForTakeout: isComplete,
    lastAnnouncement: announcement,
  };
}

export function correctTurnDart(
  state: MatchState,
  slotIndex: number,
  replacement: DartThrow
): MatchState {
  if (slotIndex < 0 || slotIndex >= state.currentTurnDarts.length) return state;
  const player = state.players[state.currentPlayerIndex];
  const nextDarts = state.currentTurnDarts.map((d, idx) =>
    idx === slotIndex ? { ...replacement, corrected: true } : d
  );

  const evalResult = evaluateTurnPreview(state, player, nextDarts);
  const isComplete =
    evalResult.busted || evalResult.legWon || evalResult.instantShanghai || nextDarts.length >= 3;

  return {
    ...state,
    currentTurnDarts: nextDarts,
    turnBusted: evalResult.busted,
    turnComplete: isComplete,
    waitingForTakeout: isComplete,
    lastAnnouncement: `Corrected dart ${slotIndex + 1} to ${replacement.segment.label}`,
  };
}

export function undoLastDart(state: MatchState): MatchState {
  if (state.winnerId || state.legWinnerId) return state;
  if (state.currentTurnDarts.length > 0) {
    const nextDarts = state.currentTurnDarts.slice(0, -1);
    const player = state.players[state.currentPlayerIndex];
    const evalResult = evaluateTurnPreview(state, player, nextDarts);
    return {
      ...state,
      currentTurnDarts: nextDarts,
      turnBusted: evalResult.busted,
      turnComplete: false,
      waitingForTakeout: false,
      lastAnnouncement: 'Dart undone',
    };
  }
  return state;
}

export function commitTurn(state: MatchState): MatchState {
  if (state.winnerId) return state;
  if (state.legWinnerId) {
    return startNextLeg(state);
  }

  const player = state.players[state.currentPlayerIndex];
  const darts = state.currentTurnDarts;
  const evalResult = evaluateTurnPreview(state, player, darts);

  const dartsCount = darts.length;
  const nextDartsThrown = player.dartsThrown + dartsCount;
  const rawTurnPts = Math.max(0, evalResult.turnPoints);
  const nextTotalPoints = player.totalPointsScored + rawTurnPts;

  let nextFirstNineDarts = player.firstNineDarts;
  let nextFirstNinePoints = player.firstNinePoints;
  if (player.firstNineDarts < 9 && state.config.mode === 'x01') {
    const remainingForNine = Math.min(dartsCount, 9 - player.firstNineDarts);
    nextFirstNineDarts += remainingForNine;
    if (!evalResult.busted) {
      const pts = darts.slice(0, remainingForNine).reduce((s, d) => s + d.segment.points, 0);
      nextFirstNinePoints += pts;
    }
  }

  const is180 = state.config.mode === 'x01' && evalResult.turnPoints === 180;
  const is140 =
    state.config.mode === 'x01' && evalResult.turnPoints >= 140 && evalResult.turnPoints < 180;
  const is100 =
    state.config.mode === 'x01' && evalResult.turnPoints >= 100 && evalResult.turnPoints < 140;

  const updatedPlayers = state.players.map((p, idx) => {
    if (idx === state.currentPlayerIndex) {
      return {
        ...p,
        score: evalResult.previewScore,
        hasCheckedIn: evalResult.previewCheckedIn,
        cricketMarks: evalResult.previewMarks,
        trainingRound: evalResult.previewRound,
        eliminated: evalResult.previewEliminated,
        killerLives: evalResult.previewKillerLives,
        isKiller: evalResult.previewIsKiller,
        legsWon: evalResult.legWon ? p.legsWon + 1 : p.legsWon,
        dartsThrown: nextDartsThrown,
        totalPointsScored: nextTotalPoints,
        firstNinePoints: nextFirstNinePoints,
        firstNineDarts: nextFirstNineDarts,
        tons: p.tons + (is100 ? 1 : 0),
        tonForties: p.tonForties + (is140 ? 1 : 0),
        oneEighties: p.oneEighties + (is180 ? 1 : 0),
        highestTurn: Math.max(p.highestTurn, rawTurnPts),
        highestCheckout:
          evalResult.legWon && state.config.mode === 'x01'
            ? Math.max(p.highestCheckout, evalResult.turnPoints)
            : p.highestCheckout,
        checkoutAttempts: p.checkoutAttempts + evalResult.checkoutAttemptsInTurn,
        checkoutsHit: p.checkoutsHit + (evalResult.legWon && state.config.mode === 'x01' ? 1 : 0),
        doublesAttempted: p.doublesAttempted + evalResult.doublesAttemptedInTurn,
        doublesHit: p.doublesHit + evalResult.doublesHitInTurn,
        throwsHistory: [...p.throwsHistory, ...darts],
      };
    }

    // Apply Cut-Throat Cricket points or Killer life damage to opponents
    const penalty = evalResult.opponentPointsAdded[p.id] || 0;
    const lifeDelta = evalResult.opponentKillerLivesDelta[p.id] || 0;
    if (penalty > 0 || lifeDelta !== 0) {
      const nextLives = Math.max(0, p.killerLives + lifeDelta);
      const knockedOut = state.config.mode === 'killer' && p.killerLives > 0 && nextLives <= 0;
      return {
        ...p,
        score: state.config.mode === 'killer' ? nextLives : p.score + penalty,
        killerLives: nextLives,
        isKiller: nextLives >= 3 ? p.isKiller : false,
        eliminated: p.eliminated || knockedOut,
      };
    }
    return p;
  });

  const turnRecord: TurnRecord = {
    id: `turn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    playerId: player.id,
    playerName: player.name,
    turnNumber: state.turnHistory.length + 1,
    legNumber: state.legNumber,
    darts,
    totalPoints: evalResult.turnPoints,
    busted: evalResult.busted,
    remainingAfter: evalResult.previewScore,
    timestamp: Date.now(),
  };

  // Check for last-player-standing win in Bob's 27 or Killer
  const activeSurvivors = updatedPlayers.filter((p) => !p.eliminated);
  let resolvedWinner = evalResult.legWon ? updatedPlayers[state.currentPlayerIndex] : null;
  if (
    !resolvedWinner &&
    (state.config.mode === 'bobs27' || state.config.mode === 'killer') &&
    updatedPlayers.length > 1 &&
    activeSurvivors.length === 1
  ) {
    resolvedWinner = activeSurvivors[0];
  } else if (
    !resolvedWinner &&
    state.config.mode === 'bobs27' &&
    updatedPlayers.length === 1 &&
    updatedPlayers[0].eliminated
  ) {
    // Solo Bob's 27 game over
    return {
      ...state,
      players: updatedPlayers,
      currentTurnDarts: [],
      turnBusted: true,
      turnComplete: false,
      waitingForTakeout: false,
      winnerId: updatedPlayers[0].id,
      legWinnerId: updatedPlayers[0].id,
      turnHistory: [turnRecord, ...state.turnHistory],
      lastAnnouncement: `Bob's 27 ended on D${player.trainingRound}`,
    };
  }

  if (resolvedWinner) {
    const matchWon = resolvedWinner.legsWon >= state.config.legsToWin || state.config.mode === 'bobs27' || state.config.mode === 'shanghai' || state.config.mode === 'killer';
    return {
      ...state,
      players: updatedPlayers,
      currentTurnDarts: [],
      turnBusted: false,
      turnComplete: false,
      waitingForTakeout: false,
      winnerId: matchWon ? resolvedWinner.id : null,
      legWinnerId: resolvedWinner.id,
      turnHistory: [turnRecord, ...state.turnHistory],
      lastAnnouncement: matchWon
        ? `${resolvedWinner.name} wins the match!`
        : `${resolvedWinner.name} wins Leg ${state.legNumber}!`,
    };
  }

  // Advance to next non-eliminated player
  let nextPlayerIndex = (state.currentPlayerIndex + 1) % updatedPlayers.length;
  for (let step = 0; step < updatedPlayers.length; step++) {
    if (!updatedPlayers[nextPlayerIndex].eliminated) break;
    nextPlayerIndex = (nextPlayerIndex + 1) % updatedPlayers.length;
  }

  return {
    ...state,
    players: updatedPlayers,
    currentPlayerIndex: nextPlayerIndex,
    currentTurnDarts: [],
    turnBusted: false,
    turnComplete: false,
    waitingForTakeout: false,
    turnHistory: darts.length > 0 ? [turnRecord, ...state.turnHistory] : state.turnHistory,
    lastAnnouncement: `${updatedPlayers[nextPlayerIndex].name} to throw`,
  };
}

export function startNextLeg(state: MatchState): MatchState {
  const nextStarter = (state.legStarterIndex + 1) % state.players.length;
  const resetPlayers = state.players.map((p) => ({
    ...p,
    score: initialPlayerScore(state.config),
    hasCheckedIn: state.config.inMode === 'straight',
    cricketMarks: emptyCricketMarks(),
    trainingRound: 1,
    eliminated: false,
    killerLives: 0,
    isKiller: false,
  }));

  return {
    ...state,
    players: resetPlayers,
    legNumber: state.legNumber + 1,
    legStarterIndex: nextStarter,
    currentPlayerIndex: nextStarter,
    currentTurnDarts: [],
    turnBusted: false,
    turnComplete: false,
    waitingForTakeout: false,
    legWinnerId: null,
    lastAnnouncement: `Leg ${state.legNumber + 1} — ${resetPlayers[nextStarter].name} to throw`,
  };
}

export function computeThreeDartAvg(player: PlayerState): number {
  if (player.dartsThrown === 0) return 0;
  return (player.totalPointsScored / player.dartsThrown) * 3;
}

export function computeFirstNineAvg(player: PlayerState): number {
  if (player.firstNineDarts === 0) return 0;
  return (player.firstNinePoints / player.firstNineDarts) * 3;
}

export function buildMatchSummary(state: MatchState): SavedMatchSummary {
  const winner = state.players.find((p) => p.id === state.winnerId) || state.players[0];
  const modeLabel =
    state.config.mode === 'x01'
      ? `${state.config.x01Start} ${state.config.outMode === 'double' ? 'DO' : state.config.outMode === 'master' ? 'MO' : 'SO'}`
      : state.config.mode === 'cricket'
        ? state.config.cricketVariant === 'cutthroat'
          ? 'Cut-Throat Cricket'
          : 'Cricket'
        : state.config.mode === 'atc'
          ? 'Around the Clock'
          : state.config.mode === 'bobs27'
            ? "Bob's 27"
            : state.config.mode === 'shanghai'
              ? 'Shanghai'
              : state.config.mode === 'killer'
                ? 'Killer'
                : 'Practice';

  return {
    id: state.id,
    date: Date.now(),
    mode: state.config.mode,
    modeLabel,
    winnerName: winner.name,
    players: state.players.map((p) => ({
      name: p.name,
      isBot: p.isBot,
      legsWon: p.legsWon,
      threeDartAvg: Number(computeThreeDartAvg(p).toFixed(1)),
      highestTurn: p.highestTurn,
      oneEighties: p.oneEighties,
      dartsThrown: p.dartsThrown,
      highestCheckout: p.highestCheckout,
    })),
    totalDarts: state.players.reduce((s, p) => s + p.dartsThrown, 0),
  };
}

export function generateBotThrow(state: MatchState, bot: PlayerState): DartThrow {
  const evalNow = evaluateTurnPreview(state, bot, state.currentTurnDarts);
  const dartsLeft = 3 - state.currentTurnDarts.length;

  let aimLabel = 'T20';
  if (state.config.mode === 'x01') {
    const route = getCheckoutSuggestion(evalNow.previewScore, dartsLeft, state.config.outMode);
    if (route && route.length > 0) {
      aimLabel = route[0];
    } else if (evalNow.previewScore <= 60 && evalNow.previewScore > 40) {
      aimLabel = `S${evalNow.previewScore - 40}`;
    } else {
      aimLabel = 'T20';
    }
  } else if (state.config.mode === 'cricket') {
    const openTarget = CRICKET_TARGETS.find((t) => evalNow.previewMarks[t] < 3);
    aimLabel = openTarget === 25 ? 'BULL' : openTarget ? `T${openTarget}` : 'T20';
  } else if (state.config.mode === 'atc') {
    aimLabel = evalNow.previewScore >= 21 ? 'BULL' : `S${evalNow.previewScore}`;
  } else if (state.config.mode === 'bobs27') {
    aimLabel = bot.trainingRound >= 21 ? 'BULL' : `D${bot.trainingRound}`;
  } else if (state.config.mode === 'shanghai') {
    aimLabel = `T${bot.trainingRound}`;
  } else if (state.config.mode === 'killer') {
    if (!evalNow.previewIsKiller) {
      aimLabel = `D${bot.killerTarget}`;
    } else {
      const victim = state.players.find((p) => p.id !== bot.id && !p.eliminated);
      aimLabel = victim ? `D${victim.killerTarget}` : `T${bot.killerTarget}`;
    }
  }

  const targetSegment = parseSegmentLabel(aimLabel);
  const targetCoords = segmentToCoords(targetSegment, 0);

  const clampedAvg = Math.max(30, Math.min(110, bot.botAverage));
  const sigmaMm = Math.max(8, 52 - (clampedAvg - 30) * 0.54);

  const u1 = Math.max(1e-6, Math.random());
  const u2 = Math.random();
  const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const z1 = Math.sqrt(-2 * Math.log(u1)) * Math.sin(2 * Math.PI * u2);

  const hitX = targetCoords.x + z0 * sigmaMm;
  const hitY = targetCoords.y + z1 * sigmaMm;
  const hitSegment = coordsToDartSegment(hitX, hitY);

  return {
    id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    segment: hitSegment,
    coords: { x: Number(hitX.toFixed(1)), y: Number(hitY.toFixed(1)) },
    source: 'bot',
    timestamp: Date.now(),
    confidence: 1,
  };
}
