// 주간 계획표(시간표 모양)와 교재 일일 스케줄표
import { state, itemsFor, rerender, childName } from './store.js';
import { hasPlan, sessionsOf, assignments, joinS, DEFAULT_WEEK, slotKey, orderUnits, linksOf } from './bookplan.js';
import { esc, DAYS, ymd, addDays, parseYmd, fmtMD, toMin, toast } from './util.js';

const PAL = ['#FCE4D6', '#E2D3F2', '#DDEBF7', '#FFF2CC', '#E2EFDA', '#F8CBAD', '#D9E1F2', '#FBE5D6', '#EADCF8', '#DEEAF6'];
const LEISURE = '#A9D08E';
const hash = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const keyOf = (i) => (i.kind === 'book' ? i.title.split(' · ')[0] : i.title);
const PAL_D = ['#E8975F', '#9B6FD0', '#5B9BD5', '#D9A400', '#70AD47', '#D9692B', '#4472C4', '#E07B39', '#8E5CC8', '#3E8ED0'];
export const strongOf = (i) => (i.leisure ? '#5E9C3A' : PAL_D[hash(keyOf(i)) % PAL_D.length]);
export const colorOf = (i) => (i.leisure ? LEISURE : PAL[hash(keyOf(i)) % PAL.length]);
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export function weekStartOf(date) { const d = parseYmd(date); return addDays(date, -((d.getDay() + 6) % 7)); }

