// 밀린 교재 차시를 비어 있는 시간에 끼워 넣기 (부모)
import { state, rerender, itemsFor, setOverride, syncBookAlarms } from './store.js';
import { hasPlan, isStudyDay, timeFor } from './bookplan.js';
import { esc, toast, ymd, addDays, parseYmd, fmtMD, toMin, DAYS } from './util.js';
import { warnOverlap } from './overlap.js';

const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// 지난 2주 동안 공부하는 날이었는데 안 한 날 수
export function missedDays(b) {
  if (!hasPlan(b)) return [];
  const out = [];
  const today = ymd();
  for (let d = addDays(today, -14); d < today; d = addDays(d, 1)) {
    if (b.plan.startDate && d < b.plan.startDate) continue;
    if (b.createdAtMs && d < ymd(new Date(b.createdAtMs))) continue;
    if (!isStudyDay(b, d)) continue;
    if (!state.comps[`${d}_bk_${b.id}`]) out.push(d);
  }
  return out;
}

// 보통 공부 시간 길이(분)
function usualLen(b) {
  const ws = Object.values(b.plan.week || {}).filter((r) => r.mode === 'time' && r.start && r.end).map((r) => toMin(r.end) - toMin(r.start)).filter((m) => m > 0);
  return ws.length ? Math.round(ws.reduce((x, y) => x + y, 0) / ws.length) : 40;
}
function usualStart(b) {
  const r = Object.values(b.plan.week || {}).find((x) => x.mode === 'time' && x.start);
  return r ? toMin(r.start) : 19 * 60;
}

// 앞으로 2주 안(끝날 날짜 전)에 이 교재를 안 하는 날 중, 다른 일정과 안 겹치는 빈 시간
export function freeSlots(b, want) {
  const len = usualLen(b), pref = usualStart(b);
  const skip = new Set(state.events.flatMap((e) => e.skipDates || []));
  const out = [];
  const last = b.due && b.due < addDays(ymd(), 14) ? b.due : addDays(ymd(), 14);
  for (let d = addDays(ymd(), 1); d <= last && out.length < want + 4; d = addDays(d, 1)) {
    if (skip.has(d) || isStudyDay(b, d)) continue;
    const wd = parseYmd(d).getDay();
    const busy = itemsFor(d).filter((i) => i.start).map((i) => [toMin(i.start), i.end ? toMin(i.end) : toMin(i.start) + 30]);
    const from = wd === 0 || wd === 6 ? 10 * 60 : 15 * 60, to = 21 * 60;
    const cands = [pref, ...Array.from({ length: (to - from) / 30 }, (_, k) => from + k * 30)].filter((s, i, a) => a.indexOf(s) === i && s >= from && s + len <= to);
    const s = cands.find((st) => busy.every(([a, z]) => st + len <= a || z <= st));
    if (s != null) out.push({ date: d, start: hm(s), end: hm(s + len) });
  }
  return out;
}

// 이미 넣어 둔 보충 일정(오늘 이후)을 빼고 남은 밀린 횟수
export function stillMissed(b) {
  const m = missedDays(b);
  const planned = Object.entries(b.over || {}).filter(([d, o]) => o && o.catch && d >= ymd()).length;
  const madeUp = Object.entries(b.over || {}).filter(([d, o]) => o && o.catch && d < ymd() && state.comps[`${d}_bk_${b.id}`]).length;
  return { list: m, left: Math.max(0, m.length - planned - madeUp), planned };
}
export function catchupNote(b) {
  if (!(state.profile && state.profile.role === 'parent')) return '';
  const sm = stillMissed(b); const m = sm.list;
  if (!sm.left || b.plan.catchAck === ymd()) return sm.planned ? `<p class="lbl">📌 보충 일정 ${sm.planned}번이 잡혀 있어요.</p>` : '';
  return `<div class="catch-note">📌 지난 2주 동안 <b>${m.length}번</b> 못 했어요${sm.planned ? ` (보충 ${sm.planned}번은 잡혀 있어요)` : ''} (${m.slice(-3).map(fmtMD).join(', ')}${m.length > 3 ? ' 등' : ''}).
    <div class="fit-btns"><button class="btn primary small" data-act="catchOpen" data-arg="${esc(b.id)}">빈 시간에 보충하기</button>
    <button class="btn ghost small" data-act="catchLater" data-arg="${esc(b.id)}">오늘은 그냥 둘게요</button></div></div>`;
}

export function catchupSheet() {
  const c = state.ui.catchup;
  const b = c && state.books.find((x) => x.id === c.bookId);
  if (!b) return '';
  return `<div class="sheet-back" data-act="catchClose"></div>
    <div class="sheet" role="dialog" aria-label="밀린 차시 보충">
      <div class="row between"><h2 style="font-size:18px">📌 ${esc(b.name)} 보충하기</h2><button class="icon-btn" data-act="catchClose" aria-label="닫기">✕</button></div>
      <p class="lbl">못 한 ${c.missed}번을 앞으로 2주 안의 빈 시간에 끼워 넣어요. 다른 일정과 겹치지 않는 시간만 골랐어요. 보충한 만큼 뒤 차시가 앞당겨져요.</p>
      ${c.slots.length ? c.slots.map((x, n) => `<button class="ti-replace ${x.on ? 'on' : ''}" data-act="catchPick" data-arg="${n}">${x.on ? '☑' : '☐'} ${fmtMD(x.date)}(${DAYS[parseYmd(x.date).getDay()]}) ${x.start}~${x.end}</button>`).join('')
        : '<p>앞으로 2주 안에 비어 있는 시간이 없어요. 끝나는 날을 늦추거나 하루 분량을 늘려 주세요.</p>'}
      ${c.slots.length ? `<button class="btn primary full big-btn" data-act="catchSave">고른 ${c.slots.filter((x) => x.on).length}번 보충 일정 넣기</button>` : ''}
      <p class="lbl">시간은 넣은 뒤에 일정을 눌러 바꿀 수 있어요.</p>
    </div>`;
}

export function catchupHandlers() {
  const ui = state.ui;
  return {
    catchOpen: (el) => {
      const b = state.books.find((x) => x.id === el.dataset.arg); if (!b) return;
      const missed = stillMissed(b).left;
      const slots = freeSlots(b, missed).map((x, i) => ({ ...x, on: i < missed }));
      ui.catchup = { bookId: b.id, missed, slots }; rerender();
    },
    catchClose: () => { ui.catchup = null; rerender(); },
    catchPick: (el) => { const x = ui.catchup.slots[Number(el.dataset.arg)]; x.on = !x.on; rerender(); },
    catchSave: async (el) => {
      const c = ui.catchup; const list = c.slots.filter((x) => x.on);
      if (!list.length) { toast('보충할 날을 골라 주세요'); return; }
      el.disabled = true;
      try {
        for (const x of list) await setOverride(c.bookId, x.date, { extra: true, catch: true, start: x.start, end: x.end });
        ui.catchup = null; toast(`보충 일정 ${list.length}번을 넣었어요`); syncBookAlarms(); warnOverlap('bk_' + c.bookId);
      } catch (e) { console.error(e); el.disabled = false; toast('넣지 못했어요'); }
      rerender();
    },
    catchLater: async (el) => {
      const { setBookFields } = await import('./store.js');
      try { await setBookFields(el.dataset.arg, { 'plan.catchAck': ymd() }); } catch (e) { /* 괜찮아요 */ }
    }
  };
}
