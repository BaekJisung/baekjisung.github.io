// 교재 계획: 단원·회차를 공부하는 날에 하나씩 배정하고, 메인 스케줄과 연동해요
import { state, kidDoc } from './store.js';
import { isPremium } from './member.js';
import { ymd, addDays, parseYmd, toMin } from './util.js';

export const DEFAULT_WEEK = () => ({
  0: { mode: 'off' }, 1: { mode: 'time', start: '19:30', end: '20:10' }, 2: { mode: 'time', start: '19:30', end: '20:10' },
  3: { mode: 'time', start: '19:30', end: '20:10' }, 4: { mode: 'time', start: '19:30', end: '20:10' },
  5: { mode: 'time', start: '19:30', end: '20:10' }, 6: { mode: 'off' }
});
export const hasPlan = (b) => !!(b && b.plan && b.plan.on && b.kind !== 'daily');
// ================= 매일 하는 교재 (학습지·단어장: 끝내는 날 없이 요일마다 정해진 분량) =================
export const isDaily = (b) => !!b && b.kind === 'daily';
export const dailyOn = (b) => isDaily(b) && !!(b.plan && b.plan.on);
const dmemo = new Map();
// 기준일(시작일이나 선생님 오는 날 고친 번호)부터 그날 전까지 공부 날 수
function dailyIndex(b, d) {
  const resets = Object.entries(b.resets || {}).filter(([x]) => x <= d).sort((x, y) => (x[0] < y[0] ? 1 : -1));
  const [from, no] = resets[0] || [b.plan.startDate || d, Number((b.daily || {}).start) || 0];
  const key = JSON.stringify([b.id, d, from, b.plan.week, b.plan.links, b.over, state.events.map((e) => [e.skipDates, e.skipParts]), linksOf(b).map((L) => [L.days, L.over, L.startDate, L.until])]);
  if (dmemo.has(key)) return { no, idx: dmemo.get(key) };
  const ev = skipEvents(); let idx = 0;
  for (let x = from, g = 0; x < d && g < 800; x = addDays(x, 1), g++) if (isStudyDay(b, x, ev)) idx++;
  if (dmemo.size > 3000) dmemo.clear();
  dmemo.set(key, idx);
  return { no, idx };
}
// 단위가 '하루분·하루치'면 "하루분 41", "하루분 2개"처럼 단위를 앞에 써요
export const dayUnit = (u) => /^하루/.test(u || '');
export const isTextPer = (per) => !!String(per ?? '').trim() && !/^\d+$/.test(String(per).trim()); // 하루 분량을 글로 적은 것 (예: "B 61~70", "1과")
// 글로 적은 분량에도 고른 단위를 붙여요: "비문학/어휘 2"+회차 → "비문학/어휘 2회차", "국어, 수학"+하루분 → "국어, 수학 하루분"
export const textWithUnit = (per, unit) => { const t = String(per).trim(); return unit ? (/\d$/.test(t) ? t + unit : `${t} ${unit}`) : t; };
export const perText = (per, unit) => (isTextPer(per) ? `하루 ${textWithUnit(per, unit)}` : dayUnit(unit) ? (Number(per) > 1 ? `${unit} ${per}개씩` : `${unit}씩`) : `하루 ${per}${unit}`);
export function dailyRange(b, d) {
  const dl = b.daily || {}; if (isTextPer(dl.per)) return { label: textWithUnit(dl.per, dl.unit || ''), from: 0, to: 0 };
  const per = Math.max(1, Number(dl.per) || 1); const unit = dl.unit || '쪽';
  if (!(Number(dl.start) > 0) && !Object.keys(b.resets || {}).some((x) => x <= d)) return { label: dayUnit(unit) ? (per > 1 ? `${unit} ${per}개` : unit) : `${per}${unit}`, from: 0, to: 0 };
  const { no, idx } = dailyIndex(b, d);
  const from = no + idx * per, to = from + per - 1;
  const pre = dl.prefix ? dl.prefix.trim() + ' ' : '';
  if (dayUnit(unit) && !pre) return { from, to, label: per === 1 ? `${unit} ${from}` : `${unit} ${from}~${to}` };
  return { from, to, label: per === 1 ? `${pre}${from}${pre ? '' : unit}` : `${pre}${from}~${to}${pre ? '' : unit}` };
}

// 추가 활동 하나가 회차 몇 개 분량인지 (기본 1)
export const extraW = (plan, x) => Math.max(1, Number(((plan && plan.extraW) || {})[x]) || 1);
// 단원마다 추가로 하는 것: 띄어쓰기만 다른 건 같은 것으로 봐요 ("응용력기르기" = "응용력 기르기")
export const exKey = (x) => String(x || '').replace(/\s+/g, '');
export const EX_PRESET = ['응용력 기르기', '단원평가', '복습'];
export function uniqExtras(list) {
  const seen = new Set(); const out = [];
  (list || []).forEach((x) => { const t = String(x || '').trim(); const k = exKey(t); if (!k || seen.has(k)) return; seen.add(k); out.push(EX_PRESET.find((p) => exKey(p) === k) || t); });
  return out;
}
export const hasExtra = (list, x) => (list || []).some((y) => exKey(y) === exKey(x));
// 목차나 추가 활동을 고쳤을 때, 이미 한 회차를 제목으로 찾아 새 번호로 옮겨요
export function remapSessions(oldB, newB) {
  const os = sessionsOf(oldB), ns = sessionsOf(newB);
  const key = (s) => exKey(s.short || s.title); // 1-1, 1단원 단원평가처럼 번호로 맞춰요 (제목을 지워도 그대로)
  const map = []; let p = 0;
  os.forEach((s, i) => { let j = p; while (j < ns.length && key(ns[j]) !== key(s)) j++; if (j < ns.length) { map[i] = j; p = j + 1; } else map[i] = null; });
  const sessDone = map.slice(0, Math.min(oldB.sessDone || 0, os.length)).filter((j) => j != null).length;
  return { map, sessDone };
}

// 단원 순서: 모든 단원에 시작 쪽이 있으면 쪽 순서, 아니면 적은 순서 그대로 (목차 교재는 쪽수가 없어도 돼요)
export const orderUnits = (us) => { const a = (us || []).filter((u) => u.name); return a.every((u) => u.start > 0) ? a.slice().sort((x, y) => x.start - y.start) : a.slice(); };
const unitEnd = (b, units, ui) => { const u = units[ui], nx = units[ui + 1]; if (!(u.start > 0)) return 0; return nx ? (nx.start > 0 ? Math.max(u.start, nx.start - 1) : 0) : (b.total > u.start ? b.total : 0); };

