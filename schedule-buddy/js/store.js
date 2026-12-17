// 앱 상태와 데이터 저장/불러오기
import {
  db, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, onSnapshot, serverTimestamp, increment, deleteField
} from './firebase.js';
import { computeAssign, bookItems, upcomingTimed, assignments, linkOf, hostOn, linkIds, isDaily, isStudyDay } from './bookplan.js';
import { isPremium } from './member.js';
import { ymd, addDays, toMin, daysBetween } from './util.js';

export const state = {
  user: null, profile: null, family: null, members: [], devices: [], invite: null,
  schedules: [], books: [], tasks: [], comps: {}, ledger: [], menu: [], wishes: [], goals: [], checks: {}, grades: {}, keys: {}, arrivals: {}, events: [], unsub: [], kidUnsub: [], kids: [], kid: null, rides: {},
  ui: { tab: 'today', day: new Date().getDay(), form: null, bookForm: null, logBook: null, goalForm: null, menuForm: null }
};

let renderFn = () => {};
export const setRenderer = (f) => { renderFn = f; };
let raf = 0;
export const rerender = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => renderFn()); };

export const fid = () => state.profile.familyId;
// 아이 레벨: 포인트와 따로, 진도·완료를 잘하면 올라가요 (올리는 기준은 나중에 정해요)
export const kidLevel = () => Math.max(1, Number((kidDoc() || {}).level) || 1);
export const lvBadge = () => `<span class="lv-badge"><small>Lv.</small><b>${kidLevel()}</b></span>`;
// 가족이 같이 쓰는 것과 아이별로 따로 쓰는 것
const FAMILY_COLS = new Set(['events', 'notify', 'meta', 'members', 'devices', 'rides', 'kids']);
const base = (name) => (FAMILY_COLS.has(name) ? ['families', fid()] : ['families', fid(), 'kids', state.kid]);
const col = (name) => collection(db, ...base(name), name);
const ref = (name, id, ...rest) => doc(db, ...base(name), name, id, ...rest);
const newId = (name) => doc(col(name)).id;
export const kidDoc = () => state.kids.find((k) => k.id === state.kid) || {};
export const kidById = (id) => state.kids.find((k) => k.id === id) || {};

// 부모님께 알림 보내기: 알림함에 넣어두면 알림 서버가 1분 안에 부모 폰으로 보내요
export async function notifyParent(title, body, kind = '') {
  if (!state.profile || state.profile.role !== 'child') return;
  try {
    await setDoc(ref('notify', newId('notify')), { to: 'parent', kid: state.kid || '', title, body, kind, createdAt: serverTimestamp(), createdAtMs: Date.now() });
  } catch (e) { console.warn('notify', e); }
}
export async function notifyChild(title, body) {
  try { await setDoc(ref('notify', newId('notify')), { to: 'child', kid: state.kid || '', title, body, createdAt: serverTimestamp(), createdAtMs: Date.now() }); } catch (e) { console.warn('notify', e); }
}
// 특정 부모님께만 (픽업 부탁 등)
export async function notifyUid(toUid, title, body, extra = {}) {
  try { await setDoc(ref('notify', newId('notify')), { to: 'uid', toUid, title, body, ...extra, createdAt: serverTimestamp(), createdAtMs: Date.now() }); } catch (e) { console.warn('notify', e); }
}
// 이 아이의 폰 중 알림이 꺼진 기기 (최근 2주 안에 연 기기만)
export function kidPushOff(kidId) {
  const k = kidId || state.kid; const since = Date.now() - 14 * 86400000;
  const childIds = new Set(state.members.filter((m) => m.role === 'child').map((m) => m.id));
  return (state.devices || []).filter((d) => d.role === 'child' && childIds.has(d.id) && (d.kid === k || (!d.kid && state.kids.length === 1)) && d.pushState && d.pushState !== 'on' && d.pushState !== 'need-home' && (d.seenMs || 0) > since);
}
export const childName = () => kidDoc().name || '아이';

export function clearSubs() { state.unsub.forEach((u) => u && u()); state.unsub = []; clearKidSubs(); }
export function clearKidSubs() { state.kidUnsub.forEach((u) => u && u()); state.kidUnsub = []; }

// 가족이 같이 쓰는 데이터 (아이 목록, 가족 일정, 요금제, 픽업)
export function subscribeFamily(onKids) {
  const err = (e) => console.error(e);
  state.unsub.push(onSnapshot(col('kids'), (qs) => {
    state.kids = qs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order ?? a.createdAtMs ?? 0) - (b.order ?? b.createdAtMs ?? 0));
    onKids && onKids();
    rerender();
  }, err));
  state.unsub.push(onSnapshot(col('events'), (qs) => {
    state.events = qs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
    rerender();
  }, err));
  if (state.profile && state.profile.role === 'parent') state.unsub.push(onSnapshot(col('devices'), (qs) => { state.devices = qs.docs.map((d) => ({ id: d.id, ...d.data() })); rerender(); }, () => {}));
  state.unsub.push(onSnapshot(ref('meta', 'plan'), (snap) => { state.plan = snap.exists() ? snap.data() : null; rerender(); }, () => {}));
  state.unsub.push(onSnapshot(query(col('rides'), where('date', '>=', addDays(ymd(), -1))), (qs) => {
    const m = {}; qs.docs.forEach((d) => { m[d.id] = { id: d.id, ...d.data() }; }); state.rides = m; rerender();
  }, err));
}

// 아이 고르기: 아이마다 따로인 데이터를 새로 불러와요
const KID_EMPTY = () => ({ wrongs: [], studylog: {}, schedules: [], books: [], tasks: [], comps: {}, ledger: [], menu: [], wishes: [], goals: [], checks: {}, grades: {}, keys: {}, arrivals: {}, overlapOk: {} });
export function selectKid(id) {
  if (state.kid === id && state.kidUnsub.length) return;
  clearKidSubs();
  Object.assign(state, KID_EMPTY());
  state.kid = id;
  if (id) subscribeKid();
  rerender();
}

