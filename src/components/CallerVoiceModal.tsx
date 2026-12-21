import React, { useEffect, useState } from 'react';
import { Check, Play, Trash2, Upload, Volume2, X } from 'lucide-react';
import {
  clearCustomCallerClip,
  getAvailableSystemVoices,
  hasCustomCallerClip,
  setCustomCallerClip,
  speakCallerEvent,
} from '../utils/audioCaller';
import {
  CALLER_VOICE_DATABASE,
  getCallerProfile,
  type CallerEventType,
} from '../utils/callerVoiceBank';

interface CallerVoiceModalProps {
  selectedProfileId: string;
  selectedSystemVoice: string;
  voiceEnabled: boolean;
  sfxEnabled: boolean;
  onSelectProfile: (profileId: string) => void;
  onSelectSystemVoice: (voiceName: string) => void;
  onToggleVoice: (enabled: boolean) => void;
  onToggleSfx: (enabled: boolean) => void;
  onClose: () => void;
}

const PREVIEW_EVENTS: Array<{ event: CallerEventType; label: string; score?: number }> = [
  { event: 'game_on', label: 'Game On' },
  { event: 'score_180', label: '180!', score: 180 },
  { event: 'score_140_plus', label: '140', score: 140 },
  { event: 'score_26', label: '26 (B&B)', score: 26 },
  { event: 'bull', label: 'Bullseye', score: 50 },
  { event: 'miss', label: 'Miss', score: 0 },
  { event: 'bust', label: 'Bust', score: 0 },
  { event: 'match_win', label: 'Game Shot', score: 170 },
];

export const CallerVoiceModal: React.FC<CallerVoiceModalProps> = ({
  selectedProfileId,
  selectedSystemVoice,
  voiceEnabled,
  sfxEnabled,
  onSelectProfile,
  onSelectSystemVoice,
  onToggleVoice,
  onToggleSfx,
  onClose,
}) => {
  const [category, setCategory] = useState<'All' | 'Simpsons' | 'Comedy' | 'Tournament'>('All');
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [lastSpokenLine, setLastSpokenLine] = useState<string>('');
  const [clipVersion, setClipVersion] = useState(0);

  useEffect(() => {
    const load = () => setSystemVoices(getAvailableSystemVoices());
    load();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = load;
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  const activeProfile = getCallerProfile(selectedProfileId);
  const filteredCallers = CALLER_VOICE_DATABASE.filter(
    (c) => category === 'All' || c.category === category
  );

  const testLine = (profileId: string, event: CallerEventType, score?: number) => {
    const text = speakCallerEvent(event, profileId, selectedSystemVoice, {
      score,
      player: 'Player 1',
    });
    setLastSpokenLine(text);
  };

  const handleUploadClip = (event: CallerEventType, file: File | undefined) => {
    if (!file) return;
    setCustomCallerClip(activeProfile.id, event, file);
    setClipVersion((v) => v + 1);
    testLine(activeProfile.id, event, 180);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl bg-[#131820] border border-[#26303D] rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#242D38]">
          <div className="flex items-center gap-2.5">
            <Volume2 className="w-4 h-4 text-emerald-400" />
            <h2 className="text-lg font-display font-semibold text-white">
              Caller Voice Database
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close caller voice database"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#1C232E] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Audio Master Controls + Category Filter */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-[#0B0E11] border border-[#242D38] rounded-lg">
              {(['All', 'Simpsons', 'Comedy', 'Tournament'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    category === cat
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-slate-200">
                <input
                  type="checkbox"
                  checked={voiceEnabled}
                  onChange={(e) => onToggleVoice(e.target.checked)}
                  className="accent-emerald-500"
                />
                Voice Caller Active
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-slate-200">
                <input
                  type="checkbox"
                  checked={sfxEnabled}
                  onChange={(e) => onToggleSfx(e.target.checked)}
                  className="accent-emerald-500"
                />
                Dart Sound Effects
              </label>
            </div>
          </div>

          {/* Caller Pack Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredCallers.map((caller) => {
              const selected = caller.id === activeProfile.id;
              return (
                <div
                  key={caller.id}
                  onClick={() => {
                    onSelectProfile(caller.id);
                    testLine(caller.id, 'score_180', 180);
                  }}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#17212C] border-emerald-500/80'
                      : 'bg-[#0F131A] border-[#222B36] hover:border-[#344255]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-display font-semibold text-white truncate">
                      {caller.name}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {selected ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <Check className="w-3 h-3" /> Active
                        </span>
                      ) : (
                        caller.category
                      )}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400 leading-snug">{caller.tagline}</p>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono text-slate-500">
                    <span>
                      Pitch {caller.pitch.toFixed(2)} · Rate {caller.rate.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        testLine(caller.id, 'score_180', 180);
                      }}
                      className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                    >
                      <Play className="w-3 h-3 fill-current" /> Sample
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live Soundboard Tester for Active Caller */}
          <div className="p-4 bg-[#0D1117] border border-[#222B36] rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-white">
                  Live Soundboard — {activeProfile.name}
                </div>
                <div className="text-[11px] text-slate-400">
                  {lastSpokenLine
                    ? `“${lastSpokenLine}”`
                    : 'Click any call below to test this caller voice live.'}
                </div>
              </div>

              {/* PC System Speech Voice Override */}
              <div className="flex items-center gap-2">
                <label className="text-[11px] text-slate-400 whitespace-nowrap">PC Voice:</label>
                <select
                  value={selectedSystemVoice}
                  onChange={(e) => onSelectSystemVoice(e.target.value)}
                  className="max-w-[200px] px-2 py-1.5 text-xs bg-[#131820] border border-[#26303D] rounded-md text-slate-200 outline-none"
                >
                  <option value="">Auto-Match Character</option>
                  {systemVoices.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" data-clip-ver={clipVersion}>
              {PREVIEW_EVENTS.map((item) => {
                const hasClip = hasCustomCallerClip(activeProfile.id, item.event);
                return (
                  <div
                    key={item.event}
                    className="flex items-center justify-between gap-1 px-2.5 py-2 rounded-lg bg-[#151B24] border border-[#253040]"
                  >
                    <button
                      type="button"
                      onClick={() => testLine(activeProfile.id, item.event, item.score)}
                      className="flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-emerald-400 transition-colors truncate"
                    >
                      <Play className="w-3 h-3 shrink-0 text-emerald-400" />
                      <span className="truncate">{item.label}</span>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {hasClip ? (
                        <button
                          type="button"
                          title="Remove custom MP3/WAV clip"
                          onClick={() => {
                            clearCustomCallerClip(activeProfile.id, item.event);
                            setClipVersion((v) => v + 1);
                          }}
                          className="p-1 text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      ) : (
                        <label
                          title={`Upload custom MP3/WAV clip for ${item.label}`}
                          className="p-1 text-slate-500 hover:text-sky-400 cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <input
                            type="file"
                            accept="audio/*"
                            className="hidden"
                            onChange={(e) => handleUploadClip(item.event, e.target.files?.[0])}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="text-[11px] text-slate-500">
              Tip: Click the upload icon next to any event to drop in your own custom MP3/WAV sound
              clips (such as real Homer Simpson &ldquo;Woohoo!&rdquo; or &ldquo;D&apos;oh!&rdquo;
              audio files) to override speech synthesis for that call.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