// 한 주 시간표
// 매주 반복되는 일정만 (하루만 일정·이날만 바꾼 것·할 일·교재는 빼고)
function weeklyItems(d) {
  const wd = parseYmd(d).getDay();
  return state.schedules.filter((s) => (s.days || []).includes(wd) && !s.until).map((s) => {
    const leisure = s.type === 'leisure';
    return { key: 'w_' + s.id + '_' + wd, kind: 'schedule', id: s.id, title: s.title, start: s.start, end: s.end || '', leisure, note: s.note || '',
      skind: s.kind || (leisure ? 'leisure' : /학교/.test(s.title || '') ? 'school' : 'study'), status: 'todo' };
  });
}
export function timetableGrid(editable, big = false, startDate = null, nDays = 7, opts = {}) {
  const ws = startDate || state.ui.weekStart || weekStartOf(ymd());
  const days = [...Array(nDays)].map((_, i) => addDays(ws, i));
  const N = days.length;
  const today = opts.weekly ? '' : ymd();
  const per = days.map((d) => (opts.weekly ? weeklyItems(d) : itemsFor(d)));
  const timed = per.flat().filter((i) => i.start);
  let lo = 14 * 60, hi = 21 * 60 + 30;
  if (timed.length) {
    lo = Math.min(...timed.map((i) => toMin(i.start)));
    hi = Math.max(...timed.map((i) => (i.end ? toMin(i.end) : toMin(i.start) + 30)));
    lo = Math.floor(lo / 30) * 30; hi = Math.ceil((hi + 30) / 60) * 60; // 마지막 일정 뒤로 다음 정시까지 여유 칸
  }
  const H = big ? 40 : 32; // 30분 칸 높이: 네 글자 이름이 두 줄로 보이게
  const slots = Math.max(1, (hi - lo) / 30);
  const skip = new Set(opts.weekly ? [] : state.events.flatMap((e) => e.skipDates || []));
  const anyRow = per.some((l) => l.some((i) => !i.start));

  // 하루씩 칸 배치(겹치면 옆으로 나란히)
  const lay = per.map((list) => {
    const xs = list.filter((i) => i.start).map((i) => ({ i, s: toMin(i.start), e: i.end ? toMin(i.end) : toMin(i.start) + 30 })).sort((a, b) => a.s - b.s || b.e - a.e);
    const lanesEnd = [];
    xs.forEach((x) => { let l = lanesEnd.findIndex((e) => e <= x.s); if (l < 0) { l = lanesEnd.length; lanesEnd.push(0); } lanesEnd[l] = x.e; x.lane = l; });
    xs.forEach((x) => { x.n = Math.max(...xs.filter((y) => y.s < x.e && x.s < y.e).map((y) => y.lane)) + 1; });
    return xs;
  });
  // 이웃한 날의 같은 이름 칸은 그날 혼자 있고 시간이 30분 이상 겹치면 하나로 이어요(계단 모양)
  const blocks = [];
  lay.forEach((xs, k) => xs.forEach((x) => {
    if (x.used) return;
    x.used = true; x.k = k;
    const segs = [x];
    let cur = x;
    while (cur.k + 1 < N && cur.n === 1) { // 겹치는 일정이 있는 날은 합치지 않아요
      const y = lay[cur.k + 1].find((z) => !z.used && z.n === 1 && keyOf(z.i) === keyOf(x.i) && (z.i.status !== 'todo') === (x.i.status !== 'todo')
        && Math.min(cur.e, z.e) - Math.max(cur.s, z.s) >= 30);
      if (!y) break;
      y.used = true; y.k = cur.k + 1; segs.push(y); cur = y;
    }
    blocks.push({ x, segs, dates: segs.map((g) => ({ d: days[g.k], i: g.i, s: g.s, e: g.e })) });
  }));
  const info = blocks.map((b) => ({ title: b.x.i.title, full: b.x.i.full || '', start: b.x.i.start, end: b.x.i.end || '', note: b.x.i.note || '', leisure: !!b.x.i.leisure,
    color: colorOf(b.x.i), dates: b.dates.map((o) => ({ d: o.d, id: o.i.id, kind: o.i.kind, status: o.i.status, start: o.i.start, end: o.i.end || '' })) }));
  state.ui._tt = info;
  const showTime = N < 7 || big; // 한 주 전체(작게)에서는 시간 글씨를 빼요
  const yOf = (m) => ((Math.max(m, lo) - lo) / 30) * H;
  const hOf = (s0, e0) => ((Math.min(e0, hi) - Math.max(s0, lo)) / 30) * H;
  const blockHtml = blocks.map((b, bi) => {
    const { x, segs } = b; const i = x.i;
    const done = !i.leisure && i.status !== 'todo';
    const name = i.kind === 'book' ? i.title.replace(' · ', '\n') : i.title;
    const same = segs.every((g) => g.s === x.s && g.e === x.e);
    const tm = same ? `${esc(i.start)}~${esc(i.end || '')}` : '';
    const label = (top, h, left, width, cls, bg) => `<button class="tt-b ${cls} ${done ? 'done' : ''}" data-act="ttInfo" data-arg="${bi}" style="top:${top}px;height:${h}px;left:calc(${left}% + 1px);width:calc(${width}% - 2px);background:${bg}" aria-label="${esc(i.title)}">
      <span class="tt-t">${done ? '✓ ' : ''}${esc(name)}</span>${showTime && tm && h > H * 1.6 ? `<span class="tt-h">${tm}</span>` : ''}</button>`;
    if (segs.length === 1) {
      return label(yOf(x.s), Math.max(H * 0.9, hOf(x.s, x.e) - 2), ((x.k + x.lane / x.n) / N) * 100, (1 / x.n / N) * 100, '', colorOf(i));
    }
    // 이어진 칸: 날마다 조각을 그리고, 이름은 가장 넓게 혼자 있는 구간에 한 번만 써요
    // 계단 모양: 날마다 원래 칸 모양(둥근 모서리)을 지키고, 맞닿는 부분만 이어 붙여요
    const R = 6;
    const pieces = segs.map((g, j) => {
      const first = j === 0, last = j === segs.length - 1;
      const pv = segs[j - 1], nx = segs[j + 1];
      // 날마다 원래 칸처럼 네 모서리를 둥글게 두고, 옆 날과 높이가 똑같이 맞닿는 모서리만 붙여요
      const tl = first || g.s !== pv.s, tr = last || g.s !== nx.s, bl = first || g.e !== pv.e, br = last || g.e !== nx.e;
      const rad = `${tl ? R : 0}px ${tr ? R : 0}px ${br ? R : 0}px ${bl ? R : 0}px`;
      const left = ((g.k + g.lane / g.n) / N) * 100, width = (1 / g.n / N) * 100;
      return `<button class="tt-b tt-seg ${done ? 'done' : ''}" data-act="ttInfo" data-arg="${bi}" tabindex="-1" aria-hidden="true" style="top:${yOf(g.s)}px;height:${hOf(g.s, g.e) - 2}px;left:calc(${left}% + ${first ? 1 : -1}px);width:calc(${width}% + ${first || last ? 0 : 2}px);border-radius:${rad};background:${colorOf(i)}"></button>`;
    }).join('');
    let run = [], best = [];
    segs.forEach((g) => { if (g.n === 1) { run.push(g); if (run.length > best.length) best = [...run]; } else run = []; });
    if (!best.length) best = [segs[0]];
    const ls = Math.max(...best.map((g) => g.s)), le = Math.min(...best.map((g) => g.e));
    const lk = best[0];
    return pieces + label(yOf(ls), Math.max(H * 0.9, hOf(ls, le) - 2), ((lk.k + (best.length === 1 ? lk.lane / lk.n : 0)) / N) * 100, (best.length === 1 ? 1 / lk.n : best.length) / N * 100, 'tt-lbl wide', 'transparent');
  }).join('');

  return `<div class="tt ${big ? 'big' : ''} ${N < 7 ? 'few' : ''}" style="--h:${H}px">
    <div class="tt-grid" style="grid-template-columns:${big ? 64 : 38}px repeat(${N}, minmax(${big ? 92 : 40}px, 1fr))">
      <div class="tt-hd tt-corner">시간</div>
      ${days.map((d) => { const wd = parseYmd(d).getDay(); return `<div class="tt-hd ${d === today ? 'today' : ''} ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}">${DAYS[wd]}${opts.weekly ? '' : `<span>${parseYmd(d).getDate()}</span>`}${skip.has(d) ? '<em>쉼</em>' : !opts.weekly && state.events.some((e) => (e.skipParts || {})[d]) ? '<em>반쉼</em>' : ''}</div>`; }).join('')}
      ${anyRow ? `<div class="tt-time any">시간<br>미정</div>${days.map((d, k) => `<div class="tt-any">${per[k].filter((i) => !i.start).map((i) => `<span class="tt-chip ${i.status !== 'todo' ? 'done' : ''}" style="background:${colorOf(i)}">${i.status !== 'todo' ? '✓ ' : ''}${esc(keyOf(i))}</span>`).join('')}</div>`).join('')}` : ''}
      <div class="tt-times" style="height:${slots * H}px">${[...Array(slots)].map((_, k) => `<div class="${k === 0 ? 'first' : ''}" style="height:${H}px" data-t="${(lo + k * 30) % 60 === 0 || big ? hm(lo + k * 30) : ''}"></div>`).join('')}</div>
      <div class="tt-days" style="height:${slots * H}px;grid-column:2 / span ${N}">
        ${days.map((d) => { const ev = skip.has(d) ? state.events.find((e) => (e.skipDates || []).includes(d)) : null;
          // 일부 시간만 쉬는 날(여행 출발·도착일): 그 시간만 칠해요
          const pe = !ev && !opts.weekly ? state.events.find((e) => (e.skipParts || {})[d]) : null; const pp = pe && pe.skipParts[d];
          const pa = pp ? Math.max(lo, toMin(pp.from)) : 0, pz = pp ? Math.min(hi, pp.to === '24:00' ? 24 * 60 : toMin(pp.to)) : 0;
          const part = pp && pz > pa ? `<div class="tt-off-part" style="top:${((pa - lo) / 30) * H}px;height:${((pz - pa) / 30) * H}px"><div class="tt-off-lbl"><b>🌴</b><span>${esc(pe.title || '쉬는 날')}</span><i>${pp.from === '00:00' ? `~${esc(pp.to)}` : `${esc(pp.from)}~`} 쉼</i></div></div>` : '';
          return `<div class="tt-col ${d === today ? 'today' : ''} ${ev ? 'off' : ''}">${ev ? `<div class="tt-off-lbl"><b>🌴</b><span>${esc(ev.title || '쉬는 날')}</span><i>공부 쉼</i></div>` : ''}${part}</div>`; }).join('')}
        <div class="tt-layer">${blockHtml}</div>
      </div>
    </div>
  </div>`;
}