// 아이 데이터(일정·교재·할 일·완료 기록) 실시간 구독
function subscribeKid() {
  const since = addDays(ymd(), -14);
  const err = (e) => console.error(e);
  const U = state.kidUnsub;
  U.push(onSnapshot(col('schedules'), (qs) => { state.schedules = qs.docs.map((d) => ({ id: d.id, ...d.data() })); rerender(); }, err));
  U.push(onSnapshot(ref('kmeta', 'overlaps'), (snap) => { state.overlapOk = (snap.exists() && snap.data().ok) || {}; rerender(); }, err));
  U.push(onSnapshot(col('books'), (qs) => {
    state.books = qs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
    rerender(); syncBookAlarms();
  }, err));
  U.push(onSnapshot(query(col('tasks'), where('date', '>=', since)), (qs) => { state.tasks = qs.docs.map((d) => ({ id: d.id, ...d.data() })); rerender(); }, err));
  for (const name of ['ledger', 'menu', 'wishes', 'goals']) {
    U.push(onSnapshot(col(name), (qs) => {
      state[name] = qs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (name === 'menu' ? (Number(a.cost) || 0) - (Number(b.cost) || 0) : 0) || (a.createdAtMs || 0) - (b.createdAtMs || 0));
      rerender();
    }, err));
  }
  const mapInto = (key) => (qs) => { const m = {}; qs.docs.forEach((d) => { m[d.id] = { id: d.id, ...d.data() }; }); state[key] = m; rerender(); };
  U.push(onSnapshot(query(col('arrivals'), where('date', '>=', since)), mapInto('arrivals'), err));
  U.push(onSnapshot(query(col('checks'), where('date', '>=', since)), mapInto('checks'), err));
  U.push(onSnapshot(query(col('grades'), where('date', '>=', since)), mapInto('grades'), err));
  U.push(onSnapshot(col('keys'), mapInto('keys'), err));
  U.push(onSnapshot(query(col('completions'), where('date', '>=', since)), mapInto('comps'), err));
  U.push(onSnapshot(query(col('studylog'), where('date', '>=', since)), mapInto('studylog'), err));
  U.push(onSnapshot(col('wrongs'), (qs) => { state.wrongs = qs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.date < b.date ? -1 : 1)); rerender(); }, err));
}
export const subscribeData = () => subscribeFamily();

// ---- 아이 관리 ----
export async function addKid({ name, emoji, color }) {
  const id = newId('kids');
  await setDoc(ref('kids', id), { name: name.trim(), emoji: emoji || '🙂', color: color || '#2563EB', order: Date.now(), createdAtMs: Date.now(), createdAt: serverTimestamp() });
  return id;
}
export const saveKidFields = (id, fields) => updateDoc(ref('kids', id || state.kid), fields);
// 다른 아이의 데이터 한 번 읽기 (형제 정답지 불러오기 등)
export function readKidCol(kidId, name) {
  return new Promise((resolve) => {
    const un = onSnapshot(collection(db, 'families', fid(), 'kids', kidId, name), (qs) => { un(); resolve(qs.docs.map((d) => ({ id: d.id, ...d.data() }))); }, () => resolve([]));
  });
}
export const setKidDoc = (kidId, name, id, data) => setDoc(doc(db, 'families', fid(), 'kids', kidId, name, id), data);

// ---- 오늘 할 일 목록 만들기 ----
// 가족 일정이 그날 일부 시간만 쉬게 할 때: 그 시간에 시작하는 일정인지
export const evPartSkip = (date, hm) => !!hm && state.events.some((e) => { const p = (e.skipParts || {})[date]; return p && hm >= p.from && hm < p.to; });
export const skipSet = () => new Set(state.events.flatMap((e) => e.skipDates || []));
export const eventsOn = (date) => state.events.filter((e) => e.start <= date && date <= e.end);

// ---- 일정이 그날 몇 번 있는지 ----
// over[날짜] = { skip, start, end, any, extra(원래 없는 날로 옮겨 옴), add: [{ start, end, from }] (원래 있는 날에 하나 더 옮겨 옴) }
export function regularOn(s, d) {
  const wd = new Date(d + 'T00:00:00').getDay();
  return (s.days || []).includes(wd) && !(s.startDate && d < s.startDate) && !(s.until && d > s.until);
}
// 예전에는 원래 있는 날로 옮기면 extra로 덮어써서 원래 일정이 사라졌어요 → 옮겨 온 것(add)으로 읽어요
export function normOv(s, d) {
  const o = { ...((s.over || {})[d] || {}) };
  if (o.extra && regularOn(s, d)) {
    const a = { start: o.any ? '' : (o.start || s.start || ''), end: o.any ? '' : (o.start ? (o.end || '') : (s.end || '')) };
    return { ...(o.skip ? { skip: true } : {}), add: [a, ...(o.add || [])] };
  }
  return o;
}
export function schedInsts(s, d, skipDay = false, partSkip = () => false) {
  const o = normOv(s, d); const out = [];
  if (!o.skip) {
    if (o.extra) out.push({ mk: '', start: o.any ? '' : (o.start || s.start || ''), end: o.any ? '' : (o.start ? (o.end || '') : (s.end || '')), changed: true });
    else if (regularOn(s, d) && !skipDay && !(s.start && partSkip(d, s.start))) out.push({ mk: '', start: o.any ? '' : (o.start || s.start || ''), end: o.any ? '' : (o.start ? (o.end || '') : (s.end || '')), changed: !!(o.start || o.any) });
  }
  (o.add || []).forEach((a, i) => out.push({ mk: '_m' + i, ai: i, start: a.start || '', end: a.end || '', from: a.from || '', changed: true }));
  return out;
}

export function itemsFor(date) {
  const wd = new Date(date + 'T00:00:00').getDay();
  const items = [];
  const skipDay = state.events.some((e) => (e.skipDates || []).includes(date));
  // 스케줄에 붙인 교재는 따로 줄을 만들지 않고 그 스케줄 안에 들어가요 (포인트는 교재 것)
  const bks = bookItems(date);
  const hostOf = (bi) => { if (bi.slot) return ''; const b = state.books.find((x) => x.id === bi.id); const H = b ? hostOn(b, date) : null; return H ? H.id : ''; }; // 옮겨 와 하나 더 생긴 칸은 따로 보여요
  const used = new Set();
  state.schedules.forEach((s) => schedInsts(s, date, skipDay, evPartSkip).forEach((ins, n) => {
    const key = `${date}_${s.id}${ins.mk}`;
    const c = state.comps[key];
    const leisure = s.type === 'leisure';
    const changed = ins.changed;
    const books = leisure || n ? [] : bks.filter((bi) => hostOf(bi) === s.id);
    books.forEach((bi) => used.add(bi.key));
    const bst = books.length ? (books.every((bi) => bi.status === 'approved') ? 'approved' : books.every((bi) => bi.status !== 'todo') ? 'done' : 'todo') : '';
    items.push({ kind: 'schedule', id: s.id, key, ai: ins.ai, title: s.title, start: ins.start, end: ins.end,
      note: books.length ? books.map((bi) => '📘 ' + bi.title).join('\n') + (s.note ? '\n' + s.note : '') : (s.note || ''), changed,
      leisure, points: leisure ? 0 : books.length ? books.reduce((n, bi) => n + (bi.points || 0), 0) : state.books.some((bk) => linkIds(bk).includes(s.id)) ? 0 : (s.points ?? 0), // 교재가 붙은 일정은 교재 점수만 (그날 교재가 없어도 일정 점수는 안 줘요)
      cam: !leisure && (!!s.camCheck || books.some((bi) => bi.cam)) && isPremium(),
      skind: s.kind || (leisure ? 'leisure' : /학교/.test(s.title || '') ? 'school' : 'study'), arrive: !leisure && !!s.askArrival, arrivePts: Number(s.arrivePts) || 0,
      status: books.length ? bst : (c ? c.status : 'todo'), doneAt: c && c.doneAt, ...(books.length ? { books } : {}) });
  }));
  state.tasks.forEach((t) => {
    if (t.date !== date) return;
    items.push({ kind: 'task', id: t.id, key: t.id, title: t.title, start: t.time || '', end: '', note: t.note || '',
      leisure: false, points: t.points ?? 0, cam: t.camCheck !== false && isPremium(), status: t.status || 'todo', bookId: t.bookId, doneAt: t.doneAt, by: t.createdBy || '' });
  });
  bks.forEach((x) => { if (!used.has(x.key)) items.push(x); });
  if (date === ymd()) carriedItems(date).forEach((x) => items.push(x));
  return items.sort((a, b) => toMin(a.start) - toMin(b.start));
}

