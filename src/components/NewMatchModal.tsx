import React, { useState } from 'react';
import { Bot, Plus, Trash2, User, X } from 'lucide-react';
import type {
  CricketVariant,
  GameConfig,
  GameMode,
  InMode,
  OutMode,
  PlayerConfig,
  X01StartScore,
} from '../types/darts';

interface NewMatchModalProps {
  initialConfig: GameConfig;
  initialPlayers: PlayerConfig[];
  onStartMatch: (config: GameConfig, players: PlayerConfig[]) => void;
  onClose: () => void;
}

export const NewMatchModal: React.FC<NewMatchModalProps> = ({
  initialConfig,
  initialPlayers,
  onStartMatch,
  onClose,
}) => {
  const [mode, setMode] = useState<GameMode>(initialConfig.mode);
  const [x01Start, setX01Start] = useState<X01StartScore>(initialConfig.x01Start);
  const [inMode, setInMode] = useState<InMode>(initialConfig.inMode);
  const [outMode, setOutMode] = useState<OutMode>(initialConfig.outMode);
  const [legsToWin, setLegsToWin] = useState<number>(initialConfig.legsToWin);
  const [cricketVariant, setCricketVariant] = useState<CricketVariant>(
    initialConfig.cricketVariant
  );
  const [atcFastTrack, setAtcFastTrack] = useState<boolean>(initialConfig.atcFastTrack);
  const [bobs27IncludeBull, setBobs27IncludeBull] = useState<boolean>(
    initialConfig.bobs27IncludeBull ?? false
  );
  const [shanghaiMaxRounds, setShanghaiMaxRounds] = useState<number>(
    initialConfig.shanghaiMaxRounds ?? 20
  );

  const [players, setPlayers] = useState<PlayerConfig[]>(
    initialPlayers.length > 0
      ? initialPlayers
      : [
          { id: 'p1', name: 'Player 1', isBot: false, botAverage: 60 },
          { id: 'p2', name: 'Autodart Bot', isBot: true, botAverage: 60 },
        ]
  );

  const addPlayer = (isBot: boolean) => {
    if (players.length >= 4) return;
    const idx = players.length + 1;
    setPlayers([
      ...players,
      {
        id: `p-${Date.now()}-${idx}`,
        name: isBot ? `Bot Lvl ${idx}` : `Player ${idx}`,
        isBot,
        botAverage: 60,
      },
    ]);
  };

  const removePlayer = (id: string) => {
    if (players.length <= 1) return;
    setPlayers(players.filter((p) => p.id !== id));
  };

  const updatePlayer = (id: string, patch: Partial<PlayerConfig>) => {
    setPlayers(players.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onStartMatch(
      {
        mode,
        x01Start,
        inMode,
        outMode,
        legsToWin,
        cricketVariant,
        atcFastTrack,
        bobs27IncludeBull,
        shanghaiMaxRounds,
      },
      players
    );
  };

  const modeTabs: Array<{ id: GameMode; label: string }> = [
    { id: 'x01', label: 'X01' },
    { id: 'cricket', label: 'Cricket' },
    { id: 'bobs27', label: "Bob's 27" },
    { id: 'shanghai', label: 'Shanghai' },
    { id: 'killer', label: 'Killer' },
    { id: 'atc', label: 'Clock' },
    { id: 'practice', label: 'Practice' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl bg-[#131820] border border-[#26303D] rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#242D38]">
          <h2 className="text-lg font-display font-semibold text-white">New Match Setup</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close match setup"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#1C232E] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {/* Game Mode Tabs */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">
              Game &amp; Training Mode
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-7 gap-1 p-1 bg-[#0B0E11] border border-[#242D38] rounded-lg">
              {modeTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMode(t.id)}
                  className={`px-2 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    mode === t.id
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-[#161C26]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mode-Specific Rules */}
          {mode === 'x01' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">
                  Starting Score
                </label>
                <div className="grid grid-cols-4 gap-1.5 p-1 bg-[#0B0E11] border border-[#242D38] rounded-lg">
                  {([301, 501, 701, 1001] as X01StartScore[]).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => setX01Start(sc)}
                      className={`py-1.5 text-xs font-mono font-medium rounded-md transition-colors ${
                        x01Start === sc
                          ? 'bg-[#242E3B] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {sc}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">
                  First to Legs
                </label>
                <div className="grid grid-cols-4 gap-1.5 p-1 bg-[#0B0E11] border border-[#242D38] rounded-lg">
                  {[1, 2, 3, 5].map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLegsToWin(l)}
                      className={`py-1.5 text-xs font-mono font-medium rounded-md transition-colors ${
                        legsToWin === l
                          ? 'bg-[#242E3B] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {l} {l === 1 ? 'Leg' : 'Legs'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">Check-In</label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0B0E11] border border-[#242D38] rounded-lg">
                  {(['straight', 'double'] as InMode[]).map((im) => (
                    <button
                      key={im}
                      type="button"
                      onClick={() => setInMode(im)}
                      className={`py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                        inMode === im
                          ? 'bg-[#242E3B] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {im} In
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">Checkout</label>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0B0E11] border border-[#242D38] rounded-lg">
                  {(['straight', 'double', 'master'] as OutMode[]).map((om) => (
                    <button
                      key={om}
                      type="button"
                      onClick={() => setOutMode(om)}
                      className={`py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                        outMode === om
                          ? 'bg-[#242E3B] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {om}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {mode === 'cricket' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">
                  Cricket Scoring
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0B0E11] border border-[#242D38] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setCricketVariant('standard')}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                      cricketVariant === 'standard'
                        ? 'bg-[#242E3B] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Standard
                  </button>
                  <button
                    type="button"
                    onClick={() => setCricketVariant('cutthroat')}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                      cricketVariant === 'cutthroat'
                        ? 'bg-[#242E3B] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Cut-Throat
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">
                  First to Legs
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0B0E11] border border-[#242D38] rounded-lg">
                  {[1, 2, 3].map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLegsToWin(l)}
                      className={`py-1.5 text-xs font-mono font-medium rounded-md transition-colors ${
                        legsToWin === l
                          ? 'bg-[#242E3B] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {mode === 'bobs27' && (
            <div className="flex items-center justify-between py-2.5 px-3.5 bg-[#0B0E11] border border-[#242D38] rounded-lg">
              <div>
                <div className="text-sm font-medium text-slate-200">
                  Bob&apos;s 27 — Include Bullseye Round (D1 → D20 → BULL)
                </div>
                <div className="text-xs text-slate-400">
                  Start at 27. Hit the active double to add its value; miss all 3 darts to subtract
                  it. Drop to 0 or below and you&apos;re out.
                </div>
              </div>
              <input
                type="checkbox"
                checked={bobs27IncludeBull}
                onChange={(e) => setBobs27IncludeBull(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 ml-3 shrink-0"
              />
            </div>
          )}

          {mode === 'shanghai' && (
            <div className="flex items-center justify-between py-2.5 px-3.5 bg-[#0B0E11] border border-[#242D38] rounded-lg">
              <div>
                <div className="text-sm font-medium text-slate-200">Shanghai Length</div>
                <div className="text-xs text-slate-400">
                  Score Singles, Doubles &amp; Trebles of the round number. Hit S+D+T in 1 visit for
                  an instant Shanghai win.
                </div>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#131820] border border-[#242D38] rounded-lg ml-3 shrink-0">
                {[7, 20].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setShanghaiMaxRounds(r)}
                    className={`px-3 py-1 text-xs font-mono rounded-md ${
                      shanghaiMaxRounds === r ? 'bg-[#242E3B] text-white' : 'text-slate-400'
                    }`}
                  >
                    {r} Rds
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === 'killer' && (
            <div className="py-2.5 px-3.5 bg-[#0B0E11] border border-[#242D38] rounded-lg text-xs text-slate-400">
              <strong className="text-slate-200">Killer:</strong> Each player is assigned a target
              sector (20, 19, 18, 17). Build 3 lives on your own number to become a{' '}
              <strong>Killer</strong>, then hit opponents&apos; numbers to eliminate their lives.
            </div>
          )}

          {mode === 'atc' && (
            <div className="flex items-center justify-between py-2.5 px-3.5 bg-[#0B0E11] border border-[#242D38] rounded-lg">
              <div>
                <div className="text-sm font-medium text-slate-200">
                  Fast Track (Doubles +2, Trebles +3)
                </div>
                <div className="text-xs text-slate-400">
                  Hit numbers 1 through 20 in sequence, then finish on Bullseye.
                </div>
              </div>
              <input
                type="checkbox"
                checked={atcFastTrack}
                onChange={(e) => setAtcFastTrack(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 ml-3 shrink-0"
              />
            </div>
          )}

          {/* Players Roster */}
          <div className="pt-2 border-t border-[#242D38]">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-slate-400">
                Players ({players.length} of 4)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={players.length >= 4}
                  onClick={() => addPlayer(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#2A3544] text-slate-200 hover:bg-[#1B222D] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Player
                </button>
                <button
                  type="button"
                  disabled={players.length >= 4}
                  onClick={() => addPlayer(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#2A3544] text-slate-200 hover:bg-[#1B222D] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  <Bot className="w-3.5 h-3.5" /> Add Bot
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {players.map((p, idx) => (
                <div
                  key={p.id}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-3 p-3 bg-[#0B0E11] border border-[#242D38] rounded-lg"
                >
                  <span className="text-xs font-mono text-slate-500 w-5">{idx + 1}.</span>
                  <button
                    type="button"
                    onClick={() => updatePlayer(p.id, { isBot: !p.isBot })}
                    title="Toggle Human / Bot"
                    className={`p-1.5 rounded-md border transition-colors ${
                      p.isBot
                        ? 'border-sky-500/40 bg-sky-500/10 text-sky-400'
                        : 'border-[#2A3544] bg-[#131820] text-slate-300'
                    }`}
                  >
                    {p.isBot ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
                  </button>
                  <input
                    type="text"
                    value={p.name}
                    onChange={(e) => updatePlayer(p.id, { name: e.target.value })}
                    maxLength={20}
                    className="flex-1 min-w-[120px] bg-transparent border border-[#242D38] focus:border-emerald-500 rounded-md px-2.5 py-1.5 text-sm text-slate-100 outline-none"
                    placeholder="Player name"
                  />
                  {p.isBot && (
                    <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
                      <span className="whitespace-nowrap">Avg {p.botAverage}</span>
                      <input
                        type="range"
                        min={35}
                        max={105}
                        step={5}
                        value={p.botAverage}
                        onChange={(e) =>
                          updatePlayer(p.id, { botAverage: Number(e.target.value) })
                        }
                        className="w-20 accent-emerald-500"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={players.length <= 1}
                    onClick={() => removePlayer(p.id)}
                    aria-label="Remove player"
                    className="p-1.5 text-slate-500 hover:text-rose-400 disabled:opacity-30 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#242D38]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white rounded-lg hover:bg-[#1C232E] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Start Match
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
