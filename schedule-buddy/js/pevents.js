// 부모님 내 일정: 말로 "9월 3일 오후 3시 치과 예약, 한 시간 전 알람" → 일정 + 알림
import { db, doc, collection, onSnapshot, setDoc, deleteDoc, serverTimestamp, query, where } from './firebase.js';
import { state, rerender, fid } from './store.js';
import { listen, voiceSupported } from './voice.js';
import { esc, toast, ymd, addDays, parseYmd, fmtMD, DAYS, icon } from './util.js';

const NUMK = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12, 삼십: 30, 이십: 20, 십: 10, 십오: 15, 사십: 40, 오십: 50 };
const num = (x) => (x == null ? null : /^\d+$/.test(x) ? Number(x) : NUMK[x] ?? null);
const pad = (n) => String(n).padStart(2, '0');
const WDS = '일월화수목금토';

// 말 → { title, date, time, lead }
// 말한 문장에서 날짜 부분만 찾아 지워요 (할 일·하루 일정 넣기에서 써요)
export function cutDate(text, now = new Date()) {
  const p = parseEvent(text, now);
  const rest = String(text || '').replace(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일\s*(에|날)?/, ' ')
    .replace(/(오늘|내일|모레|글피)\s*(은|에)?/, ' ')
    .replace(/(다음\s*주|담주|이번\s*주)?\s*([월화수목금토일])요일\s*(에|날)?/, ' ');
  return { date: p.date, rest };
}
export function parseEvent(text, now = new Date()) {
  let t = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
  const out = { title: '', date: '', time: '', lead: 30, leadSaid: false };
  const today = ymd(now);
  const cut = (re) => { const m = t.match(re); if (m) t = t.replace(m[0], ' '); return m; };
  // 알림: "한 시간 전", "30분 전", "1시간 반 전", "하루 전", "전날"
  let m = cut(/(\d+|한|두|세|반)\s*시간\s*(반)?\s*전\s*(에)?\s*(알람|알림)?(으로|로)?\s*(해\s*줘|울려\s*줘|알려\s*줘)?/);
  if (m) { out.lead = (m[1] === '반' ? 30 : num(m[1]) * 60) + (m[2] ? 30 : 0); out.leadSaid = true; }
  else if ((m = cut(/(\d+|십오|삼십|이십|사십|오십|십)\s*분\s*전\s*(에)?\s*(알람|알림)?(으로|로)?\s*(해\s*줘|울려\s*줘|알려\s*줘)?/))) { out.lead = num(m[1]); out.leadSaid = true; }
  else if ((m = cut(/(하루\s*전|전날)\s*(에)?\s*(알람|알림)?(으로|로)?/))) { out.lead = 1440; out.leadSaid = true; }
  else if ((m = cut(/(정각|시간\s*맞춰)\s*(에)?\s*(알람|알림)?/))) { out.lead = 0; out.leadSaid = true; }
  // 날짜
  if ((m = cut(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일\s*(에|날)?/))) {
    let y = m[1] ? Number(m[1]) : now.getFullYear();
    let d = `${y}-${pad(m[2])}-${pad(m[3])}`;
    if (!m[1] && d < today) d = `${y + 1}-${pad(m[2])}-${pad(m[3])}`;
    out.date = d;
  } else if ((m = cut(/(오늘|내일|모레|글피)\s*(은|에)?/))) {
    out.date = addDays(today, { 오늘: 0, 내일: 1, 모레: 2, 글피: 3 }[m[1]]);
  } else if ((m = cut(/(다음\s*주|담주|이번\s*주)?\s*([월화수목금토일])요일\s*(에|날)?/))) {
    const want = WDS.indexOf(m[2]); const cur = now.getDay();
    let diff = (want - cur + 7) % 7;
    if (m[1] && /다음|담/.test(m[1])) { const toMon = ((8 - cur) % 7) || 7; diff = toMon + ((want + 6) % 7); }
    out.date = addDays(today, diff);
  } else if ((m = cut(/(\d{1,2})\s*일\s*(에|날)?(?!\s*(전|동안))/))) {
    let y = now.getFullYear(), mo = now.getMonth() + 1;
    let d = `${y}-${pad(mo)}-${pad(m[1])}`;
    if (d < today) { mo += 1; if (mo > 12) { mo = 1; y += 1; } d = `${y}-${pad(mo)}-${pad(m[1])}`; }
    out.date = d;
  }
  // 시간
  if ((m = cut(/(\d{1,2}):(\d{2})/))) out.time = `${pad(m[1])}:${m[2]}`;
  else if ((m = cut(/(오전|오후|아침|낮|저녁|밤|새벽)?\s*(\d{1,2}|열두|열한|열|아홉|여덟|일곱|여섯|다섯|네|세|두|한)\s*시\s*(반|(\d{1,2})\s*분)?\s*(에|까지|부터)?/))) {
    let h = num(m[2]); const mi = m[3] === '반' ? 30 : Number(m[4] || 0);
    const ap = m[1] || '';
    if (/오후|저녁|밤/.test(ap) && h < 12) h += 12;
    else if (/낮/.test(ap) && h < 6) h += 12;
    else if (!ap && h >= 1 && h <= 7) h += 12; // "3시 치과"는 보통 오후
    if (/오전|아침|새벽/.test(ap) && h === 12) h = 0;
    if (h != null && h < 24) out.time = `${pad(h)}:${pad(mi)}`;
  }
  // 남은 말 = 일정 이름
  out.title = t.replace(/(알람|알림)\s*(해\s*줘|맞춰\s*줘|울려\s*줘|설정해\s*줘)?/g, ' ').replace(/(일정|스케줄)\s*(넣어\s*줘|추가해\s*줘|잡아\s*줘)/g, ' ')
    .replace(/(넣어\s*줘|추가해\s*줘|기록해\s*줘|알려\s*줘|해\s*줘)/g, ' ').replace(/^[\s,.·]*(에|은|는|이|가)?\s+/, ' ').replace(/[,.·]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!out.date && out.time) out.date = today;
  return out;
}