// ---- 하루 마무리: 못 한 것을 밀린 숙제로 남길지 / 넘어갈지 ----
export const REVIEW_START = '2026-12-13';
// 밀린 숙제로 남길 수 있는 것: 공부 일정·숙제·매일 하는 교재 (학교·학원 수업, 놀이, 끝내는 날 있는 문제집은 빼요 — 문제집은 저절로 뒤로 밀려요)
export function reviewable(list) {
  return list.flatMap((i) => (i.books ? i.books : [i])).filter((i) => {
    if (i.leisure || i.status !== 'todo' || i.arrive || i.carried) return false;
    if (i.kind === 'book') return isDaily(state.books.find((b) => b.id === i.id));
    if (i.kind === 'schedule') return !['school', 'academy', 'sport', 'etc'].includes(i.skind);
    return true;
  });
}
export const reviewDefault = () => (kidDoc().reviewDefault === 'skip' ? 'skip' : 'carry');
export const reviewOf = (date, key) => ((kidDoc().review || {})[date] || {})[key] || '';
export const setReview = (date, keys, v) => saveKidFields(state.kid, Object.fromEntries(keys.map((k) => [`review.${date}.${k}`, v])));
// 지난날 못 한 것 중 '남기기'로 정한 것(정하지 않았으면 기본값)을 오늘 할 일에 밀린 숙제로 보여요
function carriedItems(today) {
  const out = [];
  for (let i = 14; i >= 1; i--) {
    const p = addDays(today, -i);
    if (p < REVIEW_START) continue;
    reviewable(itemsFor(p)).forEach((x) => {
      if ((reviewOf(p, x.key) || reviewDefault()) !== 'carry') return;
      out.push({ ...x, carried: p, title: `📌 ${x.title}`, note: `${Number(p.slice(5, 7))}/${Number(p.slice(8, 10))} 분량 · 밀린 숙제`, start: '', end: '', date: p });
    });
  }
  return out;
}

// ---- 일정 ----
// 아이의 폰 알림: 몇 분 전에 울릴지(0 = 정각). 공부는 시작 기준, 놀이는 끝 기준
export const ALARM_OPTS = [0, 10, 20, 30];
export function alarmList(s) {
  if (Array.isArray(s.alarmAt)) return s.alarmAt.filter((m) => ALARM_OPTS.includes(Number(m))).map(Number).sort((a, b) => b - a);
  return s.alarm === false ? [] : [10, 0];
}
export async function saveSchedule(data, id) {
  const clean = {
    title: data.title.trim(), days: data.days, start: data.start, end: data.end || '',
    alarm: data.alarm !== false && alarmList(data).length > 0, alarmAt: alarmList(data), askArrival: !!data.askArrival, arrivePts: data.askArrival ? Math.max(0, Number(data.arrivePts) || 0) : 0, note: (data.note || '').trim(),
    // 하루만: until=startDate=그날 / 기간 반복: startDate~until, range=true / 매주 반복: until 없음
    until: data.once || (data.range ? data.rangeTo : '') || '', range: !data.once && !!data.range,
    ...(data.once ? { startDate: data.once } : data.range ? { startDate: data.rangeFrom } : {}),
    kind: data.kind || (data.type === 'leisure' ? 'leisure' : (data.kind === undefined && /학교/.test(data.title || '') ? 'school' : 'study')),
    ride: data.ride && (data.ride.drop || data.ride.pick) ? { drop: !!data.ride.drop, pick: !!data.ride.pick, who: data.ride.who || '', ...(() => { const ls = (Array.isArray(data.ride.leads) && data.ride.leads.length ? data.ride.leads : [Number(data.ride.lead) || 10]).map(Number).sort((a, b) => b - a); return { leads: ls, lead: ls[ls.length - 1] }; })() } : null,
    cat: data.cat || '', type: data.type === 'leisure' ? 'leisure' : 'study', camCheck: data.type !== 'leisure' && !!data.camCheck, points: data.type === 'leisure' ? 0 : Math.max(0, Number(data.points ?? 0) || 0),
    updatedAt: serverTimestamp()
  };
  // 하루만 하는 일정을 다시 저장하면 '이날 쉬기' 같은 그날 변경은 지워요 (저장한 그대로 다시 살아나게)
  const once = clean.until && !clean.range;
  if (id) { await updateDoc(ref('schedules', id), once ? { ...clean, over: deleteField() } : clean); return id; }
  // 이름·시작 시간·날짜(또는 요일)가 똑같은 일정이 이미 있으면 새로 만들지 않고 그걸 고쳐요 (두 번 저장돼 겹치는 걸 막아요)
  const same = state.schedules.find((s) => s.title === clean.title && s.start === clean.start && (s.until || '') === clean.until && !!s.range === clean.range
    && (once ? true : (s.days || []).some((d) => clean.days.includes(d))));
  if (same) { await updateDoc(ref('schedules', same.id), once ? { ...clean, over: deleteField() } : clean); return same.id; }
  const nid = newId('schedules');
  await setDoc(ref('schedules', nid), { startDate: ymd(), ...clean, createdAt: serverTimestamp() });
  return nid;
}
export const deleteSchedule = (id) => deleteDoc(ref('schedules', id));
export const setScheduleDays = (id, days) => updateDoc(ref('schedules', id), { days });

// ---- 단발성 할 일 (학원 숙제 등) ----
export async function addTask({ title, date, time, note, bookId, wrongIds, camCheck }) {
  await setDoc(ref('tasks', newId('tasks')), {
    title: title.trim(), date: date || ymd(), time: time || '', note: note || '', bookId: bookId || '', ...(wrongIds ? { wrongIds } : {}), ...(camCheck === false ? { camCheck: false } : {}),
    status: 'todo', createdBy: state.user.uid, createdAt: serverTimestamp()
  });
}
export const deleteTask = (id) => deleteDoc(ref('tasks', id));
export const updateTask = (id, data) => updateDoc(ref('tasks', id), data);

