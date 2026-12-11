// 앱 상태와 데이터 저장/불러오기
import {
  db, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, onSnapshot, serverTimestamp, increment, deleteField
} from './firebase.js';
import { bookItems, upcomingTimed, assignments } from './bookplan.js';
import { isPremium } from './member.js';
import { ymd, addDays, toMin, daysBetween } from './util.js';

export const state = {
  user: null, profile: null, family: null, members: [], invite: null,
  schedules: [], books: [], tasks: [], comps: {}, ledger: [], menu: [], wishes: [], goals: [], checks: {}, grades: {}, keys: {}, arrivals: {}, events: [], unsub: [],
  ui: { tab: 'today', day: new Date().getDay(), form: null, bookForm: null, logBook: null, goalForm: null, menuForm: null }
};

let renderFn = () => {};
export const setRenderer = (f) => { renderFn = f; };
let raf = 0;
export const rerender = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => renderFn()); };

export const fid = () => state.profile.familyId;
const col = (name) => collection(db, 'families', fid(), name);
const ref = (name, id, ...rest) => doc(db, 'families', fid(), name, id, ...rest);
const newId = (name) => doc(col(name)).id;

// 부모님께 알림 보내기: 알림함에 넣어두면 알림 서버가 1분 안에 부모 폰으로 보내요
export async function notifyParent(title, body, kind = '') {
  if (!state.profile || state.profile.role !== 'child') return;
  try {
    await setDoc(ref('notify', newId('notify')), { to: 'parent', title, body, kind, createdAt: serverTimestamp(), createdAtMs: Date.now() });
  } catch (e) { console.warn('notify', e); }
}
export async function notifyChild(title, body) {
  try { await setDoc(ref('notify', newId('notify')), { to: 'child', title, body, createdAt: serverTimestamp(), createdAtMs: Date.now() }); } catch (e) { console.warn('notify', e); }
}
const childName = () => (state.family && state.family.childName) || '아이';

export function clearSubs() { state.unsub.forEach((u) => u && u()); state.unsub = []; }

// 가족 데이터(일정·교재·할 일·완료 기록) 실시간 구독
export function subscribeData() {
  const since = addDays(ymd(), -14);
  const err = (e) => console.error(e);
  state.unsub.push(onSnapshot(col('schedules'), (qs) => {
    state.schedules = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
    rerender();
  }, err));
  state.unsub.push(onSnapshot(ref('meta', 'plan'), (snap) => { state.plan = snap.exists() ? snap.data() : null; rerender(); }, () => {}));
  state.unsub.push(onSnapshot(ref('meta', 'overlaps'), (snap) => {
    state.overlapOk = (snap.exists() && snap.data().ok) || {};
    rerender();
  }, err));
  state.unsub.push(onSnapshot(col('books'), (qs) => {
    state.books = qs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
    rerender();
    syncBookAlarms();
  }, err));
  state.unsub.push(onSnapshot(query(col('tasks'), where('date', '>=', since)), (qs) => {
    state.tasks = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
    rerender();
  }, err));
  for (const name of ['ledger', 'menu', 'wishes', 'goals', 'events']) {
    state.unsub.push(onSnapshot(col(name), (qs) => {
      state[name] = qs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
      rerender();
    }, err));
  }
  state.unsub.push(onSnapshot(query(col('arrivals'), where('date', '>=', since)), (qs) => {
    const m = {};
    qs.docs.forEach((d) => { m[d.id] = { id: d.id, ...d.data() }; });
    state.arrivals = m;
    rerender();
  }, err));
  state.unsub.push(onSnapshot(query(col('checks'), where('date', '>=', since)), (qs) => {
    const m = {};
    qs.docs.forEach((d) => { m[d.id] = { id: d.id, ...d.data() }; });
    state.checks = m;
    rerender();
  }, err));
  state.unsub.push(onSnapshot(query(col('grades'), where('date', '>=', since)), (qs) => {
    const m = {}; qs.docs.forEach((d) => { m[d.id] = { id: d.id, ...d.data() }; }); state.grades = m; rerender();
  }, err));
  state.unsub.push(onSnapshot(col('keys'), (qs) => {
    const m = {}; qs.docs.forEach((d) => { m[d.id] = { id: d.id, ...d.data() }; }); state.keys = m; rerender();
  }, err));
  state.unsub.push(onSnapshot(query(col('completions'), where('date', '>=', since)), (qs) => {
    const m = {};
    qs.docs.forEach((d) => { m[d.id] = { id: d.id, ...d.data() }; });
    state.comps = m;
    rerender();
  }, err));
}

