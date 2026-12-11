// 공부 타이머 (아이) + 하루 집공부 양 확인 (부모)
import { state, rerender, itemsFor, kidDoc, saveStudyLog, saveFreeStudy, saveKidFields } from './store.js';
import { esc, toast, ymd, addDays, parseYmd, toMin, DAYS } from './util.js';

const key = () => 'sb-timer-' + (state.kid || '');
export function getTimer() { try { return JSON.parse(localStorage.getItem(key()) || 'null'); } catch { return null; } }
function setTimer(t) { try { if (t) localStorage.setItem(key(), JSON.stringify(t)); else localStorage.removeItem(key()); } catch { /* 저장 불가 */ } }
export const elapsed = (t) => Math.floor(((t.acc || 0) + (t.paused ? 0 : Date.now() - t.start)) / 1000);
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// 지금 할 일 카드 안의 타이머 부분
export function timerBlock(it) {
  if (!freeOn() || getFree()) return '';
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
    const fe = document.getElementById('free-num'); const f = getFree();
    if (fe && f) fe.textContent = hms(elapsed(f));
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
    },
    // 순수 공부 시간
    freeAdd: async () => { try { await saveKidFields(state.kid, { studyTimer: true }); toast('공부 시간 재기를 넣었어요 ⏱'); } catch { toast('저장하지 못했어요'); } },
    freeHide: async () => {
      if (getFree() || getTimer()) { toast('타이머를 먼저 끝내 주세요'); return; }
      try { await saveKidFields(state.kid, { studyTimer: false }); toast('숨겼어요. 지금까지 기록은 그대로 있어요'); } catch { toast('저장하지 못했어요'); }
    },
    freeStart: () => { setFree({ start: Date.now(), acc: 0, paused: false, startedAt: Date.now(), date: ymd() }); toast('공부 시작! 집중해 보자 💪'); rerender(); },
    freePause: () => {
      const t = getFree(); if (!t) return;
      if (t.paused) { t.paused = false; t.start = Date.now(); } else { t.acc = (t.acc || 0) + (Date.now() - t.start); t.paused = true; }
      setFree(t); rerender();
    },
    freeEnd: async () => {
      const t = getFree(); if (!t) return;
      const secs = Math.min(elapsed(t), MAX_SECS);
      setFree(null);
      if (secs < 60) { toast('1분이 안 돼서 기록하지 않았어요'); rerender(); return; }
      try { await saveFreeStudy(t.date || ymd(), secs, t.startedAt); } catch (e) { console.warn(e); toast('저장하지 못했어요'); return; }
      toast(elapsed(t) > MAX_SECS ? '4시간이 넘어서 4시간까지만 기록했어요' : `${hmTxt(Math.round(secs / 60))} 공부했어요! 잘했어 👏`);
      rerender();
    },
    freeCancel: () => { setFree(null); toast('이번 기록은 지웠어요'); rerender(); }
  };
}

// ---------- 순수 공부 시간 (아이가 켜고 싶을 때만) ----------
const MAX_SECS = 4 * 3600; // 끄는 걸 잊었을 때 너무 크게 쌓이지 않게
export const freeOn = () => kidDoc().studyTimer === true;
const fkey = () => 'sb-free-' + (state.kid || '');
export function getFree() { try { return JSON.parse(localStorage.getItem(fkey()) || 'null'); } catch { return null; } }
function setFree(t) { try { if (t) localStorage.setItem(fkey(), JSON.stringify(t)); else localStorage.removeItem(fkey()); } catch { /* 저장 불가 */ } }
const hms = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:` : '') + mmss(s % 3600);
export const freeMins = (d) => { const l = state.studylog && state.studylog['free_' + d]; return l ? Math.round(l.secs / 60) : 0; };
const hm2 = (ms) => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
export function freeCard() {
  if (!state.kid || !freeOn()) return '';
  const t = getFree(); const today = freeMins(ymd());
  const task = getTimer();
  return `<div class="card free-card">
    <div class="row between"><h2>⏱ 순수 공부 시간</h2><span class="lbl">오늘 ${today ? hmTxt(today) : '0분'}</span></div>
    ${t ? `<p class="free-num ${t.paused ? 'paused' : ''}" id="free-num" aria-live="off">${hms(elapsed(t))}</p>
      <p class="lbl center">${hm2(t.startedAt)}에 시작${t.paused ? ' · 잠깐 쉬는 중 (쉬는 시간은 안 세요)' : ''}</p>
      <div class="row"><button class="btn soft grow" data-act="freePause">${t.paused ? '▶ 다시 시작' : '⏸ 잠깐 쉬기'}</button>
      <button class="btn primary grow" data-act="freeEnd">⏹ 공부 끝</button></div>
      <button class="btn ghost small full" data-act="freeCancel">잘못 눌렀어요 (기록 안 하기)</button>`
    : task ? `<p class="lbl">"${esc(task.title)}" 할 일 타이머가 켜져 있어요. 그걸 끝내면 시작할 수 있어요.</p>`
    : `<button class="btn primary full" data-act="freeStart">▶ 공부 시작</button>
      <p class="lbl">공부를 시작할 때 누르고, 끝나면 '공부 끝'을 눌러요. 쉬는 동안은 '잠깐 쉬기'를 눌러 두세요.</p>`}
    ${t ? '' : '<button class="btn ghost small" data-act="freeHide">이 기능 숨기기</button>'}
  </div>`;
}
export function freeAddLink() {
  if (!state.kid || freeOn()) return '';
  return '<button class="btn ghost small full free-add" data-act="freeAdd">⏱ 순수 공부 시간 재기 추가하기</button>';
}
// 부모 화면: 오늘·이번 주 순수 공부 시간
export function freeParentLine() {
  const days = [...Array(7)].map((_, i) => addDays(ymd(), -i));
  const week = days.reduce((n, d) => n + freeMins(d), 0); const today = freeMins(ymd());
  if (!week && !freeOn()) return '';
  return `<div class="card free-line"><p>⏱ 순수 공부 시간 · 오늘 <b>${today ? hmTxt(today) : '0분'}</b> · 최근 7일 <b>${week ? hmTxt(week) : '0분'}</b></p>
    ${freeOn() ? '' : '<p class="lbl">아이가 이 기능을 숨겨 두었어요. 지난 기록만 보여요.</p>'}</div>`;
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
export const hmTxt = (m) => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ' ' + (m % 60) + '분' : ''}` : `${m}분`);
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