// ---- 완료 / 승인 ----
export async function markDone(item, date) {
  // 부모님이 "다시 해 줘"로 돌려보낸 것이면, 다시 완료할 때 그 표시를 지워요
  const rd = (kidDoc().redo || {});
  const rkeys = [item.key, ...(item.books || []).map((b) => b.key)].filter((k) => rd[k]);
  if (rkeys.length) updateDoc(ref('kids', state.kid), Object.fromEntries(rkeys.map((k) => [`redo.${k}`, deleteField()]))).catch(() => {});
  if (item.books && item.books.length) {
    // 교재가 붙은 스케줄: 교재마다 완료(포인트도 교재 것), 스케줄은 표시만
    for (const bi of item.books) if (bi.status === 'todo') await markDone({ ...bi, quiet: true, askCheck: item.askCheck }, date);
    await setDoc(ref('completions', item.key), { date, scheduleId: item.id, title: item.title, status: 'done', by: state.user.uid, doneAt: serverTimestamp(), ...(item.askCheck ? { askCheck: true } : {}) });
    if (item.askCheck) { notifyParent(`🙋 ${childName()}이(가) 확인해 달래요`, `${item.title} · ${item.books.map((bi) => bi.title).join(', ')} · 직접 봐 주세요`, 'done_book'); return; }
    notifyParent(`✅ ${childName()} 할 일 완료`, `${item.title} · ${item.books.map((bi) => bi.title).join(', ')}${item.points ? ` (+${item.points}점)` : ''} · 확인해 주세요`, 'done_book');
    return;
  }
  if (item.points > 0) {
    await setDoc(ref('ledger', 'pt_' + item.key), {
      kind: 'earn', amount: item.points, status: 'pending', reason: item.title, date, by: state.user.uid, createdAt: serverTimestamp(), createdAtMs: Date.now()
    });
  }
  if (item.kind === 'book') {
    await setDoc(ref('completions', item.key), {
      date, bookId: item.id, title: item.title, sessionIdx: item.sessionIdx, sessionTitle: item.sessionTitle || item.title.split(' · ').slice(1).join(' · '), sessionFull: item.full || '',
      start: item.start || '', end: item.end || '', page: item.page || 0, n: item.n ?? 1, ...(item.parts > 1 ? { part: item.part, parts: item.parts } : {}), status: 'done', by: state.user.uid, doneAt: serverTimestamp(), ...(date > ymd() ? { early: ymd() } : {}), ...(item.askCheck ? { askCheck: true } : {})
    });
    const b = state.books.find((x) => x.id === item.id);
    const upd = { sessDone: increment(item.n ?? 1) };
    if (b && item.page && item.page > (b.done || 0)) upd.done = Math.min(b.total, item.page);
    await updateDoc(ref('books', item.id), upd);
  } else if (item.kind === 'schedule') {
    await setDoc(ref('completions', item.key), {
      date, scheduleId: item.id, title: item.title, status: 'done', by: state.user.uid, doneAt: serverTimestamp(), ...(item.askCheck ? { askCheck: true } : {})
    });
  } else {
    await updateDoc(ref('tasks', item.id), { status: 'done', doneAt: serverTimestamp(), doneBy: state.user.uid });
  }
  if (!item.quiet && item.askCheck) notifyParent(`🙋 ${childName()}이(가) 확인해 달래요`, `${item.title} · 직접 봐 주세요`, item.kind === 'book' ? 'done_book' : 'done');
  else if (!item.quiet) notifyParent(`✅ ${childName()} 할 일 완료`, `${item.title}${item.points ? ` (+${item.points}점)` : ''} · 확인해 주세요`, item.kind === 'book' ? 'done_book' : 'done');
}
export async function undoDone(item) {
  if (item.books && item.books.length) {
    for (const bi of item.books) if (bi.status === 'done') await undoDone(bi);
    await deleteCheck(item.key); await deleteDoc(ref('completions', item.key)).catch(() => {});
    return;
  }
  await deleteCheck(item.key);
  if (item.points > 0) await deleteDoc(ref('ledger', 'pt_' + item.key)).catch(() => {});
  if (item.kind === 'book') { await deleteDoc(ref('completions', item.key)); await updateDoc(ref('books', item.id), { sessDone: increment(-(item.n ?? 1)) }); }
  else if (item.kind === 'schedule') await deleteDoc(ref('completions', item.key));
  else await updateDoc(ref('tasks', item.id), { status: 'todo', doneAt: null });
}
// 부모님이 확인하다가 "다시 해 줘"로 돌려보내기: 완료를 되돌리고(포인트 대기·사진도 지움) 아이에게 이유를 남겨요
export async function sendBack(item, date, type, note) {
  await undoDone(item);
  const info = { type, note: note || '', date: date || ymd(), title: item.title, at: Date.now() };
  const keys = item.books && item.books.length ? item.books.filter((b) => b.status !== 'todo').map((b) => b.key).concat(item.key) : [item.key];
  await updateDoc(ref('kids', state.kid), Object.fromEntries(keys.map((k) => [`redo.${k}`, info])));
  const devs = state.members.filter((m) => m.role === 'child' && (m.kidId === state.kid || (!m.kidId && state.kids.length === 1)));
  const msg = type === 'photo' ? '사진을 다시 찍어서 보내 줘' : '다시 풀어서 보내 줘';
  devs.forEach((m) => notifyUid(m.id, `🔁 ${item.title}`, msg + (note ? ` · ${note}` : ''), { kind: 'redo' }));
}
// 교재를 스케줄에 붙이기 / 떼기
export async function setBookLink(bookId, sid, on) {
  const b = state.books.find((x) => x.id === bookId); if (!b) return;
  const cur = linkIds(b);
  const next = on ? [...new Set([...cur, sid])] : cur.filter((x) => x !== sid);
  await updateDoc(ref('books', bookId), { 'plan.links': next, 'plan.link': deleteField() });
}
export async function approve(item, date) {
  if (item.books && item.books.length) {
    for (const bi of item.books) if (bi.status === 'done') await approve(bi, date);
    await setDoc(ref('completions', item.key), { date, title: item.title, status: 'approved', approvedBy: state.user.uid, approvedAt: serverTimestamp() }, { merge: true });
    return;
  }
  // 숙제 사진(선명한 3일·작은 7일) 두었다가 지워요 (cleanupOldChecks)
  if (item.points > 0) {
    await setDoc(ref('ledger', 'pt_' + item.key), {
      kind: 'earn', amount: item.points, status: 'confirmed', reason: item.title, date, confirmedAt: serverTimestamp(), createdAtMs: Date.now()
    }, { merge: true });
  }
  if (item.kind === 'schedule' || item.kind === 'book') {
    await setDoc(ref('completions', item.key), {
      date, title: item.title, status: 'approved', approvedBy: state.user.uid, approvedAt: serverTimestamp()
    }, { merge: true });
  } else {
    await updateDoc(ref('tasks', item.id), { status: 'approved', approvedBy: state.user.uid, approvedAt: serverTimestamp() });
    const t = state.tasks.find((x) => x.id === item.id);
    if (t && t.wrongIds) await setWrongs(t.wrongIds, { status: 'done', doneAt: ymd() });
  }
}