// ---- 오늘 할 일 목록 만들기 ----
export const skipSet = () => new Set(state.events.flatMap((e) => e.skipDates || []));
export const eventsOn = (date) => state.events.filter((e) => e.start <= date && date <= e.end);

export function itemsFor(date) {
  const wd = new Date(date + 'T00:00:00').getDay();
  const items = [];
  const skipDay = state.events.some((e) => (e.skipDates || []).includes(date));
  state.schedules.forEach((s) => {
    const o = (s.over || {})[date] || {};
    if (o.skip) return; // 이날만 쉬기
    if (!o.extra) {
      if (skipDay) return; // 가족 일정으로 쉬는 날
      if (!s.days || !s.days.includes(wd)) return;
      if (s.startDate && date < s.startDate) return;
    }
    const key = `${date}_${s.id}`;
    const c = state.comps[key];
    const leisure = s.type === 'leisure';
    const changed = !!(o.extra || o.start || o.any);
    items.push({ kind: 'schedule', id: s.id, key, title: s.title, start: o.any ? '' : (o.start || s.start), end: o.any ? '' : (o.start ? (o.end || '') : s.end), note: s.note || '', changed,
      leisure, points: leisure ? 0 : (s.points ?? 30), cam: !leisure && !!s.camCheck && isPremium(), skind: s.kind || (leisure ? 'leisure' : /학교/.test(s.title || '') ? 'school' : 'study'), arrive: !leisure && !!s.askArrival, status: c ? c.status : 'todo', doneAt: c && c.doneAt });
  });
  state.tasks.forEach((t) => {
    if (t.date !== date) return;
    items.push({ kind: 'task', id: t.id, key: t.id, title: t.title, start: t.time || '', end: '', note: t.note || '',
      leisure: false, points: t.points ?? 20, cam: t.camCheck !== false && isPremium(), status: t.status || 'todo', bookId: t.bookId, doneAt: t.doneAt });
  });
  bookItems(date).forEach((x) => items.push(x));
  return items.sort((a, b) => toMin(a.start) - toMin(b.start));
}

// ---- 일정 ----
export async function saveSchedule(data, id) {
  const clean = {
    title: data.title.trim(), days: data.days, start: data.start, end: data.end || '',
    alarm: data.alarm !== false, askArrival: !!data.askArrival, note: (data.note || '').trim(),
    kind: data.kind || (data.type === 'leisure' ? 'leisure' : (data.kind === undefined && /학교/.test(data.title || '') ? 'school' : 'study')),
    type: data.type === 'leisure' ? 'leisure' : 'study', camCheck: data.type !== 'leisure' && !!data.camCheck, points: data.type === 'leisure' ? 0 : Math.max(0, Number(data.points ?? 30) || 0),
    updatedAt: serverTimestamp()
  };
  if (id) { await updateDoc(ref('schedules', id), clean); return id; }
  const nid = newId('schedules');
  await setDoc(ref('schedules', nid), { ...clean, startDate: ymd(), createdAt: serverTimestamp() });
  return nid;
}
export const deleteSchedule = (id) => deleteDoc(ref('schedules', id));

// ---- 단발성 할 일 (학원 숙제 등) ----
export async function addTask({ title, date, time, note, bookId }) {
  await setDoc(ref('tasks', newId('tasks')), {
    title: title.trim(), date: date || ymd(), time: time || '', note: note || '', bookId: bookId || '',
    status: 'todo', createdBy: state.user.uid, createdAt: serverTimestamp()
  });
}
export const deleteTask = (id) => deleteDoc(ref('tasks', id));