// 단원 목록을 "할 일 하나하나(회차)"로 펼쳐요
export function sessionsOf(b) {
  const plan = b.plan || {};
  const extras = plan.extras || [];
  const units = orderUnits(b.units);
  const pps = Math.max(1, plan.pps || 4); // 회차가 없는 단원은 하루 몇 쪽씩
  const out = [];
  const chunk = (label, from, to, unitIdx) => {
    const pages = to - from + 1;
    const n = Math.max(1, Math.ceil(pages / pps));
    for (let k = 0; k < n; k++) {
      const a = from + Math.floor((pages * k) / n), z = from + Math.floor((pages * (k + 1)) / n) - 1;
      const pg = a === z ? `${a}쪽` : `${a}~${z}쪽`;
      out.push({ unit: unitIdx, title: `${label}${label ? ' ' : ''}${pg}`, short: pg, cell: pg, pa: a, pz: z, page: z });
    }
  };
  if (!units.length) { chunk('', Math.max(1, (b.startDone || 0) + 1), b.total, -1); return out; }
  units.forEach((u, ui) => {
    const end = unitEnd(b, units, ui);
    const un = u.un || (String(u.name).match(/^\s*(\d+)/) || [])[1] || String(ui + 1); // 단원 번호 (챕터가 있으면 "1-2")
    const lessons = (u.lessons || []).filter(Boolean);
    if (lessons.length && u.flat) { // 회차만 있는 교재: 12회차처럼
      lessons.forEach((l, li) => { const no = u.flat + li; out.push({ unit: ui, un, fl: no, title: `${no}회차`, short: `${no}회차`, cell: `${no}회차`, page: 0 }); });
    } else if (lessons.length) {
      lessons.forEach((l, li) => out.push({ unit: ui, un, li: li + 1, title: /^\d+$/.test(String(l).trim()) ? `${un}-${li + 1}` : `${un}-${li + 1} ${l}`, short: `${un}-${li + 1}`, cell: `${un}-${li + 1}`, page: end ? Math.round(u.start + ((end - u.start + 1) * (li + 1)) / lessons.length) - 1 : 0 }));
    } else chunk(u.name, u.start, end, ui);
    const nx = units[ui + 1];
    if (u.group != null && nx && nx.group === u.group) return; // 단원 안의 챕터: 추가 활동은 단원 마지막 챕터 뒤에만
    const gn = u.group != null ? `${u.group}${u.gl || '단원'}` : `${un}단원`;
    extras.forEach((x) => out.push({ unit: ui, un, title: `${u.group != null ? gn : u.name} · ${x}`, short: u.flat ? x : `${gn} ${x}`, cell: x, page: end, extra: true, w: extraW(plan, x) }));
  });
  return out;
}

// ---- 목차를 숫자로: 대분류(단원)·중분류(챕터)·소분류(회차) 개수 → 단원 목록 ----
// t = { n1, n2, n3, rows: [{ c, l }] }  (0이면 그 단계가 없어요)
export function buildToc(t) {
  const n1 = Math.max(0, Number(t.n1) || 0), n2 = Math.max(0, Number(t.n2) || 0), n3 = Math.max(0, Number(t.n3) || 0);
  const L = (n) => Array.from({ length: Math.max(0, Number(n) || 0) }, (_, k) => String(k + 1));
  const rows = t.rows || []; const out = []; const lv = Number(t.lv) || 0;
  if (lv === 1) return n3 > 0 ? [{ name: '회차', flat: 1, start: 0, lessons: L(n3) }] : [];
  if (n1 > 0) for (let i = 1; i <= n1; i++) {
    const r = rows[i - 1] || {}; const c = lv === 2 ? 0 : r.c != null && r.c !== '' ? Math.max(0, Number(r.c) || 0) : n2; const l = r.l != null && r.l !== '' ? r.l : n3;
    if (c > 0) for (let j = 1; j <= c; j++) out.push({ name: `${i}단원 ${j}챕터`, un: `${i}-${j}`, group: i, gl: '단원', start: 0, lessons: L(l) });
    else out.push({ name: `${i}단원`, un: `${i}`, group: i, gl: '단원', start: 0, lessons: L(l) });
  } else if (n2 > 0) for (let j = 1; j <= n2; j++) {
    const r = rows[j - 1] || {}; out.push({ name: `${j}챕터`, un: `${j}`, group: j, gl: '챕터', start: 0, lessons: L(r.l != null ? r.l : n3) });
  } else if (n3 > 0) out.push({ name: '회차', flat: 1, start: 0, lessons: L(n3) });
  return out.filter((u) => u.lessons.length);
}
// 이미 있는 단원 목록 → 숫자 입력 칸
export function tocFromUnits(units) {
  const us = (units || []).filter((u) => (u.lessons || []).length);
  if (!us.length) return { lv: 0, n1: '', n2: 0, n3: '', rows: [] };
  if (us.length === 1 && us[0].flat) return { lv: 1, n1: 0, n2: 0, n3: us[0].lessons.length, rows: [] };
  if (us.every((u) => u.group != null)) {
    const gs = [...new Set(us.map((u) => u.group))];
    if (us[0].gl === '챕터') return { lv: 2, n1: us.length, n2: 0, n3: 0, rows: us.map((u) => ({ c: 0, l: u.lessons.length })) };
    const rows = gs.map((g) => { const cs = us.filter((u) => u.group === g); const ch = cs.some((u) => /-/.test(u.un || '')); return { c: ch ? cs.length : 0, l: cs[0].lessons.length }; });
    return { lv: rows.some((r) => r.c > 0) ? 3 : 2, n1: gs.length, n2: 0, n3: 0, rows };
  }
  return { lv: 2, n1: us.length, n2: 0, n3: 0, rows: us.map((u) => ({ c: 0, l: u.lessons.length })) };
}

