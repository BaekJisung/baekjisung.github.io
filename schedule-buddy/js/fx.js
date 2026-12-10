// 폭죽·포인트 애니메이션과 알림 소리
const COLORS = ['#2563EB', '#F08A24', '#22C55E', '#EF4444', '#A855F7', '#FACC15'];

export function confetti(x, y, count = 60) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  const layer = document.createElement('div');
  layer.className = 'fx-layer';
  document.body.appendChild(layer);
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    p.className = 'fx-piece';
    const ang = Math.random() * Math.PI * 2;
    const dist = 80 + Math.random() * 160;
    const dx = Math.cos(ang) * dist;
    const dy = Math.sin(ang) * dist - 120;
    p.style.left = x + 'px'; p.style.top = y + 'px';
    p.style.background = COLORS[i % COLORS.length];
    p.style.setProperty('--dx', dx + 'px');
    p.style.setProperty('--dy', dy + 'px');
    p.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
    p.style.animationDelay = (Math.random() * 80) + 'ms';
    if (i % 3 === 0) p.style.borderRadius = '50%';
    layer.appendChild(p);
  }
  setTimeout(() => layer.remove(), 1600);
}

export function confettiFrom(el, count) {
  const r = el ? el.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
  confetti(r.left + r.width / 2, r.top + r.height / 2, count);
}

export function floatText(el, text) {
  const r = el ? el.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0 };
  const t = document.createElement('div');
  t.className = 'fx-float';
  t.textContent = text;
  t.style.left = (r.left + r.width / 2) + 'px';
  t.style.top = r.top + 'px';
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1400);
}

// 숫자가 착착 올라가는 효과
export function countUp(el, from, to, ms = 900) {
  if (!el) return;
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    const v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
    el.textContent = v.toLocaleString();
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function buzz(pattern = 30) { try { navigator.vibrate && navigator.vibrate(pattern); } catch (e) { /* 미지원 */ } }

// ---- 소리: 첫 터치 때 소리 장치를 깨워둬야 나중에 알림 소리를 낼 수 있어요 ----
let ctx = null;
export function unlockAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch (e) { /* 소리 미지원 */ }
}
function tone(freq, start, dur, vol = 0.25) {
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(0, ctx.currentTime + start);
  g.gain.linearRampToValueAtTime(vol, ctx.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);
  o.connect(g); g.connect(ctx.destination);
  o.start(ctx.currentTime + start); o.stop(ctx.currentTime + start + dur + 0.05);
}
// 알림음: 공부는 짧게 두 번, 여가 종료는 더 길고 크게 세 번 반복
export function chime(kind = 'study') {
  try {
    unlockAudio(); if (!ctx) return;
    if (kind === 'leisure') {
      for (let r = 0; r < 3; r++) { tone(880, r * 1.0, 0.25, 0.35); tone(660, r * 1.0 + 0.3, 0.25, 0.35); tone(990, r * 1.0 + 0.6, 0.3, 0.35); }
    } else { tone(784, 0, 0.25); tone(1046, 0.25, 0.35); }
  } catch (e) { /* 소리 미지원 */ }
}
export function yay() { try { unlockAudio(); if (!ctx) return; tone(523, 0, 0.12, 0.2); tone(659, 0.1, 0.12, 0.2); tone(784, 0.2, 0.2, 0.2); } catch (e) { /* 소리 미지원 */ } }
