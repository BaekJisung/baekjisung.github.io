// 부모 화면
import { bookFinished } from './bookplan.js';
export { bookFinished };
import { kidPushOff, setScheduleDays , sendBack , unapprove, undoDone, markBookFinished, clearBookFinished } from './store.js';
import { renameMember, ALARM_OPTS, alarmList, setBookLink, reviewable, reviewOf, reviewDefault, setReview, setDailyStart, setTeacherSeen } from './store.js';
import { state, rerender, saveFamilyFields, saveKidFields, kidDoc, childName, selectKid, readKidCol, setKidDoc, itemsFor, saveSchedule, deleteSchedule, addTask, deleteTask, approve, saveBook, logBook, deleteBook, remapBookComps, bookPlan, parseUnits, unitsToText } from './store.js';
import { weekView, calendarView, planHandlers, unitList, unitHandlers, eventSheet } from './plan.js';
import { whenSection, planFormSection, unitsSection, extrasSection, tocNumSection, startField, linkField, weekField, pointsField, isLinked, readPlanForm, planFormHandlers, unitsFromForm, planSummaryHtml, bookSheet, bookSheetHandlers, weeklyBookRows } from './booksheet.js';
import { bookTable, bookDailyInline, colorOf, strongOf } from './timetable.js';
import { gradeRow, gradeView, gradeHandlers, keySheet } from './grade.js';
import { ttImportView, ttImportHandlers } from './ttimport.js';
import { catchupSheet, catchupHandlers } from './catchup.js';
import { loadCard, studyMins, freeParentLine } from './timer.js';
import { wrongCard, wrongView, reviewSheet, reportView, reviewHandlers } from './review.js';
import { onboardCard, onboardHandlers } from './onboard.js';
import { historyView, historyHandlers } from './history.js';
import { peventSheet, peventHandlers, cutDate } from './pevents.js';
import { myScheduleCard, myAllSheet, myHandlers, rideSheet, roleAskCard, myTitle } from './family.js';
import { ringKid } from './util.js';
import { isPremium, premiumBadge, upsellSheet, planCard, memberHandlers } from './member.js';
import { schedSheet, schedSheetHandlers } from './schedsheet.js';
import { parentBadges, dot } from './badges.js';
import { overlapCard, overlapHandlers, warnOverlap } from './overlap.js';
import { perText, isTextPer, isDaily, dailyRange, isStudyDay, aheadBy, linkIds, autoPps, DEFAULT_WEEK, sessionsOf, computeAssign, ptsBase as dayBase, remapSessions, missingStart, uniqExtras, fitCheck, hasPlan, targetCheck, planSummary, nextAhead, nextAheadDaily, earlyItems, pageMode, pagesDone, pagesPerDay, amt } from './bookplan.js';
import { rewardsTab, rewardHandlers } from './rewards.js';
import { viewPhotos } from './camera.js';
import { pushStatus, enablePush } from './push.js';
import { esc, toast, DAYS, ymd, addDays, fmtMD, parseYmd, daysBetween, icon, isStandalone } from './util.js';
import { listen, voiceSupported, parseSchedule } from './voice.js';
import { wizardView, wizardHandlers, timeGrid, allCats } from './schedwizard.js';

const STATUS = {
  todo: { t: '아직', cls: 'gray' },
  done: { t: '확인 대기', cls: 'orange' },
  approved: { t: '확인 완료', cls: '' }
};

export function parentView(ctx) {
  const ui = state.ui;
  let body = '';
  if (ui.form) body = wizardView();
  else if (ui.bookForm) body = bookForm(ctx);
  else if (ui.tab === 'today') body = todayTab(ctx);
  else if (ui.tab === 'sched') body = schedTab(ctx);
  else if (ui.tab === 'prog') body = progTab(ctx);
  else if (ui.tab === 'reward') body = rewardsTab();
  else body = moreTab(ctx);

  const tabs = [['today', '오늘'], ['sched', '스케줄'], ['prog', '진도'], ['reward', '보상'], ['more', '설정']];
  const showTabs = !ui.form && !ui.bookForm;
  const now = new Date();
  const html = `
    ${showTabs ? `<div class="top kid-top" style="--k:${esc(kidDoc().color || '#2563EB')}"><div><p class="lbl">부모용 · ${now.getMonth() + 1}월 ${now.getDate()}일 ${DAYS[now.getDay()]}요일</p>
      <button class="kid-chip" data-act="goHome" aria-label="아이 고르는 첫 화면으로">${esc(kidDoc().emoji || '🙂')} <b>${esc(childName())}</b>의 스케줄 <span class="kid-chip-arrow">⌄</span>${otherKidAlert() ? '<span class="rdot"></span>' : ''}</button></div>
      <button class="my-all-btn" data-act="myAllOpen">📅 ${esc(myTitle())} 전체 일정</button></div>` : ''}
    <div class="content ${showTabs ? 'with-tabs' : ''}">${state.alarm && showTabs ? `<div class="alarm-card parent" role="alert"><div class="grow"><p class="alarm-sub">${esc(state.alarm.sub)}</p><p class="alarm-title" style="font-size:16px">${esc(state.alarm.title)}</p></div><button class="btn small" style="background:#fff;color:#1B2333" data-act="alarmOk">확인</button></div>` : ''}${body}</div>
    ${bookSheet()}
    ${delSchedSheet()}
    ${schedSheet()}
    ${gradeView()}
    ${keySheet()}
    ${upsellSheet()}
    ${ttImportView()}
    ${catchupSheet()}
    ${wrongView()}
    ${reviewSheet()}
    ${reportView()}
    ${historyView()}
    ${peventSheet()}
    ${rideSheet()}
    ${myAllSheet()}
    ${showTabs ? (() => { const bd = parentBadges(); return `<nav class="tabbar">${tabs.map(([k, l]) => `<button class="tab ${ui.tab === k ? 'on' : ''}" data-act="tab" data-arg="${k}" aria-pressed="${ui.tab === k}">${l}${dot(bd[k] > 0, l + ' 탭에 확인할 것이 ' + bd[k] + '개 있어요')}</button>`).join('')}</nav>`; })() : ''}`;

  const handlers = {
    tab: (el) => { ui.tab = el.dataset.arg; rerender(); window.scrollTo(0, 0); },
    day: (el) => { ui.day = Number(el.dataset.arg); rerender(); },
    undoOpen: (el) => { ui.undoKey = el.dataset.arg; rerender(); },
    undoClose: () => { ui.undoKey = null; rerender(); },
    undoDo: async (el) => {
      const item = findCheckItem(ui.undoKey); if (!item) { ui.undoKey = null; rerender(); return; }
      el.disabled = true;
      try {
        if (el.dataset.arg === 'wait') { await unapprove(item, item.date || ymd()); toast('확인 대기로 되돌렸어요'); }
        else { await undoDone(item); toast('완료를 취소했어요'); }
        ui.undoKey = null; rerender();
      } catch (e) { console.error(e); el.disabled = false; toast('되돌리지 못했어요'); }
    },
    redoOpen: (el) => { ui.redo = { key: el.dataset.arg, type: 'photo' }; rerender(); },
    redoClose: () => { ui.redo = null; rerender(); },
    redoType: (el) => { const n = document.getElementById('redo-note'); ui.redo = { ...ui.redo, type: el.dataset.arg, note: n ? n.value : '' }; rerender(); },
    redoSend: async (el) => {
      const item = findCheckItem(ui.redo.key); if (!item) { ui.redo = null; rerender(); return; }
      const n = document.getElementById('redo-note'); el.disabled = true;
      try { await sendBack(item, item.date || ymd(), ui.redo.type, (n ? n.value : '').trim()); ui.redo = null; toast(`${childName()}에게 다시 해 달라고 보냈어요`); rerender(); }
      catch (e) { console.error(e); el.disabled = false; toast('보내지 못했어요'); }
    },
    approve: async (el) => {
      const item = itemsFor(ymd()).flatMap((i) => [i, ...(i.books || [])]).find((i) => i.key === el.dataset.arg) || earlyItems().find((i) => i.key === el.dataset.arg);
      if (!item) return;
      el.disabled = true;
      try { await approve(item, item.date || ymd()); toast('확인했어요'); } catch (e) { console.error(e); toast('저장하지 못했어요'); el.disabled = false; }
    },
    delTask: async (el) => { if (confirm('이 할 일을 지울까요?')) { try { await deleteTask(el.dataset.arg); } catch (e) { toast('지우지 못했어요'); } } },
    quickTask: () => quickTask(),
    photo: (el) => { const c = state.checks[el.dataset.arg]; if (c) viewPhotos(c.frames, Number(el.dataset.n) || 0, c.title); },
    quickMic: (el) => micInto('#qtask', el, (t) => {
      const q = parseQuick(t); const g = (id) => document.getElementById(id);
      if (q.title && g('qtask')) g('qtask').value = q.title;
      if (q.date && g('qdate')) g('qdate').value = q.date;
      if (q.start && g('qstart')) g('qstart').value = q.start;
      if (q.end && g('qend')) g('qend').value = q.end;
      if (q.start || q.date) toast('내용을 확인하고 추가를 눌러 주세요');
    }),
    newSched: () => { ui.form = { title: '', days: [ui.day], start: '', end: '', alarm: true, askArrival: false, note: '', type: 'study', points: 0, camCheck: false }; rerender(); },
    delSched: (el) => { const [id, d] = el.dataset.arg.split('|'); ui.delSched = { id, day: d === '' ? '' : Number(d) }; rerender(); },
    delClose: () => { ui.delSched = null; rerender(); },
    delDo: async (el) => {
      const f = ui.delSched; const s = state.schedules.find((x) => x.id === f.id); if (!s) { ui.delSched = null; rerender(); return; }
      el.disabled = true;
      try {
        if (el.dataset.arg === 'day') { await setScheduleDays(s.id, s.days.filter((x) => x !== f.day)); toast(`${DAYS[f.day]}요일에서 뺐어요`); }
        else {
          for (const b of state.books.filter((x) => linkIds(x).includes(s.id))) await setBookLink(b.id, s.id, false);
          await deleteSchedule(s.id); toast('지웠어요');
        }
        ui.delSched = null; rerender();
      } catch (e) { console.error(e); el.disabled = false; toast('지우지 못했어요'); }
    },
    editSched: (el) => { const s = state.schedules.find((x) => x.id === el.dataset.arg); if (s) { ui.form = { type: 'study', points: 0, ...s, days: [...s.days], once: s.range ? '' : (s.until || ''), range: !!s.range, rangeFrom: s.range ? (s.startDate || ymd()) : '', rangeTo: s.range ? s.until : '', linkBooks: state.books.filter((b) => linkIds(b).includes(s.id)).map((b) => b.id) }; rerender(); } },
    ...formHandlers(),
    ...wizardHandlers(),
    newBook: () => { ui.bookForm = { name: '', total: '', done: 0, due: addDays(ymd(), 60) }; rerender(); },
    devNameEdit: (el) => { state.ui.renameDev = el.dataset.arg; rerender(); setTimeout(() => { const i = document.getElementById('dev-name'); if (i) { i.focus(); i.select(); } }, 50); },
    devNameSave: async (el) => { const v = (document.getElementById('dev-name') || {}).value || ''; if (!v.trim()) { toast('이름을 적어 주세요'); return; } try { await renameMember(el.dataset.arg, v.trim()); state.ui.renameDev = null; toast('이름을 바꿨어요'); rerender(); } catch (e) { console.error(e); toast('바꾸지 못했어요'); } },
    reviewToggle: () => { state.ui.reviewOpen = !state.ui.reviewOpen; rerender(); },
    revSet: async (el) => { const [k, v] = el.dataset.arg.split('|'); try { await setReview(ymd(), [k], v); } catch (e) { console.error(e); toast('저장하지 못했어요'); } },
    revAll: async (el) => { const keys = reviewable(itemsFor(ymd())).map((i) => i.key); try { await setReview(ymd(), keys, el.dataset.arg); toast(el.dataset.arg === 'carry' ? '내일 밀린 숙제로 남겨요' : '오늘 것은 넘어가요'); } catch (e) { console.error(e); toast('저장하지 못했어요'); } },
    arriveSeen: async (el) => { const d = ymd(); const cur = (kidDoc().arriveSeen || {})[d] || []; try { await saveKidFields(state.kid, { arriveSeen: { [d]: [...new Set([...cur, el.dataset.arg])] } }); } catch (e) { console.error(e); toast('저장하지 못했어요'); } },
    revFold: (el) => { const d = ymd(); const on = el.dataset.arg === '1'; try { if (on) localStorage.setItem(revKey(d), '1'); else localStorage.removeItem(revKey(d)); } catch (e) { ui._rvFold = { ...(ui._rvFold || {}), [d]: on }; } rerender(); },
    revDefault: async () => { try { await saveKidFields(state.kid, { reviewDefault: reviewDefault() === 'carry' ? 'skip' : 'carry' }); } catch (e) { toast('저장하지 못했어요'); } },
    teacherOk: async (el) => { try { await setTeacherSeen(el.dataset.arg, ymd()); toast('확인했어요'); } catch (e) { toast('저장하지 못했어요'); } },
    teacherSet: async (el) => {
      const [id, d] = el.dataset.arg.split('|'); const v = Number((document.getElementById('tc-' + id) || {}).value);
      if (!(v > 0)) { toast('번호를 숫자로 넣어 주세요'); return; }
      try { await setDailyStart(id, d, v); await setTeacherSeen(id, ymd()); toast(`${fmtMD(d)}부터 ${v}번으로 이어 갈게요`); } catch (e) { console.error(e); toast('저장하지 못했어요'); }
    },
    editBook: (el) => { const b = state.books.find((x) => x.id === el.dataset.arg); if (b) { ui.bookForm = JSON.parse(JSON.stringify({ ...b, createdAt: null, updatedAt: null })); if (b.plan && !b.plan.week) ui.bookForm.plan.week = DEFAULT_WEEK(); rerender(); } },
    ...bookHandlers(),
    logOpen: (el) => { ui.logBook = ui.logBook === el.dataset.arg ? null : el.dataset.arg; rerender(); },
    logSave: async (el) => {
      const b = state.books.find((x) => x.id === el.dataset.arg);
      const v = document.getElementById('log-' + el.dataset.arg).value;
      if (!b || v === '') return;
      try { await logBook(b, v); ui.logBook = null; toast('진도를 기록했어요'); rerender(); } catch (e) { console.error(e); toast('저장하지 못했어요'); }
    },
    ...rewardHandlers(),
    ...planHandlers(),
    ...unitHandlers(),
    ...bookSheetHandlers(),
    ...overlapHandlers(),
    ...schedSheetHandlers(),
    ...gradeHandlers(),
    ...memberHandlers(),
    goHome: () => { state.ui.wentHome = true; state.ui.form = null; state.ui.bookForm = null; selectKid(null); window.scrollTo(0, 0); },
    goHomeSettings: () => { state.ui.wentHome = true; state.ui.famSettings = true; selectKid(null); },
    ...ttImportHandlers(),
    ...catchupHandlers(),
    ...reviewHandlers(),
    ...onboardHandlers(),
    ...historyHandlers(),
    ...peventHandlers(),
    ...myHandlers(),
    ringKid: () => ringKid(),
    loadOk: async (el) => { try { await saveKidFields(state.kid, { loadOk: Number(el.dataset.arg) }); toast('이 정도 집공부는 괜찮다고 기억할게요'); } catch (e) { toast('저장하지 못했어요'); } },
    loadAck: async (el) => { try { await saveKidFields(state.kid, { loadAck: el.dataset.arg }); } catch (e) { toast('저장하지 못했어요'); } },
    ...planFormHandlers(readBookForm),
    schedView: (el) => { ui.schedView = el.dataset.arg; rerender(); },
    alarmOk: () => { state.alarm = null; rerender(); },
    pushOn: async (el) => {
      el.disabled = true; el.textContent = '켜는 중…';
      try { await enablePush(); toast('알림을 켰어요'); rerender(); }
      catch (e) { console.error(e); el.disabled = false; el.textContent = '알림 켜기'; toast(e.message === 'denied' ? '브라우저나 폰 설정에서 알림을 허용해 주세요' : '알림을 켜지 못했어요'); }
    },
    ...ctx.moreHandlers
  };
  return { html, handlers };
}

