// 아이 화면
import { state, rerender, itemsFor, markDone, undoDone, addTask, logBook } from './store.js';
import { esc, toast, DAYS, ymd, nowHM, toMin, icon, isStandalone } from './util.js';
import { listen, voiceSupported } from './voice.js';
import { bookCards } from './parent.js';

let rec = null;

export function childView() {
  const f = state.family || {};
  const now = new Date();
  const today = ymd();
  const items = itemsFor(today);
  const nowM = toMin(nowHM());
  const next = items.find((i) => i.status === 'todo' && i.start && toMin(i.start) >= nowM - 5);
  const doneCount = items.filter((i) => i.status !== 'todo').length;
  const ui = state.ui;

  const html = `
    <div class="top"><div><p class="lbl">${now.getMonth() + 1}월 ${now.getDate()}일 ${DAYS[now.getDay()]}요일</p>
      <h1>${esc(f.childName)}아, 오늘도 해보자</h1></div></div>
    <div class="content">
      ${state.alarm ? `
        <div class="alarm-card" role="alert">
          ${icon.bell()}
          <div class="grow"><p class="alarm-sub">${esc(state.alarm.sub)}</p><p class="alarm-title">${esc(state.alarm.title)}</p></div>
          <button class="btn small" style="background:#fff;color:#1D4ED8" data-act="alarmOk">확인</button>
        </div>`
      : next ? `
        <div class="next-card">${icon.bell()}
          <div><p class="alarm-sub">다음 할 일</p><p class="alarm-title">${esc(next.start)} ${esc(next.title)}</p></div></div>` : ''}

      <div class="card">
        <div class="row between"><h2>오늘 할 일</h2><span class="lbl">${doneCount} / ${items.length} 완료</span></div>
        ${items.length ? items.map((i) => `
          <div class="list-item">
            <div class="time">${esc(i.start || '언제든')}</div>
            <div class="grow"><p class="big" style="font-weight:500">${esc(i.title)}</p>${i.note ? `<p class="lbl">${esc(i.note)}</p>` : ''}</div>
            ${i.status === 'todo' ? `<button class="btn primary small" data-act="done" data-arg="${esc(i.key)}">완료</button>`
              : i.status === 'done' ? `<button class="chip-btn orange" data-act="undo" data-arg="${esc(i.key)}" aria-label="완료 취소">확인 대기</button>`
              : '<span class="chip">확인 완료 ✓</span>'}
          </div>`).join('') : '<p class="lbl">오늘은 정해진 일이 없어요. 부모님이 일정을 넣으면 여기에 나와요.</p>'}
        ${items.length ? '<p class="lbl">완료를 누르면 부모님이 확인해요. 잘못 눌렀으면 \'확인 대기\'를 한 번 더 누르면 취소돼요.</p>' : ''}
      </div>

      <div class="card">
        <h2>학원 숙제 등록하기</h2>
        <div class="row">
          <label for="hw" class="sr">숙제</label>
          <input id="hw" class="inp grow" placeholder="예: 영어 단어 30개 외우기" maxlength="60">
          ${voiceSupported() ? `<button class="mic-btn" data-act="hwMic" aria-label="말로 입력">${icon.mic()}</button>` : ''}
        </div>
        <button class="btn soft full" data-act="hwAdd">오늘 할 일에 넣기</button>
      </div>

      ${state.books.length ? `<h2 class="section-title">교재 진도</h2>${bookCards(false)}` : ''}

      ${!isStandalone() ? '<div class="card"><h2>홈 화면에 추가하기</h2><p class="lbl">아래쪽 공유 버튼을 누르고 "홈 화면에 추가"를 고르면 앱처럼 쓸 수 있어요.</p></div>' : ''}
    </div>`;

  const find = (key) => itemsFor(ymd()).find((i) => i.key === key);
  const handlers = {
    done: async (el) => {
      const it = find(el.dataset.arg); if (!it) return;
      el.disabled = true;
      try { await markDone(it, ymd()); toast('잘했어! 부모님께 알렸어요'); } catch (e) { console.error(e); toast('저장하지 못했어요'); el.disabled = false; }
    },
    undo: async (el) => {
      const it = find(el.dataset.arg); if (!it) return;
      try { await undoDone(it); toast('완료를 취소했어요'); } catch (e) { console.error(e); toast('취소하지 못했어요'); }
    },
    hwAdd: async () => {
      const inp = document.getElementById('hw');
      const title = inp.value.trim();
      if (!title) { inp.focus(); return; }
      try { await addTask({ title, date: ymd() }); inp.value = ''; toast('오늘 할 일에 넣었어요'); } catch (e) { console.error(e); toast('저장하지 못했어요'); }
    },
    hwMic: (el) => {
      if (rec) { rec.stop(); return; }
      const inp = document.getElementById('hw');
      el.classList.add('listening');
      rec = listen({
        onText: (t) => { inp.value = t; },
        onEnd: () => { rec = null; el.classList.remove('listening'); },
        onError: (e) => { rec = null; el.classList.remove('listening'); if (e === 'not-allowed' || e === 'service-not-allowed') toast('마이크 사용을 허용해 주세요'); }
      });
    },
    logOpen: (el) => { ui.logBook = ui.logBook === el.dataset.arg ? null : el.dataset.arg; rerender(); },
    logSave: async (el) => {
      const b = state.books.find((x) => x.id === el.dataset.arg);
      const v = document.getElementById('log-' + el.dataset.arg).value;
      if (!b || v === '') return;
      try { await logBook(b, v); ui.logBook = null; toast('진도를 기록했어요'); rerender(); } catch (e) { console.error(e); toast('저장하지 못했어요'); }
    },
    alarmOk: () => { state.alarm = null; rerender(); }
  };
  return { html, handlers };
}

// ---- 앱이 열려 있을 때 일정 알림 (시작 10분 전, 시작할 때) ----
const fired = new Set();
function firedKey(k) {
  try { const s = JSON.parse(localStorage.getItem('sb-fired') || '[]'); return s.includes(k); } catch (e) { return fired.has(k); }
}
function setFired(k) {
  fired.add(k);
  try {
    const s = JSON.parse(localStorage.getItem('sb-fired') || '[]').filter((x) => x.startsWith(ymd()));
    s.push(k); localStorage.setItem('sb-fired', JSON.stringify(s));
  } catch (e) { /* 저장 안 돼도 이번 실행 동안은 기억해요 */ }
}
export function checkAlarms() {
  if (!state.profile || state.profile.role !== 'child') return;
  const today = ymd();
  const nowM = toMin(nowHM());
  for (const i of itemsFor(today)) {
    if (i.kind !== 'schedule' || !i.start || i.status !== 'todo') continue;
    const s = state.schedules.find((x) => x.id === i.id);
    if (s && s.alarm === false) continue;
    const st = toMin(i.start);
    const pre = `${today}_${i.id}_pre`, at = `${today}_${i.id}_at`;
    let alarm = null;
    if (nowM >= st && nowM <= st + 3 && !firedKey(at)) { setFired(at); setFired(pre); alarm = { sub: '지금 시작할 시간이에요', title: `${i.start} ${i.title}` }; }
    else if (nowM >= st - 10 && nowM < st && !firedKey(pre)) { setFired(pre); alarm = { sub: `${st - nowM}분 뒤에 시작해요`, title: `${i.start} ${i.title}` }; }
    if (alarm) {
      state.alarm = alarm;
      try { navigator.vibrate && navigator.vibrate([300, 150, 300]); } catch (e) { /* 진동 미지원 */ }
      rerender();
      break;
    }
  }
}
