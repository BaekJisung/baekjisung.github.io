// 주간 계획표(시간표 모양)와 교재 일일 스케줄표
import { state, itemsFor, rerender } from './store.js';
import { hasPlan, sessionsOf, assignments } from './bookplan.js';
import { esc, DAYS, ymd, addDays, parseYmd, fmtMD, toMin } from './util.js';

const PAL = ['#FCE4D6', '#E2D3F2', '#DDEBF7', '#FFF2CC', '#E2EFDA', '#F8CBAD', '#D9E1F2', '#FBE5D6', '#EADCF8', '#DEEAF6'];
const LEISURE = '#A9D08E';
const hash = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const keyOf = (i) => (i.kind === 'book' ? i.title.split(' · ')[0] : i.title);
const colorOf = (i) => (i.leisure ? LEISURE : PAL[hash(keyOf(i)) % PAL.length]);
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export function weekStartOf(date) { const d = parseYmd(date); return addDays(date, -((d.getDay() + 6) % 7)); }

// 한 주 시간표
export function timetableGrid(editable, big = false) {
  const ws = state.ui.weekStart || weekStartOf(ymd());
  const days = [...Array(7)].map((_, i) => addDays(ws, i));
  const today = ymd();
  const per = days.map((d) => itemsFor(d));
  const timed = per.flat().filter((i) => i.start);
  let lo = 14 * 60, hi = 21 * 60 + 30;
  if (timed.length) {
    lo = Math.min(...timed.map((i) => toMin(i.start)));
    hi = Math.max(...timed.map((i) => (i.end ? toMin(i.end) : toMin(i.start) + 30)));
    lo = Math.floor(lo / 30) * 30; hi = Math.ceil(hi / 30) * 30;
  }
  const H = big ? 34 : 24;
  const slots = Math.max(1, (hi - lo) / 30);
  const skip = new Set(state.events.flatMap((e) => e.skipDates || []));
  const anyRow = per.some((l) => l.some((i) => !i.start));

  const col = (d, list) => {
    const xs = list.filter((i) => i.start).map((i) => ({ i, s: toMin(i.start), e: i.end ? toMin(i.end) : toMin(i.start) + 30 })).sort((a, b) => a.s - b.s || b.e - a.e);
    // 겹치면 옆으로 나란히
    const lanesEnd = [];
    xs.forEach((x) => { let l = lanesEnd.findIndex((e) => e <= x.s); if (l < 0) { l = lanesEnd.length; lanesEnd.push(0); } lanesEnd[l] = x.e; x.lane = l; });
    xs.forEach((x) => { x.n = Math.max(...xs.filter((y) => y.s < x.e && x.s < y.e).map((y) => y.lane)) + 1; });
    return xs.map((x) => {
      const i = x.i;
      const top = ((Math.max(x.s, lo) - lo) / 30) * H, h = Math.max(H * 0.9, ((Math.min(x.e, hi) - Math.max(x.s, lo)) / 30) * H - 2);
      const act = editable && i.status === 'todo' && (i.kind === 'schedule' || i.kind === 'book') ? `data-act="${i.kind === 'book' ? 'bookItem' : 'schedItem'}" data-arg="${esc(i.id)}|${d}"` : '';
      const done = !i.leisure && i.status !== 'todo';
      const name = i.kind === 'book' ? i.title.replace(' · ', '\n') : i.title;
      return `<${act ? 'button' : 'div'} class="tt-b ${done ? 'done' : ''}" ${act} style="top:${top}px;height:${h}px;left:calc(${(x.lane / x.n) * 100}% + 1px);width:calc(${100 / x.n}% - 2px);background:${colorOf(i)}" title="${esc(i.title)} ${esc(i.start)}~${esc(i.end || '')}">
        <span class="tt-t">${done ? '✓ ' : ''}${esc(name)}</span>${h > H * 1.6 ? `<span class="tt-h">${esc(i.start)}~${esc(i.end || '')}</span>` : ''}</${act ? 'button' : 'div'}>`;
    }).join('');
  };

  return `<div class="tt ${big ? 'big' : ''}" style="--h:${H}px">
    <div class="tt-grid">
      <div class="tt-hd tt-corner">시간</div>
      ${days.map((d) => { const wd = parseYmd(d).getDay(); return `<div class="tt-hd ${d === today ? 'today' : ''} ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}">${DAYS[wd]}<span>${parseYmd(d).getDate()}</span>${skip.has(d) ? '<em>쉼</em>' : ''}</div>`; }).join('')}
      ${anyRow ? `<div class="tt-time any">시간<br>미정</div>${days.map((d, k) => `<div class="tt-any">${per[k].filter((i) => !i.start).map((i) => `<span class="tt-chip ${i.status !== 'todo' ? 'done' : ''}" style="background:${colorOf(i)}">${i.status !== 'todo' ? '✓ ' : ''}${esc(keyOf(i))}</span>`).join('')}</div>`).join('')}` : ''}
      <div class="tt-times" style="height:${slots * H}px">${[...Array(slots)].map((_, k) => `<div style="height:${H}px">${(lo + k * 30) % 60 === 0 || big ? hm(lo + k * 30) : ''}</div>`).join('')}</div>
      ${days.map((d, k) => `<div class="tt-col ${d === today ? 'today' : ''} ${skip.has(d) ? 'off' : ''}" style="height:${slots * H}px">${col(d, per[k])}</div>`).join('')}
    </div>
  </div>`;
}