// 부모님이 잘못 누른 완료 확인 되돌리기 → 다시 '확인 대기'로 (포인트도 대기로)
export async function unapprove(item, date) {
  if (item.books && item.books.length) {
    for (const bi of item.books) if (bi.status === 'approved') await unapprove(bi, date);
    await setDoc(ref('completions', item.key), { status: 'done', approvedBy: deleteField(), approvedAt: deleteField() }, { merge: true });
    return;
  }
  if (item.points > 0) await setDoc(ref('ledger', 'pt_' + item.key), { status: 'pending', confirmedAt: deleteField() }, { merge: true }).catch(() => {});
  if (item.kind === 'schedule' || item.kind === 'book') await setDoc(ref('completions', item.key), { status: 'done', approvedBy: deleteField(), approvedAt: deleteField() }, { merge: true });
  else await updateDoc(ref('tasks', item.id), { status: 'done', approvedBy: deleteField(), approvedAt: deleteField() });
}
// ---- 교재 ----
// 다 끝낸 날 기록 (한 번만)
export async function markBookFinished(id, date) { await updateDoc(ref('books', id), { finishedAt: date }); }
export async function clearBookFinished(id) { await updateDoc(ref('books', id), { finishedAt: deleteField() }); }
export async function saveBook(data, id) {
  const total = Math.max(1, Number(data.total) || 1);
  const done = Math.min(total, Math.max(0, Number(data.done) || 0));
  const clean = { name: data.name.trim(), total, due: data.due, units: (data.units || []).filter((u) => u.name && ((u.lessons || []).length || (u.start >= 1 && u.start <= total))).map((u) => ({ name: u.name, start: u.start > 0 && u.start <= total ? u.start : 0, lessons: u.lessons || [], ...(u.flat ? { flat: u.flat } : {}), ...(u.un ? { un: u.un } : {}), ...(u.group != null ? { group: u.group, gl: u.gl || '단원' } : {}) })), updatedAt: serverTimestamp() };
  if (data.plan) clean.plan = data.plan;
  if (data.sessDone != null) clean.sessDone = data.sessDone;
  if (data.kind) { clean.kind = data.kind; clean.daily = data.daily || {}; }
  clean.teacher = data.teacher && data.teacher.on ? { on: true, day: Number(data.teacher.day) } : null;
  if (id) { await updateDoc(ref('books', id), { ...clean, done }); return id; }
  const nid = newId('books');
  await setDoc(ref('books', nid), {
    sessDone: 0, over: {}, ...clean, done, startDone: done, startDate: ymd(), createdAt: serverTimestamp(), createdAtMs: Date.now(), log: []
  });
  return nid;
}
// 목차·추가 활동을 고친 뒤, 이미 한 기록의 회차 번호를 새 번호로 옮겨요
export async function remapBookComps(bookId, map) {
  for (const [key, c] of Object.entries(state.comps)) {
    const m = key.match(/^\d{4}-\d{2}-\d{2}_bk_(.+?)(?:_(\d+))?$/);
    if (!m || m[1] !== bookId || c.sessionIdx == null) continue;
    const cn = c.n ?? 1;
    const js = []; for (let k = 0; k < Math.max(1, cn); k++) { const j = map[c.sessionIdx + k]; if (j != null) js.push(j); }
    const upd = js.length ? { sessionIdx: js[0], n: cn ? js.length : 0 } : { sessionIdx: null };
    if (upd.sessionIdx === c.sessionIdx && upd.n === cn) continue;
    await updateDoc(ref('completions', key), upd);
  }
}
export async function logBook(book, page) {
  const done = Math.min(book.total, Math.max(0, Number(page) || 0));
  const log = (book.log || []).slice(-60);
  log.push({ date: ymd(), done, by: state.user.uid });
  await updateDoc(ref('books', book.id), { done, log, updatedAt: serverTimestamp() });
}
export const deleteBook = (id) => deleteDoc(ref('books', id));
// 매일 하는 교재: 이날부터 번호를 n으로 (선생님이 새 교재를 주셨을 때)
export const setDailyStart = (id, date, n) => updateDoc(ref('books', id), { [`resets.${date}`]: Number(n) });
export const setTeacherSeen = (id, date) => updateDoc(ref('books', id), { teacherSeen: date });

// 진도 계산: 오늘까지 와 있어야 할 쪽수와 하루 권장 분량
export function bookPlan(b) {
  const today = ymd();
  const total = b.total || 1;
  const done = b.done || 0;
  const remaining = Math.max(0, total - done);
  const daysLeft = b.due ? Math.max(1, daysBetween(today, b.due) + 1) : 0;
  const perDay = daysLeft ? Math.ceil(remaining / daysLeft) : 0;
  let status = 'on';
  if (b.due && b.startDate) {
    const span = Math.max(1, daysBetween(b.startDate, b.due) + 1);
    const elapsed = Math.min(span, Math.max(0, daysBetween(b.startDate, today)));
    const expected = Math.round((b.startDone || 0) + (total - (b.startDone || 0)) * (elapsed / span));
    if (done >= total) status = 'finished';
    else if (done > expected + 2) status = 'ahead';
    else if (done < expected - 2) status = 'behind';
    else status = 'on';
    return { pct: Math.round((done / total) * 100), remaining, perDay, daysLeft, expected, status, overdue: today > b.due && done < total };
  }
  return { pct: Math.round((done / total) * 100), remaining, perDay, daysLeft, expected: done, status: done >= total ? 'finished' : 'on', overdue: false };
}

// ---- 포인트 ----
export function points() {
  let confirmed = 0, pending = 0, spent = 0, earnedTotal = 0;
  for (const l of state.ledger) {
    if (l.kind === 'earn') {
      if (l.status === 'confirmed') { confirmed += l.amount; earnedTotal += l.amount; } else pending += l.amount;
    } else if (l.kind === 'spend') spent += Math.abs(l.amount);
    else if (l.kind === 'bonus') { confirmed += l.amount; earnedTotal += l.amount; }
  }
  return { balance: confirmed - spent, pending, earnedTotal };
}
export async function bonusPoints(amount, reason) {
  await setDoc(ref('ledger', newId('ledger')), { kind: 'bonus', amount: Number(amount) || 0, reason, status: 'confirmed', by: state.user.uid, createdAt: serverTimestamp(), createdAtMs: Date.now(), date: ymd() });
}

// ---- 보상 메뉴판 (포인트로 바꾸는 보상) ----
export async function saveMenu(data, id) {
  const clean = { name: data.name.trim(), cost: Math.max(1, Number(data.cost) || 1), updatedAt: serverTimestamp() };
  if (id) await updateDoc(ref('menu', id), clean);
  else await setDoc(ref('menu', newId('menu')), { ...clean, createdAt: serverTimestamp(), createdAtMs: Date.now() });
}
export const deleteMenu = (id) => deleteDoc(ref('menu', id));
export async function redeem(menuItem) {
  await setDoc(ref('ledger', newId('ledger')), {
    kind: 'spend', amount: -menuItem.cost, reason: menuItem.name, status: 'requested', menuId: menuItem.id,
    by: state.user.uid, date: ymd(), createdAt: serverTimestamp(), createdAtMs: Date.now()
  });
  notifyParent(`🎁 ${childName()} 보상 교환 요청`, `${menuItem.cost}점으로 '${menuItem.name}' 받고 싶어요`, 'redeem');
}
export const markPaid = (ledgerId) => updateDoc(ref('ledger', ledgerId), { status: 'paid', paidAt: serverTimestamp(), paidAtMs: Date.now() });
export const cancelRedeem = (ledgerId) => deleteDoc(ref('ledger', ledgerId));