// ---- 완료 / 승인 ----
export async function markDone(item, date) {
  if (item.points > 0) {
    await setDoc(ref('ledger', 'pt_' + item.key), {
      kind: 'earn', amount: item.points, status: 'pending', reason: item.title, date, by: state.user.uid, createdAt: serverTimestamp(), createdAtMs: Date.now()
    });
  }
  if (item.kind === 'book') {
    await setDoc(ref('completions', item.key), {
      date, bookId: item.id, title: item.title, sessionIdx: item.sessionIdx, sessionTitle: item.sessionTitle || item.title.split(' · ').slice(1).join(' · '), sessionFull: item.full || '',
      start: item.start || '', end: item.end || '', page: item.page || 0, n: item.n || 1, status: 'done', by: state.user.uid, doneAt: serverTimestamp()
    });
    const b = state.books.find((x) => x.id === item.id);
    const upd = { sessDone: increment(item.n || 1) };
    if (b && item.page && item.page > (b.done || 0)) upd.done = Math.min(b.total, item.page);
    await updateDoc(ref('books', item.id), upd);
  } else if (item.kind === 'schedule') {
    await setDoc(ref('completions', item.key), {
      date, scheduleId: item.id, title: item.title, status: 'done', by: state.user.uid, doneAt: serverTimestamp()
    });
  } else {
    await updateDoc(ref('tasks', item.id), { status: 'done', doneAt: serverTimestamp(), doneBy: state.user.uid });
  }
  notifyParent(`✅ ${childName()} 할 일 완료`, `${item.title}${item.points ? ` (+${item.points}점)` : ''} · 확인해 주세요`, 'done');
}
export async function undoDone(item) {
  await deleteCheck(item.key);
  if (item.points > 0) await deleteDoc(ref('ledger', 'pt_' + item.key)).catch(() => {});
  if (item.kind === 'book') { await deleteDoc(ref('completions', item.key)); await updateDoc(ref('books', item.id), { sessDone: increment(-(item.n || 1)) }); }
  else if (item.kind === 'schedule') await deleteDoc(ref('completions', item.key));
  else await updateDoc(ref('tasks', item.id), { status: 'todo', doneAt: null });
}
export async function approve(item, date) {
  // 숙제 사진(선명한·작은)은 7일 동안 두었다가 지워요 (cleanupOldChecks)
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
  }
}

