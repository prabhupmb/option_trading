/* ── Notification sounds via Web Audio API (no asset files) ── */

let audioCtx: AudioContext | null = null;
let lastPlayedAt = 0;
const MIN_GAP_MS = 2000;

function getCtx(): AudioContext | null {
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    } catch { return null; }
  }
  return audioCtx;
}

export function unlockAudio() {
  const ctx = getCtx();
  if (ctx?.state === 'suspended') ctx.resume();
}

function canPlay(): boolean {
  return Date.now() - lastPlayedAt >= MIN_GAP_MS;
}

// CHAT: one soft blip
function playChat() {
  if (!canPlay()) return;
  const ctx = getCtx();
  if (!ctx) return;
  lastPlayedAt = Date.now();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.type = 'sine';
  osc.frequency.setValueAtTime(800, ctx.currentTime);
  gain.gain.setValueAtTime(0.1, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
  osc.start(ctx.currentTime);
  osc.stop(ctx.currentTime + 0.15);
}

// MENTION: two-tone ping
function playMention() {
  if (!canPlay()) return;
  const ctx = getCtx();
  if (!ctx) return;
  lastPlayedAt = Date.now();
  [880, 1100].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    const t = ctx.currentTime + i * 0.12;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.start(t);
    osc.stop(t + 0.12);
  });
}

// ANNOUNCEMENT / CRITICAL: three-note chime
function playChime() {
  if (!canPlay()) return;
  const ctx = getCtx();
  if (!ctx) return;
  lastPlayedAt = Date.now();
  [660, 880, 1100].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'triangle';
    const t = ctx.currentTime + i * 0.15;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.start(t);
    osc.stop(t + 0.2);
  });
}

// DM: short two-note pop (distinct from group CHAT)
function playDM() {
  if (!canPlay()) return;
  const ctx = getCtx();
  if (!ctx) return;
  lastPlayedAt = Date.now();
  [520, 780].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    const t = ctx.currentTime + i * 0.09;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.start(t);
    osc.stop(t + 0.1);
  });
}

export type SoundKind = 'CHAT' | 'MENTION' | 'ANNOUNCEMENT' | 'CRITICAL' | 'DM';

export function playSound(kind: SoundKind) {
  switch (kind) {
    case 'CHAT': playChat(); break;
    case 'DM': playDM(); break;
    case 'MENTION': playMention(); break;
    case 'ANNOUNCEMENT':
    case 'CRITICAL': playChime(); break;
  }
}