// ---------- 오늘 ----------
function arrivalLog() {
  const today = ymd();
  const list = Object.values(state.arrivals).filter((a) => a.date === today).sort((a, b) => (a.atHM || '').localeCompare(b.atHM || ''));
  const expect = itemsFor(today).filter((i) => i.arrive);
  if (!list.length && !expect.length) return '';
  const nowM = new Date().getHours() * 60 + new Date().getMinutes();
  const seen = (kidDoc().arriveSeen || {})[today] || []; // 부모가 확인하고 지운 것
  const missing = expect.filter((i) => { const st = Number(i.start.split(':')[0]) * 60 + Number(i.start.split(':')[1]); return nowM > st + 15 && !state.arrivals[`${today}_${i.id}_arrive`] && !seen.includes(i.id); });
  if (!list.length && !missing.length && expect.every((i) => seen.includes(i.id))) return '';
  return `<div class="card"><h2>오늘 도착 기록</h2>
    ${list.map((a) => `<div class="list-item"><div class="time">${esc(a.atHM || '')}</div><span class="dot ${a.type === 'arrive' ? 'green' : 'blue'}"></span><p class="grow" style="margin:0">${esc(a.title)} ${a.type === 'arrive' ? '도착' : '끝, 출발'}</p><span class="lbl">직접 알림</span></div>`).join('')}
    ${missing.map((i) => `<div class="list-item"><div class="time">${esc(i.start)}</div><span class="dot orange"></span><p class="grow" style="margin:0">${esc(i.title)} · 아직 도착 알림이 없어요</p><button class="btn soft small" data-act="arriveSeen" data-arg="${esc(i.id)}">확인</button></div>`).join('')}
    ${!list.length && !missing.length ? '<p class="lbl">도착을 물어보는 일정이 시작되면 여기에 기록돼요.</p>' : ''}
  </div>`;
}

// 오늘 할 일 목록은 글자만 (책·야구공 같은 이모티콘 빼기)
const noEmo = (t) => String(t || '').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu, '').replace(/^[ \t]+/gm, '').replace(/ {2,}/g, ' ').trim();
const findCheckItem = (key) => itemsFor(ymd()).flatMap((i) => [i, ...(i.books || [])]).find((i) => i.key === key) || earlyItems().find((i) => i.key === key);
// 잘못 누른 완료 되돌리기
function undoSheet() {
  const k = state.ui.undoKey; if (!k) return '';
  const item = findCheckItem(k); if (!item) return '';
  return `<div class="sheet-back" data-act="undoClose"></div>
    <div class="sheet" role="dialog" aria-label="완료 취소">
      <div class="row between"><h2 style="font-size:18px">'${esc(noEmo(item.title))}' 완료를 취소할까요?</h2><button class="icon-btn" data-act="undoClose" aria-label="닫기">✕</button></div>
      <button class="share-opt" data-act="undoDo" data-arg="wait"><b>↩️ 확인 대기로 되돌리기</b><span>완료 확인만 취소해요. 포인트도 대기로 돌아가고, 다시 확인하거나 "다시 해 줘"를 고를 수 있어요.</span></button>
      <button class="share-opt" data-act="undoDo" data-arg="todo"><b>✖️ 안 한 것으로 되돌리기</b><span>완료 자체를 취소해요. 포인트와 보낸 사진도 지워지고, ${esc(childName())}의 오늘 할 일에 다시 떠요.</span></button>
      <button class="btn soft full" data-act="undoClose">닫기</button>
    </div>`;
}
// 완료 확인 대신 "다시 해 줘": 다시 찍기 / 다시 풀기 + 한마디
function redoSheet() {
  const r = state.ui.redo; if (!r) return '';
  const item = findCheckItem(r.key); if (!item) return '';
  return `<div class="sheet-back" data-act="redoClose"></div>
    <div class="sheet" role="dialog" aria-label="다시 해 달라고 하기">
      <div class="row between"><h2 style="font-size:18px">'${esc(noEmo(item.title))}' 다시 해 줘</h2><button class="icon-btn" data-act="redoClose" aria-label="닫기">✕</button></div>
      <button class="share-opt ${r.type === 'photo' ? 'on' : ''}" data-act="redoType" data-arg="photo"><b>📷 다시 찍어 보내기</b><span>사진이 흐리거나 빠진 쪽이 있을 때</span></button>
      <button class="share-opt ${r.type === 'solve' ? 'on' : ''}" data-act="redoType" data-arg="solve"><b>✏️ 다시 풀어 보내기</b><span>틀린 문제를 고치거나 덜 푼 것을 마저 할 때</span></button>
      <div class="field"><label for="redo-note">한마디 (선택)</label><input id="redo-note" class="inp" maxlength="60" placeholder="예: 3번, 5번 다시 풀어 보자" value="${esc(r.note || '')}"></div>
      <p class="lbl">보내면 완료가 취소되고, ${esc(childName())}의 오늘 할 일에 다시 떠요. 포인트는 다시 완료해서 확인받을 때 줘요.</p>
      <button class="btn primary full" data-act="redoSend">보내기</button>
    </div>`;
}
function todayTab() {
  const all = itemsFor(ymd());
  const items = all;
  const work = all.filter((i) => !i.leisure);
  const done = work.filter((i) => i.status !== 'todo').length;
  const waiting = work.filter((i) => i.status === 'done').length;
  const tomorrow = itemsFor(addDays(ymd(), 1));
  return `
    ${onboardCard()}
    ${teacherCard()}
    ${reviewCard()}
    ${overlapCard()}
    ${kidPushCard()}
    ${roleAskCard()}
    ${myScheduleCard()}
    ${freeParentLine()}
    <div class="card stats">
      <div><p class="lbl">${esc(childName())}의 할 일</p><p class="num">${work.length}</p></div>
      <div><p class="lbl">완료</p><p class="num">${done}</p></div>
      <div><p class="lbl">확인 대기</p><p class="num ${waiting ? 'warn' : ''}">${waiting}</p></div>
    </div>
    <div class="card">
      <h2>${esc(childName())}의 오늘 할 일</h2>
      ${items.length ? items.map((i) => `
        <div class="list-item subj" style="--c:${strongOf(i)}">
          <div class="time">${esc(i.start || '언제든')}</div>
          <div class="grow"><p class="big">${esc(noEmo(i.title))}</p>${i.note ? `<p class="lbl">${esc(noEmo(i.note))}</p>` : ''}${i.kind === 'task' ? '<p class="lbl">오늘만 하는 일</p>' : ''}${i.kind === 'book' ? '<p class="lbl">교재 계획</p>' : ''}${i.changed ? '<p class="lbl">이날만 바뀐 일정</p>' : ''}${studyMins(i.key) ? `<p class="lbl">공부 ${studyMins(i.key)}분</p>` : ''}
            ${photoRow(i)}</div>
          ${i.leisure ? `<span class="chip purple">놀이 ~${esc(i.end)}</span>`
            : i.status === 'done' ? `<div class="pill-col"><button class="btn primary small" data-act="approve" data-arg="${esc(i.key)}">완료 확인${i.points ? ' +' + i.points : ''}</button><button class="btn ghost small" data-act="redoOpen" data-arg="${esc(i.key)}">다시 해 줘</button></div>`
            : i.status === 'approved' ? `<button class="chip done-chip" data-act="undoOpen" data-arg="${esc(i.key)}" aria-label="완료 취소하기">✓ 완료</button>` : ''}
          ${i.kind === 'task' && i.status === 'todo' ? `<button class="icon-btn" data-act="delTask" data-arg="${esc(i.id)}" aria-label="할 일 지우기">${icon.trash}</button>` : ''}
          ${i.kind === 'book' && i.status === 'todo' ? `<button class="btn ghost small" data-act="bookItem" data-arg="${esc(i.id)}|${ymd()}">변경</button>` : ''}
          ${i.kind === 'schedule' && i.status === 'todo' ? `<button class="btn ghost small" data-act="schedItem" data-arg="${esc(i.id)}|${ymd()}|${i.ai ?? ''}">변경</button>` : ''}
        </div>`).join('') : '<p class="lbl">오늘은 정해진 일정이 없어요. 스케줄 탭에서 요일별 일정을 넣어보세요.</p>'}
    </div>
    ${(() => { const ex = earlyItems(); return ex.length ? `<div class="card"><h2>⏩ 미리 한 교재</h2>
      ${ex.map((i) => `<div class="list-item subj" style="--c:${strongOf(i)}"><div class="time">${DAYS[parseYmd(i.date).getDay()]} ${esc(fmtMD(i.date).replace('월 ', '/').replace('일', ''))}</div>
        <div class="grow"><p class="big">${esc(i.title)}</p><p class="lbl">그날 할 분량을 미리 했어요</p>${photoRow(i)}</div>
        <div class="pill-col"><button class="btn primary small" data-act="approve" data-arg="${esc(i.key)}">확인${i.points ? ' +' + i.points : ''}</button><button class="btn ghost small" data-act="redoOpen" data-arg="${esc(i.key)}">다시 해 줘</button></div></div>`).join('')}</div>` : ''; })()}
    ${redoSheet()}
    ${undoSheet()}
    ${arrivalLog()}
    <div class="card">
      <h2>새로운 숙제·할 일 추가</h2>
      <div class="row">
        <label for="qtask" class="sr">할 일</label>
        <input id="qtask" class="inp grow" placeholder="예: 수학 개념서 63~66쪽" maxlength="60">
        ${voiceSupported() ? `<button class="mic-btn" data-act="quickMic" aria-label="말로 입력">${icon.mic()}</button>` : ''}
      </div>
      <div class="q-grid">
        <label class="lbl" for="qdate">날짜</label><input id="qdate" type="date" class="inp" value="${ymd()}" min="${ymd()}">
        <label class="lbl" for="qstart">시간 <span class="opt">(선택)</span></label>
        <div class="row q-time"><input id="qstart" type="time" class="inp" aria-label="시작 시간"><span>~</span><input id="qend" type="time" class="inp" aria-label="끝 시간"></div>
      </div>
      <p class="lbl">시간을 넣으면 그날만 하는 일정으로 시간표에 들어가고 아이의 폰 알림도 가요. "오늘 2시부터 4시까지 친구네 집에서 놀기"처럼 말해도 돼요.</p>
      <button class="btn primary full" data-act="quickTask">추가</button>
    </div>
    ${tomorrow.length ? `<div class="card"><h2>내일 미리보기</h2>${tomorrow.map((i) => `<div class="list-item subj" style="--c:${strongOf(i)}"><div class="time">${esc(i.start || '언제든')}</div><p class="grow big" style="font-weight:500">${esc(i.title)}</p></div>`).join('')}</div>` : ''}    <div class="row"><button class="btn soft grow" data-act="reportOpen">📊 이번 주 리포트</button><button class="btn soft grow" data-act="histOpen" data-arg="all">📖 공부 기록</button></div>
    <button class="btn ghost full ring-btn" data-act="ringKid">🔔 ${esc(childName())} 폰 소리 울리기 <span class="lbl">(무음이어도 울려요 · 나의 찾기)</span></button>
  `;
}

function photoRow(i) {
  if (i.status === 'todo' || !i.cam) return '';
  const c = state.checks[i.key];
  if ((state.comps[i.key] || {}).askCheck && i.status === 'done') return '<p class="warn-text">🙋 직접 확인해 달라고 했어요 · 보고 확인을 눌러 주세요</p>';
  if (!c || !c.frames || !c.frames.length) return i.status === 'done' ? '<p class="lbl">사진 없이 완료했어요</p>' : '';
  return `<div class="thumbs">${c.frames.slice(0, 4).map((f, n) => `<button class="thumb" data-act="photo" data-arg="${esc(i.key)}" data-n="${n}" aria-label="숙제 사진 ${n + 1} 크게 보기"><img src="${f}" alt=""></button>`).join('')}${c.frames.length > 4 ? `<button class="thumb more" data-act="photo" data-arg="${esc(i.key)}" data-n="4">+${c.frames.length - 4}</button>` : ''}</div>
    ${c.range ? `<p class="lbl">“${esc(c.range)}”</p>` : ''}
    ${(c.missing || []).length ? `<div class="miss-warn">⚠️ 빠뜨린 게 있을 수 있어요 (아이가 그대로 보냈어요)${c.missing.map((x) => `<br>· ${esc(x)}`).join('')}</div>` : ''}
    <p class="keep-note">ⓘ 선명한 사진은 3일간만 보관됩니다${c.date ? ` (${fmtMD(addDays(c.date, 3))}까지)` : ''}</p>`;
}

// 놀이로 볼 말
const LEISURE_RE = /놀기|놀이|놀러|게임|휴식|쉬기|자유\s*시간|티비|TV|유튜브|영화|산책|파티|생일/i;
// "오늘 두 시부터 네 시까지 친구네 집에서 놀기" → 날짜·시작·끝·이름
export function parseQuick(text) {
  const { date, rest } = cutDate(text);
  const p = parseSchedule(rest);
  const said2 = (normalizeTimes(rest).match(/\d{1,2}:\d{2}/g) || []).length >= 2;
  return { date: date || '', start: p.start || '', end: p.start ? (said2 ? p.end : '') : '', title: (p.title || '').replace(/^(오늘|내일)\s*/, '').trim() };
}
const normalizeTimes = (t) => ` ${t} `.replace(/(열두|열한|열|아홉|여덟|일곱|여섯|다섯|네|세|두|한)\s?시/g, '0:00').replace(/(\d{1,2})\s?시/g, '$1:00');
let quickBusy = false;
async function quickTask() {
  if (quickBusy) return; quickBusy = true;
  try { await quickTask_(); } finally { quickBusy = false; }
}
async function quickTask_() {
  const g = (id) => document.getElementById(id);
  const inp = g('qtask');
  const date = g('qdate').value || ymd(), start = g('qstart').value, end = g('qend').value;
  const title = inp.value.trim();
  if (!title) { inp.focus(); return; }
  if (end && start && end <= start) { toast('끝나는 시간이 시작보다 늦어야 해요'); return; }
  try {
    if (start) {
      // 시간이 있으면 그날만 하는 일정으로 넣어요
      const leisure = LEISURE_RE.test(title);
      if (leisure && !end) { toast('놀이는 끝나는 시간도 넣어 주세요'); g('qend').focus(); return; }
      const sid = await saveSchedule({ title, days: [parseYmd(date).getDay()], once: date, start, end, type: leisure ? 'leisure' : 'study', points: leisure ? 0 : 20, alarmAt: [10, 0] });
      toast(`${fmtMD(date)} ${start}${end ? '~' + end : ''} ${leisure ? '놀이' : '일정'}으로 넣었어요`);
      warnOverlap('sc_' + sid);
    } else {
      await addTask({ title, date });
      toast(date === ymd() ? '오늘 할 일에 추가했어요' : `${fmtMD(date)} 할 일에 추가했어요`);
    }
    inp.value = ''; g('qstart').value = ''; g('qend').value = '';
  } catch (e) { console.error(e); toast('저장하지 못했어요'); }
}