// ---- 교재 ----
export async function saveBook(data, id) {
  const total = Math.max(1, Number(data.total) || 1);
  const done = Math.min(total, Math.max(0, Number(data.done) || 0));
  const clean = { name: data.name.trim(), total, due: data.due, units: (data.units || []).filter((u) => u.name && u.start >= 1 && u.start <= total).map((u) => ({ name: u.name, start: u.start, lessons: u.lessons || [] })), updatedAt: serverTimestamp() };
  if (data.plan) clean.plan = data.plan;
  if (data.sessDone != null) clean.sessDone = data.sessDone;
  if (id) { await updateDoc(ref('books', id), { ...clean, done }); return id; }
  const nid = newId('books');
  await setDoc(ref('books', nid), {
    sessDone: 0, over: {}, ...clean, done, startDone: done, startDate: ymd(), createdAt: serverTimestamp(), createdAtMs: Date.now(), log: []
  });
  return nid;
}
export async function logBook(book, page) {
  const done = Math.min(book.total, Math.max(0, Number(page) || 0));
  const log = (book.log || []).slice(-60);
  log.push({ date: ymd(), done, by: state.user.uid });
  await updateDoc(ref('books', book.id), { done, log, updatedAt: serverTimestamp() });
}
export const deleteBook = (id) => deleteDoc(ref('books', id));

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
export const markPaid = (ledgerId) => updateDoc(ref('ledger', ledgerId), { status: 'paid', paidAt: serverTimestamp() });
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
export async function saveCheck(item, date, frames, range, hi) {
  const pages = (hi || []).slice(0, 10);
  // 선명한 사진은 한 장씩 따로 저장해요 (한 문서에 너무 크게 넣지 않으려고)
  for (let n = 0; n < pages.length; n++) await setDoc(ref('checks', item.key, 'pages', 'p' + n), { img: pages[n] });
  await setDoc(ref('checks', item.key), {
    date, title: item.title, frames: frames.slice(0, 10), range: range || '', pages: pages.length,
    bookId: item.kind === 'book' ? item.id : '', by: state.user.uid, createdAt: serverTimestamp()
  });
}
// 숙제 사진 지우기 (선명한 사진 + 작은 사진)
export async function deleteCheck(key, pages) {
  const n = pages ?? (state.checks[key] ? state.checks[key].pages || 0 : 10);
  for (let i = 0; i < Math.max(n, 0); i++) await deleteDoc(ref('checks', key, 'pages', 'p' + i)).catch(() => {});
  await deleteDoc(ref('checks', key)).catch(() => {});
}
// 숙제 사진(선명한 사진·작은 사진)은 7일이 지나면 지워요
export function cleanupOldChecks() {
  if (!state.profile || state.profile.role !== 'parent') return;
  const cutoff = addDays(ymd(), -7);
  const un = onSnapshot(query(col('checks'), where('date', '<', cutoff)), (qs) => {
    un();
    qs.docs.forEach((d) => deleteCheck(d.id, d.data().pages || 0));
  }, () => {});
}
export async function loadCheckPages(key) {
  const c = state.checks[key]; if (!c) return [];
  if (!c.pages) return c.frames || [];
  const out = [];
  for (let n = 0; n < c.pages; n++) { const d = await getDoc(ref('checks', key, 'pages', 'p' + n)); if (d.exists()) out.push(d.data().img); }
  return out;
}
// ---- 숙제 AI 채점 ----
export const saveGrade = (key, data) => setDoc(ref('grades', key), { ...data, updatedAt: serverTimestamp() }, { merge: true });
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
    await setDoc(ref('ledger', 'ar_' + arrivalKey(date, item.id, type)), { kind: 'bonus', amount: 10, status: 'confirmed', reason: item.title + ' 도착 알림', date, createdAt: serverTimestamp(), createdAtMs: Date.now() });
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
  const skipDates = ev.policy === 'all' ? days : ev.policy === 'one' ? [ev.offDay || ev.start] : [];
  // 종료일 미루기: 쉬는 날 수만큼 교재 끝날 날짜를 뒤로
  const shifts = {};
  if (ev.how === 'delay' && skipDates.length) {
    for (const b of state.books) {
      if (!b.due || (b.done || 0) >= b.total) continue;
      const n = skipDates.filter((d) => d >= ymd() && d <= b.due).length;
      if (n) { shifts[b.id] = n; await updateDoc(ref('books', b.id), { due: addDays(b.due, n) }); }
    }
  }
  await setDoc(ref('events', id), {
    title: ev.title.trim(), start: ev.start, end: ev.end, policy: ev.policy, how: ev.how || 'delay', offDay: ev.offDay || '',
    skipDates, shifts, createdAt: serverTimestamp(), createdAtMs: Date.now()
  });
  return { skipDates, shifts };
}
export async function deleteEvent(ev) {
  for (const [bid, n] of Object.entries(ev.shifts || {})) {
    const b = state.books.find((x) => x.id === bid);
    if (b && b.due) await updateDoc(ref('books', bid), { due: addDays(b.due, -n) });
  }
  await deleteDoc(ref('events', ev.id));
}

// ---- 교재 계획 바꾸기 (메인 스케줄에서 고쳐도 여기로 와요) ----
export async function setOverride(bookId, date, value) {
  await updateDoc(ref('books', bookId), { ['over.' + date]: value ? value : deleteField() });
}
export async function moveSession(bookId, from, to, time) {
  await updateDoc(ref('books', bookId), { ['over.' + from]: { skip: true }, ['over.' + to]: { extra: true, ...(time || {}) } });
}
export const saveFamilyFields = (fields) => updateDoc(doc(db, 'families', fid()), fields);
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
      await setDoc(ref('meta', 'bookAlarms'), { days: sig, updatedAt: serverTimestamp() });
    } catch (e) { console.warn('bookAlarms', e); }
  }, 2000);
}

export async function setOverlapOk(pair) {
  await setDoc(ref('meta', 'overlaps'), { ok: { [pair]: true } }, { merge: true });
}

// 일반 일정도 "이날만" 바꾸기
export async function setSchedOverride(id, date, value) {
  await updateDoc(ref('schedules', id), { ['over.' + date]: value ? value : deleteField() });
}
export async function moveSched(id, from, to, time) {
  await updateDoc(ref('schedules', id), { ['over.' + from]: { skip: true }, ['over.' + to]: { extra: true, ...(time || {}) } });
}