// ---------- 구독 ----------
let unsub = null;
export function watchPevents() {
  if (unsub || !state.profile) return;
  unsub = onSnapshot(query(collection(db, 'families', fid(), 'pevents'), where('date', '>=', addDays(ymd(), -1))), (qs) => {
    state.pevents = qs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
    rerender();
  }, () => {});
}
export function stopPevents() { if (unsub) unsub(); unsub = null; state.pevents = []; }
const mine = () => (state.pevents || []).filter((e) => e.uid === state.user.uid || e.shared);
const leadTxt = (m) => (m === 0 ? '정각' : m >= 1440 ? '하루 전' : m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ' ' + (m % 60) + '분' : ''} 전` : `${m}분 전`);

export function peventCard() {
  const list = mine().filter((e) => e.date >= ymd()).slice(0, 8);
  return `<div class="card pev-card">
    <div class="row between"><h2>📅 내 일정</h2>
      ${voiceSupported() ? `<button class="btn primary small" data-act="pevMic">${icon.mic()} 말로 넣기</button>` : ''}</div>
    <p class="lbl">예: "9월 3일 오후 3시 치과 예약, 한 시간 전 알람" · 알림은 기본 30분 전이에요</p>
    ${list.length ? list.map((e) => `<button class="pev-row" data-act="pevEdit" data-arg="${esc(e.id)}">
      <span class="pev-date">${fmtMD(e.date)}<span class="lbl">${DAYS[parseYmd(e.date).getDay()]}${e.date === ymd() ? ' · 오늘' : ''}</span></span>
      <span class="grow"><b>${esc(e.title)}</b><span class="lbl">${e.time || '시간 없음'} · 🔔 ${leadTxt(e.lead ?? 30)}${e.shared ? ' · 가족 공유' : ''}</span></span></button>`).join('')
      : '<p class="lbl">아직 일정이 없어요.</p>'}
    <button class="link-btn" data-act="pevNew">직접 적어서 넣기</button>
  </div>`;
}

export function peventSheet() {
  const f = state.ui.pev;
  if (!f) return '';
  return `<div class="sheet-back" data-act="pevClose"></div>
    <div class="sheet" role="dialog" aria-label="내 일정">
      <div class="row between"><h2 style="font-size:18px">${f.id ? '일정 고치기' : '📅 내 일정 넣기'}</h2><button class="icon-btn" data-act="pevClose" aria-label="닫기">✕</button></div>
      ${f.listening ? '<p class="grade-row pev-hint"><span class="spin dark"></span><span>듣고 있어요…<br><b>말하거나</b>, 아래 칸에 <b>직접 적어도 돼요</b></span></p>' : ''}
      ${f.heard ? `<p class="lbl">“${esc(f.heard)}”</p>` : ''}
      <div class="field"><label for="pev-title">무슨 일정?</label><input id="pev-title" class="inp" value="${esc(f.title || '')}" placeholder="예: 치과 예약" maxlength="40"></div>
      <div class="grid2"><div class="field"><label for="pev-date">날짜</label><input id="pev-date" class="inp" type="date" value="${esc(f.date || ymd())}"></div>
        <div class="field"><label for="pev-time">시간</label><input id="pev-time" class="inp" type="time" value="${esc(f.time || '')}"></div></div>
      <div class="field"><label>알림</label><div class="mini-seg big">${[[0, '정각'], [10, '10분 전'], [30, '30분 전'], [60, '1시간 전'], [1440, '하루 전']].map(([v, l]) => `<button class="${Number(f.lead ?? 30) === v ? 'on' : ''}" data-act="pevLead" data-arg="${v}">${l}</button>`).join('')}</div>
        ${![0, 10, 30, 60, 1440].includes(Number(f.lead ?? 30)) ? `<p class="lbl">말한 대로 ${leadTxt(Number(f.lead))}에 울려요</p>` : ''}</div>
      <button class="ti-replace ${f.shared ? 'on' : ''}" data-act="pevShare">${f.shared ? '☑' : '☐'} 다른 보호자와 같이 보기 (알림도 같이)</button>
      <button class="btn primary full big-btn" data-act="pevSave">저장</button>
      ${f.id ? '<button class="btn ghost full" data-act="pevDel">이 일정 지우기</button>' : ''}
      ${voiceSupported() && !f.id ? `<button class="btn soft full" data-act="pevMic">${icon.mic('#2563EB')} ${f.heard ? '다시 말하기' : '말로 넣기'}</button>` : ''}
    </div>`;
}

let rec = null;
// 듣는 중에 칸을 눌러 직접 적기 시작하면 듣기를 멈춰요
document.addEventListener('focusin', (e) => { if (rec && state.ui.pev && /^pev-/.test(e.target.id || '')) { state.ui.pev.typed = true; document.querySelector('.sheet .grade-row')?.remove(); rec.stop(); } });
function readF() {
  const f = state.ui.pev; const g = (id) => document.getElementById(id);
  if (f && g('pev-title')) { f.title = g('pev-title').value; f.date = g('pev-date').value; f.time = g('pev-time').value; }
  return f;
}
export function peventHandlers() {
  const ui = state.ui;
  return {
    pevNew: () => { ui.pev = { title: '', date: ymd(), time: '', lead: 30 }; rerender(); },
    pevEdit: (el) => { const e = (state.pevents || []).find((x) => x.id === el.dataset.arg); if (e) { ui.pev = { ...e }; rerender(); } },
    pevClose: () => { if (rec) rec.stop(); ui.pev = null; rerender(); },
    pevMic: () => {
      if (rec) { rec.stop(); return; }
      ui.pev = { ...(ui.pev || {}), listening: true, heard: '' }; rerender();
      rec = listen({
        onText: (x) => { ui.pev.heard = x; const p = document.querySelector('.sheet .lbl'); if (p && ui.pev.listening) p.textContent = `“${x}”`; },
        onEnd: (x) => {
          rec = null; readF(); const txt = x || ui.pev.heard || '';
          if (ui.pev.typed) { ui.pev.listening = false; ui.pev.typed = false; rerender(); return; }
          const p = parseEvent(txt);
          ui.pev = { ...ui.pev, listening: false, heard: txt, title: p.title || ui.pev.title || '', date: p.date || ui.pev.date || ymd(), time: p.time || ui.pev.time || '', lead: p.leadSaid ? p.lead : (ui.pev.lead ?? 30) };
          rerender();
        },
        onError: (e) => { rec = null; ui.pev.listening = false; rerender(); if (e === 'not-allowed') toast('마이크 사용을 허용해 주세요'); }
      });
    },
    pevLead: (el) => { readF().lead = Number(el.dataset.arg); rerender(); },
    pevShare: () => { const f = readF(); f.shared = !f.shared; rerender(); },
    pevSave: async (el) => {
      const f = readF();
      if (!f.title.trim()) { toast('무슨 일정인지 적어 주세요'); return; }
      if (!f.date) { toast('날짜를 골라 주세요'); return; }
      el.disabled = true;
      const id = f.id || doc(collection(db, 'families', fid(), 'pevents')).id;
      try {
        await setDoc(doc(db, 'families', fid(), 'pevents', id), { uid: f.uid || state.user.uid, title: f.title.trim(), date: f.date, time: f.time || '', lead: Number(f.lead ?? 30), shared: !!f.shared, updatedAt: serverTimestamp() });
        ui.pev = null; toast(`${fmtMD(f.date)}${f.time ? ' ' + f.time : ''} ${f.title.trim()} · ${leadTxt(Number(f.lead ?? 30))} 알림`);
      } catch (e) { console.error(e); el.disabled = false; toast('저장하지 못했어요'); }
      rerender();
    },
    pevDel: async () => { try { await deleteDoc(doc(db, 'families', fid(), 'pevents', ui.pev.id)); ui.pev = null; toast('지웠어요'); } catch (e) { toast('지우지 못했어요'); } rerender(); }
  };
}
