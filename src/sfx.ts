import type { Settings } from './progress';

// Tiny synthesized sound effects (no audio files to ship) plus haptics, both respecting Settings.
let audio: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') void audio.resume();
  return audio;
}

function tone(frequency: number, start: number, duration: number, volume = 0.18, type: OscillatorType = 'sine') {
  const ctx = context();
  if (!ctx) return;
  const at = ctx.currentTime + start;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.02);
}

function buzz(settings: Settings, pattern: number | number[]) {
  if (settings.vibration && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
}

export const sfx = {
  tap(settings: Settings) {
    if (settings.sound) tone(660, 0, 0.09, 0.12, 'triangle');
    buzz(settings, 12);
  },
  pick(settings: Settings) {
    if (settings.sound) {
      tone(523, 0, 0.08, 0.16, 'triangle');
      tone(784, 0.06, 0.12, 0.14, 'triangle');
    }
    buzz(settings, 18);
  },
  win(settings: Settings) {
    if (settings.sound) [523, 659, 784, 1047].forEach((note, index) => tone(note, index * 0.12, 0.35, 0.16, 'triangle'));
    buzz(settings, [30, 60, 30, 60, 80]);
  },
  celebrate(settings: Settings) {
    if (settings.sound) {
      // Warm road-trip brass/chime fanfare plus a crisp postmark stamp thud at 0.56s.
      const melody = [523, 659, 784, 1047, 1319, 1568];
      melody.forEach((note, index) => {
        tone(note, index * 0.095, 0.42, 0.17, 'triangle');
        tone(note * 0.5, index * 0.095, 0.38, 0.09, 'sine');
      });
      // Sustained warm major chord shimmer
      [1047, 1319, 1568].forEach((note) => tone(note, 0.62, 0.75, 0.11, 'sine'));
      // Ink postmark stamp thud synced with the stamp-slam animation
      tone(165, 0.56, 0.09, 0.22, 'triangle');
      tone(98, 0.59, 0.14, 0.18, 'sine');
    }
    buzz(settings, [35, 45, 35, 45, 50, 75, 120]);
  },
  fail(settings: Settings) {
    if (settings.sound) {
      tone(392, 0, 0.25, 0.16, 'sawtooth');
      tone(262, 0.2, 0.45, 0.14, 'sawtooth');
    }
    buzz(settings, [80, 60, 120]);
  },
};