export function weekTimetable(editable) {
  const ui = state.ui;
  const three = (ui.ttMode || '3') === '3';
  const ws = three ? (ui.ttStart || ymd()) : (ui.weekStart || weekStartOf(ymd()));
  const n = three ? 3 : 7;
  return `
    <div class="row between week-nav">
      <button class="icon-btn" data-act="${three ? 'tt3Prev' : 'weekPrev'}" aria-label="이전">‹</button>
      <p class="big">${fmtMD(ws)} ~ ${fmtMD(addDays(ws, n - 1))}</p>
      <button class="icon-btn" data-act="${three ? 'tt3Next' : 'weekNext'}" aria-label="다음">›</button>
    </div>
    <div class="mini-seg big tt-mode">${[['3', '3일씩 크게'], ['7', '한 주 전체']].map(([k, l]) => `<button class="${(ui.ttMode || '3') === k ? 'on' : ''}" data-act="ttMode" data-arg="${k}">${l}</button>`).join('')}</div>
    <div class="card tt-card">${timetableGrid(editable, false, ws, n)}
      <div class="row tt-btns"><button class="btn soft grow" data-act="ttBig">⤢ 크게 보기</button>${three ? '' : `<button class="btn soft grow" data-act="ttPdfAsk" data-arg="${ws}">📤 시간표 내보내기</button>`}</div></div>
    ${ui.pdf ? `<div class="sheet-back" data-act="ttPdfClose"></div><div class="sheet" role="dialog" aria-label="PDF">
      <div class="row between"><h2 style="font-size:18px">📤 주간 시간표 내보내기</h2><button class="icon-btn" data-act="ttPdfClose" aria-label="닫기">✕</button></div>
      ${ui.pdf.ask ? `<p class="lbl">어떤 시간표를 받을까요?</p>
        <button class="share-opt" data-act="ttPdf" data-arg="week|${esc(ui.pdf.ask)}"><b>📅 이번 주 시간표 (${fmtMD(ui.pdf.ask)} ~ ${fmtMD(addDays(ui.pdf.ask, 6))})</b><span>지금 보고 있는 주의 모든 일정이에요. 그 주에만 바꾼 일정, 하루만 일정, 교재·할 일까지 들어가요.</span></button>
        <button class="share-opt" data-act="ttPdf" data-arg="weekly|${esc(ui.pdf.ask)}"><b>🔁 매주 반복 시간표</b><span>날짜 없이 월~일 매주 반복하는 일정만 담아요. 냉장고에 붙여 두기 좋아요.</span></button>`
      : ui.pdf.busy ? '<p class="grade-row"><span class="spin dark"></span> 시간표를 만들고 있어요…</p>' : ui.pdf.err ? `<p class="lbl warn-text">${esc(ui.pdf.err)}</p>`
        : `<p class="lbl">시간표가 준비됐어요.</p>
          <button class="btn primary full big-btn" data-act="ttPdfShare" data-arg="img">📤 사진으로 내보내기</button>
          <p class="lbl">공유 창에서 메시지나 카카오톡을 고르면 바로 보낼 수 있고, '이미지 저장'을 누르면 사진첩에 들어가요.</p>
          <button class="btn soft full" data-act="ttPdfShare" data-arg="pdf">PDF로 내보내기</button>`}
    </div>` : ''}
    <p class="lbl center">칸을 누르면 크게 볼 수 있어요.${editable ? ' 거기서 그날만 바꿀 수도 있어요.' : ''}</p>
    ${ttInfoSheet(editable)}
    ${ui.ttBig ? `<div class="ovl" role="dialog" aria-label="주간 계획표">
      <div class="ovl-top"><button class="icon-btn" data-act="weekPrev" aria-label="지난주">‹</button>
        <h2>주간 계획표 · ${fmtMD(ui.weekStart || weekStartOf(ymd()))} ~ ${fmtMD(addDays(ui.weekStart || weekStartOf(ymd()), 6))}</h2>
        <button class="icon-btn" data-act="weekNext" aria-label="다음 주">›</button>
        <button class="btn ghost small" data-act="ttClose">닫기</button></div>
      <div class="ovl-body">${timetableGrid(editable, true)}<p class="lbl center">폰을 가로로 돌리면 더 넓게 보여요.</p></div>
    </div>` : ''}`;
}