// 마이크 버튼 → 입력칸에 받아쓰기
let rec = null;
function micInto(sel, btn, onFinal) {
  if (rec) { rec.stop(); return; }
  const inp = document.querySelector(sel);
  btn.classList.add('listening');
  rec = listen({
    onText: (t) => { if (inp) inp.value = t; },
    onEnd: (t) => { rec = null; btn.classList.remove('listening'); if (onFinal) onFinal(t); },
    onError: (e) => {
      rec = null; btn.classList.remove('listening');
      if (e === 'not-allowed' || e === 'service-not-allowed') toast('마이크 사용을 허용해 주세요');
      else if (e !== 'no-speech' && e !== 'aborted') toast('잘 듣지 못했어요. 다시 눌러주세요');
    }
  });
}

// ---------- 스케줄 ----------
function schedTab() {
  const v = state.ui.schedView || 'day';
  const seg = `<div class="seg">${[['day', '일정 입력'], ['week', '주간 스케줄표'], ['cal', '달력']].map(([k, l]) => `<button class="${v === k ? 'on' : ''}" data-act="schedView" data-arg="${k}" aria-pressed="${v === k}">${l}</button>`).join('')}</div>`;
  const imp = '<button class="btn soft full ti-open" data-act="tiOpen">📷 시간표 사진으로 한 번에 넣기</button>';
  if (v === 'week') return seg + weekView(true) + imp;
  if (v === 'cal') return seg + calendarView(true);
  return seg + dayView() + imp + '<p class="lbl center">여기서 넣은 일정은 아이의 폰에 바로 보여요.</p>';
}

const alarmText = (s) => { const l = alarmList(s); return l.length ? '알림 ' + l.map((m) => (m ? m + '분 전' : '정각')).join('·') : '알림 꺼짐'; };
// 일정 목록에 붙이는 설정 표시: 종류·포인트·사진 확인·도착 확인·픽드랍·교재·메모
const catEmoji = (s) => { const c = allCats().find((x) => x[0] === s.cat); return c ? ` <span class="s-cat" title="${esc(c[2])}" aria-label="${esc(c[2])}">${esc(c[1])}</span>` : ''; };
// 같은 문제집 이름은 한 번만: "디딤돌 기본응용 4-1, 디딤돌 기본응용 4-2" → "디딤돌 기본응용 4-1, 4-2"
export function joinBookNames(names) {
  const ws = names.map((n) => String(n || '').trim().split(/\s+/));
  let k = 0;
  if (ws.length > 1) while (ws.every((w) => w.length > k + 1 && w[k] === ws[0][k])) k++;
  return ws.map((w, i) => (i && k ? w.slice(k) : w).join(' ')).join(', ');
}
function schedTags(s) {
  const t = [];
  const lb = state.books.filter((b) => linkIds(b).includes(s.id)); // 교재가 붙은 일정은 교재 점수·교재 사진 확인을 따라요
  const pt = lb.length ? lb.reduce((n, b) => n + (Number(b.plan && b.plan.points) || 0), 0) : Number(s.points ?? 0) || 0;
  if (s.type !== 'leisure' && pt) t.push(`⭐ ${pt}점${lb.length ? ' (교재)' : ''}`); // 0점은 안 보여요
  if (s.type !== 'leisure' && (s.camCheck || lb.some((b) => b.plan && b.plan.camCheck))) t.push('📷 사진 확인');
  else if (s.type !== 'leisure' && lb.length) t.push('📷 사진 확인 꺼짐');
  if (s.askArrival) t.push('📍 도착 확인' + (Number(s.arrivePts) ? ` +${s.arrivePts}` : ''));
  const r = s.ride || {};
  if (r.drop || r.pick) t.push('🚗 픽드랍');
  const bks = state.books.filter((b) => linkIds(b).includes(s.id));
  if (bks.length) t.push('📘 ' + esc(joinBookNames(bks.map((b) => b.name))));
  if (s.note) t.push('📝 ' + esc(s.note));
  return t.length ? `<div class="s-tags">${t.map((x) => `<span>${x}</span>`).join('')}</div>` : '';
}
function dayView() {
  const d = state.ui.day;
  const list = state.schedules.filter((s) => s.days && s.days.includes(d) && (!s.until || s.range)).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  const once = state.schedules.filter((s) => s.until && !s.range && s.until >= ymd()).sort((a, b) => (a.until + a.start).localeCompare(b.until + b.start));
  return `
    <div class="daybar">${DAYS.map((n, i) => `<button class="day ${i === d ? 'on' : ''} ${i === 0 ? 'sun' : ''}" data-act="day" data-arg="${i}" aria-pressed="${i === d}">${n}</button>`).join('')}</div>
    <div class="card">
      <h2>${DAYS[d]}요일 반복 일정</h2>
      ${list.length ? list.map((s) => `
        <div class="list-item">
          <div class="time">${esc(s.start)}<span class="lbl">${esc(s.end)}</span></div>
          <div class="grow"><p class="big">${esc(s.title)}${catEmoji(s)}</p><p class="lbl">${s.range ? `<b class="tag-range ${s.until < ymd() ? 'ended' : ''}">${s.startDate.slice(5).replace('-', '/').replace(/^0/, '')}~${s.until.slice(5).replace('-', '/').replace(/^0/, '')}${s.until < ymd() ? ' 끝남' : ''}</b> · ` : ''}${s.type === 'leisure' ? '<b class="tag-leisure">여가</b> · ' : ''}${s.days.map((x) => DAYS[x]).join('·')} · ${alarmText(s)}</p>${schedTags(s)}</div>
          <div class="pill-col"><button class="edit-pill" data-act="editSched" data-arg="${esc(s.id)}">수정</button><button class="edit-pill del" data-act="delSched" data-arg="${esc(s.id)}|${d}">삭제</button></div>
        </div>`).join('') : (weeklyBookRows(d) ? '' : '<p class="lbl">아직 일정이 없어요.</p>')}
      ${weeklyBookRows(d)}
    </div>
    ${once.length ? `<div class="card"><h2>특정일만 하는 일정 <span class="lbl" style="font-weight:500">(매주 반복 아님)</span></h2>${once.map((s) => `
        <div class="list-item">
          <div class="time">${esc(fmtMD(s.until))}<span class="lbl">${DAYS[parseYmd(s.until).getDay()]} ${esc(s.start)}</span></div>
          <div class="grow"><p class="big">${esc(s.title)}${catEmoji(s)}${((s.over || {})[s.until] || {}).skip ? ' <span class="chip orange">이날 쉬기로 바꿈</span>' : ''}</p><p class="lbl">${s.type === 'leisure' ? '<b class="tag-leisure">여가</b> · ' : ''}${esc(s.start)}~${esc(s.end || '')} · ${alarmText(s)}</p>${schedTags(s)}</div>
          <div class="pill-col"><button class="edit-pill" data-act="editSched" data-arg="${esc(s.id)}">수정</button><button class="edit-pill del" data-act="delSched" data-arg="${esc(s.id)}|">삭제</button></div>
        </div>`).join('')}</div>` : ''}
    <button class="btn primary full" data-act="newSched">${icon.mic('#fff', 18)} 일정 추가 (말로도 가능)</button>
    <button class="btn soft full special-btn" data-act="evNew">+ Special Day <span class="lbl">(여행·쉬는 날)</span></button>
    ${state.ui.evForm ? eventSheet() : ''}`;
}

// 일정 삭제: 여러 요일 일정이면 이 요일만 뺄지, 전체를 지울지 골라요
function delSchedSheet() {
  const f = state.ui.delSched; if (!f) return '';
  const s = state.schedules.find((x) => x.id === f.id); if (!s) return '';
  const multi = f.day !== '' && (s.days || []).length > 1;
  const links = state.books.filter((b) => linkIds(b).includes(s.id));
  return `<div class="sheet-back" data-act="delClose"></div>
    <div class="sheet" role="dialog" aria-label="일정 삭제">
      <div class="row between"><h2 style="font-size:18px">'${esc(s.title)}' 삭제</h2><button class="icon-btn" data-act="delClose" aria-label="닫기">✕</button></div>
      <p class="lbl">${(s.days || []).map((x) => DAYS[x]).join('·')} ${esc(s.start || '')}~${esc(s.end || '')}${links.length ? ` · 연결된 교재: ${esc(joinBookNames(links.map((b) => b.name)))}` : ''}</p>
      ${multi ? `<button class="share-opt" data-act="delDo" data-arg="day"><b>${DAYS[f.day]}요일에서만 빼기</b><span>다른 요일(${s.days.filter((x) => x !== f.day).map((x) => DAYS[x]).join('·')})은 그대로 둬요</span></button>` : ''}
      <button class="share-opt danger" data-act="delDo" data-arg="all"><b>🗑 ${multi ? '모든 요일에서 지우기' : '이 일정 지우기'}</b><span>지우면 되돌릴 수 없어요${links.length ? '. 연결된 교재는 남고 연결만 풀려요' : ''}</span></button>
      <button class="btn soft full" data-act="delClose">취소</button>
    </div>`;
}
function scheduleForm() {
  const fm = state.ui.form;
  const editing = !!fm.id;
  return `
    <div class="top"><button class="back" data-act="formCancel" aria-label="뒤로">${icon.back}</button><div class="grow"><h1>${editing ? '일정 수정' : '일정 추가'}</h1></div></div>
    ${voiceSupported() ? `
    <div class="card center-col">
      <p class="big">말로 해도 되고, 직접 적어도 돼요</p>
      <button class="mic-big ${fm._listening ? 'listening' : ''}" data-act="formMic" aria-label="${fm._listening ? '듣기 멈추기' : '말로 입력하기'}">${icon.mic('#fff', 34)}</button>
      <p class="lbl">${fm._listening ? '듣고 있어요… 다 말했으면 한 번 더 누르세요' : '예: “월수금 3시부터 4시 반까지 수학 학원”'}</p>
      ${fm._spoken ? `<p class="spoken" id="spoken">“${esc(fm._spoken)}”</p>` : '<p class="spoken" id="spoken" hidden></p>'}
    </div>` : ''}
    <div class="card">
      <div class="field"><label>어떤 시간인가요?</label>
        <div class="seg">
          <button class="${fm.type !== 'leisure' ? 'on' : ''}" data-act="formType" data-arg="study" aria-pressed="${fm.type !== 'leisure'}">공부·학원</button>
          <button class="${fm.type === 'leisure' ? 'on' : ''}" data-act="formType" data-arg="leisure" aria-pressed="${fm.type === 'leisure'}">여가·놀이</button>
        </div></div>
      <div class="field"><label for="f-title">일정 이름</label><input id="f-title" class="inp" value="${esc(fm.title)}" placeholder="예: 수학 학원" maxlength="40"></div>
      <div class="field"><label>언제 하나요?</label>
        <div class="seg">
          <button class="${!fm.once && !fm.range ? 'on' : ''}" data-act="formOnce" data-arg="" aria-pressed="${!fm.once && !fm.range}">매주 반복</button>
          <button class="${fm.range ? 'on' : ''}" data-act="formOnce" data-arg="r" aria-pressed="${!!fm.range}">기간 반복</button>
          <button class="${fm.once ? 'on' : ''}" data-act="formOnce" data-arg="1" aria-pressed="${!!fm.once}">하루만</button>
        </div></div>
      ${fm.once ? `<div class="field"><label for="f-date">날짜</label><input id="f-date" type="date" class="inp" value="${esc(fm.once)}"></div>`
        : `${fm.range ? `<div class="grid2"><div class="field"><label for="f-rfrom">시작일</label><input id="f-rfrom" type="date" class="inp" value="${esc(fm.rangeFrom || ymd())}"></div>
          <div class="field"><label for="f-rto">종료일</label><input id="f-rto" type="date" class="inp" value="${esc(fm.rangeTo || '')}"></div></div>
          <p class="lbl range-note">종료일이 지나면 시간표와 알림에서 저절로 빠져요.</p>` : ''}<div class="field"><label>반복 요일</label>
        <div class="daybar">${DAYS.map((n, i) => `<button class="day ${fm.days.includes(i) ? 'on' : ''} ${i === 0 ? 'sun' : ''}" data-act="formDay" data-arg="${i}" aria-pressed="${fm.days.includes(i)}">${n}</button>`).join('')}</div></div>`}
      <div class="grid2">
        <div class="field"><label for="f-start">시작</label><input id="f-start" type="time" class="inp" value="${esc(fm.start)}"></div>
        <div class="field"><label for="f-end">끝</label><input id="f-end" type="time" class="inp" value="${esc(fm.end)}"></div>
      </div>
      <div class="field"><label for="f-note">메모 (선택)</label><input id="f-note" class="inp" value="${esc(fm.note || '')}" placeholder="예: 교재 챙기기" maxlength="60"></div>
      ${fm.type !== 'leisure' && state.books.some((b) => b.plan && b.plan.on) ? (() => { const lb = fm.linkBooks || []; return `<div class="field"><label>이 시간에 할 교재 <span class="opt">(여러 권 고를 수 있어요)</span></label>
        <div class="row wrap">${state.books.filter((b) => b.plan && b.plan.on && (!bookFinished(b) || lb.includes(b.id))).map((b) => `<button class="chip-sel ${lb.includes(b.id) ? 'on' : ''}" data-act="formBook" data-arg="${esc(b.id)}" aria-pressed="${lb.includes(b.id)}">📘 ${esc(b.name)}</button>`).join('')}</div>
        ${lb.length ? '<p class="lbl">고른 교재는 이 일정 시간에 해요. 그날 분량이 이 일정 안에 같이 보이고, 포인트는 교재 포인트로 줘요.</p>' : ''}</div>`; })() : ''}
      ${fm.type !== 'leisure' && !(fm.linkBooks || []).length ? `<div class="field"><label for="f-points">완료하면 받는 포인트</label><input id="f-points" class="inp" type="number" inputmode="numeric" min="0" max="1000" value="${esc(fm.points ?? 0)}"></div>` : ''}
      ${fm.type !== 'leisure' ? `<div class="row between"><span>시작할 때 도착했는지 아이에게 묻기<br><span class="lbl">학원처럼 가는 곳이면 켜주세요. 아이가 누르면 부모님께 알림이 가요</span></span>
        <button class="toggle ${fm.askArrival ? 'on' : ''}" data-act="formArrive" aria-pressed="${!!fm.askArrival}">${fm.askArrival ? '켜짐' : '꺼짐'}</button></div>
        ${fm.askArrival ? `<div class="field"><label>도착을 알리면 주는 포인트</label><input id="f-arrpts" class="inp big-inp" type="number" inputmode="numeric" min="0" max="1000" placeholder="0" value="${Number(fm.arrivePts) || ''}"><p class="lbl">비워 두면 0점이에요.</p></div>` : ''}` : ''}
      ${fm.type !== 'leisure' ? `<div class="row between"><span>완료할 때 카메라로 숙제 확인 ${premiumBadge}<br><span class="lbl">숙제처럼 확인이 필요한 일정에 켜주세요</span></span>
        ${isPremium() ? `<button class="toggle ${fm.camCheck ? 'on' : ''}" data-act="formCam" aria-pressed="${!!fm.camCheck}">${fm.camCheck ? '켜짐' : '꺼짐'}</button>` : '<button class="toggle locked" data-act="upsellOpen">🔒</button>'}</div>` : ''}
      ${(() => { const r = fm.ride || {}; const mode = r.drop && r.pick ? 'both' : r.drop ? 'drop' : r.pick ? 'pick' : 'none'; const ps = state.members.filter((m) => m.role === 'parent'); return `
      <div class="field ride-field"><label>부모님 이동 (픽업·드랍)</label>
        <div class="mini-seg big">${[['none', '없음'], ['drop', '데려다주기'], ['pick', '데리러 가기'], ['both', '둘 다']].map(([k, l]) => `<button class="${mode === k ? 'on' : ''}" data-act="formRide" data-arg="${k}">${l}</button>`).join('')}</div>
        ${mode !== 'none' ? `
          <div class="row wrap ride-opts">
            <span class="lbl">담당</span>
            <div class="mini-seg">${[['', '기본 담당자'], ...ps.map((m) => [m.id, m.nick || m.name || '보호자'])].map(([k, l]) => `<button class="${(r.who || '') === k ? 'on' : ''}" data-act="formRideWho" data-arg="${esc(k)}">${esc(l)}</button>`).join('')}</div>
          </div>
          <div class="row wrap ride-opts"><span class="lbl">알림</span>
            <div class="mini-seg">${[5, 10, 15, 20, 30].map((m) => `<button class="${Number(r.lead ?? 10) === m ? 'on' : ''}" data-act="formRideLead" data-arg="${m}">${m}분 전</button>`).join('')}</div></div>
          <p class="lbl">데려다주기는 시작 시간, 데리러 가기는 끝나는 시간 기준으로 담당자 폰에 알림이 가요. 받은 사람이 다른 보호자에게 부탁할 수 있어요.</p>` : ''}
      </div>`; })()}
      <div class="field"><label>아이의 폰 알림 · ${fm.type === 'leisure' ? '끝나는 시간 기준 (소리)' : '시작 시간 기준'} <span class="opt">(여러 개 고를 수 있어요)</span></label>
        <div class="chips alarm-chips">${ALARM_OPTS.map((m) => { const on = alarmList(fm).includes(m); return `<button class="chip ${on ? 'on' : ''}" data-act="formAlarmAt" data-arg="${m}" aria-pressed="${on}">${m ? m + '분 전' : (fm.type === 'leisure' ? '끝날 때' : '시작할 때')}</button>`; }).join('')}</div>
        ${alarmList(fm).length ? '' : '<p class="lbl off-note">알림을 하나도 고르지 않아서 아이의 폰에 알림이 가지 않아요.</p>'}</div>
      <p class="err" id="f-err" hidden></p>
    </div>
    <button class="btn primary full big-btn" data-act="formSave">저장하고 아이의 폰에 보내기</button>
    ${editing ? '<button class="btn ghost full" data-act="formDelete">이 일정 지우기</button>' : ''}
    <p class="lbl center">아이의 폰에서 알림을 켜두면 앱을 닫아도 알림이 가요.</p>`;
}