// 목차 없이 쪽수로만 나누는 교재
export const pageMode = (b) => !(b.units || []).some((u) => u.name);
export function pagesDone(b) {
  const ss = sessionsOf(b); const n = Math.min(b.sessDone || 0, ss.length);
  return n ? ss[n - 1].pz || ss[n - 1].page || 0 : (b.startDone || 0);
}
// 남은 쪽수를 남은 공부하는 날로 나눈 하루 평균
export function pagesPerDay(b) {
  const a = assignments(b); const ds = Object.keys(a);
  if (!ds.length) return 0;
  return Math.ceil(Math.max(0, b.total - pagesDone(b)) / ds.length);
}
// 회차 수를 교재 방식에 맞는 말로 (쪽수 교재는 쪽으로)
export const amt = (b, x) => (pageMode(b) ? `${Math.round(x * Math.max(1, (b.plan && b.plan.pps) || 4))}쪽` : `${x}회차`);

const skipEvents = () => new Set(state.events.flatMap((e) => e.skipDates || []));

// 스케줄에 붙인 교재: 그 스케줄이 있는 날·시간에 해요
// 한 교재를 여러 일정에 붙일 수 있어요 (예: 요일마다 시간이 다른 '수학' 일정들)
export const linkIds = (b) => (b && b.plan ? (Array.isArray(b.plan.links) ? b.plan.links : b.plan.link ? [b.plan.link] : []) : []);
export const linksOf = (b) => linkIds(b).map((id) => state.schedules.find((s) => s.id === id)).filter(Boolean);
export const linkOf = (b) => linksOf(b)[0] || null;
// 그날 이 교재를 품는 일정
export const hostOn = (b, d) => linksOf(b).find((s) => schedDay(s, d)) || null;
export function schedDay(s, d) {
  const o = (s.over || {})[d] || {};
  if (o.skip) return null;
  if (!o.extra) {
    if (!(s.days || []).includes(parseYmd(d).getDay())) return null;
    if (s.startDate && d < s.startDate) return null;
    if (s.until && d > s.until) return null;
  }
  return { start: o.any ? '' : (o.start || s.start || ''), end: o.any ? '' : (o.start ? (o.end || '') : (s.end || '')) };
}
// 계획표보다 몇 회차 앞서는지(+) / 밀렸는지(−): 시작일부터 어제까지 공부 날마다 1회차씩 했어야 하는 양과 비교
// (오늘 몫을 한 건 '목표대로', 앞날 것까지 했으면 그만큼 빨라요)
export function aheadBy(b) {
  if (!hasPlan(b)) return null;
  const total = sessionsOf(b).length;
  if ((b.sessDone || 0) >= total) return null;
  // 끝낼 날짜에 맞춰 날마다 분량을 다시 나누므로: 날짜를 넘기면 넘친 만큼 '늦어요', 아니면 미리 한 만큼 '빨라요'
  const a = assignments(b);
  const lim = b.due || (b.plan.noDue && b.plan.goal) || '';
  if (lim) { const over = Object.entries(a).filter(([d]) => d > lim).reduce((n, [, x]) => n + [x, ...(x.extra || [])].reduce((m, y) => m + (y.n ?? 1), 0), 0); if (over) return -over; }
  const today = ymd();
  return Object.entries(state.comps).filter(([k, c]) => k.includes('_bk_' + b.id) && k.slice(0, 10) > today).reduce((n, [, c]) => n + (c.n ?? 1), 0);
}
export function isStudyDay(b, d, evSkip) {
  const o = (b.over || {})[d];
  if (o && o.skip) return false;
  if (o && o.extra) return true;
  if ((evSkip || skipEvents()).has(d)) return false;
  if (state.events.some((e) => (e.skipParts || {})[d])) { const t = timeFor(b, d); if (t.start && state.events.some((e) => { const p = (e.skipParts || {})[d]; return p && t.start >= p.from && t.start < p.to; })) return false; }
  if (b.plan.startDate && d < b.plan.startDate) return false;
  if (linksOf(b).length) return !!hostOn(b, d);
  const r = (b.plan.week || {})[parseYmd(d).getDay()];
  return !!r && r.mode !== 'off';
}
export function timeFor(b, d) {
  const o = (b.over || {})[d] || {};
  if (o.any) return { start: '', end: '' };
  if (o.start) return { start: o.start, end: o.end || '' };
  if (linksOf(b).length) { const H = hostOn(b, d); return (H && schedDay(H, d)) || { start: '', end: '' }; }
  const r = (b.plan.week || {})[parseYmd(d).getDay()] || {};
  return r.mode === 'time' ? { start: r.start || '', end: r.end || '' } : { start: '', end: '' };
}

// 그날 이 교재를 하는 칸들: 원래 공부하는 칸(k=0) + 다른 날에서 옮겨 와 하나 더 생긴 칸(k=2,3…)
export const slotKey = (b, x, k) => (k ? `${x}_bk_${b.id}_${k}` : `${x}_bk_${b.id}`);
export function slotsOf(b, x, evSkip) {
  const out = [];
  if (isStudyDay(b, x, evSkip)) out.push({ k: 0, ...timeFor(b, x) });
  ((((b.over || {})[x]) || {}).add || []).forEach((t, i) => out.push({ k: i + 2, start: t.start || '', end: t.end || '' }));
  return out.sort((p, q) => (p.start ? toMin(p.start) : 9999) - (q.start ? toMin(q.start) : 9999) || p.k - q.k);
}

