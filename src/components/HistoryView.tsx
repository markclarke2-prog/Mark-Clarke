import React, { useMemo, useState } from 'react';
import { Search, Trash2, Trophy } from 'lucide-react';
import type { GameMode, SavedMatchSummary } from '../types/darts';

interface HistoryViewProps {
  history: SavedMatchSummary[];
  onClearHistory: () => void;
  onStartNewMatch: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  onClearHistory,
  onStartNewMatch,
}) => {
  const [modeFilter, setModeFilter] = useState<'all' | GameMode>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    return history.filter((m) => {
      if (modeFilter !== 'all' && m.mode !== modeFilter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hit =
          m.winnerName.toLowerCase().includes(q) ||
          m.modeLabel.toLowerCase().includes(q) ||
          m.players.some((p) => p.name.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [history, modeFilter, query]);

  const aggregateStats = useMemo(() => {
    if (history.length === 0) {
      return { totalMatches: 0, totalDarts: 0, bestAvg: 0, total180s: 0 };
    }
    const humanEntries = history.flatMap((m) => m.players.filter((p) => !p.isBot));
    const bestAvg = humanEntries.reduce((max, p) => Math.max(max, p.threeDartAvg), 0);
    const total180s = humanEntries.reduce((sum, p) => sum + p.oneEighties, 0);
    const totalDarts = history.reduce((sum, m) => sum + m.totalDarts, 0);
    return {
      totalMatches: history.length,
      totalDarts,
      bestAvg,
      total180s,
    };
  }, [history]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#222B36]">
        <div>
          <h1 className="text-xl font-display font-semibold text-white">
            Match History &amp; Career Statistics
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Completed matches are saved locally on this PC with 3-dart averages, high checkouts, and
            ton counts.
          </p>
        </div>

        {history.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 bg-rose-950/30 border border-rose-500/30 hover:bg-rose-950/50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear History
          </button>
        )}
      </div>

      {/* Career Overview Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
          <div className="text-xs text-slate-400">Matches Played</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-white">
            {aggregateStats.totalMatches}
          </div>
        </div>
        <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
          <div className="text-xs text-slate-400">Best Human 3-Dart Avg</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-emerald-400">
            {aggregateStats.bestAvg.toFixed(1)}
          </div>
        </div>
        <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
          <div className="text-xs text-slate-400">Career 180s</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-amber-300">
            {aggregateStats.total180s}
          </div>
        </div>
        <div className="p-4 bg-[#12171F] border border-[#222B36] rounded-xl">
          <div className="text-xs text-slate-400">Total Darts Recorded</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-white">
            {aggregateStats.totalDarts}
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#12171F] border border-[#222B36] rounded-lg">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'x01', label: 'X01' },
              { id: 'cricket', label: 'Cricket' },
              { id: 'bobs27', label: "Bob's 27" },
              { id: 'shanghai', label: 'Shanghai' },
              { id: 'killer', label: 'Killer' },
              { id: 'atc', label: 'Clock' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setModeFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                modeFilter === f.id
                  ? 'bg-[#242F3E] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by player or mode..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#12171F] border border-[#222B36] focus:border-emerald-500 rounded-lg text-slate-100 outline-none"
          />
        </div>
      </div>

      {/* History Data Table or Empty State */}
      {filtered.length === 0 ? (
        <div className="p-12 bg-[#12171F] border border-[#222B36] rounded-xl text-center space-y-3">
          <Trophy className="w-8 h-8 text-slate-600 mx-auto" />
          <div className="text-sm font-medium text-slate-200">
            {history.length === 0 ? 'No completed matches yet' : 'No matching records found'}
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Finish a leg or match in the Play tab to automatically archive player averages,
            checkouts, and dart counts here.
          </p>
          {history.length === 0 && (
            <button
              type="button"
              onClick={onStartNewMatch}
              className="mt-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors"
            >
              Start a Match
            </button>
          )}
        </div>
      ) : (
        <div className="bg-[#12171F] border border-[#222B36] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-[#222B36] text-slate-400">
                  <th className="py-3 px-4 text-left font-medium">Date</th>
                  <th className="py-3 px-4 text-left font-medium">Mode</th>
                  <th className="py-3 px-4 text-left font-medium">Winner</th>
                  <th className="py-3 px-4 text-left font-medium">Players &amp; 3DA</th>
                  <th className="py-3 px-4 text-right font-medium">High Checkout</th>
                  <th className="py-3 px-4 text-right font-medium">Darts</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((m) => {
                  const highCo = Math.max(...m.players.map((p) => p.highestCheckout), 0);
                  return (
                    <tr
                      key={m.id}
                      className="border-b border-[#1A222C] last:border-b-0 hover:bg-[#171E28]"
                    >
                      <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                        {new Date(m.date).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-4 font-sans font-medium text-slate-200 whitespace-nowrap">
                        {m.modeLabel}
                      </td>
                      <td className="py-3 px-4 font-sans font-semibold text-emerald-400 whitespace-nowrap">
                        {m.winnerName}
                      </td>
                      <td className="py-3 px-4 font-sans text-slate-300">
                        {m.players
                          .map((p) => `${p.name} (${p.legsWon}L · ${p.threeDartAvg.toFixed(1)})`)
                          .join(' vs ')}
                      </td>
                      <td className="py-3 px-4 text-right text-amber-300">
                        {highCo > 0 ? highCo : '—'}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-300">{m.totalDarts}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
