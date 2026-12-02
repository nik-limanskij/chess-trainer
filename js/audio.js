/** Короткий звук через Web Audio — без внешних файлов. */
import { getSoundOn } from "./progress.js";

let ctx = null;

function ac() {
  if (!getSoundOn()) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function beep(freq, dur, type, gain) {
  const c = ac();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type || "square";
  o.frequency.value = freq;
  g.gain.value = gain == null ? 0.04 : gain;
  o.connect(g); g.connect(c.destination);
  const t = c.currentTime;
  g.gain.setValueAtTime(g.gain.value, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.start(t);
  o.stop(t + dur);
}

export function soundCapture() { beep(520, 0.08, "square", 0.05); setTimeout(() => beep(720, 0.06, "square", 0.04), 40); }
export function soundLoss() { beep(180, 0.15, "sawtooth", 0.045); }
export function soundTick() { beep(880, 0.03, "sine", 0.03); }
export function soundEnd() { beep(300, 0.12, "triangle", 0.05); setTimeout(() => beep(220, 0.18, "triangle", 0.04), 100); }
export function soundHint() { beep(640, 0.05, "sine", 0.035); }