export function weekTimetable(editable) {
  const ws = state.ui.weekStart || weekStartOf(ymd());
  return `
    <div class="row between week-nav">
      <button class="icon-btn" data-act="weekPrev" aria-label="지난주">‹</button>
      <p class="big">${fmtMD(ws)} ~ ${fmtMD(addDays(ws, 6))}</p>
      <button class="icon-btn" data-act="weekNext" aria-label="다음 주">›</button>
    </div>
    <div class="card tt-card">${timetableGrid(editable)}
      <button class="btn soft full" data-act="ttBig">⤢ 크게 보기</button></div>
    ${editable ? '<p class="lbl center">칸을 누르면 그날만 바꿀 수 있어요. 매주 바꾸려면 요일별 화면에서 고쳐요.</p>' : ''}
    ${state.ui.ttBig ? `<div class="ovl" role="dialog" aria-label="주간 계획표">
      <div class="ovl-top"><button class="icon-btn" data-act="weekPrev" aria-label="지난주">‹</button>
        <h2>주간 계획표 · ${fmtMD(ws)} ~ ${fmtMD(addDays(ws, 6))}</h2>
        <button class="icon-btn" data-act="weekNext" aria-label="다음 주">›</button>
        <button class="btn ghost small" data-act="ttClose">닫기</button></div>
      <div class="ovl-body">${timetableGrid(editable, true)}<p class="lbl center">폰을 가로로 돌리면 더 넓게 보여요.</p></div>
    </div>` : ''}`;
}

// ---------- 교재 일일 스케줄표 ----------
function shortTitle(s, b) {
  if (!s) return '';
  const unit = (b.units || [])[s.unit];
  let t = s.title;
  if (unit && t.startsWith(unit.name + ' · ')) t = t.slice(unit.name.length + 3);
  else if (unit && t.startsWith(unit.name + ' ')) t = t.slice(unit.name.length + 1);
  return t.replace(/ \+ [^+]*? · /g, ' + ');
}

export function bookTableRows(b) {
  const sessions = sessionsOf(b);
  const units = (b.units || []).filter((u) => u.name).slice().sort((x, y) => x.start - y.start);
  const rows = [];
  Object.entries(state.comps).forEach(([k, c]) => {
    if (!k.endsWith('_bk_' + b.id)) return;
    const s = sessions[c.sessionIdx] || {};
    rows.push({ date: c.date || k.slice(0, 10), unit: s.unit ?? -1, todo: shortTitle({ ...s, title: c.sessionTitle || s.title || '' }, { ...b, units }), done: c.status });
  });
  const a = assignments(b);
  Object.entries(a).forEach(([d, x]) => { if (!rows.some((r) => r.date === d)) rows.push({ date: d, unit: x.session.unit, todo: shortTitle(x.session, { ...b, units }), done: null, n: x.n }); });
  rows.sort((x, y) => (x.date < y.date ? -1 : 1));
  if (!rows.length) return { rows, units };
  // 쉬는 기간 줄
  const first = rows[0].date, last = rows[rows.length - 1].date;
  state.events.forEach((e) => {
    const sk = (e.skipDates || []).filter((d) => d >= first && d <= last).sort();
    if (!sk.length) return;
    rows.push({ date: sk[0], rest: true, title: e.title || '휴식', until: sk[sk.length - 1] });
  });
  rows.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.rest ? -1 : 1));
  return { rows, units };
}

