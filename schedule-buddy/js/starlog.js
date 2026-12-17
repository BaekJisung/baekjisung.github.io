// 별(포인트) 내역: 어떤 걸로 얼마나 받고 썼는지 (부모·아이 같이 써요)
import { state, rerender, childName } from './store.js';
import { esc, ymd, addDays, parseYmd, fmtMD, DAYS } from './util.js';

const dateOf = (l) => l.date || (l.createdAtMs ? ymd(new Date(l.createdAtMs)) : '');
function kindOf(l) {
  if (l.kind === 'spend') return { ico: '🎁', tag: l.status === 'requested' ? '확인 중' : l.status === 'paid' ? '받음' : '', sign: -1 };
  if (l.kind === 'bonus') return { ico: /도착/.test(l.reason || '') ? '📍' : '🎉', tag: /도착/.test(l.reason || '') ? '' : '칭찬', sign: 1 };
  return { ico: l.status === 'confirmed' ? '✅' : '⏳', tag: l.status === 'confirmed' ? '' : '확인 대기', sign: 1 };
}

// 선물에 쓴 때: 신청한 날짜·시간, 받은 시간
const msOf = (v) => (typeof v === 'number' ? v : v && v.toMillis ? v.toMillis() : v && v.seconds ? v.seconds * 1000 : 0);
function hm(ms) { const d = new Date(ms); const h = d.getHours(); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`; }
function spendWhen(x) {
  const a = msOf(x.createdAtMs) || msOf(x.createdAt); if (!a) return '';
  const d = new Date(a); const p = msOf(x.paidAtMs) || msOf(x.paidAt);
  const pd = p ? new Date(p) : null; const same = pd && pd.toDateString() === d.toDateString();
  return `<span class="sl-when">${d.getMonth() + 1}월 ${d.getDate()}일 ${hm(a)} 신청${p ? ` · ${same ? '' : `${pd.getMonth() + 1}월 ${pd.getDate()}일 `}${hm(p)} 받음` : ''}</span>`;
}
export function starLogSheet(kid) {
  const f = state.ui.starLog; if (!f) return '';
  const u = (n) => (kid ? `⭐${n.toLocaleString()}` : `${n.toLocaleString()}점`);
  const today = ymd(); const wk = addDays(today, -parseYmd(today).getDay()); const mon = today.slice(0, 8) + '01';
  const all = state.ledger.map((l) => ({ ...l, d: dateOf(l), k: kindOf(l), amt: Math.abs(Number(l.amount) || 0) }));
  const got = (x) => x.k.sign > 0 && x.status !== 'pending' && x.status !== 'requested' ? x.amt : 0;
  const sum = (arr) => arr.reduce((n, x) => n + got(x), 0);
  const spent = all.filter((x) => x.k.sign < 0 && x.status !== 'rejected').reduce((n, x) => n + x.amt, 0);
  const list = all.filter((x) => (f === 'earn' ? x.k.sign > 0 : f === 'spend' ? x.k.sign < 0 : true))
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : (b.createdAtMs || 0) - (a.createdAtMs || 0))).slice(0, 150);
  const groups = []; list.forEach((x) => { const g = groups[groups.length - 1]; if (g && g.d === x.d) g.items.push(x); else groups.push({ d: x.d, items: [x] }); });
  const dayLbl = (d) => (!d ? '날짜 없음' : d === today ? '오늘' : d === addDays(today, -1) ? '어제' : `${fmtMD(d)} (${DAYS[parseYmd(d).getDay()]})`);
  return `<div class="sheet-back" data-act="starClose"></div>
    <div class="sheet star-log" role="dialog" aria-label="${kid ? '별 포인트 내역' : '포인트 내역'}">
      <div class="row between"><h2 style="font-size:18px">${kid ? '⭐ 내 별 포인트 내역' : `📜 ${esc(childName())} 포인트 내역`}</h2><button class="icon-btn" data-act="starClose" aria-label="닫기">✕</button></div>
      <div class="sl-sum">
        <div><span>이번 주</span><b>+${u(sum(all.filter((x) => x.d >= wk)))}</b></div>
        <div><span>이번 달</span><b>+${u(sum(all.filter((x) => x.d >= mon)))}</b></div>
        <div><span>지금까지</span><b>+${u(sum(all))}</b></div>
        <div><span>선물에 쓴 것</span><b>−${u(spent)}</b></div>
      </div>
      <div class="seg sl-seg">${[['all', '전체'], ['earn', '받은 것'], ['spend', '쓴 것']].map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-act="starFilter" data-arg="${k}">${l}</button>`).join('')}</div>
      <div class="sl-list">
        ${groups.length ? groups.map((g) => `<p class="sl-day">${dayLbl(g.d)}</p>${g.items.map((x) => `<div class="sl-row ${x.k.sign < 0 ? 'minus' : ''} ${x.status === 'pending' || x.status === 'requested' ? 'wait' : ''}">
          <span class="sl-ico">${x.k.ico}</span><span class="grow">${esc(x.reason || x.title || (x.k.sign < 0 ? '선물' : '할 일'))}${x.k.tag ? ` <span class="sl-tag">${x.k.tag}</span>` : ''}${x.k.sign < 0 ? spendWhen(x) : ''}</span>
          <b>${x.k.sign < 0 ? '−' : '+'}${u(x.amt)}</b></div>`).join('')}`).join('')
          : '<p class="lbl" style="text-align:center;margin:24px 0">아직 내역이 없어요</p>'}
      </div>
      <p class="lbl">⏳ 확인 대기는 부모님이 확인하면 확정돼요.</p>
    </div>`;
}
export const starHandlers = () => ({
  starOpen: () => { state.ui.starLog = 'all'; rerender(); },
  starClose: () => { state.ui.starLog = null; rerender(); },
  starFilter: (el) => { state.ui.starLog = el.dataset.arg; rerender(); }
});
