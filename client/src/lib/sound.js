// A short, friendly reminder sound made in the browser (no audio file needed).
let ctx;
export function beep(times = 3) {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    for (let i = 0; i < times; i += 1) {
      const t = ctx.currentTime + i * 0.45;
      [880, 1175].forEach((f, j) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + j * 0.16);
        g.gain.exponentialRampToValueAtTime(0.25, t + j * 0.16 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + j * 0.16 + 0.15);
        o.connect(g).connect(ctx.destination);
        o.start(t + j * 0.16); o.stop(t + j * 0.16 + 0.16);
      });
    }
  } catch { /* sound is optional */ }
}

export const canNotify = () => typeof Notification !== 'undefined';
export const notifyState = () => (canNotify() ? Notification.permission : 'unsupported');
export const askNotify = () => (canNotify() && Notification.permission === 'default' ? Notification.requestPermission() : Promise.resolve(notifyState()));
export function desktopNotify(title, body) {
  try { if (canNotify() && Notification.permission === 'granted') new Notification(title, { body, tag: 'trustmed-dose' }); } catch { /* optional */ }
}