// ---- 위시리스트 ----
export async function addWish(title) {
  await setDoc(ref('wishes', newId('wishes')), { title: title.trim(), status: 'pending', by: state.user.uid, createdAt: serverTimestamp(), createdAtMs: Date.now() });
  notifyParent(`💝 ${childName()}의 위시리스트`, `갖고 싶은 것: ${title.trim()} · 보상 탭에서 승인해 주세요`, 'wish');
}
export async function decideWish(w, ok, cost) {
  if (ok) {
    await saveMenu({ name: w.title, cost });
    await updateDoc(ref('wishes', w.id), { status: 'approved', cost: Number(cost) || 0, decidedAt: serverTimestamp() });
  } else await updateDoc(ref('wishes', w.id), { status: 'held', decidedAt: serverTimestamp() });
}
export const deleteWish = (id) => deleteDoc(ref('wishes', id));

// ---- 조건 보상 (목표를 이루면 받는 보상) ----
export async function saveGoal(data, id) {
  const clean = {
    type: data.type, reward: data.reward.trim(), cond: (data.cond || '').trim(),
    target: Number(data.target) || 0, bookId: data.bookId || '', early: Number(data.early) || 0, updatedAt: serverTimestamp()
  };
  if (id) await updateDoc(ref('goals', id), clean);
  else await setDoc(ref('goals', newId('goals')), { ...clean, status: 'active', startEarned: points().earnedTotal, createdAt: serverTimestamp(), createdAtMs: Date.now() });
}
export const setGoalStatus = (id, status) => updateDoc(ref('goals', id), { status, [status + 'At']: serverTimestamp() });
export const deleteGoal = (id) => deleteDoc(ref('goals', id));

export function goalProgress(g) {
  if (g.status === 'achieved' || g.status === 'paid') return { pct: 100, label: g.status === 'paid' ? '받았어요' : '달성!', done: true };
  if (g.type === 'points') {
    const got = Math.max(0, points().earnedTotal - (g.startEarned || 0));
    const pct = Math.min(100, Math.round((got / Math.max(1, g.target)) * 100));
    return { pct, label: `${got} / ${g.target}점`, done: pct >= 100 };
  }
  if (g.type === 'book') {
    const b = state.books.find((x) => x.id === g.bookId);
    if (!b) return { pct: 0, label: '교재를 찾을 수 없어요', done: false };
    const pct = Math.min(100, Math.round(((b.done || 0) / b.total) * 100));
    let ok = pct >= 100;
    if (ok && g.early && b.due) ok = ymd() <= addDays(b.due, -g.early);
    return { pct, label: `${b.done || 0} / ${b.total}쪽${g.early ? ` · 종료일 ${g.early}일 전까지` : ''}`, done: ok };
  }
  return { pct: 0, label: '부모님이 확인하면 받아요', done: false };
}
export function goalCond(g) {
  if (g.type === 'points') return `포인트 ${g.target}점 모으기`;
  if (g.type === 'book') { const b = state.books.find((x) => x.id === g.bookId); return `${b ? b.name : '교재'} ${g.early ? `종료일보다 ${g.early}일 일찍 ` : ''}끝내기`; }
  return g.cond || '부모님과 정한 목표';
}

// ---- 숙제 확인 사진 (부모가 확인하면 지워져요) ----
export async function saveCheck(item, date, frames, range, hi, missing) {
  const pages = (hi || []).slice(0, 10);
  // 선명한 사진은 한 장씩 따로 저장해요 (한 문서에 너무 크게 넣지 않으려고)
  for (let n = 0; n < pages.length; n++) await setDoc(ref('checks', item.key, 'pages', 'p' + n), { img: pages[n] });
  await setDoc(ref('checks', item.key), {
    date, title: item.title, frames: frames.slice(0, 10), range: range || '', pages: pages.length, missing: missing || [],
    bookId: item.kind === 'book' ? item.id : '', by: state.user.uid, createdAt: serverTimestamp()
  });
}
// 숙제 사진 지우기 (선명한 사진 + 작은 사진)
export async function deleteCheck(key, pages) {
  const n = pages ?? (state.checks[key] ? state.checks[key].pages || 0 : 10);
  for (let i = 0; i < Math.max(n, 0); i++) await deleteDoc(ref('checks', key, 'pages', 'p' + i)).catch(() => {});
  await deleteDoc(ref('checks', key)).catch(() => {});
}
// 숙제 사진: 선명한 사진은 3일, 작은 사진은 7일이 지나면 지워요
export function cleanupOldChecks() {
  if (!state.profile || state.profile.role !== 'parent') return;
  const sharpCut = addDays(ymd(), -3); // 선명한 사진: 3일
  const allCut = addDays(ymd(), -7); // 작은 사진과 기록: 7일
  state.kids.forEach((k) => {
    const base = ['families', fid(), 'kids', k.id, 'checks'];
    const un = onSnapshot(query(collection(db, ...base), where('date', '<', sharpCut)), async (qs) => {
      un();
      for (const d of qs.docs) {
        const n = d.data().pages || 0;
        for (let i = 0; i < n; i++) await deleteDoc(doc(db, ...base, d.id, 'pages', 'p' + i)).catch(() => {});
        if (d.data().date < allCut) await deleteDoc(d.ref).catch(() => {});
        else if (n) await updateDoc(d.ref, { pages: 0 }).catch(() => {});
      }
    }, () => {});
  });
}
export async function loadCheckPages(key) {
  const c = state.checks[key]; if (!c) return [];
  if (!c.pages) return c.frames || [];
  const out = [];
  for (let n = 0; n < c.pages; n++) { const d = await getDoc(ref('checks', key, 'pages', 'p' + n)); if (d.exists()) out.push(d.data().img); }
  return out;
}
// ---- 숙제 AI 채점 ----
export async function saveGrade(key, data) {
  await setDoc(ref('grades', key), { ...data, updatedAt: serverTimestamp() }, { merge: true });
  if (data.items) await syncWrongs(key, data.items, { ...(state.grades[key] || {}), ...data });
}
// 오답 노트: 틀리거나 안 푼 문제를 모아 둬요 (맞음으로 바꾸면 빠져요)
async function syncWrongs(key, items, g) {
  const keep = new Set();
  for (const x of items) {
    if (x.mark !== 'wrong' && x.mark !== 'blank') continue;
    const id = `${key}_${x.page || 0}_${String(x.no).replace(/[^0-9A-Za-z가-힣-]/g, '')}`;
    keep.add(id);
    const cur = state.wrongs.find((w) => w.id === id);
    await setDoc(ref('wrongs', id), { gradeKey: key, date: g.date || ymd(), title: g.title || '', bookId: g.bookId || '', page: x.page || 0, no: String(x.no), child: x.child || '', answer: x.answer || '', explain: x.explain || '', status: cur ? cur.status : 'open', updatedAt: serverTimestamp() }, { merge: true });
  }
  for (const w of state.wrongs.filter((x) => x.gradeKey === key && !keep.has(x.id))) await deleteDoc(ref('wrongs', w.id)).catch(() => {});
}
export const setWrongs = async (ids, fields) => { for (const id of ids) await updateDoc(ref('wrongs', id), fields).catch(() => {}); };
// ---- 정답지 (교재별, 읽은 글자만 저장) ----
export async function saveKeyPages(bookId, pages, photos) {
  const cur = state.keys[bookId] || { answers: {} };
  const answers = { ...(cur.answers || {}) };
  pages.forEach((pg) => { if (!pg || !(pg.page > 0)) return; const m = { ...(answers[pg.page] || {}) }; (pg.answers || []).forEach((a) => { if (a && a.no) m[String(a.no).trim()] = String(a.answer || '').trim(); }); answers[pg.page] = m; });
  await setDoc(ref('keys', bookId), { answers, photos: (cur.photos || 0) + photos, updatedAt: serverTimestamp() });
}
export const clearKey = (bookId) => deleteDoc(ref('keys', bookId));

