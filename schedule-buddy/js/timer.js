// 공부 타이머 (아이) + 하루 집공부 양 확인 (부모)
import { state, rerender, itemsFor, kidDoc, saveStudyLog } from './store.js';
import { esc, toast, ymd, addDays, parseYmd, toMin, DAYS } from './util.js';

const key = () => 'sb-timer-' + (state.kid || '');
export function getTimer() { try { return JSON.parse(localStorage.getItem(key()) || 'null'); } catch { return null; } }
function setTimer(t) { try { if (t) localStorage.setItem(key(), JSON.stringify(t)); else localStorage.removeItem(key()); } catch { /* 저장 불가 */ } }
export const elapsed = (t) => Math.floor(((t.acc || 0) + (t.paused ? 0 : Date.now() - t.start)) / 1000);
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// 지금 할 일 카드 안의 타이머 부분
export function timerBlock(it) {
  const t = getTimer();
  if (t && t.key === it.key) {
    return `<div class="timer ${t.paused ? 'paused' : ''}">
      <p class="timer-num" id="timer-num" aria-live="off">${mmss(elapsed(t))}</p>
      <div class="row"><button class="btn soft grow" data-act="timerPause">${t.paused ? '▶ 다시 시작' : '⏸ 잠깐 쉬기'}</button>
      <button class="btn primary grow" data-act="timerDone" data-arg="${esc(it.key)}">${it.cam ? '📷 다 했어요' : '✅ 다 했어요'}</button></div></div>`;
  }
  if (t && t.key !== it.key) return `<p class="lbl">⏱ "${esc(t.title)}" 타이머가 켜져 있어요</p>`;
  return `<button class="btn soft full" data-act="timerStart" data-arg="${esc(it.key)}">▶ 공부 시작 (타이머)</button>`;
}
// 1초마다 숫자만 바꿔요 (화면 전체를 다시 그리지 않게)
let tickId = 0;
export function startTicker() {
  clearInterval(tickId);
  tickId = setInterval(() => {
    const el = document.getElementById('timer-num'); const t = getTimer();
    if (el && t) el.textContent = mmss(elapsed(t));
  }, 1000);
}
export function timerHandlers(doneFn) {
  return {
    timerStart: (el) => {
      const it = itemsFor(ymd()).find((i) => i.key === el.dataset.arg); if (!it) return;
      setTimer({ key: it.key, title: it.title, start: Date.now(), acc: 0, paused: false, startedAt: Date.now() });
      toast('시작! 집중해 보자 💪'); rerender();
    },
    timerPause: () => {
      const t = getTimer(); if (!t) return;
      if (t.paused) { t.paused = false; t.start = Date.now(); } else { t.acc = (t.acc || 0) + (Date.now() - t.start); t.paused = true; }
      setTimer(t); rerender();
    },
    timerDone: async (el) => {
      const t = getTimer();
      const it = itemsFor(ymd()).find((i) => i.key === el.dataset.arg);
      if (t && it) { try { await saveStudyLog(it, elapsed(t), t.startedAt); } catch (e) { console.warn(e); } }
      setTimer(null);
      await doneFn(el);
    }
  };
}
export const studyMins = (k) => { const l = state.studylog && state.studylog[k]; return l ? Math.round(l.secs / 60) : 0; };

// ---------- 하루 집공부 양 ----------
const LIMIT = { 1: 60, 2: 75, 3: 90, 4: 105, 5: 120, 6: 135, 7: 150, 8: 165, 9: 180 }; // 학년별로 집에서 하기 무난한 시간(분) — 대략의 기준
export function homeMinutes(d) {
  return itemsFor(d).filter((i) => !i.leisure && i.skind !== 'school' && i.skind !== 'academy' && !i.arrive).reduce((n, i) => {
    if (i.start && i.end) return n + Math.max(0, toMin(i.end) - toMin(i.start));
    return n + (i.kind === 'task' ? 20 : 30);
  }, 0);
}
export function loadLimit() {
  const k = kidDoc();
  return Number(k.loadOk) || LIMIT[Number(k.grade)] || 120;
}
const hmTxt = (m) => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ' ' + (m % 60) + '분' : ''}` : `${m}분`);
export function loadCard() {
  if (!state.kid) return '';
  const lim = loadLimit();
  const days = [0, 1].map((k) => addDays(ymd(), k)).map((d) => ({ d, m: homeMinutes(d) })).filter((x) => x.m > lim);
  const ack = kidDoc().loadAck || '';
  const show = days.filter((x) => x.d > ack);
  if (!show.length) return '';
  return `<div class="card load-card">
    <h2>📚 집공부가 많은 날이 있어요</h2>
    ${show.map((x) => `<p>${x.d === ymd() ? '오늘' : '내일'}(${DAYS[parseYmd(x.d).getDay()]}) 집공부 예정 <b>${hmTxt(x.m)}</b> · 기준 ${hmTxt(lim)}</p>`).join('')}
    <p class="lbl">${kidDoc().loadOk ? '전에 알려주신 기준이에요.' : kidDoc().grade ? '학년으로 정한 대략의 기준이에요.' : '설정 탭에서 학년을 고르면 더 잘 맞아요.'} 학원·학교·놀이는 빼고 셌어요.</p>
    <div class="fit-btns"><button class="btn soft small" data-act="loadOk" data-arg="${show[show.length - 1].m}">우리 아이에겐 괜찮아요</button>
    <button class="btn ghost small" data-act="loadAck" data-arg="${show[show.length - 1].d}">알겠어요 (이번만)</button></div>
  </div>`;
}
export function weekLoadLine(d) { const m = homeMinutes(d); return m ? `<span class="load ${m > loadLimit() ? 'over' : ''}">${hmTxt(m)}</span>` : ''; }
