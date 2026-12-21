import {
  getCallerProfile,
  pickCallerLine,
  type CallerEventType,
  type CallerVoiceProfile,
} from './callerVoiceBank';

/**
 * Tournament & Comedy Audio Caller using Web Speech API + Web Audio API synthesized feedback.
 * Supports custom Simpsons & Comedy voice packs plus user-uploaded custom MP3/WAV clips per event.
 */

let audioCtx: AudioContext | null = null;
const customClipUrls = new Map<string, string>(); // key: `${profileId}:${event}` -> objectURL

export function setCustomCallerClip(
  profileId: string,
  event: CallerEventType,
  file: File
): string {
  const key = `${profileId}:${event}`;
  const prev = customClipUrls.get(key);
  if (prev) URL.revokeObjectURL(prev);
  const url = URL.createObjectURL(file);
  customClipUrls.set(key, url);
  return url;
}

export function clearCustomCallerClip(profileId: string, event: CallerEventType): void {
  const key = `${profileId}:${event}`;
  const prev = customClipUrls.get(key);
  if (prev) URL.revokeObjectURL(prev);
  customClipUrls.delete(key);
}

export function hasCustomCallerClip(profileId: string, event: CallerEventType): boolean {
  return customClipUrls.has(`${profileId}:${event}`);
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playDartSound(
  kind: 'hit' | 'treble' | 'bull' | 'bust' | 'checkout' | 'takeout'
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  if (kind === 'hit') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.08);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.start(now);
    osc.stop(now + 0.09);
  } else if (kind === 'treble' || kind === 'bull') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(kind === 'bull' ? 660 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(kind === 'bull' ? 880 : 680, now + 0.11);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.start(now);
    osc.stop(now + 0.17);
  } else if (kind === 'bust') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.linearRampToValueAtTime(135, now + 0.25);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.start(now);
    osc.stop(now + 0.29);
  } else if (kind === 'takeout') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.08);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.start(now);
    osc.stop(now + 0.11);
  } else if (kind === 'checkout') {
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, now + idx * 0.09);
      g.gain.setValueAtTime(0.15, now + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.35);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(now + idx * 0.09);
      o.stop(now + idx * 0.09 + 0.36);
    });
  }
}

export function getAvailableSystemVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices();
}

function selectVoiceForProfile(
  profile: CallerVoiceProfile,
  explicitVoiceName: string
): SpeechSynthesisVoice | null {
  const voices = getAvailableSystemVoices();
  if (voices.length === 0) return null;

  if (explicitVoiceName) {
    const exact = voices.find((v) => v.name === explicitVoiceName);
    if (exact) return exact;
  }

  for (const hint of profile.voiceHints) {
    const lower = hint.toLowerCase();
    const match = voices.find(
      (v) => v.name.toLowerCase().includes(lower) || v.lang.toLowerCase().includes(lower)
    );
    if (match) return match;
  }

  return voices.find((v) => v.lang.toLowerCase().startsWith('en')) ?? voices[0];
}

export function speakCallerEvent(
  event: CallerEventType,
  profileId: string,
  explicitVoiceName = '',
  vars: { score?: number; player?: string } = {}
): string {
  const profile = getCallerProfile(profileId);
  const line = pickCallerLine(profile, event, vars);

  // If user uploaded a custom MP3/WAV voice clip for this event, play it directly!
  const clipUrl = customClipUrls.get(`${profile.id}:${event}`);
  if (clipUrl) {
    const audio = new Audio(clipUrl);
    audio.volume = 0.95;
    audio.play().catch(() => {});
    return line;
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return line;
  if (!line.trim()) return line;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(line);
    const chosenVoice = selectVoiceForProfile(profile, explicitVoiceName);
    if (chosenVoice) utter.voice = chosenVoice;
    utter.pitch = profile.pitch;
    utter.rate = profile.rate;
    utter.volume = 0.95;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore browser autoplay restrictions
  }
  return line;
}

export function speakAnnouncement(
  text: string,
  profileId = 'mastercaller',
  explicitVoiceName = ''
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  if (!text.trim()) return;
  try {
    const profile = getCallerProfile(profileId);
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const chosenVoice = selectVoiceForProfile(profile, explicitVoiceName);
    if (chosenVoice) utter.voice = chosenVoice;
    utter.pitch = profile.pitch;
    utter.rate = profile.rate;
    utter.volume = 0.95;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis restrictions
  }
}