// ---- 학원 도착 / 하원 알리기 ----
export const arrivalKey = (date, sid, type) => `${date}_${sid}_${type}`;
export async function arrive(item, date, type) {
  await setDoc(ref('arrivals', arrivalKey(date, item.id, type)), {
    date, scheduleId: item.id, title: item.title, type, by: state.user.uid, at: serverTimestamp(), atHM: new Date().toTimeString().slice(0, 5)
  });
  if (type === 'arrive') {
    if (item.arrivePts > 0) await setDoc(ref('ledger', 'ar_' + arrivalKey(date, item.id, type)), { kind: 'bonus', amount: item.arrivePts, status: 'confirmed', reason: item.title + ' 도착 알림', date, createdAt: serverTimestamp(), createdAtMs: Date.now() });
    notifyParent(`📍 ${childName()} 도착`, `${item.title}에 도착했어요 (${new Date().toTimeString().slice(0, 5)})`, 'arrive');
  } else {
    notifyParent(`🏠 ${childName()} 출발`, `${item.title} 끝! 집으로 가요 (${new Date().toTimeString().slice(0, 5)})`, 'leave');
  }
}

// ---- 교재 단원별 계획 ----
export function parseUnits(text, total) {
  const out = [];
  (text || '').split(/\n+/).forEach((line) => {
    const t = line.trim(); if (!t) return;
    const m = t.match(/^(.*?)[\s.·:~-]*(\d{1,4})\s*(쪽|p|페이지)?\s*$/i);
    if (!m) return;
    const name = m[1].replace(/[\s.·:~-]+$/, '').trim();
    const start = Number(m[2]);
    if (name && start >= 1 && (!total || start <= total)) out.push({ name, start });
  });
  return out.sort((a, b) => a.start - b.start);
}
export const unitsToText = (units) => (units || []).map((u) => `${u.name} ${u.start}`).join('\n');

export function unitPlan(b) {
  const units = (b.units || []).filter((u) => u.name).slice().sort((x, y) => x.start - y.start);
  if (!units.length) return [];
  const total = b.total, done = b.done || 0;
  const skip = skipSet();
  const days = [];
  if (b.due) for (let d = ymd(); d <= b.due && days.length < 1000; d = addDays(d, 1)) if (!skip.has(d)) days.push(d);
  const remaining = Math.max(0, total - done);
  const perDay = days.length ? remaining / days.length : 0;
  let cum = 0;
  return units.map((u, i) => {
    const end = i < units.length - 1 ? Math.max(u.start, units[i + 1].start - 1) : total;
    const pages = end - u.start + 1;
    const doneIn = Math.min(pages, Math.max(0, done - u.start + 1));
    const left = pages - doneIn;
    const status = doneIn >= pages ? 'done' : doneIn > 0 ? 'doing' : 'todo';
    let from = null, to = null;
    if (b.plan && b.plan.on) {
      const ds = Object.entries(assignments(b)).filter(([, a]) => a.session.unit === i).map(([d]) => d).sort();
      if (ds.length) { from = ds[0]; to = ds[ds.length - 1]; }
    } else if (left > 0 && perDay > 0) {
      const i0 = Math.floor(cum / perDay); cum += left;
      const i1 = Math.max(i0, Math.ceil(cum / perDay) - 1);
      from = days[Math.min(i0, days.length - 1)]; to = days[Math.min(i1, days.length - 1)];
    }
    return { name: u.name, start: u.start, end, pages, doneIn, left, pct: Math.round((doneIn / pages) * 100), status, from, to };
  });
}

// ---- 가족 일정 (여행 등) ----
export async function saveEvent(ev) {
  const id = ev.id || newId('events');
  const days = [];
  for (let d = ev.start; d <= ev.end && days.length < 60; d = addDays(d, 1)) days.push(d);
  // 시간을 정하면 첫날은 그 시간부터, 마지막 날은 그 시간까지만 쉬어요 (그 밖의 시간 일정은 그대로)
  const st = ev.policy === 'all' ? ev.startTime || '' : '', et = ev.policy === 'all' ? ev.endTime || '' : '';
  const skipParts = {};
  if (st || et) {
    if (days.length === 1) skipParts[days[0]] = { from: st || '00:00', to: et || '24:00' };
    else { if (st) skipParts[days[0]] = { from: st, to: '24:00' }; if (et) skipParts[days[days.length - 1]] = { from: '00:00', to: et }; }
  }
  const skipDates = ev.policy === 'all' ? days.filter((d) => !skipParts[d]) : ev.policy === 'one' ? (ev.offDays && ev.offDays.length ? ev.offDays : [ev.offDay || ev.start]) : [];
  // 종료일 미루기: 쉬는 날 수만큼 교재 끝날 날짜를 뒤로
  const shifts = {};
  if (ev.how === 'delay' && skipDates.length) {
    for (const b of state.books) {
      if (!b.due || (b.done || 0) >= b.total) continue;
      const n = skipDates.filter((d) => d >= ymd() && d <= b.due).length;
      if (n) { shifts[b.id] = n; await updateDoc(ref('books', b.id), { due: addDays(b.due, n) }); }
    }
  }
  // 날짜 없이 회차대로 하는 교재: 이 일정 때문에 끝나는 날이 늦어진 만큼 목표일도 뒤로
  if (skipDates.length || Object.keys(skipParts).length) {
    const lastOf = (b) => { const m = computeAssign(b, 'pack'); const ds = Object.keys(m).sort(); return ds[ds.length - 1] || ''; };
    for (const b of state.books) {
      if (b.due || !(b.plan && b.plan.noDue && b.plan.goal)) continue;
      const before = lastOf(b);
      state.events.push({ id: '_tmp', skipDates, skipParts });
      const after = lastOf(b); state.events.pop();
      const n = before && after ? daysBetween(before, after) : 0;
      if (n > 0) { shifts[b.id] = n; await updateDoc(ref('books', b.id), { 'plan.goal': addDays(b.plan.goal, n) }); }
    }
  }
  await setDoc(ref('events', id), {
    title: ev.title.trim(), start: ev.start, end: ev.end, startTime: st, endTime: et, policy: ev.policy, how: ev.how || 'delay', offDay: ev.offDay || '', offDays: ev.offDays || [],
    skipDates, skipParts, shifts, createdAt: serverTimestamp(), createdAtMs: Date.now()
  });
  return { skipDates, shifts };
}
export async function deleteEvent(ev) {
  for (const [bid, n] of Object.entries(ev.shifts || {})) {
    const b = state.books.find((x) => x.id === bid);
    if (b && b.due) await updateDoc(ref('books', bid), { due: addDays(b.due, -n) });
    else if (b && b.plan && b.plan.goal) await updateDoc(ref('books', bid), { 'plan.goal': addDays(b.plan.goal, -n) });
  }
  await deleteDoc(ref('events', ev.id));
}

