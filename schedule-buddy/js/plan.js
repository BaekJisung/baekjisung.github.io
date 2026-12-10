// 달력·가족 일정, 한 주 보기, 교재 단원별 계획 화면
import { state, rerender, itemsFor, eventsOn, saveEvent, deleteEvent, unitPlan } from './store.js';
import { esc, toast, DAYS, ymd, addDays, parseYmd, fmtMD, icon } from './util.js';
import { listen, voiceSupported } from './voice.js';

// ---------- 한 주 보기 ----------
function weekStart(date) { const d = parseYmd(date); const wd = (d.getDay() + 6) % 7; return addDays(date, -wd); } // 월요일 시작

export function weekView(editable) {
  const ws = state.ui.weekStart || weekStart(ymd());
  const days = [...Array(7)].map((_, i) => addDays(ws, i));
  const today = ymd();
  return `
    <div class="row between week-nav">
      <button class="icon-btn" data-act="weekPrev" aria-label="지난주">‹</button>
      <p class="big">${fmtMD(days[0])} ~ ${fmtMD(days[6])}</p>
      <button class="icon-btn" data-act="weekNext" aria-label="다음 주">›</button>
    </div>
    <div class="card week">
      ${days.map((d) => {
        const items = itemsFor(d);
        const evs = eventsOn(d);
        const wd = parseYmd(d).getDay();
        return `<div class="week-day ${d === today ? 'today' : ''}">
          <div class="week-label ${wd === 0 ? 'sun' : ''}"><b>${DAYS[wd]}</b><span>${parseYmd(d).getDate()}</span></div>
          <div class="week-items">
            ${evs.map((e) => `<span class="wchip event">${esc(e.title)}${(e.skipDates || []).includes(d) ? ' · 쉼' : ''}</span>`).join('')}
            ${items.map((i) => editable && i.kind === 'schedule' && i.status === 'todo'
              ? `<button class="wchip ${i.leisure ? 'leisure' : ''}" data-act="schedItem" data-arg="${esc(i.id)}|${d}">${esc(i.start || '')} ${esc(i.title)}</button>`
              : editable && i.kind === 'book' && i.status === 'todo'
              ? `<button class="wchip book" data-act="bookItem" data-arg="${esc(i.id)}|${d}">${esc(i.start || '')} 📘 ${esc(i.title)}</button>`
              : `<span class="wchip ${i.leisure ? 'leisure' : ''} ${i.kind === 'book' ? 'book' : ''} ${i.status !== 'todo' && !i.leisure ? 'done' : ''}">${esc(i.start || '')} ${i.kind === 'book' ? '📘 ' : ''}${esc(i.title)}</span>`).join('')}
            ${!items.length && !evs.length ? '<span class="lbl">일정 없음</span>' : ''}
          </div></div>`;
      }).join('')}
    </div>
    ${editable ? '<p class="lbl center">일정을 누르면 그날만 바꿀 수 있어요. 매주 바꾸려면 요일별 화면에서 고쳐요.</p>' : ''}`;
}