// 오늘부터 앞으로 날짜별로 어떤 회차를 할지 (완료한 수만큼 앞에서부터 빼고)
// map[날짜] = 그날 첫 칸 { idx, n, session, start, end, k, extra: [그날 다른 칸들] }
const memo = new Map();
// 계산만 하는 버전 (저장 전에 "언제 끝나는지" 미리 볼 때도 써요)
export function computeAssign(b, fit) {
  const sessions = sessionsOf(b);
  const today = ymd();
  const map = {};
  // 이미 한 회차: 완료 기록에 적힌 회차 번호로 빼요 (같은 날 두 칸을 순서 바꿔 해도 겹치지 않게)
  const doneIdx = new Set(); let compN = 0; const partDone = {};
  Object.entries(state.comps).forEach(([key, c]) => {
    const m = key.match(/^\d{4}-\d{2}-\d{2}_bk_(.+?)(?:_(\d+))?$/);
    if (!m || m[1] !== b.id || c.sessionIdx == null) return;
    const cn = c.n ?? 1; // 한 회차를 며칠에 나눠 할 때 앞부분은 0회차
    for (let j = 0; j < cn; j++) doneIdx.add(c.sessionIdx + j);
    compN += cn;
    if (c.parts > 1 && c.part < c.parts) partDone[c.sessionIdx] = Math.max(partDone[c.sessionIdx] || 0, c.part);
  });
  const base = Math.max(0, (b.sessDone || 0) - compN); // 등록할 때 이미 해 둔 회차
  let idx = 0;
  const skipDone = () => { while (idx < sessions.length && (idx < base || doneIdx.has(idx))) idx++; };
  skipDone();
  const evSkip = skipEvents();
  let d = today;
  if (b.plan.startDate && d < b.plan.startDate) d = b.plan.startDate;
  // 이미 한 칸(오늘 것을 했거나, 앞날 것을 미리 한 칸)은 빼고 나눠요
  const free = (x) => slotsOf(b, x, evSkip).filter((sl) => !state.comps[slotKey(b, x, sl.k)]);
  const put = (x, sl, n) => {
    const v = { idx, n, session: n > 1 ? joinS(sessions.slice(idx, idx + n)) : sessions[idx], start: sl.start, end: sl.end, k: sl.k };
    if (!map[x]) map[x] = { ...v, extra: [] }; else map[x].extra.push(v);
    idx += n; skipDone();
  };
  // 끝날 날짜 안에 다 못 하면, 칸마다 분량을 고르게 늘려요
  const maxN = maxPerDay(b);
  if (fit === 'pack' && b.due && b.due >= d && maxN > 1) {
    const slots = [];
    for (let x = d, g = 0; x <= b.due && g < 800; x = addDays(x, 1), g++) free(x).forEach((sl) => slots.push([x, sl]));
    const left = sessions.length - idx;
    // 목차 교재: 회차마다 무게(단원평가처럼 오래 걸리는 건 회차 여러 개 분량)를 보고 끝낼 날짜까지 고르게 나눠요
    //  - 무게 합이 공부하는 날보다 많으면 하루에 여러 회차, 적으면 한 회차를 며칠에 나눠 해요
    const remain = []; for (let j = idx; j < sessions.length; j++) if (!doneIdx.has(j) && j >= base) remain.push(j);
    if (!pageMode(b) && slots.length && remain.length) {
      let q = 0;
      const add = (x, v) => { if (!map[x]) map[x] = { ...v, extra: [] }; else map[x].extra.push(v); };
      const putPart = (j, part, parts) => {
        const [x, sl] = slots[q++]; const s0 = sessions[j];
        const sfx = parts > 1 ? ` (${part}/${parts})` : '';
        add(x, { idx: j, n: part === parts ? 1 : 0, part, parts, session: { ...s0, short: s0.short + sfx, cell: s0.cell + sfx, title: s0.title + sfx }, start: sl.start, end: sl.end, k: sl.k });
      };
      let list = remain;
      const pd = partDone[list[0]];
      if (pd) { // 나눠 하던 회차의 남은 부분 먼저
        const W0 = list.reduce((n, j) => n + (sessions[j].w || 1), 0);
        const parts = Math.max(pd + 1, Math.round(((sessions[list[0]].w || 1) * slots.length) / W0));
        for (let p = pd + 1; p <= parts && q < slots.length; p++) putPart(list[0], p, parts);
        list = list.slice(1);
      }
      const S = slots.length - q; const W = list.reduce((n, j) => n + (sessions[j].w || 1), 0);
      if (!list.length || S <= 0) return map;
      if (W <= S) { // 넉넉: 무게만큼 날짜를 받아요 (무거운 건 더 여러 날)
        let cum = 0;
        list.forEach((j) => { const w = sessions[j].w || 1; const k = Math.floor(((cum + w) * S) / W) - Math.floor((cum * S) / W); cum += w; for (let p = 1; p <= k; p++) putPart(j, p, k); });
      } else { // 빠듯: 하루에 무게 합이 비슷하도록 여러 회차를 묶어요
        // 순서는 지키면서 날마다 무게 합이 평균에 가깝게 나눠요 (무거운 단원평가는 혼자 하루를 차지하게)
        const n = list.length, avg = W / S, P = [0];
        list.forEach((j) => P.push(P[P.length - 1] + (sessions[j].w || 1)));
        const INF = 1e18; let f = new Array(n + 1).fill(INF); f[0] = 0; const cut = [];
        for (let i = 1; i <= S; i++) {
          const g = new Array(n + 1).fill(INF), c = new Array(n + 1).fill(0);
          for (let k = 0; k <= n; k++) for (let j = 0; j <= k; j++) { if (f[j] >= INF) continue; const v = f[j] + (P[k] - P[j] - avg) ** 2; if (v < g[k]) { g[k] = v; c[k] = j; } }
          f = g; cut.push(c);
        }
        const per = Array.from({ length: S }, () => []);
        for (let i = S - 1, k = n; i >= 0; i--) { const j = cut[i][k]; per[i] = list.slice(j, k); k = j; }
        per.forEach((js, i) => {
          if (!js.length) return; const [x, sl] = slots[q + i];
          // 이어진 회차끼리 묶어서 한 칸으로
          let g = [js[0]];
          const flush = () => { add(x, { idx: g[0], n: g.length, session: g.length > 1 ? joinS(g.map((j) => sessions[j])) : sessions[g[0]], start: sl.start, end: sl.end, k: sl.k }); };
          js.slice(1).forEach((j) => { if (j === g[g.length - 1] + 1) g.push(j); else { flush(); g = [j]; } });
          flush();
        });
      }
      return map;
    }
    if (slots.length && left > slots.length) {
      if (left <= slots.length * maxN) {
        slots.forEach(([x, sl], i) => {
          const n = Math.floor(((i + 1) * left) / slots.length) - Math.floor((i * left) / slots.length);
          if (n > 0) put(x, sl, n);
        });
        return map;
      }
      for (let guard = 0; idx < sessions.length && guard < 800; guard++, d = addDays(d, 1)) {
        for (const sl of free(d)) { if (idx >= sessions.length) break; put(d, sl, Math.min(maxN, sessions.length - idx)); }
      }
      return map;
    }
  }
  // 끝낼 날짜 없이: 공부하는 날마다 '하루 ○회차' 분량씩 (무거운 활동은 며칠에 나눠요). 쉬는 날·가족 일정은 빼요
  if (!b.due && !pageMode(b)) {
    const cap = Math.max(1, Number(b.plan.perDay) || 1);
    const list = []; for (let j = idx; j < sessions.length; j++) if (!doneIdx.has(j) && j >= base) list.push(j);
    let li = 0, part = partDone[list[0]] || 0;
    for (let guard = 0; li < list.length && guard < 900; guard++, d = addDays(d, 1)) {
      for (const sl of free(d)) {
        if (li >= list.length) break;
        const j = list[li]; const w = sessions[j].w || 1;
        const add = (v) => { if (!map[d]) map[d] = { ...v, extra: [] }; else map[d].extra.push(v); };
        if (w > cap) { // 무거운 것: 여러 날에 나눠
          const parts = Math.ceil(w / cap); part++; const s0 = sessions[j]; const sfx = ` (${part}/${parts})`;
          add({ idx: j, n: part === parts ? 1 : 0, part, parts, session: { ...s0, short: s0.short + sfx, cell: s0.cell + sfx, title: s0.title + sfx }, start: sl.start, end: sl.end, k: sl.k });
          if (part >= parts) { li++; part = 0; }
          continue;
        }
        const g = [j]; let sum = w; li++;
        while (li < list.length && list[li] === g[g.length - 1] + 1 && (sessions[list[li]].w || 1) <= cap && sum + (sessions[list[li]].w || 1) <= cap) { sum += sessions[list[li]].w || 1; g.push(list[li]); li++; }
        add({ idx: g[0], n: g.length, session: g.length > 1 ? joinS(g.map((x) => sessions[x])) : sessions[g[0]], start: sl.start, end: sl.end, k: sl.k });
      }
    }
    return map;
  }
  for (let guard = 0; idx < sessions.length && guard < 600; guard++, d = addDays(d, 1)) {
    for (const sl of free(d)) { if (idx >= sessions.length) break; put(d, sl, 1); }
  }
  return map;
}
// 여러 회차를 하루에 할 때 짧게: "1-3~1-4", "40~51쪽", 아니면 "1-7, 1단원 복습"
function joinShort(list, key) {
  const parts = [];
  list.forEach((x) => {
    const last = parts[parts.length - 1];
    if (last && x.fl && last.fl && last.flEnd + 1 === x.fl) { last.flEnd = x.fl; return; }
    if (last && x.li && last.li && last.un === x.un && last.liEnd + 1 === x.li) { last.liEnd = x.li; return; }
    if (last && x.pa && last.pa && last.pzEnd + 1 === x.pa) { last.pzEnd = x.pz; return; }
    parts.push({ ...x, liEnd: x.li, pzEnd: x.pz, flEnd: x.fl });
  });
  return parts.map((p) => (p.fl && p.flEnd !== p.fl ? `${p.fl}~${p.flEnd}회차` : p.li && p.liEnd !== p.li ? `${p.un}-${p.li}~${p.un}-${p.liEnd}` : p.pa && p.pzEnd !== p.pz ? `${p.pa}~${p.pzEnd}쪽` : p[key])).join(', ');
}
export const joinS = (list) => (list.length === 1 ? list[0] : { unit: list[0].unit, page: list[list.length - 1].page, title: list.map((x) => x.title).join(' + '), short: joinShort(list, 'short'), cell: joinShort(list, new Set(list.map((x) => x.unit)).size > 1 ? 'short' : 'cell'), multi: list.length });