// ---- 교재 계획 바꾸기 (메인 스케줄에서 고쳐도 여기로 와요) ----
export async function setOverride(bookId, date, value) {
  await updateDoc(ref('books', bookId), { ['over.' + date]: value ? value : deleteField() });
}
// 다른 날에 하기: 그날 원래 공부가 있으면 칸을 하나 더 만들고(그날 2회차), 없으면 그날 공부하는 날로 (뒤 일정은 그대로)
export async function moveSession(bookId, from, to, time) {
  const b = state.books.find((x) => x.id === bookId);
  const upd = {};
  if (from >= ymd()) upd['over.' + from] = { skip: true };
  if (b && isStudyDay(b, to)) {
    const cur = ((b.over || {})[to] || {}).add || [];
    upd['over.' + to + '.add'] = [...cur, { start: (time && time.start) || '', end: (time && time.end) || '' }];
  } else upd['over.' + to] = { extra: true, ...(time || {}) };
  await updateDoc(ref('books', bookId), upd);
  return !!(b && isStudyDay(b, to));
}
export const saveFamilyFields = (fields) => updateDoc(doc(db, 'families', fid()), fields);
// 연결된 기기 이름 바꾸기 (예: 정연 아이폰, 아빠 폰 테스트)
export const renameMember = (uid, name) => updateDoc(doc(db, 'families', fid(), 'members', uid), { device: name });
export const setBookFields = (id, fields) => updateDoc(ref('books', id), fields);
export async function setWeekRule(bookId, wd, rule) {
  await updateDoc(ref('books', bookId), { ['plan.week.' + wd]: rule });
}

// 알림 서버가 교재 시간도 알 수 있게 앞으로 14일 일정을 적어둬요 (바뀔 때만)
let lastAlarmSig = '';
let alarmTimer = 0;
export function syncBookAlarms() {
  clearTimeout(alarmTimer);
  alarmTimer = setTimeout(async () => {
    try {
      if (!state.profile || !state.books.some((b) => b.plan && b.plan.on)) return;
      const days = upcomingTimed(14);
      const sig = JSON.stringify(days);
      if (sig === lastAlarmSig) return;
      lastAlarmSig = sig;
      await setDoc(ref('kmeta', 'bookAlarms'), { days: sig, updatedAt: serverTimestamp() });
    } catch (e) { console.warn('bookAlarms', e); }
  }, 2000);
}

export async function setOverlapOk(pair) {
  await setDoc(ref('kmeta', 'overlaps'), { ok: { [pair]: true } }, { merge: true });
}

// 일반 일정도 "이날만" 바꾸기
const schedById = (id) => state.schedules.find((x) => x.id === id) || { id, over: {} };
const ovVal = (o) => (Object.keys(o).length ? o : deleteField());
const keepAdd = (o, n) => { if (o.add && o.add.length) n.add = o.add; return n; };
// 원래(또는 옮겨 온 extra) 일정을 이날만 바꾸기 — 옮겨 온 다른 칸(add)은 그대로 둬요
export async function setSchedOverride(id, date, value) {
  const s = schedById(id); const o = normOv(s, date);
  if (!value && o.from && o.extra) await restoreFrom(s, o.from);
  await updateDoc(ref('schedules', id), { ['over.' + date]: ovVal(keepAdd(o, value ? { ...value } : {})) });
}
// 옮겨 온 칸(add) 하나 바꾸기 / 지우기
export async function setAddOverride(id, date, ai, value, restore) {
  const s = schedById(id); const o = normOv(s, date); const add = [...(o.add || [])];
  const a = add[ai]; if (!a) return;
  if (value) add[ai] = { ...a, ...value }; else add.splice(ai, 1);
  const n = { ...o, add }; if (!add.length) delete n.add;
  if (!value && restore && a.from) await restoreFrom(s, a.from);
  await updateDoc(ref('schedules', id), { ['over.' + date]: ovVal(n) });
}
async function restoreFrom(s, from) {
  if (from < ymd()) return;
  const o = normOv(s, from); if (!o.skip) return;
  delete o.skip;
  await updateDoc(ref('schedules', s.id), { ['over.' + from]: ovVal(o) });
}
// 다른 날로 옮기기: 옮길 날에 원래 같은 일정이 있으면 하나 더 생겨요 (원래 것은 그대로)
export async function moveSched(id, from, to, time, ai) {
  const s = schedById(id);
  let of = normOv(s, from);
  if (ai != null && ai !== '') { const add = [...(of.add || [])]; add.splice(Number(ai), 1); of = { ...of, add }; if (!add.length) delete of.add; }
  else of = keepAdd(of, { skip: true });
  let ot = normOv(s, to);
  const st = (time && time.start) || s.start || ''; const en = (time && time.start) ? (time.end || '') : (s.end || '');
  if (regularOn(s, to) && ot.skip && !ot.extra) { delete ot.skip; if (st !== s.start) { ot.start = st; ot.end = en; } }
  else if (regularOn(s, to) || (ot.extra && !ot.skip)) ot = { ...ot, add: [...(ot.add || []), { start: st, end: en, from }] };
  else { ot = { ...ot, extra: true, start: st, end: en, from }; delete ot.skip; }
  await updateDoc(ref('schedules', id), { ['over.' + from]: ovVal(of), ['over.' + to]: ovVal(ot) });
}

// 공부 타이머 기록 (같은 일을 여러 번 하면 시간이 더해져요)
// 순수 공부 시간(아이가 직접 시작·끝 누름): 날짜별 한 문서에 더해요
export async function saveFreeStudy(date, secs, startedAt) {
  const k = 'free_' + date; const cur = state.studylog[k];
  await setDoc(ref('studylog', k), { date, key: k, free: true, title: '순수 공부 시간', secs: (cur ? cur.secs : 0) + secs, n: (cur ? cur.n || 0 : 0) + 1, startedAt: startedAt || Date.now(), updatedAt: serverTimestamp() });
}
export async function saveStudyLog(item, secs, startedAt) {
  const k = item.key; const cur = state.studylog[k];
  await setDoc(ref('studylog', k), { date: ymd(), key: k, title: item.title, secs: (cur ? cur.secs : 0) + secs, startedAt: startedAt || Date.now(), updatedAt: serverTimestamp() });
}