function readForm() {
  const fm = state.ui.form;
  const g = (id) => document.getElementById(id);
  if (g('f-title')) {
    fm.title = g('f-title').value; fm.start = g('f-start').value; fm.end = g('f-end').value; fm.note = g('f-note').value;
    if (g('f-date')) fm.once = g('f-date').value || fm.once;
    if (g('f-rfrom')) { fm.rangeFrom = g('f-rfrom').value; fm.rangeTo = g('f-rto').value; }
    if (g('f-points')) fm.points = g('f-points').value;
    if (g('f-arrpts')) fm.arrivePts = Math.max(0, Number(g('f-arrpts').value) || 0);
  }
  return fm;
}

function formHandlers() {
  return {
    formCancel: () => { if (rec) rec.stop(); state.ui.form = null; rerender(); },
    formDay: (el) => { const fm = readForm(); const d = Number(el.dataset.arg); fm.days = fm.days.includes(d) ? fm.days.filter((x) => x !== d) : [...fm.days, d].sort(); rerender(); },
    formAlarm: () => { const fm = readForm(); fm.alarm = fm.alarm === false; rerender(); },
    formAlarmAt: (el) => { const fm = readForm(); const m = Number(el.dataset.arg); const l = alarmList(fm); fm.alarmAt = l.includes(m) ? l.filter((x) => x !== m) : [...l, m]; fm.alarm = fm.alarmAt.length > 0; rerender(); },
    formOnce: (el) => { const fm = readForm(); const a = el.dataset.arg; fm.once = a === '1' ? (fm.once || ymd()) : ''; fm.range = a === 'r'; if (fm.range) { fm.rangeFrom = fm.rangeFrom || ymd(); if (fm.days.length <= 1) fm.days = [0, 1, 2, 3, 4, 5, 6]; } rerender(); },
    formBook: (el) => { const fm = readForm(); const id = el.dataset.arg; const l = fm.linkBooks || []; fm.linkBooks = l.includes(id) ? l.filter((x) => x !== id) : [...l, id]; rerender(); },
    formType: (el) => { const fm = readForm(); fm.type = el.dataset.arg; rerender(); },
    formCam: () => { const fm = readForm(); fm.camCheck = !fm.camCheck; rerender(); },
    formArrive: () => { const fm = readForm(); fm.askArrival = !fm.askArrival; rerender(); },
    formRide: (el) => { const fm = readForm(); const k = el.dataset.arg; const r = fm.ride || { who: '', lead: 10 }; fm.ride = { ...r, drop: k === 'drop' || k === 'both', pick: k === 'pick' || k === 'both' }; rerender(); },
    formRideWho: (el) => { const fm = readForm(); fm.ride = { ...(fm.ride || {}), who: el.dataset.arg }; rerender(); },
    formRideLead: (el) => { const fm = readForm(); fm.ride = { ...(fm.ride || {}), lead: Number(el.dataset.arg) }; rerender(); },
    formMic: (el) => {
      const fm = readForm();
      if (rec) { rec.stop(); return; }
      fm._listening = true; rerender();
      setTimeout(() => {
        rec = listen({
          onText: (t) => { const sp = document.getElementById('spoken'); if (sp) { sp.hidden = false; sp.textContent = `“${t}”`; } },
          onEnd: (t) => {
            rec = null; fm._listening = false;
            if (t) {
              fm._spoken = t;
              const p = parseSchedule(t);
              if (p.title) fm.title = p.title;
              if (p.days.length) fm.days = p.days;
              if (p.start) fm.start = p.start;
              if (p.end) fm.end = p.end;
              toast('내용을 확인하고 저장을 눌러주세요');
            }
            rerender();
          },
          onError: (e) => {
            rec = null; fm._listening = false; rerender();
            if (e === 'not-allowed' || e === 'service-not-allowed') toast('마이크 사용을 허용해 주세요');
            else if (e !== 'no-speech' && e !== 'aborted') toast('잘 듣지 못했어요. 다시 눌러주세요');
          }
        });
        if (!rec) { fm._listening = false; rerender(); }
      }, 50);
    },
    formSave: async (el) => {
      if (el && el.disabled) return;
      const fm = readForm();
      const err = document.getElementById('f-err');
      const fail = (m) => { err.textContent = m; err.hidden = false; };
      if (!fm.title.trim()) return fail('일정 이름을 적어주세요.');
      if (fm.once) { if (fm.once < ymd() && !fm.id) return fail('지난 날짜에는 넣을 수 없어요.'); fm.days = [parseYmd(fm.once).getDay()]; }
      if (fm.range) {
        if (!fm.rangeFrom || !fm.rangeTo) return fail('기간 반복은 시작일과 종료일을 넣어 주세요.');
        if (fm.rangeTo < fm.rangeFrom) return fail('종료일이 시작일보다 늦어야 해요.');
        if (fm.rangeTo < ymd() && !fm.id) return fail('이미 끝난 기간이에요. 종료일을 확인해 주세요.');
      }
      if (!fm.days.length) return fail('반복할 요일을 하나 이상 골라주세요.');
      if (!fm.start) return fail('시작 시간을 정해주세요.');
      if (fm.end && fm.end <= fm.start) return fail('끝나는 시간이 시작 시간보다 늦어야 해요.');
      if (fm.type === 'leisure' && !fm.end) return fail('여가 시간은 끝나는 시간을 꼭 정해주세요. 끝나기 전에 알려줘요.');
      if (el) el.disabled = true;
      try { const sid = await saveSchedule(fm, fm.id);
        const want = fm.type === 'leisure' ? [] : (fm.linkBooks || []);
        for (const b of state.books) {
          const has = linkIds(b).includes(sid);
          if (want.includes(b.id) !== has) await setBookLink(b.id, sid, want.includes(b.id));
        }
        toast(want.length ? `저장했어요 · 교재 ${want.length}권을 붙였어요` : '저장했어요'); if (sid) warnOverlap('sc_' + sid); state.ui.day = fm.days.includes(state.ui.day) ? state.ui.day : fm.days[0]; state.ui.form = null; state.ui.tab = 'sched'; rerender(); }
      catch (e) { console.error(e); if (el) el.disabled = false; fail('저장하지 못했어요. 인터넷 연결을 확인해 주세요.'); }
    },
    formDelete: async () => {
      const fm = state.ui.form;
      if (!confirm(`'${fm.title}' 일정을 지울까요?`)) return;
      try { await deleteSchedule(fm.id); state.ui.form = null; toast('지웠어요'); rerender(); } catch (e) { toast('지우지 못했어요'); }
    }
  };
}

// ---------- 진도 ----------
const BSTAT = {
  ahead: ['앞서는 중', 'green'], on: ['목표대로', 'blue'], behind: ['조금 뒤처짐', 'orange'], finished: ['다 끝냄', 'green']
};
// 매일 하는 교재 카드: 이번 주 체크표와 오늘 분량
function dailyCard(b, canEdit) {
  const today = ymd(); const mon = addDays(today, -((parseYmd(today).getDay() + 6) % 7));
  const week = [...Array(7)].map((_, i) => addDays(mon, i));
  const st = (d) => { const c = state.comps[`${d}_bk_${b.id}`]; if (c) return c.status === 'approved' ? 'ok' : 'done'; if (!isStudyDay(b, d)) return 'off'; return d < today ? 'miss' : d === today ? 'today' : 'todo'; };
  const marks = week.map((d) => [d, st(d)]);
  const study = marks.filter(([, x]) => x !== 'off');
  const doneN = study.filter(([, x]) => x === 'ok' || x === 'done').length;
  const dl = b.daily || {}; const t = b.teacher || {};
  const todayItem = itemsFor(today).flatMap((i) => [i, ...(i.books || [])]).find((i) => i.key === `${today}_bk_${b.id}`);
  const icon2 = { ok: '✓', done: '✓', miss: '✕', today: '오늘', todo: '', off: '–' };
  return `<div class="card">
    <div class="row between"><h2>${esc(b.name)}</h2><span class="chip ${t.on ? 'purple' : 'blue'}">${t.on ? `선생님 ${DAYS[t.day]}요일` : '🔁 매일'}</span></div>
    <div class="row between wrap"><p class="lbl">${esc(perText(dl.per, dl.unit || '쪽'))}${dl.prefix || dl.start ? ` · 다음 ${esc(dailyRange(b, todayItem && todayItem.status === 'todo' ? today : addDays(today, 1)).label)}` : ''}</p><p class="lbl"><b>이번 주 ${doneN}/${study.length}일</b></p></div>
    <div class="dw">${marks.map(([d, x]) => `<div class="dw-d ${x}"><span>${DAYS[parseYmd(d).getDay()]}</span><b>${icon2[x]}</b></div>`).join('')}</div>
    ${todayItem ? `<div class="bd-row today"><span class="bd-d">오늘</span><span class="grow"><b>${esc(todayItem.sessionTitle || todayItem.title.split(' · ').slice(1).join(' · '))}</b>${todayItem.start ? `<span class="lbl"> · ${esc(todayItem.start)}</span>` : ''}</span>${todayItem.status === 'approved' ? '<span class="chip green bd-st">완료 ✓</span>' : todayItem.status === 'done' ? '<span class="chip blue bd-st">완료</span>' : ''}</div>` : '<p class="lbl" style="margin:8px 0">오늘은 쉬는 날이에요</p>'}
    <div class="row bd-bar" style="justify-content:flex-end">
      ${!canEdit ? (() => { const nx = nextAheadDaily(b); return nx ? `<button class="btn soft small grow" data-act="done" data-arg="${esc(nx.key)}">⏩ 미리 했어요 · ${DAYS[parseYmd(nx.date).getDay()]} ${esc(nx.sessionTitle || '')}</button>` : ''; })() : ''}
      ${canEdit ? bookBtns(b) : ''}
    </div>
  </div>`;
}
// 교재 카드의 수정·삭제 버튼
const bookBtns = (b) => `<button class="btn ghost small" data-act="editBook" data-arg="${esc(b.id)}">수정</button><button class="btn ghost small del" data-act="delBook" data-arg="${esc(b.id)}">삭제</button>`;
// 교재 카드 밖에 따로 두는 공부 기록 버튼
const histBtn = () => '<button class="btn soft full book-hist" data-act="histOpen" data-arg="all">📖 공부 기록</button>'; // 들어가서 교재를 골라 봐요
// 목표보다 몇 회차(쪽) 빠른지
function aheadText(b, pages) {
  const n = aheadBy(b);
  if (n === null) return '';
  const u = (x) => (pages ? `${Math.round(x * Math.max(1, (b.plan && b.plan.pps) || 4))}쪽` : `${x}회차`);
  return n > 0 ? `<b class="ahead up">목표보다 ${u(n)} 빨라요</b>` : n < 0 ? `<b class="ahead down">목표보다 ${u(-n)} 늦어요</b>` : '<b class="ahead">목표에 딱 맞아요</b>';
}
// ---- 다 끝낸 교재 ----
const finSeen = new Set();
// 끝낸 날: 그 교재의 마지막 완료 기록 날짜 (없으면 오늘) → 한 번 저장해 둬요
function finishDate(b) {
  if (b.finishedAt) return b.finishedAt;
  const ds = Object.entries(state.comps).filter(([k, c]) => k.includes('_bk_' + b.id) || (c && c.bookId === b.id)).map(([k, c]) => (c && c.date) || k.slice(0, 10)).sort();
  const d = ds[ds.length - 1] || ymd();
  if ((state.profile && state.profile.role === 'parent') && !finSeen.has(b.id)) { finSeen.add(b.id); markBookFinished(b.id, d).catch(() => {}); }
  return d;
}
function finishedRow(b, canEdit) {
  const end = finishDate(b);
  const start = (b.plan && b.plan.startDate) || (b.createdAtMs ? ymd(new Date(b.createdAtMs)) : '');
  const days = start && start <= end ? daysBetween(start, end) + 1 : 0;
  const due = b.due || (b.plan && b.plan.goal) || '';
  const diff = due ? daysBetween(end, due) : null;
  const vs = diff == null ? '' : diff > 0 ? ` · <b class="ahead up">목표보다 ${diff}일 빨리</b>` : diff < 0 ? ` · <b class="ahead down">목표보다 ${-diff}일 늦게</b>` : ' · <b class="ahead">목표한 날에 딱</b>';
  return `<div class="fin-row"><div class="grow"><b>${esc(b.name)}</b><p class="lbl">${start ? `${fmtMD(start)}~` : ''}${fmtMD(end)}${days ? ` (${days}일)` : ''}${vs}</p></div>
    ${canEdit ? `<div class="row">${bookBtns(b)}</div>` : ''}</div>`;
}
function finishedCard(list, canEdit) {
  if (!list.length) return '';
  const open = !!state.ui.doneBooksOpen;
  return `<div class="card fin-card"><button class="fin-head" data-donebooks="1" aria-expanded="${open}"><span>🏁 다 끝낸 교재 <b>${list.length}권</b></span><span class="lbl">${open ? '접기 ▲' : '펼치기 ▼'}</span></button>
    ${open ? list.sort((a, b) => (finishDate(b) > finishDate(a) ? 1 : -1)).map((b) => finishedRow(b, canEdit)).join('') : ''}</div>`;
}
document.addEventListener('click', (e) => {
  if (!e.target || !e.target.closest || !e.target.closest('[data-donebooks]')) return;
  state.ui.doneBooksOpen = !state.ui.doneBooksOpen; rerender();
});
export function bookCards(canEdit) {
  if (!state.books.length) return '';
  const fin = state.books.filter(bookFinished);
  // 다시 이어서 하게 되면(수정 등) 끝낸 기록을 지워요
  if ((state.profile && state.profile.role === 'parent')) state.books.forEach((b) => { if (b.finishedAt && !bookFinished(b) && !finSeen.has('x' + b.id)) { finSeen.add('x' + b.id); clearBookFinished(b.id).catch(() => {}); } });
  return state.books.filter((b) => !bookFinished(b)).map((b) => {
    if (isDaily(b)) return dailyCard(b, canEdit);
    const planned = hasPlan(b);
    const p = bookPlan(b);
    let st, cls, pct, left, right;
    if (planned) { // 메인 스케줄에 넣은 교재는 회차 기준 하나로만
      const ps = planSummary(b);
      const gd = b.due || b.plan.goal || '';
      const goal = gd ? `목표 : ${Number(gd.slice(5, 7))}월 ${Number(gd.slice(8, 10))}일` : ps.last ? `${Number(ps.last.slice(5, 7))}월 ${Number(ps.last.slice(8, 10))}일 끝 예정` : '목표 없음';
      [st, cls] = ps.done >= ps.total && ps.total ? ['완료', 'green'] : [goal, ps.late ? 'orange' : 'blue']; // 늦어질 것 같으면 주황
      if (pageMode(b)) { // 목차 없는 교재는 쪽수로 보여줘요
        const pg = ps.done >= ps.total ? b.total : pagesDone(b);
        pct = b.total ? Math.round((pg / b.total) * 100) : 0;
        left = `${pg} / ${b.total}쪽 (${pct}%)`;
        right = ps.done >= ps.total ? '완료!' : aheadText(b, true);
      } else {
        pct = ps.total ? Math.round((ps.done / ps.total) * 100) : 0;
        left = `회차 ${ps.done} / ${ps.total} (${pct}%)`;
        right = ps.done >= ps.total ? '완료!' : aheadText(b, false);
      }
    } else {
      [st, cls] = BSTAT[p.status] || BSTAT.on; pct = p.pct;
      left = `${b.done || 0} / ${b.total}쪽 (${p.pct}%)`;
      right = p.status === 'finished' ? '완료!' : (b.due ? `하루 ${p.perDay}쪽 · ${fmtMD(b.due)}까지` : '');
    }
    return `
    <div class="card">
      <div class="row between"><h2>${esc(b.name)}</h2><span class="chip ${cls}">${st}</span></div>
      <div class="bar"><div style="width:${pct}%"></div></div>
      <div class="row between wrap"><p class="lbl">${left}</p><p class="lbl">${right}</p></div>
      ${planned ? '' : planSummaryHtml(b)}
      ${hasPlan(b) ? bookDailyInline(b, canEdit ? bookBtns(b) : '') : unitList(b)}
      ${state.ui.logBook === b.id ? `
        <div class="row">
          <label for="log-${esc(b.id)}" class="lbl">몇 쪽까지 했나요?</label>
          <input id="log-${esc(b.id)}" class="inp grow" type="number" inputmode="numeric" min="0" max="${b.total}" value="${b.done || 0}">
          <button class="btn primary" data-act="logSave" data-arg="${esc(b.id)}">저장</button>
        </div>` : (() => { const row = [
          !canEdit && planned ? (() => { const nx = nextAhead(b); return nx ? `<button class="btn soft small grow" data-act="done" data-arg="${esc(nx.key)}">⏩ 미리 했어요 · ${DAYS[parseYmd(nx.date).getDay()]} ${esc(nx.session.cell || nx.session.short || '')}</button>` : ''; })() : '',
          planned ? '' : `<button class="btn soft small grow" data-act="logOpen" data-arg="${esc(b.id)}">진도 기록</button>`,
          canEdit && !planned ? bookBtns(b) : ''].join('');
          return row ? `<div class="row">${row}</div>` : ''; })()}
    </div>`;
  }).join('') + finishedCard(fin, canEdit) + histBtn() + bookTable(!canEdit);
}

