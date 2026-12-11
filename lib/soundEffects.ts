let ctx: AudioContext | undefined;
let isMuted = false;
export function setAudioMuted(value: boolean) { isMuted = value; }
function audio() { ctx ??= new AudioContext(); if (ctx.state === "suspended") void ctx.resume(); return ctx; }
export function tone(kind: "click" | "scan" | "fault") {
  if (isMuted) return;
  try { const a = audio(), osc = a.createOscillator(), gain = a.createGain(); osc.connect(gain); gain.connect(a.destination);
    const now = a.currentTime, freq = kind === "fault" ? 180 : kind === "scan" ? 640 : 920;
    osc.type = kind === "fault" ? "triangle" : "sine"; osc.frequency.setValueAtTime(freq, now);
    if (kind === "scan") osc.frequency.exponentialRampToValueAtTime(1100, now + .18);
    gain.gain.setValueAtTime(.0001, now); gain.gain.exponentialRampToValueAtTime(kind === "fault" ? .1 : .035, now + .012); gain.gain.exponentialRampToValueAtTime(.0001, now + (kind === "fault" ? .28 : .13));
    osc.start(now); osc.stop(now + .3);
  } catch { /* Audio is an optional enhancement. */ }
}