// 칸을 누르면 크게 보기
export function ttInfoSheet(editable) {
  const n = state.ui.ttSel;
  const x = n != null && (state.ui._tt || [])[n];
  if (!x) return '';
  const DAYNAME = ['일', '월', '화', '수', '목', '금', '토'];
  return `<div class="sheet-back tt-info-back" data-act="ttInfoClose"></div>
    <div class="sheet tt-info" role="dialog" aria-label="일정 자세히">
      <div class="tt-info-top" style="background:${x.color}">
        <p class="tt-info-title">${esc(x.title)}</p>
        ${x.dates.every((o) => o.start === x.dates[0].start && o.end === x.dates[0].end)
          ? `<p class="tt-info-time">${esc(x.start)}${x.end ? ' ~ ' + esc(x.end) : ''}</p>
        <p class="tt-info-days">${x.dates.map((o) => `${DAYNAME[parseYmd(o.d).getDay()]}(${parseYmd(o.d).getDate()}일)`).join(' · ')}</p>`
          : x.dates.map((o) => `<p class="tt-info-row"><span>${DAYNAME[parseYmd(o.d).getDay()]}(${parseYmd(o.d).getDate()}일)</span> <b>${esc(o.start)}${o.end ? ' ~ ' + esc(o.end) : ''}</b></p>`).join('')}
      </div>
      ${x.note ? `<p class="tt-info-note">📝 ${esc(x.note)}</p>` : ''}
      ${x.dates.some((o) => o.status && o.status !== 'todo' && !x.leisure) ? `<p class="lbl">${x.dates.filter((o) => o.status !== 'todo').map((o) => `${DAYNAME[parseYmd(o.d).getDay()]} ${o.status === 'approved' ? '확인 완료 ✓' : '완료 (확인 대기)'}`).join(' · ')}</p>` : ''}
      ${editable ? x.dates.filter((o) => o.status === 'todo' && (o.kind === 'schedule' || o.kind === 'book')).map((o) => `<button class="btn soft full" data-act="ttEdit" data-arg="${o.kind}|${esc(o.id)}|${o.d}">${DAYNAME[parseYmd(o.d).getDay()]}요일(${parseYmd(o.d).getDate()}일)만 바꾸기</button>`).join('') : ''}
      ${editable && x.dates.some((o) => o.kind === 'schedule' || o.kind === 'book') ? (() => { const o = x.dates.find((y) => y.kind === 'schedule' || y.kind === 'book'); return `<button class="btn soft full" data-act="ttAll" data-arg="${o.kind}|${esc(o.id)}">📅 전체 일정 바꾸기 (매주 반복)</button>`; })() : ''}
      ${editable && x.dates.some((o) => o.kind === 'schedule') ? (() => { const o = x.dates.find((y) => y.kind === 'schedule'); return `<button class="btn soft full tt-del" data-act="ttDel" data-arg="${esc(o.id)}|${parseYmd(o.d).getDay()}">🗑 일정 삭제</button>`; })() : ''}
      <button class="btn primary full" data-act="ttInfoClose">닫기</button>
    </div>`;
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
  const units = orderUnits(b.units);
  const rows = [];
  Object.entries(state.comps).forEach(([k, c]) => {
    if (!(k.endsWith('_bk_' + b.id) || new RegExp('_bk_' + b.id + '_\\d+$').test(k))) return;
    const list = sessions.slice(c.sessionIdx, c.sessionIdx + (c.n || 1));
    const s = list.length ? joinS(list) : {};
    rows.push({ date: c.date || k.slice(0, 10), unit: s.unit ?? -1, todo: (c.parts > 1 ? c.sessionTitle : s.cell) || c.sessionTitle || '', full: s.title || '', done: c.status, n: c.n, early: c.early, key: k });
  });
  const a = assignments(b);
  Object.entries(a).forEach(([d, x0]) => [x0, ...(x0.extra || [])].forEach((x) => { if (!rows.some((r) => r.key === slotKey(b, d, x.k))) rows.push({ date: d, unit: x.session.unit, todo: x.session.cell || shortTitle(x.session, { ...b, units }), full: x.session.title, done: null, n: x.n, key: slotKey(b, d, x.k), start: x.start }); }));
  rows.sort((x, y) => (x.date < y.date ? -1 : 1));
  if (!rows.length) return { rows, units };
  // 쉬는 기간 줄
  const first = rows[0].date, last = rows[rows.length - 1].date;
  // 기간이 겹치거나 바로 이어지는 쉬는 일정은 한 줄로 합쳐요
  const rests = state.events.map((e) => { const sk = (e.skipDates || []).filter((d) => d >= first && d <= last).sort(); return sk.length ? { from: sk[0], until: sk[sk.length - 1], titles: [e.title || '휴식'] } : null; })
    .filter(Boolean).sort((x, y) => (x.from < y.from ? -1 : 1));
  const merged = [];
  rests.forEach((r) => { const m = merged[merged.length - 1];
    if (m && r.from <= addDays(m.until, 1)) { if (r.until > m.until) m.until = r.until; r.titles.forEach((t) => { if (!m.titles.includes(t)) m.titles.push(t); }); }
    else merged.push({ ...r, titles: [...r.titles] }); });
  merged.forEach((m) => rows.push({ date: m.from, rest: true, title: m.titles.join(', '), until: m.until }));
  rows.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.rest ? -1 : 1));
  return { rows, units };
}