function progTab() {
  return `
    ${bookCards(true) || '<div class="card"><h2>교재를 등록해 보세요</h2><p class="lbl">교재 이름, 전체 쪽수, 끝낼 날짜를 넣으면 하루에 몇 쪽씩 하면 되는지 계산해 줘요.</p></div>'}
    <button class="btn primary full" data-act="newBook">+ 교재 등록</button>
    <p class="lbl center">교재를 수정해서 단원(목차)을 넣으면 단원별로 언제 하면 되는지 보여줘요.</p>`;
}

// 선생님이 오시는 교재인지 (오시는 날 부모님께 진도를 확인하라고 알려줘요)
function teacherField(bf) {
  const t = bf.teacher || {};
  return `<div class="field"><label>선생님이 오시나요? <span class="opt">(방문 학습지·과외)</span></label>
    <div class="row wrap"><button class="chip-sel ${!t.on ? 'on' : ''}" data-act="bfTeacher" data-arg="off">안 오세요</button>
    ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="chip-sel ${t.on && Number(t.day) === d ? 'on' : ''}" data-act="bfTeacher" data-arg="${d}">${DAYS[d]}요일</button>`).join('')}</div>
    ${t.on ? `<p class="lbl">${DAYS[t.day]}요일마다 "진도·번호가 맞나요?" 하고 확인 카드를 띄워 드려요.</p>` : ''}</div>`;
}
// 매일 하는 교재: 하루 분량과 번호(쪽·장·단어 번호 등은 앱이 이어서 매겨요)
function dailyFields(bf) {
  const d = bf.daily || (bf.daily = { per: 10, unit: '쪽', prefix: '', start: '' });
  return `<div class="grid2">
      <div class="field"><label for="d-per">하루 분량</label><input id="d-per" class="inp" value="${esc(d.per)}" placeholder="예: 10, 1과, B 61~70" maxlength="20"></div>
      <div class="field"><label>단위</label><div class="row wrap">${['쪽', '장', '개', '번', '회차', '하루분'].map((u) => `<button class="chip-sel ${d.unit === u ? 'on' : ''}" data-act="bfUnit" data-arg="${u}">${u}</button>`).join('')}</div></div>
    </div>
    <div class="grid2">
      <div class="field"><label for="d-prefix">앞 글자 <span class="opt">(선택)</span></label><input id="d-prefix" class="inp" value="${esc(d.prefix || '')}" placeholder="예: C, Day" maxlength="10"></div>
      <div class="field"><label for="d-start">시작 번호 <span class="opt">(선택)</span></label><input id="d-start" class="inp" type="number" inputmode="numeric" min="1" value="${esc(d.start || '')}" placeholder="예: 41"></div>
    </div>
    <p class="lbl">하루 분량을 글로 적으면(예: 1과) 날마다 그대로 보여요. 숫자를 적고 번호를 넣으면 날마다 이어서 매겨요. 예: 하루 10쪽, C 41부터 → 월 C 41~50, 화 C 51~60 … 끝내는 날은 없어요.</p>`;
}

// ---------- 교재 등록: 한 화면에 하나씩 (일정 추가와 같은 방식) ----------
const DAILY_WEEK = () => ({ 0: { mode: 'off' }, 1: { mode: 'any' }, 2: { mode: 'any' }, 3: { mode: 'any' }, 4: { mode: 'any' }, 5: { mode: 'any' }, 6: { mode: 'any' } });
// 교재를 붙인 일정의 포인트: 일정을 끝내면 일정 포인트 대신 붙은 교재 포인트(합)를 줘요. 다르면 알려줘요
function pointMismatch(bf, all = false) {
  const ids = linkIds(bf); if (!ids.length) return [];
  const mine = Number(bf.plan.points ?? 0) || 0; const seen = new Set();
  return state.schedules.filter((s) => ids.includes(s.id) && s.type !== 'leisure').map((s) => {
    const others = state.books.filter((b) => b.id !== bf.id && linkIds(b).includes(s.id)).reduce((n, b) => n + (Number(b.plan && b.plan.points) || 0), 0);
    return { title: s.title, want: Number(s.points ?? 0) || 0, got: others + mine, others };
  }).filter((x) => { const k = x.title + '|' + x.want + '|' + x.got; if ((all ? false : x.got >= x.want) || seen.has(k)) return false; seen.add(k); return true; });
}
function ptsBase(bf) {
  const m = pointMismatch({ ...bf, plan: { ...bf.plan, points: -1e9 } }, true)[0];
  return m ? Math.max(0, m.want - m.others) : 0;
}
// 저장 전에 미리: 회차 수와 끝나는 날
function previewEnd(bf) {
  const us = unitsFromForm(bf, 0); const orig = bf.id ? state.books.find((x) => x.id === bf.id) : null;
  const probe = { ...bf, id: bf.id || '_new', total: 9999, units: us, due: bf.plan.noDue ? '' : bf.due, plan: { ...bf.plan }, sessDone: orig ? orig.sessDone || 0 : Number(bf._sessDone) || 0, over: (orig && orig.over) || {} };
  if (!us.length || !bf.plan.on) return { total: us.reduce((n, u) => n + u.lessons.length, 0), last: '' };
  const map = computeAssign(probe, 'pack'); const ds = Object.keys(map).sort();
  return { total: us.reduce((n, u) => n + u.lessons.length, 0), last: ds[ds.length - 1] || '' };
}
function bookSteps(bf) {
  const daily = bf.kind === 'daily';
  const on = daily || (bf.plan && bf.plan.on);
  const st = bf.id ? [] : ['kind'];
  st.push('name');
  if (daily) st.push('amount', 'ahead', 'teacher', 'when');
  else {
    st.push('split');
    if (bf.split === 'session') st.push('units', 'extras', ...(bf.id ? [] : ['progress'])); // 목차(회차)로: 쪽수는 묻지 않아요
    else if (bf.split === 'page') st.push('pages'); // 쪽수로: 목차는 묻지 않아요
    st.push('due', 'teacher', 'plan', ...(on ? ['ahead', 'when'] : []));
  }
  if (on && !isLinked(bf.plan)) st.push('days');
  if (on) st.push('points');
  st.push('save');
  return st;
}
function bookInit(bf) {
  if (!bf.plan) bf.plan = { on: !bf.id, week: DEFAULT_WEEK(), extras: [], points: 0, camCheck: true, alarm: true, startDate: ymd() };
  // 예전에 등록한 교재: 문제집은 미리 하기가 열려 있었고, 매일 하는 교재는 닫혀 있었어요
  if (bf.id && typeof bf.plan.allowAhead !== 'boolean') bf.plan.allowAhead = bf.kind !== 'daily';
  if (!bf.plan.week) bf.plan.week = DEFAULT_WEEK();
  bf.plan.extras = uniqExtras(bf.plan.extras); // 띄어쓰기만 다른 같은 활동은 하나로
  if (bf.kind === 'daily') { bf.plan.on = true; if (!bf.daily) bf.daily = { per: 10, unit: '쪽', prefix: '', start: '' }; }
  if (bf._whenMode == null && bf.id) bf._whenMode = isLinked(bf.plan) ? 'sched' : 'new';
  if (bf.split == null && bf.id && bf.kind !== 'daily') bf.split = (bf.units || []).some((u) => (u.lessons || []).length) ? 'session' : 'page';
  const st = bookSteps(bf);
  if (!bf._step || !st.includes(bf._step)) bf._step = st[0];
  return st;
}
const BK_PTS = (bf) => `<h2 class="wz-q">하루 분량을 끝내면 몇 포인트 줄까요?</h2>
    <div class="row wrap wz-hints">${[...new Set([0, 5, 10, 20, 30, 50, Number(bf.plan.points ?? 0) || 0])].sort((a, b) => a - b).map((p) => `<button class="chip-sel big ${Number(bf.plan.points ?? 0) === p ? 'on' : ''}" data-act="bkPts" data-arg="${p}">${p}점</button>`).join('')}</div>
    ${pointsField(bf.plan)}`;
const BK_VIEWS = {
  kind: (bf) => `<h2 class="wz-q">어떤 교재인가요?</h2>
    <div class="col-btns wz-when">
      <button class="wz-opt ${bf.kind !== 'daily' ? 'on' : ''}" data-act="bfKind" data-arg=""><b>📚 문제집</b><span class="lbl">끝내는 날이 있고 목차가 있어요</span></button>
      <button class="wz-opt ${bf.kind === 'daily' ? 'on' : ''}" data-act="bfKind" data-arg="daily"><b>🔁 매일 하는 교재</b><span class="lbl">구몬이나 단어장처럼 매번 해야 하는 분량이 명확해요</span></button></div>`,
  ahead: (bf) => `<h2 class="wz-q">다음 날 분량을 미리 하는 걸 허용할까요?</h2><p class="lbl">허용하면 오늘 분량을 끝낸 뒤 아이가 다음 공부 날 분량을 미리 하고 "미리 했어요"로 보낼 수 있어요. 미리 한 날은 완료로 표시되고 번호도 그대로 이어져요.</p>
    <div class="col-btns wz-when"><button class="wz-opt ${bf.plan.allowAhead === true ? 'on' : ''}" data-act="bkAhead" data-arg="1"><b>⏩ 허용해요</b><span class="lbl">시간 날 때 미리 해 둘 수 있어요</span></button>
    <button class="wz-opt ${bf.plan.allowAhead === false ? 'on' : ''}" data-act="bkAhead" data-arg="0"><b>그날 분량만 해요</b><span class="lbl">학습지처럼 날마다 나눠 하는 게 중요할 때</span></button></div>`,
  name: (bf) => `<h2 class="wz-q">교재 이름을 적어 주세요</h2>
    <input id="b-name" class="inp big-inp" value="${esc(bf.name || '')}" placeholder="${bf.kind === 'daily' ? '예: 구몬 수학, 영단어장' : '예: 수학 개념서'}" maxlength="40" enterkeyhint="next">`,
  amount: (bf) => `<h2 class="wz-q">하루에 얼마나 하나요?</h2>${dailyFields(bf)}`,
  pages: (bf) => `<h2 class="wz-q">몇 쪽짜리 교재인가요?</h2>
    <div class="grid2">
      <div class="field"><label for="b-total">전체 쪽수</label><input id="b-total" class="inp big-inp" type="number" inputmode="numeric" min="1" value="${esc(bf.total || '')}" placeholder="180"></div>
      <div class="field"><label for="b-done">지금까지 한 쪽수</label><input id="b-done" class="inp big-inp" type="number" inputmode="numeric" min="0" value="${esc(bf.done || 0)}"></div>
    </div><p class="lbl">처음 시작하면 0으로 두세요.</p>`,
  due: (bf) => `<h2 class="wz-q">언제부터 시작할까요?</h2>${startField(bf.plan).replace('<label for="bf-startdate">언제부터 시작할까요?</label>', '')}
    <h2 class="wz-q">언제까지 끝낼까요?</h2>
    ${bf.split === 'session' ? `<div class="col-btns wz-when"><button class="wz-opt ${!bf.plan.noDue ? 'on' : ''}" data-act="bkNoDue" data-arg="0"><b>📅 날짜를 정할게요</b><span class="lbl">그날까지 회차를 고르게 나눠요</span></button>
      <button class="wz-opt ${bf.plan.noDue ? 'on' : ''}" data-act="bkNoDue" data-arg="1"><b>🔢 날짜 없이 회차대로</b><span class="lbl">하루 몇 회차씩 할지만 정하면, 쉬는 날·가족 일정을 빼고 언제 끝나는지 알려 줘요</span></button></div>` : ''}
    ${bf.plan.noDue && bf.split === 'session' ? `<h2 class="wz-q">하루에 몇 회차씩 할까요?</h2>
      <div class="row wrap wz-hints">${[1, 2, 3, 4, 5].map((n) => `<button class="chip-sel big ${(Number(bf.plan.perDay) || 1) === n ? 'on' : ''}" data-act="bkPerDay" data-arg="${n}">${n}회차</button>`).join('')}</div>
      <p class="lbl">단원평가처럼 무겁게 정한 것은 그만큼 여러 날에 나눠요. 끝나는 날은 마지막 화면에서 알려 줘요.</p>` : `
    <input id="b-due" class="inp big-inp" type="date" value="${esc(bf.due || '')}" min="${ymd()}">
    <div class="row wrap wz-hints">${[[30, '한 달 뒤'], [60, '두 달 뒤'], [90, '세 달 뒤']].map(([n, l]) => `<button class="chip-sel ${bf.due === addDays(ymd(), n) ? 'on' : ''}" data-act="bkDue" data-arg="${n}">${l}</button>`).join('')}</div>`}`,
  split: (bf) => `<h2 class="wz-q">계획을 어떻게 나눌까요?</h2>
    <div class="col-btns wz-when">
      <button class="wz-opt ${bf.split === 'session' ? 'on' : ''}" data-act="bfSplit" data-arg="session"><b>📑 목차(회차)로</b><span class="lbl">1-1, 1-2…처럼 하루에 한 회차씩 해요. 목차가 있는 문제집</span></button>
      <button class="wz-opt ${bf.split === 'page' ? 'on' : ''}" data-act="bfSplit" data-arg="page"><b>📄 쪽수로</b><span class="lbl">전체 쪽수를 끝낼 날까지 하루 몇 쪽씩 고르게 나눠요</span></button></div>`,
  units: (bf) => `<h2 class="wz-q">목차가 몇 가지 분류로 나뉘나요?</h2>${tocNumSection(bf)}`,
  extras: (bf) => `<h2 class="wz-q">단원마다 추가로 하는 것이 있나요?</h2><p class="lbl">단원이 끝날 때마다 하는 것을 골라요. 없으면 그냥 다음을 누르세요.</p>${extrasSection(bf)}`,
  progress: (bf) => { const us = unitsFromForm(bf, 0); const ss = us.length ? sessionsOf({ ...bf, total: 9999, units: us, plan: bf.plan }) : []; const v = Number(bf._sessDone) || 0;
    return `<h2 class="wz-q">어디까지 했나요?</h2><p class="lbl">처음 시작하면 그대로 두세요.</p>
    <select id="b-sessdone" class="inp big-inp"><option value="0">처음부터 시작해요</option>${ss.map((s, i) => `<option value="${i + 1}" ${v === i + 1 ? 'selected' : ''}>${esc(s.short)}까지 했어요</option>`).join('')}</select>`; },
  teacher: (bf) => { const t = bf.teacher || {}; return `<h2 class="wz-q">선생님이 오시나요?</h2><p class="lbl">방문 학습지·과외처럼 선생님이 오시는 날, 진도가 맞는지 확인 카드를 띄워 드려요.</p>
    <div class="row wrap wz-hints"><button class="chip-sel big ${!t.on ? 'on' : ''}" data-act="bfTeacher" data-arg="off">안 오세요</button>
    ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="chip-sel big ${t.on && Number(t.day) === d ? 'on' : ''}" data-act="bfTeacher" data-arg="${d}">${DAYS[d]}요일</button>`).join('')}</div>`; },
  plan: (bf) => `<h2 class="wz-q">공부하는 날마다 오늘 할 일에 넣을까요?</h2><p class="lbl">켜면 공부하는 날마다 그날 할 분량(회차나 쪽수)이 아이의 폰에 오늘 할 일로 떠요.</p>
    <div class="col-btns"><button class="wz-opt ${bf.plan.on ? 'on' : ''}" data-act="bkPlan" data-arg="1">네, 넣어 주세요</button><button class="wz-opt ${!bf.plan.on ? 'on' : ''}" data-act="bkPlan" data-arg="0">아니요, 진도만 기록할게요</button></div>`,
  when: (bf) => `${bf.kind === 'daily' ? `<h2 class="wz-q">언제부터 시작할까요?</h2>${startField(bf.plan).replace('<label for="bf-startdate">언제부터 시작할까요?</label>', '')}` : ''}
    <h2 class="wz-q">언제 할까요?</h2>
    <div class="col-btns wz-when">
      <button class="wz-opt ${bf._whenMode === 'sched' ? 'on' : ''}" data-act="bkWhen" data-arg="sched"><b>📌 이미 스케줄에 있어요</b><span class="lbl">넣어 둔 일정 시간에 이 교재를 해요</span></button>
      <button class="wz-opt ${bf._whenMode === 'new' ? 'on' : ''}" data-act="bkWhen" data-arg="new"><b>🆕 아직 스케줄에 없는 새 시간이에요</b><span class="lbl">다음 화면에서 요일과 시간을 정해요</span></button></div>
    ${bf._whenMode === 'sched' ? `<h2 class="wz-q">어떤 일정 시간에 할까요?</h2><p class="lbl">스케줄표에서 일정을 눌러 고르세요. 같은 이름의 일정은 요일이 달라도 한꺼번에 골라져요. 여러 개 고를 수 있어요.</p>${linkGrid(bf)}` : ''}`,
  days: (bf) => { const wk = bookWk(bf); return `<h2 class="wz-q">무슨 요일에 하나요?</h2>
    <div class="daybar wz-days">${[1, 2, 3, 4, 5, 6, 0].map((i) => `<button class="day ${wk.days.includes(i) ? 'on' : ''} ${i === 0 ? 'sun' : ''}" data-act="bkDay" data-arg="${i}" aria-pressed="${wk.days.includes(i)}">${DAYS[i]}</button>`).join('')}</div>
    ${wk.days.length ? `<h2 class="wz-q">몇 시에 하나요?</h2>${timeGrid(wk, ' 칠하지 않은 요일은 시간 없이 "그날 아무 때나" 해요.')}` : ''}`; },
  points: (bf) => {
    const ids = linkIds(bf); const hosts = state.schedules.filter((s) => ids.includes(s.id) && s.type !== 'leisure');
    if (!hosts.length) return BK_PTS(bf);
    // 기존 일정에 붙인 교재: 일정 점수 + 추가 포인트 (일정을 끝내면 이 합계만 줘요)
    const base = ptsBase(bf); const tot = Math.max(base, Number(bf.plan.points ?? 0) || 0);
    if (!bf._ptsInit) { bf._ptsInit = true; if (!(Number(bf.plan.points) >= base)) bf.plan.points = base; }
    const extra = tot - base; const name = [...new Set(hosts.map((s) => s.title))].join(', ');
    return `<h2 class="wz-q">하루 분량을 끝내면 몇 포인트 줄까요?</h2>
      <div class="note-box"><p>기존 입력한 일정 <b>${esc(name)}</b> 점수: <b>${base}점</b></p><p class="lbl">일정과 교재가 묶이면 일정 점수는 주지 않고, 교재를 끝냈을 때 아래 합계만 줘요. 미리 끝낸 날의 점수도 한 번만 받아요.</p></div>
      <h2 class="wz-q" style="font-size:18px">추가 포인트</h2>
      <div class="row wrap wz-hints">${[...new Set([0, 5, 10, 20, extra])].sort((x, y) => x - y).map((p) => `<button class="chip-sel big ${extra === p ? 'on' : ''}" data-act="bkPts" data-arg="${base + p}">+${p}점</button>`).join('')}</div>
      <p class="big" style="margin:14px 0">하루 분량을 끝내면 <b>${base}점 + ${extra}점 = ${tot}점</b></p>
      ${pointsField(bf.plan, true)}`; },
  save: (bf) => {
    const daily = bf.kind === 'daily'; const p = bf.plan || {}; const t = bf.teacher || {};
    const row = (l, v) => `<div class="wz-sum"><span class="lbl">${l}</span><b>${v}</b></div>`;
    const wk = [1, 2, 3, 4, 5, 6, 0].filter((d) => (p.week[d] || {}).mode !== 'off').map((d) => { const r = p.week[d]; return r.mode === 'time' ? `${DAYS[d]} ${esc(r.start || '')}~${esc(r.end || '')}` : `${DAYS[d]} 아무 때나`; }).join(', ');
    const links = [...new Set(linkIds(bf).map((id) => (state.schedules.find((x) => x.id === id) || {}).title).filter(Boolean))];
    const units = (bf._unitText ?? unitsToText(bf.units || [])).split('\n').filter((x) => x.trim() && !x.trim().startsWith('-')).length;
    return `<h2 class="wz-q">이대로 저장할까요?</h2>
      <div class="wz-sums">
      ${row('종류', daily ? '🔁 매일 하는 교재' : '📚 문제집')}
      ${row('이름', esc(bf.name || ''))}
      ${daily || p.on ? row('미리 하기', p.allowAhead ? '⏩ 허용' : '그날 분량만') : ''}
      ${daily ? row('하루 분량', `${esc(perText(bf.daily.per, bf.daily.unit || '쪽'))}${bf.daily.start ? ` · ${esc(bf.daily.prefix || '')} ${esc(bf.daily.start)}부터` : ''}`)
        : bf.split === 'session' ? (() => { const pe = previewEnd(bf); return row('목차', `모두 ${pe.total}회차`) + row('끝', bf.plan.noDue ? (pe.last ? `하루 ${Number(bf.plan.perDay) || 1}회차씩 · 이대로면 <b>${fmtMD(pe.last)}</b>에 끝나요` : '—') : fmtMD(bf.due)); })()
        : row('쪽수', `${esc(bf.total)}쪽 (지금 ${esc(bf.done || 0)}쪽)`) + row('끝낼 날', fmtMD(bf.due))}
      ${row('선생님', t.on ? `${DAYS[t.day]}요일에 오세요` : '안 오세요')}
      ${daily || p.on ? row('시작', fmtMD(p.startDate || ymd())) + row('언제', links.length ? links.map((x) => `📌 ${esc(x)} 시간에`).join(', ') : wk || '—') + row('포인트', `${p.points ?? 0}점${p.camCheck && isPremium() ? ' · 📷 사진 확인' : ''}`) : row('오늘 할 일', '안 넣어요 (진도만 기록)')}
      </div>
      ${bf._sib ? `<div class="card fit-ask" role="alert">
        <h2>📚 예전에 ${esc(bf._sib.kidName)}가 했던 ${esc(bf._sib.bookName)}이네요</h2>
        <p>그때 등록한 정답지(정답 ${bf._sib.count}개)를 불러올까요?</p>
        <button class="btn primary full" data-act="sibKey" data-arg="yes">불러오기</button>
        <button class="btn soft full" data-act="sibKey" data-arg="no">새로 올릴게요</button>
      </div>` : ''}
      ${bf.id ? '<button class="btn ghost full" data-act="bookDelete">이 교재 지우기</button>' : ''}`;
  }
};
// 이미 있는 일정을 주간 스케줄표에서 눌러 고르기
function linkGrid(bf) {
  const R = 12; const ORD = [1, 2, 3, 4, 5, 6, 0];
  const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
  const hosts = state.schedules.filter((x) => x.type !== 'leisure' && x.kind !== 'school' && (!x.until || x.range) && x.start && (x.days || []).length);
  if (!hosts.length) return '<p class="lbl">아직 넣어 둔 일정이 없어요. 이전으로 가서 "새 시간"을 골라 주세요.</p>';
  const ids = linkIds(bf);
  let lo = 24 * 60, hi = 0;
  hosts.forEach((x) => { lo = Math.min(lo, Math.floor(toMin(x.start) / 60) * 60); hi = Math.max(hi, Math.ceil(toMin(x.end || x.start) / 60) * 60 || toMin(x.start) + 60); });
  lo = Math.min(lo, 14 * 60); hi = Math.max(hi, lo + 4 * 60);
  const picked = [...new Set(hosts.filter((x) => ids.includes(x.id)).map((x) => x.title))];
  const cols = ORD.map((d) => {
    const items = hosts.filter((x) => x.days.includes(d)).map((x) => ({ x, a: toMin(x.start), b: Math.max(toMin(x.end || '') || toMin(x.start) + 30, toMin(x.start) + 30) })).sort((p, q) => p.a - q.a);
    const lanes = []; items.forEach((it) => { let l = lanes.findIndex((end) => end <= it.a); if (l < 0) { l = lanes.length; lanes.push(0); } lanes[l] = it.b; it.l = l; });
    const n = Math.max(1, lanes.length);
    return `<div class="tg-col on lk-col">${items.map((it) => { const on = ids.includes(it.x.id); return `<button class="lk-blk ${on ? 'on' : ''}" data-act="bfLink" data-arg="${esc(it.x.title)}" style="top:${(it.a - lo) / 15 * R}px;height:${(it.b - it.a) / 15 * R - 2}px;left:calc(${(it.l / n) * 100}% + 1px);width:calc(${100 / n}% - 2px)" aria-pressed="${on}">${on ? '✓ ' : ''}${esc(it.x.title)}</button>`; }).join('')}</div>`;
  }).join('');
  return `<div class="wz-thead"><div class="wz-times">${picked.length ? picked.map((t) => `<span class="set"><b>📌</b> ${esc(t)}</span>`).join('') : '<span>아직 안 골랐어요</span>'}</div>
      <div class="tg-head"><span></span>${ORD.map((d) => `<span class="on ${d === 0 ? 'sun' : ''}">${DAYS[d]}</span>`).join('')}</div></div>
    <div class="tg lk-grid" style="--row:${R}px"><div class="tg-body" style="height:${(hi - lo) / 15 * R}px">
      <div class="tg-hours">${[...Array((hi - lo) / 60)].map((_, i) => `<span style="top:${i * 4 * R}px">${(lo / 60 + i) % 24}시</span>`).join('')}</div>${cols}</div></div>`;
}
// 요일·시간표 칸 상태 (plan.week ↔ 고른 요일 + 칠한 시간)
function bookWk(bf) {
  if (!bf._wk && !bf.id && bf.kind !== 'daily') bf._wk = { days: [], dayTimes: {} }; // 새 문제집은 빈 표에서 시작
  if (!bf._wk) {
    const w = bf.plan.week || {}; const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => w[d] && w[d].mode !== 'off');
    const dayTimes = {}; days.forEach((d) => { if (w[d].mode === 'time' && w[d].start) dayTimes[d] = { start: w[d].start, end: w[d].end || w[d].start }; });
    bf._wk = { days, dayTimes };
  }
  return bf._wk;
}
function wkToPlan(bf) {
  if (!bf._wk) return;
  const { days, dayTimes } = bf._wk; const week = {};
  for (let d = 0; d < 7; d++) week[d] = !days.includes(d) ? { mode: 'off' } : dayTimes[d] ? { mode: 'time', start: dayTimes[d].start, end: dayTimes[d].end } : { mode: 'any' };
  bf.plan.week = week;
}
function bookCheck(bf, step) {
  if (step === 'ahead' && typeof bf.plan.allowAhead !== 'boolean') return '미리 하기를 허용할지 골라 주세요.';
  if (step === 'when') { if (!bf._whenMode) return '이미 스케줄에 있는지, 새 시간인지 골라 주세요.'; if (bf._whenMode === 'sched' && !isLinked(bf.plan)) return '어떤 일정 시간에 할지 골라 주세요.'; }
  const p = bf.plan;
  if (step === 'name' && !(bf.name || '').trim()) return '교재 이름을 적어 주세요.';
  if (step === 'amount' && !(Number(bf.daily.per) > 0) && !isTextPer(bf.daily.per)) return '하루 분량을 넣어 주세요.';
  if (step === 'pages') { if (!(Number(bf.total) > 0)) return '전체 쪽수를 숫자로 넣어 주세요.'; if (Number(bf.done) > Number(bf.total)) return '지금까지 한 쪽수가 전체 쪽수보다 많아요.'; }
  if (step === 'split' && !bf.split) return '목차(회차)로 할지, 쪽수로 할지 골라 주세요.';
  if (step === 'due' && !bf.due && !(bf.plan.noDue && bf.split === 'session')) return '끝낼 날짜를 정해 주세요.';
  if (step === 'units' && bf.split === 'session') { const us = unitsFromForm(bf, 0); if (!us.length) return state.ui.bookForm && state.ui.bookForm._toc2 && !Number(state.ui.bookForm._toc2.lv) ? '목차가 몇 가지 분류로 나뉘는지 먼저 골라 주세요.' : '몇 회차인지 숫자로 넣어 주세요.'; const nl = us.find((u) => !(u.lessons || []).length); if (nl) return `'${nl.name}' 단원의 회차를 적어 주세요. 예) 1-1~1-5`; }
  if (step === 'units' && missingStart(bf._unitText || '')) return `'${missingStart(bf._unitText).replace(' (시작 쪽?)', '').replace(/\s*\(\d+회차\)$/, '')}' 단원의 시작 쪽을 적어 주세요.`;
  if (step === 'units' && (bf._unitText || '').trim() && !unitsFromForm(bf, Number(bf.total)).length) return '단원은 "단원 이름 시작쪽" 형식으로 한 줄에 하나씩 적어 주세요.';
  if (step === 'days') {
    wkToPlan(bf);
    if (!Object.values(p.week).some((r) => r.mode !== 'off')) return '하는 요일을 하루 이상 정해 주세요.';
    const bad = Object.entries(p.week).find(([, r]) => r.mode === 'time' && !r.start);
    if (bad) return `${DAYS[bad[0]]}요일 시작 시간을 넣어 주세요.`;
  }
  return '';
}
function bookForm() {
  const bf = state.ui.bookForm;
  const st = bookInit(bf); const i = Math.max(0, st.indexOf(bf._step));
  return `
    <div class="wz-top">
      <div class="row between"><button class="back" data-act="bookCancel" aria-label="닫기">${icon.back}</button><h1 class="grow">${bf.id ? '교재 수정' : '교재 등록'}</h1><span class="lbl">${i + 1} / ${st.length}</span></div>
      <div class="wz-prog"><div style="width:${((i + 1) / st.length) * 100}%"></div></div>
    </div>
    <div class="wz-body">${BK_VIEWS[st[i]](bf)}<p class="err" id="b-err" hidden></p></div>
    <div class="wz-nav">
      ${i > 0 ? '<button class="btn soft" data-act="bkPrev">← 이전</button>' : '<span></span>'}
      ${st[i] === 'save' ? '<button class="btn primary" data-act="bookSave">💾 저장하기</button>' : `<button class="btn primary" data-act="bkNext">${st[i + 1] === 'save' ? '다 했어요 →' : '다음 →'}</button>`}
    </div>`;
}
function readBookForm() {
  const bf = state.ui.bookForm; const g = (id) => document.getElementById(id);
  if (g('b-name')) bf.name = g('b-name').value;
  if (g('b-total')) { bf.total = g('b-total').value; bf.done = g('b-done').value; }
  if (g('b-due')) bf.due = g('b-due').value;
  if (g('b-sessdone')) bf._sessDone = Number(g('b-sessdone').value) || 0;
  if (g('d-per')) { bf.daily = { ...(bf.daily || {}), per: g('d-per').value, prefix: g('d-prefix').value.trim(), start: g('d-start').value }; }
  readPlanForm(bf);
  if (bf._wk) wkToPlan(bf);
  return bf;
}

