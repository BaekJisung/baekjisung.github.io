// 음성 인식: 기기에 들어 있는 음성 인식을 써요 (별도 비용 없음)
export const voiceSupported = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);

export function listen({ onText, onEnd, onError, maxMs = 60000 }) {
  // 마이크를 다시 누를 때까지 계속 들어요. 아이폰처럼 중간에 끊기면 자동으로 다시 켜서 이어 받아써요.
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { onError && onError('unsupported'); return null; }
  let stopped = false, finals = '', interim = '', r = null, restarts = 0;
  const timer = setTimeout(() => ctrl.stop(), maxMs);
  const text = () => (finals + ' ' + interim).replace(/\s+/g, ' ').trim();
  const pane = showPane(() => ctrl.stop());
  const show = () => pane.set(text());
  const _onEnd = onEnd, _onError = onError;
  onEnd = (t) => { pane.close(); _onEnd && _onEnd(t); };
  onError = (e) => { pane.close(); _onError && _onError(e); };
  function start() {
    r = new SR();
    r.lang = 'ko-KR';
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finals += ' ' + t; else interim += ' ' + t;
      }
      show();
      onText && onText(text());
    };
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return; // 잠깐 조용했던 것뿐이라 계속 들어요
      stopped = true; clearTimeout(timer);
      onError && onError(e.error || 'error');
    };
    r.onend = () => {
      if (interim) { finals += ' ' + interim; interim = ''; }
      if (!stopped && restarts < 20) { restarts++; try { start(); return; } catch (err) { /* 아래에서 끝내요 */ } }
      clearTimeout(timer);
      if (!ctrl._done) { ctrl._done = true; onEnd && onEnd(text()); }
    };
    r.start();
  }
  const ctrl = { _done: false, stop() { stopped = true; try { r && r.stop(); } catch (e) { /* 이미 멈춤 */ } } };
  try { start(); } catch (e) { clearTimeout(timer); onError && onError('start'); return null; }
  ctrl.stop = ((orig) => function () { pane.wait(); orig.call(ctrl); })(ctrl.stop);
  return ctrl;
}

// 듣는 동안 보이는 아래 창
function showPane(onStop) {
  document.querySelectorAll('.voice-pane').forEach((x) => x.remove());
  const el = document.createElement('div');
  el.className = 'voice-pane'; el.setAttribute('role', 'status');
  el.innerHTML = '<div class="vp-head"><span class="vp-dot"></span><span class="vp-st">듣고 있어요. 말해 보세요</span></div><p class="vp-text"></p><button type="button" class="btn primary full vp-stop">✋ 말하기 끝</button>';
  document.body.appendChild(el);
  const t = el.querySelector('.vp-text'), st = el.querySelector('.vp-st'), b = el.querySelector('.vp-stop');
  b.addEventListener('click', (e) => { e.stopPropagation(); onStop(); });
  return {
    set: (x) => { t.textContent = x ? `“${x}”` : ''; },
    wait: () => { st.textContent = '정리하고 있어요…'; b.disabled = true; },
    close: () => el.remove()
  };
}

// ---- 말한 일정 문장을 요일·시간·이름으로 나누기 ----
const DAY_IDX = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
const KNUM = { 열두: 12, 열한: 11, 열: 10, 아홉: 9, 여덟: 8, 일곱: 7, 여섯: 6, 다섯: 5, 네: 4, 세: 3, 두: 2, 한: 1 };

function normalize(t) {
  let s = ` ${t} `.replace(/\s+/g, ' ');
  // "세시" "네 시 반" → "3시" "4시 반"
  for (const [k, v] of Object.entries(KNUM)) s = s.replace(new RegExp(`(^|[^가-힣])${k}\\s?시`, 'g'), `$1${v}시`);
  s = s.replace(/(\d{1,2})\s?시\s?(\d{1,2})\s?분/g, '$1:$2').replace(/(\d{1,2})\s?시\s?반/g, '$1:30').replace(/(\d{1,2})\s?시/g, '$1:00');
  return s;
}

export function parseSchedule(text) {
  const out = { days: [], start: '', end: '', title: '' };
  if (!text) return out;
  let s = normalize(text);
  const days = new Set();
  if (/매일|날마다/.test(s)) [0, 1, 2, 3, 4, 5, 6].forEach((d) => days.add(d));
  if (/평일|주중/.test(s)) [1, 2, 3, 4, 5].forEach((d) => days.add(d));
  if (/주말/.test(s)) [0, 6].forEach((d) => days.add(d));
  s = s.replace(/매일|날마다|평일|주중|주말/g, ' ');
  // "월수금", "화목", "월요일", "토요일마다"
  s = s.replace(/(^|[\s,])(?:매주\s?)?([월화수목금토일]{1,7})(?:요일)?(?=[\s,에마]|$)/g, (m, pre, grp) => {
    [...grp].forEach((c) => days.add(DAY_IDX[c]));
    return pre + ' ';
  });
  s = s.replace(/매주/g, ' ');

  // 시간: (오전|오후|저녁|밤|아침)? HH:MM
  const times = [];
  s = s.replace(/(오전|오후|아침|저녁|밤|낮)?\s?(\d{1,2}):(\d{2})/g, (m, ampm, h, mm) => {
    let H = Number(h); const M = Number(mm);
    if (ampm === '오후' || ampm === '저녁' || ampm === '밤' || ampm === '낮') { if (H < 12) H += 12; }
    else if (!ampm && H >= 1 && H <= 8) H += 12; // 아이 일정은 대부분 오후라서, 1~8시는 오후로 봐요
    if (H === 24) H = 0;
    if (H < 24 && M < 60) times.push(`${String(H).padStart(2, '0')}:${String(M).padStart(2, '0')}`);
    return ' ';
  });
  if (times[0]) out.start = times[0];
  if (times[1]) out.end = times[1];
  else if (times[0]) { const [h, m] = times[0].split(':').map(Number); const e = h * 60 + m + 60; out.end = `${String(Math.floor(e / 60) % 24).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`; }

  // 남은 말 → 일정 이름
  out.title = s.replace(/부터|까지|에서|마다|동안|~|-|,/g, ' ')
    .replace(/(^|\s)(에|에는|은|는|이|가|을|를|그리고|하고)(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/(에|에는|을|를|은|는)$/, '').trim();
  out.days = [...days].sort((a, b) => a - b);
  return out;
}