// ---------- 달력 ----------
export function calendarView(editable) {
  const ui = state.ui;
  const ym = ui.calMonth || ymd().slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const startPad = first.getDay();
  const daysIn = new Date(y, m, 0).getDate();
  const today = ymd();
  const sel = ui.calSel || today;
  const cells = [];
  for (let i = 0; i < startPad; i++) cells.push(null);
  for (let d = 1; d <= daysIn; d++) cells.push(`${ym}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const selItems = itemsFor(sel);
  const selEvents = eventsOn(sel);
  const monthEvents = state.events.filter((e) => e.end >= `${ym}-01` && e.start <= `${ym}-31`).sort((a, b) => a.start.localeCompare(b.start));
  return `
    <div class="row between week-nav">
      <button class="icon-btn" data-act="calPrev" aria-label="지난달">‹</button>
      <p class="big">${y}년 ${m}월</p>
      <button class="icon-btn" data-act="calNext" aria-label="다음 달">›</button>
    </div>
    <div class="card cal">
      <div class="cal-head">${DAYS.map((n, i) => `<span class="${i === 0 ? 'sun' : ''}">${n}</span>`).join('')}</div>
      <div class="cal-grid">
        ${cells.map((d) => {
          if (!d) return '<span></span>';
          const ev = eventsOn(d);
          const items = itemsFor(d).filter((i) => !i.leisure);
          const skip = ev.some((e) => (e.skipDates || []).includes(d));
          const wd = parseYmd(d).getDay();
          return `<button class="cal-cell ${d === today ? 'today' : ''} ${d === sel ? 'sel' : ''} ${ev.length ? 'ev' : ''}" data-act="calPick" data-arg="${d}" aria-label="${fmtMD(d)}">
            <span class="${wd === 0 ? 'sun' : ''}">${parseYmd(d).getDate()}</span>
            <i>${skip ? '쉼' : items.length ? items.length + '개' : ''}</i></button>`;
        }).join('')}
      </div>
    </div>
    <div class="card">
      <div class="row between"><h2>${fmtMD(sel)} ${DAYS[parseYmd(sel).getDay()]}요일</h2>${editable ? '<button class="btn soft small" data-act="evNew">+ 가족 일정</button>' : ''}</div>
      ${selEvents.map((e) => `<div class="list-item"><span class="dot orange"></span><div class="grow"><p class="big">${esc(e.title)}</p><p class="lbl">${fmtMD(e.start)} ~ ${fmtMD(e.end)} · ${policyLabel(e)}</p></div>
        ${editable ? `<button class="btn ghost small" data-act="evDel" data-arg="${esc(e.id)}">지우기</button>` : ''}</div>`).join('')}
      ${selItems.map((i) => `<div class="list-item"><div class="time">${esc(i.start || '언제든')}</div><p class="grow" style="margin:0">${i.kind === 'book' ? '📘 ' : ''}${esc(i.title)}</p>${i.leisure ? '<span class="chip purple">놀이</span>' : ''}${editable && i.kind === 'book' && i.status === 'todo' ? `<button class="btn ghost small" data-act="bookItem" data-arg="${esc(i.id)}|${sel}">변경</button>` : ''}${editable && i.kind === 'schedule' && i.status === 'todo' ? `<button class="btn ghost small" data-act="schedItem" data-arg="${esc(i.id)}|${sel}">변경</button>` : ''}</div>`).join('')}
      ${!selEvents.length && !selItems.length ? '<p class="lbl">이날은 일정이 없어요.</p>' : ''}
    </div>
    ${monthEvents.length ? `<div class="card"><h2>이번 달 가족 일정</h2>${monthEvents.map((e) => `<div class="list-item"><p class="time" style="width:90px">${fmtMD(e.start)}~${parseYmd(e.end).getDate()}일</p><div class="grow"><p class="big">${esc(e.title)}</p><p class="lbl">${policyLabel(e)}</p></div></div>`).join('')}</div>` : ''}
    ${editable && ui.evForm ? eventSheet() : ''}`;
}

function policyLabel(e) {
  if (e.policy === 'keep') return '공부는 평소대로';
  const how = e.how === 'spread' ? '다른 날에 나눠 담음' : '교재 종료일 미룸';
  if (e.policy === 'one') return `${fmtMD(e.offDay || e.start)} 하루 쉼 · ${how}`;
  return `${(e.skipDates || []).length}일 쉼 · ${how}`;
}

function eventSheet() {
  const f = state.ui.evForm;
  const days = [];
  if (f.start && f.end && f.end >= f.start) for (let d = f.start; d <= f.end && days.length < 60; d = addDays(d, 1)) days.push(d);
  const studyCount = days.reduce((n, d) => n + itemsFor(d).filter((i) => !i.leisure).length, 0);
  const skipN = f.policy === 'all' ? days.length : f.policy === 'one' ? 1 : 0;
  let impact = '';
  if (f.policy === 'keep') impact = '여행 중에도 평소 분량 그대로 해요. 스케줄과 아이 폰 알림이 바뀌지 않아요.';
  else if (f.how === 'delay') impact = `${skipN}일 쉬어요. 그 기간 일정과 알림이 빠지고, 진행 중인 교재의 끝날 날짜가 쉬는 날만큼 뒤로 미뤄져요.`;
  else impact = `${skipN}일 쉬어요. 끝날 날짜는 그대로 두고, 남은 날의 하루 분량이 조금 늘어요.`;
  const chip = (on) => `class="chip-sel ${on ? 'on' : ''}" aria-pressed="${on}"`;
  return `
    <div class="sheet-back" data-act="evClose"></div>
    <div class="sheet" role="dialog" aria-label="가족 일정 등록">
      <div class="row between"><h2 style="font-size:18px">가족 일정 등록</h2><button class="icon-btn" data-act="evClose" aria-label="닫기">✕</button></div>
      <div class="field"><label for="ev-title">일정 이름</label>
        <div class="row"><input id="ev-title" class="inp grow" value="${esc(f.title)}" placeholder="예: 제주 가족여행" maxlength="30">
        ${voiceSupported() ? `<button class="mic-btn" data-act="evMic" aria-label="말로 입력">${icon.mic()}</button>` : ''}</div></div>
      <div class="grid2">
        <div class="field"><label for="ev-start">시작</label><input id="ev-start" class="inp" type="date" value="${esc(f.start)}"></div>
        <div class="field"><label for="ev-end">끝</label><input id="ev-end" class="inp" type="date" value="${esc(f.end)}" min="${esc(f.start)}"></div>
      </div>
      <p class="big" style="font-weight:500">이 기간에 공부 일정이 <b>${studyCount}개</b> 있어요. 어떻게 할까요?</p>
      <div class="seg col">
        <button class="${f.policy === 'all' ? 'on' : ''}" data-act="evPolicy" data-arg="all">여행 기간 동안 공부 쉬기</button>
        <button class="${f.policy === 'one' ? 'on' : ''}" data-act="evPolicy" data-arg="one">하루만 쉬기</button>
        <button class="${f.policy === 'keep' ? 'on' : ''}" data-act="evPolicy" data-arg="keep">공부는 그대로 하기</button>
      </div>
      ${f.policy === 'one' ? `<p class="lbl">쉴 날</p><div class="row wrap">${days.map((d) => `<button ${chip(f.offDay === d)} data-act="evOff" data-arg="${d}">${parseYmd(d).getDate()}일(${DAYS[parseYmd(d).getDay()]})</button>`).join('')}</div>` : ''}
      ${f.policy !== 'keep' ? `<p class="lbl">쉬는 날 분량은</p><div class="row wrap">
        <button ${chip(f.how === 'delay')} data-act="evHow" data-arg="delay">교재 종료일 미루기</button>
        <button ${chip(f.how === 'spread')} data-act="evHow" data-arg="spread">다른 날에 나눠 담기</button></div>` : ''}
      <div class="impact">${impact}</div>
      <p class="err" id="ev-err" hidden></p>
      <button class="btn primary full big-btn" data-act="evSave">저장하고 스케줄 반영</button>
    </div>`;
}

function readEv() {
  const f = state.ui.evForm; const g = (id) => document.getElementById(id);
  if (g('ev-title')) { f.title = g('ev-title').value; f.start = g('ev-start').value; f.end = g('ev-end').value || f.start; }
  if (f.end < f.start) f.end = f.start;
  if (f.policy === 'one' && (!f.offDay || f.offDay < f.start || f.offDay > f.end)) f.offDay = f.start;
  return f;
}

let rec = null;
export function planHandlers() {
  const ui = state.ui;
  return {
    weekPrev: () => { ui.weekStart = addDays(ui.weekStart || weekStart(ymd()), -7); rerender(); },
    weekNext: () => { ui.weekStart = addDays(ui.weekStart || weekStart(ymd()), 7); rerender(); },
    calPrev: () => { const [y, m] = (ui.calMonth || ymd().slice(0, 7)).split('-').map(Number); const d = new Date(y, m - 2, 1); ui.calMonth = ymd(d).slice(0, 7); rerender(); },
    calNext: () => { const [y, m] = (ui.calMonth || ymd().slice(0, 7)).split('-').map(Number); const d = new Date(y, m, 1); ui.calMonth = ymd(d).slice(0, 7); rerender(); },
    calPick: (el) => { ui.calSel = el.dataset.arg; rerender(); },
    evNew: () => { const s = ui.calSel || ymd(); ui.evForm = { title: '', start: s, end: s, policy: 'all', how: 'delay', offDay: s }; rerender(); },
    evClose: () => { if (rec) rec.stop(); ui.evForm = null; rerender(); },
    evPolicy: (el) => { readEv().policy = el.dataset.arg; rerender(); },
    evHow: (el) => { readEv().how = el.dataset.arg; rerender(); },
    evOff: (el) => { readEv().offDay = el.dataset.arg; rerender(); },
    evMic: (el) => {
      if (rec) { rec.stop(); return; }
      const inp = document.getElementById('ev-title'); el.classList.add('listening');
      rec = listen({ onText: (t) => { inp.value = t; }, onEnd: () => { rec = null; el.classList.remove('listening'); }, onError: () => { rec = null; el.classList.remove('listening'); } });
    },
    evSave: async (el) => {
      const f = readEv(); const err = document.getElementById('ev-err');
      const fail = (m) => { err.textContent = m; err.hidden = false; };
      if (!f.title.trim()) return fail('일정 이름을 적어주세요.');
      if (!f.start) return fail('날짜를 골라주세요.');
      el.disabled = true;
      try {
        const r = await saveEvent(f);
        ui.evForm = null;
        toast(f.policy === 'keep' ? '가족 일정을 등록했어요' : `스케줄을 다시 짰어요${Object.keys(r.shifts).length ? ' · 교재 종료일을 미뤘어요' : ''}`);
        rerender();
      } catch (e) { console.error(e); el.disabled = false; fail('저장하지 못했어요.'); }
    },
    evDel: async (el) => {
      const e = state.events.find((x) => x.id === el.dataset.arg); if (!e) return;
      if (!confirm(`'${e.title}' 일정을 지울까요?${Object.keys(e.shifts || {}).length ? ' 미뤘던 교재 종료일도 되돌려요.' : ''}`)) return;
      try { await deleteEvent(e); toast('지웠어요'); } catch (er) { console.error(er); toast('지우지 못했어요'); }
    }
  };
}

// ---------- 교재 단원별 ----------
const USTAT = { done: ['다 함', 'green'], doing: ['하는 중', 'blue'], todo: ['예정', 'gray'] };
export function unitList(b) {
  const plan = unitPlan(b);
  if (!plan.length) return '';
  const open = state.ui.unitsOpen && state.ui.unitsOpen[b.id];
  const cur = plan.findIndex((u) => u.status !== 'done');
  const show = open ? plan : plan.filter((u, i) => i >= Math.max(0, cur - 1) && i <= cur + 1);
  const curUnit = plan[cur];
  return `
    <div class="units">
      ${curUnit ? `<p class="unit-now">지금은 <b>${esc(curUnit.name)}</b>${curUnit.to ? ` · ${fmtMD(curUnit.to)}까지 끝내면 돼요` : ''}</p>` : '<p class="unit-now">모든 단원을 끝냈어요! 🎉</p>'}
      ${show.map((u) => { const [t, c] = USTAT[u.status]; return `
        <div class="unit ${u.status}">
          <div class="row between"><p class="unit-name">${esc(u.name)}</p><span class="chip ${c}">${t}</span></div>
          <div class="bar thin"><div style="width:${u.pct}%"></div></div>
          <p class="lbl">${u.start}~${u.end}쪽 (${u.doneIn}/${u.pages}쪽)${u.from ? ` · ${fmtMD(u.from)}${u.to !== u.from ? ` ~ ${fmtMD(u.to)}` : ''}` : ''}</p>
        </div>`; }).join('')}
      ${plan.length > show.length || open ? `<button class="link-btn" data-act="unitsToggle" data-arg="${esc(b.id)}">${open ? '접기' : `단원 전체 보기 (${plan.length}개)`}</button>` : ''}
    </div>`;
}
export function unitHandlers() {
  return {
    unitsToggle: (el) => { const u = state.ui.unitsOpen = state.ui.unitsOpen || {}; u[el.dataset.arg] = !u[el.dataset.arg]; rerender(); }
  };
}