export function assignments(b) {
  const today = ymd();
  const sig = JSON.stringify([linksOf(b).map((L) => [L.id, L.days, L.start, L.end, L.startDate, L.until, L.over]), b.plan, b.over, b.units, b.total, b.due, b.sessDone, state.events.map((e) => [e.skipDates, e.skipParts]), today, Object.keys(state.comps).filter((k) => k.includes('_bk_' + b.id)).sort().join()]);
  const c = memo.get(b.id);
  if (c && c.sig === sig) return c.map;
  const map = computeAssign(b, 'pack'); // 목표일에 맞춰 하루 분량을 저절로 늘려요
  memo.set(b.id, { sig, map });
  return map;
}

// 저장 전에: 하루 1회차씩이면 언제 끝나는지, 공부하는 날이 며칠인지
export function fitCheck(b) {
  const one = computeAssign(b, 'none');
  const dates = Object.keys(one).sort();
  const end = dates[dates.length - 1] || '';
  const left = sessionsOf(b).length - (b.sessDone || 0);
  let days = 0;
  const evSkip = skipEvents();
  for (let x = b.plan.startDate && b.plan.startDate > ymd() ? b.plan.startDate : ymd(), g = 0; b.due && x <= b.due && g < 800; x = addDays(x, 1), g++) if (isStudyDay(b, x, evSkip)) days++;
  return { end, left, days, over: !!(b.due && end && end > b.due) };
}

export function planSummary(b) {
  const sessions = sessionsOf(b);
  const map = assignments(b);
  const dates = Object.keys(map).sort();
  const last = dates[dates.length - 1];
  const maxN = Math.max(1, ...dates.map((d) => map[d].n || 1));
  return { total: sessions.length, done: Math.min(b.sessDone || 0, sessions.length), last, late: !!(last && (b.due || b.plan.goal) && last > (b.due || b.plan.goal)), maxN, next: dates[0] ? { date: dates[0], ...map[dates[0]] } : null };
}