export function bookTable() {
  const id = state.ui.bookTable;
  const b = id && state.books.find((x) => x.id === id);
  if (!b) return '';
  const { rows, units } = bookTableRows(b);
  const study = rows.filter((r) => !r.rest);
  const off = hasPlan(b) ? [1, 2, 3, 4, 5, 6, 0].filter((d) => !b.plan.week[d] || b.plan.week[d].mode === 'off').map((d) => DAYS[d]) : [];
  const rests = rows.filter((r) => r.rest).map((r) => `${fmtMD(r.date)}~${fmtMD(r.until)}`);
  const md = (d) => { const x = parseYmd(d); return `${String(x.getMonth() + 1).padStart(2, '0')}월 ${String(x.getDate()).padStart(2, '0')}일`; };
  // 같은 단원이 이어지면 단원 칸을 합쳐요
  const span = []; let k = 0;
  while (k < rows.length) { if (rows[k].rest) { span[k] = 0; k++; continue; } let j = k + 1; while (j < rows.length && !rows[j].rest && rows[j].unit === rows[k].unit) j++; span[k] = j - k; for (let t = k + 1; t < j; t++) span[t] = -1; k = j; }
  const isLastOfUnit = (i) => i < rows.length - 1 && !rows[i].rest && (rows[i + 1].rest || rows[i + 1].unit !== rows[i].unit);
  const lastRow = study[study.length - 1];
  return `<div class="ovl" role="dialog" aria-label="${esc(b.name)} 일일 스케줄">
    <div class="ovl-top"><h2>${esc(b.name)} 일일 스케줄</h2><button class="btn ghost small" data-act="btClose">닫기</button></div>
    <div class="ovl-body">
      <p class="lbl bt-sub">${study.length ? `${fmtMD(study[0].date)}(${DAYS[parseYmd(study[0].date).getDay()]}) ~ ${fmtMD(lastRow.date)}(${DAYS[parseYmd(lastRow.date).getDay()]})` : '아직 일정이 없어요'}${off.length ? ` · ${off.join('·')} 공부 없음` : ''}${rests.length ? ` · 휴식 ${rests.join(', ')}` : ''}</p>
      ${study.length ? `<table class="bt">
        <thead><tr><th>날짜</th><th>요일</th><th>단원</th><th>할 일</th><th>✓</th></tr></thead>
        <tbody>${rows.map((r, i) => {
          if (r.rest) return `<tr class="rest"><td>${md(r.date)}</td><td>${DAYS[parseYmd(r.date).getDay()]}</td><td colspan="3">${esc(r.title)} · 공부 없음 (~${fmtMD(r.until)})</td></tr>`;
          const wd = parseYmd(r.date).getDay();
          const u = units[r.unit];
          const end = r === lastRow;
          return `<tr class="${isLastOfUnit(i) ? 'unit-end' : ''} ${r.date === ymd() ? 'today' : ''}">
            <td>${md(r.date)}</td><td class="${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}">${DAYS[wd]}</td>
            ${span[i] > 0 ? `<td class="bt-unit" rowspan="${span[i]}">${esc(u ? u.name : '')}</td>` : ''}
            <td>${esc(r.todo)}${r.n > 1 ? ` <span class="lbl">(${r.n}차시)</span>` : ''}${end ? ` <b class="bt-end">→ 끝</b>` : ''}</td>
            <td class="bt-chk">${r.done === 'approved' ? '✅' : r.done === 'done' ? '☑️' : '☐'}</td></tr>`;
        }).join('')}</tbody></table>
      <p class="lbl">☑️ 완료(부모님 확인 전) · ✅ 확인 완료</p>` : ''}
    </div></div>`;
}

export function ttHandlers() {
  const ui = state.ui;
  return {
    ttBig: () => { ui.ttBig = true; rerender(); },
    ttClose: () => { ui.ttBig = false; rerender(); },
    bookTableOpen: (el) => { ui.bookTable = el.dataset.arg; rerender(); },
    btClose: () => { ui.bookTable = null; rerender(); }
  };
}
