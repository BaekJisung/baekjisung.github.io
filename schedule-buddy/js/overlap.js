// 겹치는 일정 찾기: 시간이 있는 일정·교재끼리 겹치면 알려주고, 부모가 "같이 해요"로 정하거나 시간을 바꿔요
import { state, itemsFor, rerender, setOverlapOk } from './store.js';
import { esc, toast, ymd, addDays, fmtMD, toMin } from './util.js';

export const uidOf = (i) => (i.kind === 'book' ? 'bk_' + i.id : i.kind === 'schedule' ? 'sc_' + i.id : null);
const pairKey = (a, b) => [uidOf(a), uidOf(b)].sort().join('|');
const span = (i) => { const s = toMin(i.start); const e = i.end ? toMin(i.end) : s + 30; return [s, e > s ? e : s + 30]; };

export function overlapsOn(d) {
  const ok = state.overlapOk || {};
  // 학교·놀이는 원래 다른 일과 겹칠 수 있어서 빼고, 공부·학원끼리만 봐요
  const xs = itemsFor(d).filter((i) => uidOf(i) && i.start && !i.leisure && i.skind !== 'school');
  const out = [];
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
    const a = xs[i], b = xs[j];
    if (ok[pairKey(a, b)]) continue;
    const [as, ae] = span(a), [bs, be] = span(b);
    if (as < be && bs < ae) out.push({ a, b, date: d });
  }
  return out;
}

// 앞으로 14일 동안 겹치는 것을 짝별로 묶어요
export function upcomingOverlaps(days = 14) {
  const map = new Map();
  for (let k = 0; k < days; k++) {
    const d = addDays(ymd(), k);
    for (const o of overlapsOn(d)) {
      const key = pairKey(o.a, o.b);
      if (!map.has(key)) map.set(key, { key, a: o.a, b: o.b, dates: [] });
      map.get(key).dates.push(d);
    }
  }
  return [...map.values()];
}

const short = (i) => (i.kind === 'book' ? i.title.split(' · ')[0] : i.title);
const hm = (i) => `${i.start}${i.end ? '~' + i.end : ''}`;

export function overlapCard() {
  const list = upcomingOverlaps();
  if (!list.length) return '';
  return `<div class="card overlap-card" role="alert">
    <h2>⚠️ 겹치는 일정이 있어요</h2>
    ${list.map((o) => `
      <div class="ov">
        <p><b>${esc(short(o.a))}</b> ${esc(hm(o.a))} 일정과 <b>${esc(short(o.b))}</b> ${esc(hm(o.b))} 일정이 겹쳐요</p>
        <p class="lbl">${fmtMD(o.dates[0])}${o.dates.length > 1 ? ` 외 ${o.dates.length - 1}일` : ''}</p>
        <div class="row wrap">
          <button class="btn soft small" data-act="ovOk" data-arg="${esc(o.key)}">같이 해도 돼요</button>
          <button class="btn ghost small" data-act="ovEdit" data-arg="${esc(uidOf(o.a))}|${o.dates[0]}">${esc(short(o.a))} 바꾸기</button>
          <button class="btn ghost small" data-act="ovEdit" data-arg="${esc(uidOf(o.b))}|${o.dates[0]}">${esc(short(o.b))} 바꾸기</button>
        </div>
      </div>`).join('')}
  </div>`;
}

// 저장한 직후 그 일정이 다른 것과 겹치면 알려줘요
export function warnOverlap(uid) {
  setTimeout(() => {
    const o = upcomingOverlaps().find((x) => uidOf(x.a) === uid || uidOf(x.b) === uid);
    if (!o) return;
    const other = uidOf(o.a) === uid ? o.b : o.a;
    if (state.ui.tab === 'today') { toast(`${short(other)} 일정과 겹쳐요. 위에서 어떻게 할지 정해 주세요`); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    else toast(`${short(other)} 일정과 겹쳐요. 오늘 탭에서 어떻게 할지 정해 주세요`);
  }, 400);
}

export function overlapHandlers() {
  const ui = state.ui;
  return {
    ovOk: async (el) => {
      try { await setOverlapOk(el.dataset.arg); toast('같이 하는 걸로 정했어요'); } catch (e) { console.error(e); toast('저장하지 못했어요'); }
    },
    ovEdit: (el) => {
      const [uid, date] = el.dataset.arg.split('|');
      const id = uid.slice(3);
      if (uid.startsWith('bk_')) { ui.bookEdit = { bookId: id, date, opt: 'time' }; rerender(); return; }
      ui.schedEdit = { id, date, opt: 'time' }; rerender();
    }
  };
}