// 교재 회차를 그날 할 일로
// 미리 할 수 있는 다음 날 (오늘 것이 남아 있으면 오늘 것부터)
export function nextAhead(b) {
  if (!hasPlan(b) || b.plan.allowAhead === false) return null;
  const today = ymd(); const a = assignments(b);
  if (a[today]) return null;
  const d = Object.keys(a).filter((x) => x > today).sort()[0];
  return d ? { date: d, ...a[d], key: slotKey(b, d, a[d].k || 0) } : null;
}
// 매일 하는 교재: 부모님이 미리 하기를 허용했을 때, 오늘 분량을 끝냈으면 다음 공부 날 분량
export function nextAheadDaily(b) {
  if (!dailyOn(b) || !(b.plan && b.plan.allowAhead)) return null;
  const today = ymd();
  const t = bookItems(today).find((i) => i.id === b.id);
  if (t && t.status === 'todo') return null;
  for (let d = addDays(today, 1), g = 0; g < 21; d = addDays(d, 1), g++) {
    const it = bookItems(d).find((i) => i.id === b.id);
    if (it && it.status === 'todo') return { date: d, ...it };
  }
  return null;
}
// 앞날 것을 미리 해서 부모 확인을 기다리는 교재
export function earlyItems() {
  const today = ymd(); const out = [];
  Object.entries(state.comps).forEach(([k, c]) => {
    const d = k.slice(0, 10);
    if (!k.includes('_bk_') || d <= today || c.status !== 'done') return;
    const it = bookItems(d).find((i) => i.key === k); if (it) out.push({ ...it, date: d });
  });
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}
// 포인트는 교재 분량 기준: 저장할 때 '분량 1(회차 하나)당 점수'를 정해 두고, 그날 분량만큼 줘요
// → 밀려서 하루에 이틀치를 하면 이틀치 점수, 미루거나 건너뛴 날은 0점 (교재 전체 점수는 그대로)
export function itemWeight(b, x) {
  const ss = sessionsOf(b); const s0 = ss[x.idx ?? x.sessionIdx]; if (!s0) return 1;
  if (x.parts > 1) return (s0.w || 1) / x.parts;
  let w = 0; for (let j = 0; j < Math.max(1, x.n ?? 1); j++) w += ((ss[(x.idx ?? x.sessionIdx) + j] || {}).w || 1); return w;
}
// 저장할 때의 '하루 평균 분량'. 평소엔 부모님이 정한 하루 점수 그대로, 밀려서 이틀치 이상을 한 칸에 하면 그 배수만큼
export function ptsBase(b) {
  if (b.plan && b.plan.noDue) return Math.max(1, Number(b.plan.perDay) || 1);
  const map = computeAssign(b, 'pack'); let S = 0, W = 0;
  Object.values(map).forEach((x0) => [x0, ...(x0.extra || [])].forEach((x) => { S++; W += itemWeight(b, x); }));
  return S ? W / S : 0;
}
const itemPts = (b, x, pts) => { const base = Number(b.plan.ptsBase) || 0; if (!base || !pts) return pts; return pts * Math.max(1, Math.floor(itemWeight(b, x) / base + 0.1)); };
export function bookItems(date) {
  const out = [];
  const today = ymd();
  const compKeys = Object.keys(state.comps).filter((k) => k.startsWith(date + '_bk_'));
  for (const b of state.books) {
    if (isDaily(b)) {
      if (!dailyOn(b) || (b.plan.startDate && date < b.plan.startDate)) continue;
      const key = `${date}_bk_${b.id}`; const comp = state.comps[key];
      const pts = b.plan.points ?? 0; const cam = !!b.plan.camCheck && isPremium();
      if (comp) { out.push({ kind: 'book', daily: true, id: b.id, key, title: `${b.name} · ${comp.sessionTitle || ''}`, full: '', start: comp.start || '', end: comp.end || '', note: '', leisure: false, points: pts, cam, status: comp.status, sessionIdx: 0, n: 1, page: 0, any: !comp.start }); continue; }
      if (!isStudyDay(b, date)) continue;
      const r = dailyRange(b, date); const t = timeFor(b, date);
      out.push({ kind: 'book', daily: true, id: b.id, key, title: `${b.name} · ${r.label}`, sessionTitle: r.label, full: r.label, start: t.start, end: t.end, note: '', leisure: false, points: pts, cam, status: 'todo', sessionIdx: 0, n: 1, page: 0, any: !t.start });
      continue;
    }
    if (!hasPlan(b)) continue;
    const pts = b.plan.points ?? 0; const cam = !!b.plan.camCheck && isPremium();
    const base = `${date}_bk_${b.id}`;
    // 이미 한 칸
    for (const key of compKeys) {
      if (key !== base && !(key.startsWith(base + '_') && /^\d+$/.test(key.slice(base.length + 1)))) continue;
      const comp = state.comps[key]; const k = key === base ? 0 : Number(key.slice(base.length + 1));
      out.push({ kind: 'book', id: b.id, key, slot: k, title: `${b.name} · ${comp.sessionTitle || ''}`, full: comp.sessionFull || '', start: comp.start || '', end: comp.end || '', note: '',
        leisure: false, points: comp.sessionIdx != null ? itemPts(b, comp, pts) : pts, cam, status: comp.status, sessionIdx: comp.sessionIdx, n: comp.n ?? 1, part: comp.part, parts: comp.parts, page: comp.page, any: !comp.start });
    }
    if (date < today) continue;
    const a = assignments(b)[date];
    if (!a) continue;
    for (const x of [a, ...(a.extra || [])]) {
      const key = slotKey(b, date, x.k);
      if (state.comps[key]) continue;
      out.push({ kind: 'book', id: b.id, key, slot: x.k, title: `${b.name} · ${x.session.short || x.session.title}`, sessionTitle: x.session.short || x.session.title, full: x.session.title, start: x.start, end: x.end, note: x.n > 1 ? `오늘 분량 ${x.n}회차` : x.parts > 1 ? `한 회차를 ${x.parts}일에 나눠 해요` : '',
        leisure: false, points: itemPts(b, x, pts), cam, status: 'todo', sessionIdx: x.idx, n: x.n ?? 1, part: x.part, parts: x.parts, page: x.session.page, any: !x.start });
    }
  }
  return out;
}