function bookHandlers() {
  const handlers = {
    bookCancel: () => { state.ui.bookForm = null; rerender(); },
    bkNext: () => {
      const bf = readBookForm(); const st = bookSteps(bf); const i = st.indexOf(bf._step);
      const m = bookCheck(bf, bf._step);
      if (m) { const e = document.getElementById('b-err'); e.textContent = m; e.hidden = false; e.scrollIntoView({ block: 'center' }); return; }
      bf._step = st[Math.min(st.length - 1, i + 1)]; rerender(); window.scrollTo(0, 0);
    },
    bkPrev: () => { const bf = readBookForm(); const st = bookSteps(bf); bf._step = st[Math.max(0, st.indexOf(bf._step) - 1)]; rerender(); window.scrollTo(0, 0); },
    bkWhen: (el) => { const bf = readBookForm(); bf._whenMode = el.dataset.arg; if (bf._whenMode === 'new') { bf.plan.links = []; delete bf.plan.link; } rerender(); },
    bkDay: (el) => { const bf = readBookForm(); const wk = bookWk(bf); const d = Number(el.dataset.arg); if (wk.days.includes(d)) { wk.days = wk.days.filter((x) => x !== d); delete wk.dayTimes[d]; } else wk.days = [...wk.days, d]; wkToPlan(bf); rerender(); },
    bfSplit: (el) => { const bf = readBookForm(); bf.split = el.dataset.arg; rerender(); },
    bkAhead: (el) => { const bf = readBookForm(); bf.plan.allowAhead = el.dataset.arg === '1'; rerender(); },
    bkPlan: (el) => { const bf = readBookForm(); bf.plan.on = el.dataset.arg === '1'; rerender(); },
    bkNoDue: (el) => { const bf = readBookForm(); bf.plan.noDue = el.dataset.arg === '1'; if (bf.plan.noDue) bf.due = ''; rerender(); },
    bkPerDay: (el) => { const bf = readBookForm(); bf.plan.perDay = Number(el.dataset.arg); rerender(); },
    bkDue: (el) => { const bf = readBookForm(); bf.due = addDays(ymd(), Number(el.dataset.arg)); rerender(); },
    bkPts: (el) => { const bf = readBookForm(); bf.plan.points = Number(el.dataset.arg); rerender(); },
    bfKind: (el) => { const bf = readBookForm(); const k = el.dataset.arg || undefined; if (k === bf.kind) return; bf.kind = k; bf.plan = { ...(bf.plan || {}), on: true, startDate: (bf.plan && bf.plan.startDate) || ymd(), points: (bf.plan && bf.plan.points) ?? 0, camCheck: true, week: k === 'daily' ? DAILY_WEEK() : DEFAULT_WEEK() }; rerender(); },
    bfUnit: (el) => { const bf = readBookForm(); bf.daily = { ...(bf.daily || {}), unit: el.dataset.arg }; rerender(); },
    bfTeacher: (el) => { const bf = readBookForm(); bf.teacher = el.dataset.arg === 'off' ? { on: false } : { on: true, day: Number(el.dataset.arg) }; rerender(); },
    sibKey: (el) => { const bf = readBookForm(); bf._sibUse = el.dataset.arg === 'yes'; if (!bf._sibUse) bf._sib = null; else bf._sib = { ...bf._sib }; handlers.bookSave(); },
    tightFix: (el) => {
      const bf = readBookForm(); const t = bf._tight; if (!t) return;
      if (el.dataset.arg === 'due' && t.suggest) { bf.due = t.suggest; const di = document.getElementById('b-due'); if (di) di.value = t.suggest; }
      const k = el.dataset.arg;
      if (k !== 'due') bf.plan.pace = 'tight'; // 목표일에 맞추기
      if (k === 'fine' || k === 'easy') {
        const ok = Math.round(t.need * (k === 'easy' ? 1.25 : 1) * 10) / 10;
        if (ok > (Number(kidDoc().capOk) || 0)) saveKidFields(state.kid, { capOk: ok }).catch(() => {});
      }
      bf._tightOk = true; bf._tight = null;
      handlers.bookSave();
    },
    kidGrade: async (el) => { try { await saveKidFields(state.kid, { grade: Number(el.value) || null }); toast('학년을 저장했어요'); } catch (e) { toast('저장하지 못했어요'); } },
    bookSave: async () => {
      const bf = readBookForm();
      { const mm = pointMismatch(bf); if (mm.length && !confirm(mm.map((x) => `기존 입력한 일정 '${x.title}'은(는) ${x.want}점인데, 이대로 저장하면 끝냈을 때 ${x.got}점으로 줄어요.`).join('\n') + '\n그대로 저장할까요?')) return; }
      if (bf.kind === 'daily') {
        const err = document.getElementById('b-err');
        const fail = (m) => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'center' }); };
        if (!(bf.name || '').trim()) return fail('교재 이름을 적어주세요.');
        if (!(Number(bf.daily.per) > 0) && !isTextPer(bf.daily.per)) return fail('하루 분량을 넣어주세요.');
        const linked = linkIds(bf).length;
        if (!linked && !Object.values(bf.plan.week).some((r) => r.mode !== 'off')) return fail('하는 요일을 하루 이상 정해주세요.');
        const bad = !linked && Object.entries(bf.plan.week).find(([, r]) => r.mode === 'time' && !r.start);
        if (bad) return fail(`${DAYS[bad[0]]}요일 시작 시간을 넣어주세요.`);
        const data = { name: bf.name, total: 1, done: 0, due: '', kind: 'daily', daily: { per: isTextPer(bf.daily.per) ? String(bf.daily.per).trim() : Number(bf.daily.per), unit: bf.daily.unit || '쪽', prefix: bf.daily.prefix || '', start: Number(bf.daily.start) || 0 }, teacher: bf.teacher, plan: { ...bf.plan, on: true } };
        try { const bid = await saveBook(data, bf.id); state.ui.bookForm = null; if (bid) warnOverlap('bk_' + bid); toast('저장했어요. 요일마다 하루 분량을 오늘 할 일에 넣었어요'); rerender(); }
        catch (e) { console.error(e); fail('저장하지 못했어요. 인터넷 연결을 확인해 주세요.'); }
        return;
      }
      const data = { name: bf.name || '', total: bf.total, done: bf.done, due: bf.due, teacher: bf.teacher };
      const err = document.getElementById('b-err');
      const fail = (m) => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'center' }); };
      if (!data.name.trim()) return fail('교재 이름을 적어주세요.');
      const bySession = bf.split === 'session';
      if (bySession) { // 회차로: 쪽수는 안 물어요. 쪽이 적힌 단원이 있으면 그보다 넉넉하게
        const us = unitsFromForm(bf, 0);
        data.total = Math.max(Number(bf.total) || 0, ...us.map((u) => (u.start || 0) + 10), 1); data.done = 0;
        if (!us.some((u) => (u.lessons || []).length)) return fail('몇 회차인지 숫자로 넣어 주세요.');
      } else { bf._unitText = ''; delete bf._toc2; } // 쪽수로: 목차는 쓰지 않아요
      if (!(Number(data.total) > 0)) return fail('전체 쪽수를 숫자로 넣어주세요.');
      if (Number(data.done) > Number(data.total)) return fail('지금 한 쪽수가 전체 쪽수보다 많아요.');
      if (bySession && bf.plan.noDue) data.due = '';
      else if (!data.due) return fail('끝낼 날짜를 정해주세요.');
      { const miss = missingStart(bf._unitText || ''); if (miss) return fail(`'${miss.replace(' (시작 쪽?)', '').replace(/\s*\(\d+회차\)$/, '')}' 단원의 시작 쪽을 적어 주세요.`); }
      data.units = unitsFromForm(bf, Number(data.total));
      if ((bf._unitText || '').trim() && !data.units.length) return fail('단원은 "단원 이름 시작쪽" 형식으로 한 줄에 하나씩 적어주세요.');
      if (bf.plan && bf.plan.on) {
        if (!Object.values(bf.plan.week).some((r) => r.mode !== 'off')) return fail('공부할 요일을 하루 이상 정해주세요.');
        const bad = Object.entries(bf.plan.week).find(([, r]) => r.mode === 'time' && !r.start);
        if (bad) return fail(`${DAYS[bad[0]]}요일 시작 시간을 넣어주세요.`);
        bf.plan.pps = autoPps({ ...bf, total: Number(data.total), done: Number(data.done), units: data.units, plan: bf.plan });
      }
      data.plan = bf.plan;
      const orig = bf.id ? state.books.find((x) => x.id === bf.id) : null;
      if (bf.plan && bf.plan.on && (!orig || !(orig.plan && orig.plan.on) || JSON.stringify(orig.units) !== JSON.stringify(data.units) || JSON.stringify(orig.plan.extras) !== JSON.stringify(bf.plan.extras))) {
        if (orig && orig.plan && orig.plan.on && (orig.sessDone || 0) > 0) { // 이미 한 회차는 제목으로 찾아 그대로 두어요
          const rm = remapSessions(orig, { ...orig, total: Number(data.total), units: data.units, plan: { ...orig.plan, ...bf.plan } });
          data.sessDone = rm.sessDone; data._remap = rm.map;
        } else {
          const ss = sessionsOf({ ...bf, total: Number(data.total), units: data.units, startDone: Number(data.done) });
          data.sessDone = ss.filter((x) => x.page > 0 && x.page <= Number(data.done)).length;
        }
      }
      if (bySession && !bf.id) data.sessDone = Number(bf._sessDone) || 0; // 새 교재: "어디까지 했나요"에서 고른 회차
      let packed = 0;
      if (bf.plan && bf.plan.on) {
        const probe = { ...bf, id: bf.id || '_new', total: Number(data.total), done: Number(data.done), units: data.units, due: data.due, plan: { ...bf.plan }, sessDone: data.sessDone ?? (orig ? orig.sessDone || 0 : 0), over: orig ? orig.over || {} : {} };
        const fc = fitCheck(probe);
        if (fc.over) packed = Math.ceil(fc.left / Math.max(1, fc.days));
        bf.plan.fit = 'pack';
        delete bf.plan.ptsPerW; bf.plan.ptsBase = dayBase({ ...probe, plan: { ...bf.plan } }); data.plan = bf.plan; // 하루 평균 분량 (이틀치 이상을 하면 점수도 그만큼)
        // 아이 속도·학년에 비해 빠듯한 목표면 먼저 물어봐요 (빠듯 속도를 고른 경우는 묻지 않아요)
        bf._tight = null; // 공부량이 빠듯한지 묻지 않아요 (끝낼 날짜에 맞춰 고르게 나눠요)
      }
      // 새 교재면 형제가 예전에 쓴 같은 교재의 정답지가 있는지 먼저 물어봐요
      if (!bf.id && !bf._sibAsked && state.kids.length > 1) {
        const norm = (x) => String(x || '').replace(/\s+/g, '').toLowerCase();
        for (const k of state.kids.filter((x) => x.id !== state.kid)) {
          const [books, keys] = await Promise.all([readKidCol(k.id, 'books'), readKidCol(k.id, 'keys')]);
          const hit = books.find((x) => norm(x.name) === norm(data.name) && keys.some((y) => y.id === x.id));
          if (hit) {
            const key = keys.find((y) => y.id === hit.id);
            bf._sib = { kidId: k.id, kidName: k.name, bookName: hit.name, bookId: hit.id, key, count: Object.values(key.answers || {}).reduce((n, m) => n + Object.keys(m).length, 0) };
            bf._sibAsked = true; rerender(); setTimeout(() => document.querySelector('.fit-ask')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80); return;
          }
        }
        bf._sibAsked = true;
      }
      const endAt = bySession && bf.plan.noDue ? previewEnd(bf).last : '';
      if (bySession && bf.plan.noDue) { // 날짜 없이 회차대로: 처음 계산한 끝나는 날을 목표일로 (설정을 바꿨을 때만 다시 정해요)
        const o = orig && orig.plan ? orig.plan : {};
        const same = orig && o.noDue && o.goal && Number(o.perDay || 1) === Number(bf.plan.perDay || 1) && JSON.stringify(orig.units) === JSON.stringify(data.units) && JSON.stringify(o.extras || []) === JSON.stringify(bf.plan.extras || []) && JSON.stringify(o.extraW || {}) === JSON.stringify(bf.plan.extraW || {});
        bf.plan.goal = same ? o.goal : endAt; data.plan = bf.plan;
      } else if (bf.plan) delete bf.plan.goal;
      try { const remap = data._remap; delete data._remap; const bid = await saveBook(data, bf.id); if (remap && bid) await remapBookComps(bid, remap);
        if (bid && bf._sib && bf._sibUse) { const { id: _x, ...kd } = bf._sib.key; await setKidDoc(state.kid, 'keys', bid, { ...kd, from: bf._sib.kidName }); toast(`${bf._sib.kidName}의 정답지를 불러왔어요`); } state.ui.bookForm = null; if (bid) warnOverlap('bk_' + bid); toast(endAt ? `저장했어요. 이대로면 ${fmtMD(endAt)}에 끝나요` : bf.plan && bf.plan.on ? (!(data.units || []).length ? `저장했어요. ${fmtMD(data.due)}까지 하루 약 ${Math.ceil((Number(data.total) - Number(data.done)) / Math.max(1, fitCheck({ ...bf, id: bf.id || '_new', total: Number(data.total), done: Number(data.done), units: [], due: data.due, plan: bf.plan, sessDone: 0, over: {} }).days))}쪽씩 넣었어요` : packed > 1 ? `저장했어요. ${fmtMD(data.due)}까지 끝내려고 하루 분량을 늘렸어요 (하루 최대 ${packed}회차)` : '저장했어요. 메인 스케줄에 회차를 넣었어요') : '저장했어요'); rerender(); }
      catch (e) { console.error(e); fail('저장하지 못했어요. 인터넷 연결을 확인해 주세요.'); }
    },
    delBook: async (el) => {
      const b = state.books.find((x) => x.id === el.dataset.arg); if (!b) return;
      if (!confirm(`'${b.name}' 교재를 지울까요? 진도 기록도 함께 지워져요.`)) return;
      try { await deleteBook(b.id); toast('지웠어요'); rerender(); } catch (e) { toast('지우지 못했어요'); }
    },
    bookDelete: async () => {
      const bf = state.ui.bookForm;
      if (!confirm(`'${bf.name}' 교재를 지울까요? 진도 기록도 함께 지워져요.`)) return;
      try { await deleteBook(bf.id); state.ui.bookForm = null; toast('지웠어요'); rerender(); } catch (e) { toast('지우지 못했어요'); }
    }
  };
  return handlers;
}