// 진도 카드 안: 오늘 할 일만 보이고, 나머지 날짜는 접었다 펴기
export function bookDailyInline(b, right = '') {
  const { rows, units } = bookTableRows(b);
  const study = rows.filter((r) => !r.rest);
  if (!study.length) return '';
  const today = ymd();
  const open = state.ui.dailyOpen && state.ui.dailyOpen[b.id];
  const todayRows = rows.filter((r) => !r.rest && r.date === today);
  const next = study.find((r) => r.date > today && !r.done);
  const md = (d) => { const x = parseYmd(d); return `${x.getMonth() + 1}/${x.getDate()} ${DAYS[x.getDay()]}`; };
  const line = (r) => {
    if (r.rest) return `<div class="bd-row rest"><span class="bd-d">${md(r.date)}</span><span class="grow">🌴 ${esc(r.title)} · 공부 없음 (~${fmtMD(r.until)})</span></div>`;
    const u = units[r.unit];
    const st = r.done === 'approved' ? '<span class="chip green bd-st">완료 ✓</span>' : r.done ? `<span class="chip blue bd-st">완료${r.early ? ' (미리)' : ''}</span>` : r.date < today ? '<span class="chip orange bd-st">못 함</span>' : '';
    const tap = right && !r.done && r.date >= today; // 부모: 눌러서 이날 일정 바꾸기 (미루기·다른 날에 하기)
    return `<${tap ? `button type="button" data-act="bookItem" data-arg="${esc(b.id)}|${r.date}"` : 'div'} class="bd-row ${tap ? 'tap' : ''} ${r.date === today ? 'today' : ''} ${r.done ? 'done' : ''}"><span class="bd-d">${md(r.date)}</span>
      <span class="grow"><b>${esc(r.todo)}</b>${r.start ? `<span class="lbl"> · ${esc(r.start)}</span>` : ''}${u ? `<span class="lbl"> · ${esc(u.name)}</span>` : ''}</span>${st}${tap ? '<span class="bd-go">변경 ›</span>' : ''}</${tap ? 'button' : 'div'}>`;
  };
  const upcoming = rows.filter((r) => r.date !== today || r.rest);
  return `<div class="bd">
    ${todayRows.length ? todayRows.map(line).join('') : `<p class="lbl bd-none">오늘은 이 교재 공부가 없어요${next ? ` · 다음은 ${fmtMD(next.date)}(${DAYS[parseYmd(next.date).getDay()]}) ${esc(next.todo)}` : ''}</p>`}
    <div class="row between bd-bar">${upcoming.length ? `<button class="link-btn bd-tg" data-act="dailyToggle" data-arg="${esc(b.id)}">${open ? '접기 ▲' : `전체 일정 펼치기 (${study.length}일) ▼`}</button>` : '<span></span>'}<span class="row bd-acts">${right}</span></div>
    ${open && upcoming.length ? `<div class="bd-list">${upcoming.map(line).join('')}</div>` : ''}
  </div>`;
}