// 단원 입력 글 ↔ 단원 목록
// "1. 곱셈 6" 다음 줄에 "- (세 자리 수)×(한 자리 수) (1)" 처럼 '-'로 시작하면 그 단원의 회차예요
// 한 줄: "1 큰 수 1-1~1-5 6쪽" (회차 범위, 쪽은 있어도 없어도) · 예전 모양 "1 큰 수 6 (5회차)", "1 큰 수 6"도 읽어요
export function parseUnitLine(t, total) {
  t = String(t || '').trim();
  // 단원 없이 회차만: "1~40회", "1회~40회차"
  let f = t.match(/^(?:(.*?)\s+)?(\d{1,3})\s*(?:회차|회)?\s*(?:~|부터|-|–)\s*(\d{1,3})\s*(?:회차|회)\s*(?:까지)?$/);
  if (f && Number(f[3]) >= Number(f[2])) return { name: (f[1] || '').trim() || '회차', start: 0, flat: Number(f[2]), lessons: Array.from({ length: Number(f[3]) - Number(f[2]) + 1 }, (_, k) => String(k + 1)) };
  let m = t.match(/(\d{1,2})\s*-\s*(\d{1,2})(?:\s*(?:~|부터|-|–)\s*(?:\d{1,2}\s*-\s*)?(\d{1,2}))?(?:\s*까지)?/);
  if (m) {
    const n = Number(m[3] || m[2]);
    const name = t.slice(0, m.index).replace(/[\s:·,-]+$/, '').trim() || `${m[1]}단원`;
    const pg = t.slice(m.index + m[0].length).match(/(\d{1,4})\s*(쪽|p|페이지)/i) || t.slice(0, m.index).match(/(\d{1,4})\s*(쪽|p|페이지)/i);
    const start = pg ? Number(pg[1]) : 0;
    return { name: name.replace(/\s*\d{1,4}\s*(쪽|p|페이지)\s*$/i, '').trim(), start: start && (!total || start <= total) ? start : 0, lessons: Array.from({ length: Math.max(1, n) }, (_, k) => String(k + 1)) };
  }
  const cm = t.match(/\s*\(?\s*(\d{1,2})\s*회차\s*\)?\s*$/);
  const body = cm ? t.slice(0, cm.index) : t;
  m = body.match(/^(.*?)[\s.·:~-]*(\d{1,4})\s*(쪽|p|페이지)?\s*$/i);
  const lessons = cm ? Array.from({ length: Number(cm[1]) }, (_, k) => String(k + 1)) : [];
  if (!m) return lessons.length ? { name: body.trim(), start: 0, lessons } : null;
  const name = m[1].replace(/[\s.·:~-]+$/, '').trim();
  const start = Number(m[2]);
  if (!name) return null;
  return { name, start: start >= 1 && (!total || start <= total) ? start : 0, lessons };
}
export function parseUnitText(text, total) {
  const units = [];
  (text || '').split(/\n+/).forEach((line) => {
    const t = line.trim(); if (!t) return;
    if (/^[-·•*]/.test(t)) { if (units.length) units[units.length - 1].lessons.push(t.replace(/^[-·•*]\s*/, '')); return; }
    const u = parseUnitLine(t, total);
    if (u && u.name && (u.lessons.length || u.start >= 1)) units.push(u);
  });
  return orderUnits(units);
}
// 아이폰 '텍스트 인식'으로 복사한 차례 글을 단원·시작 쪽·회차로 정리해요 (AI 없이)
// 줄 모양이 제각각이라: 끝이 '까요/요'이거나 긴 줄은 회차, 짧은 제목 줄은 단원, 숫자만 있는 줄은 단원 번호나 쪽수로 봐요
export function parseTocPaste(text) {
  const raw = String(text || '').replace(/\r/g, '').split('\n')
    .map((l) => l.replace(/[.·…‥_\-─—]{2,}/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const toks = [];
  raw.forEach((l) => {
    if (/^이\s*책의\s*차례$|^차례$|^목차$|^contents$/i.test(l)) return;
    if (/^[-•*]\s*/.test(l)) { toks.push({ t: l.replace(/^[-•*]\s*/, ''), bullet: true }); return; }
    const m = l.match(/^(\d{1,3})\s*[.)]?\s*(.*?)\s*(?:(\d{1,3})\s*(?:쪽|p)?)?$/i);
    if (m && !m[2] && !m[3]) { toks.push({ n: Number(m[1]) }); return; }
    if (m && !m[2] && m[3]) { toks.push({ n: Number(m[1]) }); toks.push({ n: Number(m[3]) }); return; }
    let lead = null, body = l, trail = null;
    if (m && m[2]) { lead = Number(m[1]); body = m[2]; trail = m[3] ? Number(m[3]) : null; }
    else { const t = l.match(/^(.*?\D)\s+(\d{1,3})\s*(?:쪽|p)?$/i); if (t) { body = t[1].trim(); trail = Number(t[2]); } }
    // "(1)" 같은 끝 표시는 쪽수가 아니에요
    toks.push({ t: body, lead, trail });
  });
  const isLesson = (t) => /(까요|어요|아요|해요|봐요|요)\s*(\(\d+\))?$/.test(t) || t.replace(/\s/g, '').length > 14;
  const units = []; let pend = []; // 아직 쓰지 않은 숫자들
  const lastStart = () => (units.length ? units[units.length - 1].start || 0 : 0);
  const pickPage = (cands) => cands.find((n) => n > lastStart() && n >= 2);
  toks.forEach((k, i) => {
    if (k.n != null) {
      const u = units[units.length - 1];
      if (u && !u.start && !u.lessons.length && k.n > lastStartBefore(units) && k.n >= 2) { u.start = k.n; return; }
      pend.push(k.n); return;
    }
    const lesson = (k.bullet || isLesson(k.t)) && units.length;
    if (lesson) {
      const u = units[units.length - 1];
      if (!u.start) { const p = pickPage(pend); if (p) u.start = p; }
      u.lessons.push(String(u.lessons.length + 1)); // 제목 없이 번호만
      pend = []; return;
    }
    // 단원 제목
    const lastNo = units.length ? Number(units[units.length - 1].name.match(/^\d+/)) || units.length : 0;
    const pl = pend[pend.length - 1]; const nextIsNum = toks[i + 1] && toks[i + 1].n != null;
    const numLike = pl != null && pl <= 20 && (pl === lastNo + 1 || pend.length > 1 || nextIsNum);
    const no = k.lead != null ? k.lead : numLike ? pend.pop() : lastNo + 1;
    let start = k.trail && k.trail > lastStart() ? k.trail : 0;
    if (!start) { const p = pickPage(pend.filter((n) => n !== no)); if (p) start = p; }
    units.push({ name: `${no} ${k.t}`, start, lessons: [] });
    pend = [];
  });
  function lastStartBefore(us) { return us.length > 1 ? us[us.length - 2].start || 0 : 0; }
  return units.filter((u) => u.name);
}
// 단원 줄인데 시작 쪽이 없는 줄 (저장 전에 알려줘요)
export function missingStart(text) {
  return (text || '').split(/\n+/).map((l) => l.trim()).find((t) => { if (!t || /^[-·•*]/.test(t)) return false; const u = parseUnitLine(t); return !u || (!u.lessons.length && !u.start); }) || '';
}
export const unitText = (units) => (units || []).map((u, i) => { const n = (u.lessons || []).length; const un = (String(u.name).match(/^\s*(\d+)/) || [])[1] || String(i + 1);
  if (u.flat && n) return `${u.name === '회차' ? '' : u.name + ' '}${u.flat}~${u.flat + n - 1}회차`;
  return n ? `${u.name} ${un}-1${n > 1 ? `~${un}-${n}` : ''}${u.start ? ` ${u.start}쪽` : ''}` : `${u.name} ${u.start ? `${u.start}쪽` : '(시작 쪽?)'}`; }).join('\n'); // 회차는 1-1~1-5처럼 번호로, 쪽은 있으면만

// 하루 몇 쪽(회차 없는 단원용)을 끝날 날짜에 맞춰 계산
export function autoPps(b) {
  const units = orderUnits(b.units);
  const done = Number(b.done) || 0;
  let days = 0;
  const evSkip = skipEvents();
  for (let d = b.plan.startDate || ymd(); b.due && d <= b.due && days < 1000; d = addDays(d, 1)) if (isStudyDay(b, d, evSkip)) days++;
  let pages = 0, fixed = 0;
  if (!units.length) pages = Math.max(1, b.total - done);
  units.forEach((u, i) => {
    if ((u.lessons || []).length) { fixed += u.lessons.length + (b.plan.extras || []).length; return; }
    const end = unitEnd(b, units, i);
    if (end <= done) return;
    fixed += (b.plan.extras || []).length;
    pages += end - Math.max(u.start, done + 1) + 1;
  });
  if (!pages) return b.plan.pps || 4;
  return Math.max(1, Math.ceil(pages / Math.max(1, days - fixed)));
}

// 알림 서버가 교재 시간을 알 수 있게, 앞으로 14일 시간을 적어둬요
export function upcomingTimed(days = 14) {
  const out = {};
  for (let i = 0; i < days; i++) {
    const d = addDays(ymd(), i);
    const list = bookItems(d).filter((x) => x.start && x.status === 'todo' && !linkOf(state.books.find((b) => b.id === x.id))) // 스케줄에 붙인 교재는 스케줄 알림으로 울려요.map((x) => ({ id: 'bk_' + x.id, title: x.title, start: x.start, end: x.end || '' }));
    if (list.length) out[d] = list;
  }
  return out;
}
export const byStart = (a, b) => toMin(a.start) - toMin(b.start);

// ================= 속도와 아이의 실제 속도 =================
export const PACES = [['easy', '여유', '하루 1회차씩 · 늦어지면 알려줘요'], ['normal', '보통', '아이가 하던 만큼까지 늘려 목표일에 맞춰요'], ['tight', '빠듯', '목표일에 무조건 맞춰요 (하루 분량이 많아질 수 있어요)']];
const GRADE_MIN = { 1: 20, 2: 25, 3: 30, 4: 30, 5: 35, 6: 40, 7: 45, 8: 45, 9: 45 }; // 회차 하나에 걸리는 대략의 시간(분)
function blockMinutes(b) {
  const ws = Object.values(b.plan.week || {}).filter((r) => r.mode === 'time' && r.start && r.end).map((r) => toMin(r.end) - toMin(r.start)).filter((m) => m > 0);
  return ws.length ? ws.reduce((x, y) => x + y, 0) / ws.length : 40;
}
// 지난 4주 동안 공부하기로 한 날에 실제로 한 분량
export function pastPace(b) {
  const today = ymd(); const from = addDays(today, -28);
  const comps = Object.entries(state.comps).filter(([k, c]) => k.includes('_bk_') && (c.date || k.slice(0, 10)) >= from && (c.date || k.slice(0, 10)) < today);
  if (comps.length < 6) return null; // 기록이 적으면 판단하지 않아요
  const books = state.books.filter((x) => hasPlan(x));
  let planned = 0;
  books.forEach((bk) => { for (let x = from; x < today; x = addDays(x, 1)) if (bk.plan.startDate <= x && isStudyDay(bk, x)) planned++; });
  const sessionsDone = comps.reduce((n, [, c]) => n + (c.n || 1), 0);
  return { perDay: sessionsDone / Math.max(1, planned), days: planned, done: sessionsDone };
}
// 학년과 공부 시간으로 본 하루 적당한 분량
export function gradeCapacity(b) {
  const g = Number(kidDoc().grade) || 0;
  const per = GRADE_MIN[g] || 30;
  return Math.max(1, Math.round(blockMinutes(b) / per));
}
export function capacity(b) {
  const pp = pastPace(b);
  const gc = gradeCapacity(b);
  const said = Number(kidDoc().capOk) || 0; // 부모님이 "이 정도는 괜찮아요"라고 알려준 하루 분량
  const base = !pp ? { value: gc, from: 'grade' } : { value: Math.max(1, Math.round(Math.min(gc + 1, pp.perDay * 1.15) * 10) / 10), from: 'past', pp };
  if (said > base.value) return { ...base, value: said, from: 'parent', said };
  return base;
}
// 하루에 몇 회차까지: 공부량 추천은 하지 않고, 끝낼 날짜에 맞춰 고르게 나눠요
export function maxPerDay() { return 99; }
// 목표가 빠듯한지 판단: 필요한 하루 분량 vs 아이에게 적당한 분량
export function targetCheck(b) {
  const one = computeAssign({ ...b, plan: { ...b.plan, pace: 'easy' } }, 'none');
  const left = sessionsOf(b).length - (b.sessDone || 0);
  let days = 0;
  const evSkip = skipEvents();
  for (let x = b.plan.startDate && b.plan.startDate > ymd() ? b.plan.startDate : ymd(), g = 0; b.due && x <= b.due && g < 800; x = addDays(x, 1), g++) if (isStudyDay(b, x, evSkip)) days++;
  const need = left / Math.max(1, days);
  const cap = capacity(b);
  // 적당한 분량으로 하면 언제 끝나는지
  const capN = Math.max(1, Math.floor(cap.value + 0.25));
  let d = b.plan.startDate && b.plan.startDate > ymd() ? b.plan.startDate : ymd(), k = 0, end = '';
  for (let g = 0; k < left && g < 800; g++, d = addDays(d, 1)) if (isStudyDay(b, d, evSkip)) { k += capN; end = d; }
  const oneDates = Object.keys(one).sort();
  return { left, days, need: Math.round(need * 10) / 10, cap, tight: need > cap.value + 0.05, suggest: end, oneEnd: oneDates[oneDates.length - 1] || '' };
}

// 다 끝낸 교재 (매일 하는 교재는 끝이 없어요)
export function bookFinished(b) {
  if (isDaily(b)) return false;
  if (hasPlan(b)) { const ps = planSummary(b); return !!ps.total && ps.done >= ps.total; }
  return !!b.total && (b.done || 0) >= b.total;
}