// 하루 마무리: 저녁 8시부터 오늘 못 한 것을 어떻게 할지 정해요
function reviewCard() {
  const today = ymd();
  const now = new Date();
  if (now.getHours() < 20 && !state.ui.reviewOpen) return '';
  const list = reviewable(itemsFor(today));
  if (!list.length) return '';
  const def = reviewDefault();
  const label = (i) => i.title.replace(/^📌 /, '');
  // 확인을 누르면 접어 둬요 (이 기기에서 그날만)
  if (revFolded(today)) return `<div class="card review-card folded"><div class="row between"><h2>🌙 오늘 못 한 것 ${list.length}개</h2><button class="btn soft small" data-act="revFold" data-arg="0">다시 보기</button></div></div>`;
  return `<div class="card review-card">
    <div class="row between"><h2>🌙 오늘 못 한 것 ${list.length}개</h2>${state.ui.reviewOpen && now.getHours() < 20 ? '<button class="btn ghost small" data-act="reviewToggle">닫기</button>' : ''}</div>
    <p class="lbl">하루가 끝나기 전에 정해 주세요. 남기면 내일 할 일에 📌 밀린 숙제로 떠요.</p>
    ${list.map((i) => { const v = reviewOf(today, i.key); return `<div class="rv-row"><p class="grow">${esc(label(i))}</p>
      <div class="mini-seg"><button class="${v === 'carry' ? 'on' : ''}" data-act="revSet" data-arg="${esc(i.key)}|carry">남기기</button><button class="${v === 'skip' ? 'on' : ''}" data-act="revSet" data-arg="${esc(i.key)}|skip">넘어가기</button></div></div>`; }).join('')}
    <div class="row"><button class="btn soft small grow" data-act="revAll" data-arg="carry">모두 남기기</button><button class="btn soft small grow" data-act="revAll" data-arg="skip">모두 넘어가기</button></div>
    <p class="lbl rv-def">정하지 않은 것은 자정에 <b>${def === 'carry' ? '밀린 숙제로 남겨요' : '넘어가요'}</b>.</p>
    <button class="btn primary full" data-act="revFold" data-arg="1">확인</button>
  </div>`;
}
const revKey = (d) => `sb_rvfold_${state.kid}_${d}`;
function revFolded(d) { try { return localStorage.getItem(revKey(d)) === '1'; } catch (e) { return !!(state.ui._rvFold || {})[d]; } }
// 선생님 오시는 날: 진도·번호 확인
function teacherCard() {
  const today = ymd(); const wd = parseYmd(today).getDay();
  const bs = state.books.filter((b) => b.teacher && b.teacher.on && Number(b.teacher.day) === wd && b.teacherSeen !== today);
  if (!bs.length) return '';
  return bs.map((b) => {
    const daily = isDaily(b) && ((b.daily || {}).start || Object.keys(b.resets || {}).length);
    let nd = today; for (let g = 0; g < 14 && !isStudyDay(b, nd); g++) nd = addDays(nd, 1);
    const r = daily ? dailyRange(b, nd) : null;
    return `<div class="card teacher-card">
      <h2>👩‍🏫 오늘 ${esc(b.name)} 선생님 오시는 날</h2>
      ${daily ? `<p>${fmtMD(nd)}부터 할 번호: <b>${esc(r.label)}</b><br>선생님이 주신 교재와 맞나요?</p>
        <div class="row"><input id="tc-${esc(b.id)}" class="inp grow" type="number" inputmode="numeric" placeholder="새 시작 번호" value="${r.from || ''}"><button class="btn soft" data-act="teacherSet" data-arg="${esc(b.id)}|${nd}">번호 바꾸기</button></div>
        <button class="btn primary full" data-act="teacherOk" data-arg="${esc(b.id)}">맞아요</button>`
        : `<p>선생님이 진도나 분량을 바꾸셨으면 교재를 고쳐 주세요.</p>
        <div class="row"><button class="btn soft grow" data-act="editBook" data-arg="${esc(b.id)}">교재 고치기</button><button class="btn primary grow" data-act="teacherOk" data-arg="${esc(b.id)}">그대로예요</button></div>`}
    </div>`;
  }).join('');
}