export function bookTable(child) {
  const id = state.ui.bookTable;
  const b = id && state.books.find((x) => x.id === id);
  if (!b) return '';
  const { rows, units } = bookTableRows(b);
  const study = rows.filter((r) => !r.rest);
  const hostDays = new Set(linksOf(b).flatMap((s) => s.days || []));
  const off = hasPlan(b) ? [1, 2, 3, 4, 5, 6, 0].filter((d) => (linksOf(b).length ? !hostDays.has(d) : !b.plan.week[d] || b.plan.week[d].mode === 'off')).map((d) => DAYS[d]) : [];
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
            <td>${esc(r.todo)}${end ? ` <b class="bt-end">→ 끝</b>` : ''}</td>
            <td class="bt-chk">${r.done === 'approved' ? '✅' : r.done === 'done' ? (child && r.date > ymd() ? `<button class="bt-undo" data-act="undo" data-arg="${esc(r.key)}" aria-label="미리 한 것 취소">☑️</button>` : '☑️') : '☐'}${r.early ? '<span class="bt-early">미리</span>' : ''}</td></tr>`;
        }).join('')}</tbody></table>
      <p class="lbl">☑️ 완료(부모님 확인 전) · ✅ 확인 완료 · '미리'는 그날 것을 앞당겨 한 거예요${child ? '. 미리 한 ☑️를 누르면 취소돼요' : ''}</p>` : ''}
    </div></div>`;
}

export function ttHandlers() {
  const ui = state.ui;
  return {
    ttBig: () => { ui.ttBig = true; rerender(); },
    ttPdfAsk: (el) => { ui.pdf = { ask: el.dataset.arg }; rerender(); },
    ttPdf: (el) => { const [mode, ws] = el.dataset.arg.split('|'); makeWeekPdf(ws, mode === 'weekly'); },
    ttPdfClose: () => { ui.pdf = null; rerender(); },
    ttPdfShare: async (el) => {
      const f = ui.pdf && (el.dataset.arg === 'pdf' ? ui.pdf.file : ui.pdf.img); if (!f) return;
      try {
        if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: f.name });
        else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); }
      } catch (e) { if (e && e.name !== 'AbortError') toast('저장하지 못했어요'); }
    },
    ttMode: (el) => { ui.ttMode = el.dataset.arg; rerender(); },
    tt3Prev: () => { ui.ttStart = addDays(ui.ttStart || ymd(), -3); rerender(); },
    tt3Next: () => { ui.ttStart = addDays(ui.ttStart || ymd(), 3); rerender(); },
    ttInfo: (el) => { ui.ttSel = Number(el.dataset.arg); rerender(); },
    ttInfoClose: () => { ui.ttSel = null; rerender(); },
    ttDel: (el) => { const [id, d] = el.dataset.arg.split('|'); ui.ttSel = null; ui.ttBig = false; ui.delSched = { id, day: Number(d) }; rerender(); },
    ttEdit: (el) => {
      const [kind, id, date] = el.dataset.arg.split('|');
      ui.ttSel = null; ui.ttBig = false;
      if (kind === 'book') ui.bookEdit = { bookId: id, date, opt: 'time' }; else ui.schedEdit = { id, date, opt: 'time' };
      rerender();
    },
    ttAll: (el) => {
      const [kind, id] = el.dataset.arg.split('|');
      ui.ttSel = null; ui.ttBig = false;
      if (kind === 'book') { const bk = state.books.find((x) => x.id === id); if (bk) { ui.tab = 'prog'; ui.bookForm = JSON.parse(JSON.stringify({ ...bk, createdAt: null, updatedAt: null })); if (bk.plan && !bk.plan.week) ui.bookForm.plan.week = DEFAULT_WEEK(); } rerender(); window.scrollTo(0, 0); return; }
      const sc = state.schedules.find((x) => x.id === id);
      ui.schedEdit = null; ui.bookEdit = null; ui.tab = 'sched'; ui.schedView = 'day';
      if (sc) { ui.day = sc.days[0] ?? ui.day; ui.form = { type: 'study', points: 0, ...sc, days: [...sc.days] }; }
      rerender(); window.scrollTo(0, 0);
    },
    ttClose: () => { ui.ttBig = false; rerender(); },
    bookTableOpen: (el) => { ui.bookTable = el.dataset.arg; rerender(); },
    btClose: () => { ui.bookTable = null; rerender(); }
  };
}

// 주간 시간표를 PDF로: 화면 밖에 크게 그려서 사진으로 찍은 다음 PDF 한 장에 담아요
const loadScript = (src) => new Promise((ok, no) => {
  if ([...document.scripts].some((x) => x.src === src)) return ok();
  const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = no; document.head.appendChild(el);
});
async function makeWeekPdf(ws, weekly = false) {
  const ui = state.ui;
  ui.pdf = { busy: true }; rerender();
  try {
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    const box = document.createElement('div'); box.className = 'pdf-box';
    box.innerHTML = `<h1>${esc(childName())} ${weekly ? '매주 시간표' : '주간 시간표'}</h1><p class="pdf-sub">${weekly ? '매주 반복하는 일정' : `${fmtMD(ws)} ~ ${fmtMD(addDays(ws, 6))}`}</p>${timetableGrid(false, true, ws, 7, { weekly })}<p class="pdf-foot">스케줄 버디</p>`;
    document.body.appendChild(box);
    await new Promise((r) => setTimeout(r, 50));
    const canvas = await window.html2canvas(box, { scale: 2, backgroundColor: '#ffffff' });
    box.remove();
    const { jsPDF } = window.jspdf;
    const land = canvas.width > canvas.height; // 가로로 넓으면 A4 가로로
    const pdf = new jsPDF({ orientation: land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    const pw = land ? 297 : 210, ph = land ? 210 : 297, m = 8;
    const r = Math.min((pw - m * 2) / canvas.width, (ph - m * 2) / canvas.height);
    const w = canvas.width * r, h = canvas.height * r;
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', (pw - w) / 2, m, w, h);
    const name = weekly ? `${childName()}_매주시간표.pdf` : `${childName()}_주간시간표_${ws}.pdf`;
    const jpg = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
    ui.pdf = { name, file: new File([pdf.output('blob')], name, { type: 'application/pdf' }), img: new File([jpg], name.replace(/\.pdf$/, '.jpg'), { type: 'image/jpeg' }) };
  } catch (e) {
    console.error(e);
    ui.pdf = { err: '시간표를 만들지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.' };
  }
  rerender(); // 화면 밖에 그린 시간표 정보를 지금 화면 것으로 되돌려요
}