// 아이의 폰 알림이 꺼져 있을 때
function kidPushCard() {
  const off = kidPushOff(); if (!off.length) return '';
  const why = { denied: '폰 설정에서 알림이 꺼져 있어요. 아이의 폰 설정 → 알림 → 스케줄버디에서 켜 주세요.', off: '아직 알림을 켜지 않았어요. 아이 앱 오늘 탭의 "알림 켜기"를 눌러 주세요.', 'need-home': '홈 화면 아이콘이 아닌 Safari로 열고 있어요. 홈 화면 아이콘으로 열어야 알림이 와요.', unsupported: '이 기기는 알림을 받을 수 없어요.' };
  return `<div class="card warn-card"><h2>🔕 ${esc(childName())} 폰 알림이 꺼져 있어요</h2>
    ${off.map((d) => `<p class="lbl">${esc(d.device || '아이의 폰')} · ${why[d.pushState] || '알림을 받을 수 없어요.'}</p>`).join('')}
    <p class="lbl">이대로면 공부 시작·놀이 끝 알림을 못 받아요. 아이 앱을 다시 열면 이 안내가 새로 확인돼요.</p></div>`;
}

// ---------- 연결·설정 ----------
function parentPushCard() {
  const st = pushStatus();
  if (st === 'on') return '<div class="card row between" style="flex-direction:row"><div><h2>내 폰 알림</h2><p class="lbl">위시리스트, 보상 요청, 숙제 완료, 학원 도착을 알려드려요</p></div><span class="chip green">켜짐</span></div>';
  const txt = {
    off: '아이가 위시리스트를 보내거나, 보상을 요청하거나, 숙제를 끝내거나, 학원에 도착하면 이 기기로 알려드려요.',
    'need-home': '아이폰은 Safari 공유 버튼 → "홈 화면에 추가"를 한 뒤, 홈 화면 아이콘으로 열어야 알림을 받을 수 있어요. (부모 계정으로 다시 로그인해 주세요)',
    denied: '이 기기에서 알림이 꺼져 있어요. 폰 설정이나 브라우저 설정에서 알림을 허용해 주세요.',
    unsupported: '이 브라우저는 알림을 받을 수 없어요.'
  }[st];
  return `<div class="card push-card"><h2>내 폰으로 알림 받기</h2><p class="lbl">${txt}</p>${st === 'off' ? '<button class="btn primary full" data-act="pushOn">알림 켜기</button>' : ''}</div>`;
}

function moreTab(ctx) {
  const kids = state.members.filter((m) => m.role === 'child' && (m.kidId === state.kid || (!m.kidId && state.kids.length === 1)));
  const parents = state.members.filter((m) => m.role === 'parent');
  const inv = state.invite && state.invite.role !== 'parent' && state.invite.kidId === state.kid ? state.invite : null;
  const invLeft = inv ? Math.max(0, Math.ceil((inv.expiresAt - Date.now()) / 60000)) : 0;
  return `
    ${parentPushCard()}
    <div class="card">
      <div class="row between"><h2>${esc(childName())} 학년</h2>
        <select id="kid-grade" class="inp" style="width:auto;height:42px" aria-label="학년" data-change="kidGrade">
          <option value="">선택</option>${[1, 2, 3, 4, 5, 6].map((g) => `<option value="${g}" ${Number(kidDoc().grade) === g ? 'selected' : ''}>초등 ${g}학년</option>`).join('')}${[7, 8, 9].map((g) => `<option value="${g}" ${Number(kidDoc().grade) === g ? 'selected' : ''}>중학 ${g - 6}학년</option>`).join('')}
        </select></div>
      <p class="lbl">교재 계획을 짤 때, 아이 학년과 지금까지 한 속도를 보고 목표가 빠듯한지 알려줘요.</p>
    </div>
    ${planCard()}
    <div class="card">
      <div class="row between"><h2>${esc(childName())} 폰 연결</h2><span class="chip ${kids.length ? '' : 'gray'}">${kids.length ? kids.length + '대 연결됨' : '아직 없음'}</span></div>
      ${inv && invLeft > 0 ? `
        <div class="code-box"><p class="lbl">아이 기기에서 이 숫자를 넣어주세요</p>
          <div class="code" aria-label="연결 코드">${esc(inv.code)}</div>
          <p class="lbl">${invLeft}분 동안 쓸 수 있어요 · 한 번만 쓸 수 있어요</p></div>
        <button class="btn ghost full small" data-act="newCode" data-arg="child">새 코드 만들기</button>`
      : `<p class="lbl">아이 기기에서 먼저 이 앱을 <b>홈 화면에 추가</b>한 다음, 그 아이콘으로 열어 '아이 기기 연결하기'를 누르고 여기서 만든 숫자를 넣어주세요.</p>
        <button class="btn primary full" data-act="newCode" data-arg="child">${esc(childName())} 폰 연결 코드 만들기</button>`}
      ${kids.map((m) => `
        <div class="list-item"><div class="grow">${state.ui.renameDev === m.id
            ? `<div class="row"><input id="dev-name" class="inp grow" value="${esc(m.device || '')}" maxlength="20" placeholder="예: 정연 아이폰"><button class="btn primary small" data-act="devNameSave" data-arg="${esc(m.id)}">저장</button></div>`
            : `<button class="dev-name" data-act="devNameEdit" data-arg="${esc(m.id)}"><b>${esc(m.device || '아이 기기')}</b> <span class="lbl">✏️ 이름 바꾸기</span></button>`}
          <p class="lbl">${m.joinedAt && m.joinedAt.toDate ? '연결: ' + fmtMD(m.joinedAt.toDate()) + ' ' + m.joinedAt.toDate().toTimeString().slice(0, 5) : '방금 연결됨'}</p></div>
          <button class="btn ghost small" data-act="removeMember" data-arg="${esc(m.id)}">연결 끊기</button></div>`).join('')}
    </div>
    <div class="card">
      <h2>함께 보는 보호자</h2>
      ${parents.map((m) => `<div class="list-item"><div class="grow"><p class="big">${esc(m.nick || m.name || '보호자')}</p><p class="lbl">${esc(m.device || '')}</p></div>
        ${m.id === state.user.uid ? '<span class="chip gray">나</span>' : ''}</div>`).join('')}
      <button class="btn soft full" data-act="goHomeSettings">가족 설정 (보호자 초대·픽업 담당·처음부터 다시)</button>
    </div>
    ${!isStandalone() ? '<div class="card"><h2>홈 화면에 추가하기</h2><p class="lbl">아이폰: Safari 아래쪽 공유 버튼 → "홈 화면에 추가". 안드로이드: 크롬 메뉴(⋮) → "홈 화면에 추가".</p></div>' : ''}
    <button class="link-btn" data-act="logout">로그아웃</button>`;
}

// 다른 아이에게 확인할 것이 있으면 이름 옆에 작은 점
function otherKidAlert() {
  const sum = state.sum || {};
  return state.kids.some((k) => {
    if (k.id === state.kid) return false;
    const S = sum[k.id]; if (!S) return false;
    const today = ymd();
    return (S.requested || 0) + (S.wishes || 0) + S.comps.filter((c) => c.date === today && c.status === 'done').length + S.tasks.filter((t) => t.date === today && t.status === 'done').length > 0;
  });
}
