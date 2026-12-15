import { starLogSheet, starHandlers } from './starlog.js';
// 아이 화면
import { childNews, markSeen, dot } from './badges.js';
import { childGradeCards, childGradeDot, gradeHandlers } from './grade.js';
import {
  state, rerender, childName, itemsFor, markDone, undoDone, addTask, logBook, points, redeem, addWish, goalProgress, goalCond, saveCheck,
  arrive, arrivalKey
  , lvBadge, updateTask, deleteTask, kidDoc } from './store.js';
import { openCamera } from './camera.js';
import { aiCheckMissing } from './ai.js';
import { pushStatus, enablePush } from './push.js';
import { esc, toast, DAYS, ymd, nowHM, toMin, icon, isStandalone } from './util.js';
import { listen, voiceSupported } from './voice.js';
import { bookCards } from './parent.js';
import { weekView, planHandlers, unitHandlers } from './plan.js';
import { colorOf, strongOf } from './timetable.js';
import { timerBlock, startTicker, timerHandlers, studyMins, freeCard, freeAddLink, freeOn } from './timer.js';
import { historyView, historyHandlers } from './history.js';
import { confettiFrom, floatText, countUp, buzz, yay, chime } from './fx.js';

let rec = null;
let shownTotal = null; // 화면에 마지막으로 보여준 포인트(애니메이션용)

// 빠뜨린 것 확인에 넘길 오늘 범위: 교재가 붙은 일정이면 교재마다 "교재 이름 + 오늘 분량"
function checkHint(it) {
  const one = (b) => { const parts = String(b.title || '').split(' · '); return [parts[0], b.sessionTitle || parts.slice(1).join(' · ')].filter(Boolean).join(' '); };
  const list = it.books && it.books.length ? it.books.map(one) : [one(it)];
  return list.join(', ');
}
// 부모님이 "다시 해 줘"로 돌려보낸 할 일 표시
function redoNote(i) {
  if (i.status !== 'todo') return '';
  const rd = kidDoc().redo || {};
  const r = rd[i.key] || (i.books || []).map((b) => rd[b.key]).find(Boolean);
  if (!r) return '';
  return `<p class="redo-note">🔁 ${r.type === 'photo' ? '사진을 다시 찍어서 보내 줘' : '다시 풀어서 보내 줘'}${r.note ? ` · “${esc(r.note)}”` : ''}</p>`;
}
export function childView() {
  const f = { childName: childName() };
  const now = new Date();
  const today = ymd();
  const items = itemsFor(today);
  const work = items.filter((i) => !i.leisure);
  const nowM = toMin(nowHM());
  const leisureNow = items.find((i) => i.leisure && toMin(i.start) <= nowM && nowM < toMin(i.end));
  const nowItem = items.find((i) => !i.leisure && i.skind !== 'school' && i.status === 'todo' && i.start && i.end && toMin(i.start) <= nowM && nowM < toMin(i.end));
  const next = items.find((i) => !i.leisure && i.skind !== 'school' && i.status === 'todo' && i.start && toMin(i.start) >= nowM - 5);
  const doneCount = work.filter((i) => i.status !== 'todo').length;
  const ui = state.ui;
  const p = points();
  const total = p.balance + p.pending;
  const requested = state.ledger.filter((l) => l.kind === 'spend' && l.status === 'requested');
  const wishes = state.wishes.filter((w) => w.status === 'pending').slice(-5);
  const goals = state.goals.filter((g) => g.status !== 'paid');

  const news = childNews();
  const kt = ui.kidTab || 'today';
  const kdots = { today: news.missed > 0 || !!arrivalPrompt(items, today, nowM), reward: news.pts.length + news.wishes.length > 0 || state.goals.some((g) => g.status !== 'paid' && goalProgress(g).done) };
  const arrivalCard = arrivalPrompt(items, today, nowM);
  const html = `
    <div class="top"><div><p class="lbl">${now.getMonth() + 1}월 ${now.getDate()}일 ${DAYS[now.getDay()]}요일</p>
      <h1>${esc(f.childName)}아, 오늘도 해보자</h1></div></div>
    <div class="content with-tabs">
      ${kt === 'today' ? `
      ${arrivalCard}
      ${state.alarm ? `
        <div class="alarm-card ${state.alarm.leisure ? 'leisure' : ''}" role="alert">
          ${icon.bell()}
          <div class="grow"><p class="alarm-sub">${esc(state.alarm.sub)}</p><p class="alarm-title">${esc(state.alarm.title)}</p></div>
          <button class="btn small" style="background:#fff;color:#1B2333" data-act="alarmOk">확인</button>
        </div>`
      : leisureNow ? `
        <div class="next-card leisure">${icon.bell()}
          <div><p class="alarm-sub">지금은 놀이 시간</p><p class="alarm-title">${esc(leisureNow.title)} · ${esc(leisureNow.end)}까지</p></div></div>`
      : ''}
      <div class="card">
        <h2>숙제 할 일 등록</h2>
        <div class="row">
          <label for="hw" class="sr">숙제</label>
          <input id="hw" class="inp grow" placeholder="예: 영어 단어 30개 외우기" maxlength="60">
          ${voiceSupported() ? `<button class="mic-btn" data-act="hwMic" aria-label="말로 입력">${icon.mic()}</button>` : ''}
        </div>
        <button class="btn soft full" data-act="hwAdd">오늘 할 일에 넣기</button>
      </div>


      ${freeCard()}
      ${pushCard()}
      ${''/* AI 채점은 뺐어요 */}
      <div class="card pts-card">
        <div class="row between">
          <div class="grow"><p class="lbl" style="color:#7A3B00">내 별 포인트${p.pending ? ' (확인 대기 포함)' : ''}</p><p class="num">⭐ <span id="pts-num">${(shownTotal ?? total).toLocaleString()}</span></p><button class="link-btn sl-open" data-act="starOpen">📜 별 내역 보기</button>${p.pending ? `<p class="pending" style="text-align:left">확인 대기 +⭐${p.pending} <span>· 부모님이 확인하면 확정돼요</span></p>` : ''}</div>
          ${lvBadge()}
        </div>
      </div>


      <div class="card">
        <div class="row between"><h2>오늘 할 일${dot(news.missed > 0, '시간이 지난 할 일이 있어요')}</h2><span class="lbl">${doneCount} / ${work.length} 완료</span></div>
        ${items.length ? items.map((i) => `
          <div class="list-item subj" style="--c:${strongOf(i)}">
            <div class="time">${esc(i.start || '언제든')}</div>
            <div class="grow" ${i.kind === 'task' && i.status === 'todo' && i.by && state.user && i.by === state.user.uid ? `data-act="hwEdit" data-arg="${esc(i.id)}" role="button" aria-label="${esc(i.title)} 고치거나 지우기"` : ''}><p class="big" style="font-weight:500">${esc(i.title)}</p>${redoNote(i)}
              ${i.leisure ? `<p class="lbl">놀이 시간 · ${esc(i.end)}까지 (끝나기 10분 전에 알려줄게)</p>` : (() => { // 부모 스케줄처럼 한 줄 태그로: ⭐ 점수 · 📷 사진 확인 · 📘 교재
                const note = String(i.note || '').split('\n').filter((l) => !l.startsWith('📘')).join(' ');
                // 첫 줄: 해야 할 진도 / 둘째 줄: 사진 확인 · 포인트
                const prog = (i.books || []).map((b) => esc(b.title)).join(' · ');
                const tags = [i.cam && i.status === 'todo' ? '📷 사진 확인' : '', i.points ? `⭐ ${i.points}` : '', studyMins(i.key) ? `⏱ ${studyMins(i.key)}분` : ''].filter(Boolean);
                return `${prog ? `<p class="lbl">${prog}</p>` : ''}${note ? `<p class="lbl">${esc(note)}</p>` : ''}${tags.length ? `<div class="s-tags">${tags.map((t) => `<span>${t}</span>`).join('')}</div>` : ''}`; })()}</div>
            ${i.leisure ? '<span class="chip purple">놀이</span>'
              : i.status === 'todo' ? `<button class="btn primary small ${(state.highlight === i.id || state.highlight === 'bk_' + i.id) ? 'glow' : ''}" data-act="done" data-arg="${esc(i.key)}">완료</button>`
              : i.status === 'done' ? `<button class="chip-btn orange st2" data-act="undo" data-arg="${esc(i.key)}" aria-label="확인 대기 · 누르면 완료 취소">확인<br>대기</button>`
              : '<span class="chip st2">확인<br>완료 ✓</span>'}
          </div>`).join('') : '<p class="lbl">오늘은 정해진 일이 없어요. 부모님이 일정을 넣으면 여기에 나와요.</p>'}
        ${work.length ? '<p class="lbl">완료를 누르면 부모님이 확인해요. 잘못 눌렀으면 \'확인 대기\'를 한 번 더 누르면 취소돼요.</p>' : ''}
      </div>






      ${state.books.length ? `<h2 class="section-title">교재 진도</h2>${bookCards(false)}` : ''}
      ${freeAddLink()}
      ` : ''}
      ${kt === 'week' ? `<h2 class="section-title">이번 주 일정</h2>${weekView(false)}` : ''}
      ${kt === 'books' ? (state.books.length ? `<div class="row between"><h2 class="section-title">교재 진도</h2><button class="btn soft small" data-act="histOpen" data-arg="all">📖 내 공부 기록</button></div>${bookCards(false)}` : '<div class="card"><p class="lbl">아직 교재가 없어요. 부모님이 교재를 넣으면 여기에 나와요.</p></div>') : ''}
      ${kt === 'reward' ? `      <div class="card pts-card">
        <div class="row between">
          <div class="grow"><p class="lbl" style="color:#7A3B00">내 별 포인트${p.pending ? ' (확인 대기 포함)' : ''}</p><p class="num">⭐ <span id="pts-num">${(shownTotal ?? total).toLocaleString()}</span></p><button class="link-btn sl-open" data-act="starOpen">📜 별 내역 보기</button>${p.pending ? `<p class="pending" style="text-align:left">확인 대기 +⭐${p.pending} <span>· 부모님이 확인하면 확정돼요</span></p>` : ''}</div>
          ${lvBadge()}
        </div>
        ${news.pts.length ? `<div class="news">
          ${news.pts.map((l) => `<p>${dot(true)}${l.kind === 'bonus' ? `🎉 칭찬 별 포인트 <b>+⭐${l.amount}</b>${l.reason ? ' · ' + esc(l.reason) : ''}` : `🎁 <b>${esc(l.reason || l.title || '선물')}</b> 받았어요!`}</p>`).join('')}
          <button class="btn soft small" data-act="seenPts">확인했어요</button></div>` : ''}
      </div>

      ${goals.length ? `<h2 class="section-title">도전 중인 선물</h2>
      <div class="card">${goals.map((g) => { const pr = goalProgress(g); return `
        <div class="goal">
          <div class="row between"><p class="big" style="font-size:17px">${esc(g.reward)}</p><p class="pct">${pr.done ? '달성!' : pr.pct + '%'}</p></div>
          <div class="bar orange"><div style="width:${pr.pct}%"></div></div>
          <p class="lbl">${esc(goalCond(g))} · ${esc(pr.label)}</p>
        </div>`; }).join('')}</div>` : ''}
      ${state.menu.length ? `<h2 class="section-title">🎁 별 포인트로 선물 받기</h2>
      <div class="card">
        ${state.menu.map((m) => {
          const can = p.balance >= m.cost;
          const asked = requested.some((l) => l.menuId === m.id);
          return `<div class="list-item">
            <div class="grow"><p class="big" style="font-weight:500">${esc(m.name)}</p><p class="lbl">⭐ ${m.cost.toLocaleString()}</p></div>
            ${asked ? '<span class="chip green">부모님께 요청함</span>'
              : can ? `<button class="btn orange small" data-act="redeem" data-arg="${esc(m.id)}">받기</button>`
              : total >= m.cost ? '<span class="lbl">부모님 확인 후 받을 수 있어요</span>'
              : `<span class="lbl">⭐ ${(m.cost - total).toLocaleString()} 더 모으기</span>`}
          </div>`; }).join('')}
      </div>` : ''}
      <div class="card">
        <h2>갖고 싶은 것 제안하기${dot(news.wishes.length > 0, '부모님 답이 왔어요')}</h2>
        ${news.wishes.map((w) => `<div class="list-item news-item">${dot(true)}<p class="grow">${esc(w.title)}</p><span class="chip ${w.status === 'approved' ? 'green' : 'orange'}">${w.status === 'approved' ? `OK! ${w.cost ? '⭐ ' + w.cost.toLocaleString() + ' 모으면 받을 수 있어요' : ''}` : '다음에 다시 이야기해요'}</span></div>`).join('')}
        ${news.wishes.length ? '<button class="btn soft small" data-act="seenWish">부모님 답 확인했어요</button>' : ''}
        <div class="row">
          <label for="wish" class="sr">갖고 싶은 것</label>
          <input id="wish" class="inp grow" placeholder="예: 친구랑 영화 보기" maxlength="40">
          ${voiceSupported() ? `<button class="mic-btn" data-act="wishMic" aria-label="말로 입력">${icon.mic()}</button>` : ''}
        </div>
        <button class="btn soft full" data-act="wishAdd">부모님께 보내기</button>
        ${wishes.map((w) => `<div class="list-item"><p class="grow">${esc(w.title)}</p><span class="lbl">부모님 확인 중</span></div>`).join('')}
      </div>
` : ''}
      ${!isStandalone() ? '<div class="card"><h2>홈 화면에 추가하기</h2><p class="lbl">아래쪽 공유 버튼을 누르고 "홈 화면에 추가"를 고르면 앱처럼 쓸 수 있어요.</p></div>' : ''}
    </div>
    ${historyView()}
    <nav class="tabbar kid">${[['today', '오늘'], ['week', '일정'], ['books', '진도'], ['reward', '선물 상자']].map(([k, l]) => `<button class="tab ${kt === k ? 'on' : ''}" data-act="kidTab" data-arg="${k}" aria-pressed="${kt === k}">${l}${dot(kdots[k], l + ' 탭에 새 소식이 있어요')}</button>`).join('')}</nav>
    ${state.celebrate ? `
      <div class="celebrate" role="dialog" aria-label="선물 달성">
        <div class="celebrate-box">
          <p class="big-emoji" aria-hidden="true">🎉</p>
          <h2>${esc(state.celebrate.title)}</h2>
          <p class="lbl">${esc(state.celebrate.sub)}</p>
          <button class="btn primary full" data-act="celebrateOk">좋아요!</button>
        </div>
      </div>` : ''}`;

  // 그린 다음: 포인트 숫자 애니메이션, 목표 달성 축하
  const after = () => {
    const el = document.getElementById('pts-num');
    if (shownTotal !== null && shownTotal !== total && el) countUp(el, shownTotal, total);
    shownTotal = total;
    checkGoalCelebrate(goals);
    startTicker();
  };

  const dateOf = (key) => (/^\d{4}-\d{2}-\d{2}_/.test(key || '') ? key.slice(0, 10) : ymd());
  // 스케줄에 붙은 교재는 그 스케줄 안(books)에 들어 있어요
  const flat = (list) => list.flatMap((i) => [i, ...(i.books || [])]);
  const find = (key) => flat(itemsFor(dateOf(key))).find((i) => i.key === key) || flat(itemsFor(ymd())).find((i) => i.key === key);
  const micTo = (inputId, el) => {
    if (rec) { rec.stop(); return; }
    const inp = document.getElementById(inputId);
    el.classList.add('listening');
    rec = listen({
      onText: (t) => { inp.value = t; },
      onEnd: () => { rec = null; el.classList.remove('listening'); },
      onError: (e) => { rec = null; el.classList.remove('listening'); if (e === 'not-allowed' || e === 'service-not-allowed') toast('마이크 사용을 허용해 주세요'); }
    });
  };
  const handlers = {
    ...gradeHandlers(),
    ...timerHandlers((el) => handlers.done(el)),
    ...historyHandlers(),
    seenPts: () => { markSeen('pts'); rerender(); },
    seenWish: () => { markSeen('wish'); rerender(); },
    done: async (el) => {
      const it = find(el.dataset.arg); if (!it) return;
      const finish = async (anchor) => {
        confettiFrom(anchor, 70); yay(); buzz([20, 40, 20]);
        if (it.points) floatText(anchor, `+⭐${it.points}`);
        const d = dateOf(it.key) > ymd() ? dateOf(it.key) : ymd();
        await markDone(it, d);
        toast(d > ymd() ? `미리 했구나, 대단해! ${it.points ? `+⭐${it.points} ` : ''}(부모님 확인 대기)` : it.points ? `잘했어! +⭐${it.points} (부모님 확인 대기)` : '잘했어! 부모님께 알렸어요');
      };
      if (it.cam && !el.dataset.how) { state.ui.camAsk = it.key; rerender(); return; } // 사진 보내기 / 엄마 확인 요청 중에서 골라요
      state.ui.camAsk = null;
      if (it.cam && el.dataset.how === 'mom') { // 사진 대신 엄마가 직접 보고 확인
        try { await markDone({ ...it, askCheck: true }, dateOf(it.key) > ymd() ? dateOf(it.key) : ymd()); toast('엄마께 확인해 달라고 알렸어요'); rerender(); } catch (e) { console.error(e); toast('저장하지 못했어요'); }
        return;
      }
      if (it.cam) {
        openCamera({
          title: it.title,
          check: async (imgs) => aiCheckMissing(imgs.map((x) => x.split(',')[1]), checkHint(it)),
          onSend: async ({ frames, hi, range, missing }) => { if (!frames || !frames.length) throw new Error('no photo'); await saveCheck(it, dateOf(it.key) > ymd() ? dateOf(it.key) : ymd(), frames, range, hi, missing); await finish(null); }
          // 부모님이 사진 확인을 켠 할 일은 사진 없이(말로만) 끝낼 수 없어요
        });
        return;
      }
      el.disabled = true;
      try { await finish(el); } catch (e) { console.error(e); toast('저장하지 못했어요'); el.disabled = false; }
    },
    undo: async (el) => {
      const it = find(el.dataset.arg); if (!it) return;
      try { await undoDone(it); toast('완료를 취소했어요'); rerender(); } catch (e) { console.error(e); toast('취소하지 못했어요'); }
    },
    redeem: async (el) => {
      const m = state.menu.find((x) => x.id === el.dataset.arg); if (!m) return;
      if (!confirm(`별 포인트 ⭐${m.cost}로 '${m.name}' 선물을 받을까요?`)) return;
      try { await redeem(m); confettiFrom(el, 40); toast('부모님께 요청했어요!'); } catch (e) { console.error(e); toast('요청하지 못했어요'); }
    },
    wishAdd: async () => {
      const inp = document.getElementById('wish'); const t = inp.value.trim();
      if (!t) { inp.focus(); return; }
      try { await addWish(t); inp.value = ''; toast('부모님께 보냈어요'); } catch (e) { console.error(e); toast('보내지 못했어요'); }
    },
    wishMic: (el) => micTo('wish', el),
    hwAdd: async () => {
      const inp = document.getElementById('hw');
      const title = inp.value.trim();
      if (!title) { inp.focus(); return; }
      ui.hwSheet = { title, time: '', id: null }; inp.value = ''; rerender(); // 몇 시에 할지 고르고 넣어요
    },
    hwEdit: (el) => { const t = state.tasks.find((x) => x.id === el.dataset.arg); if (t) { ui.hwSheet = { title: t.title, time: t.time || '', id: t.id }; rerender(); } },
    hwClose: () => { ui.hwSheet = null; rerender(); },
    hwAny: () => { const f = ui.hwSheet; f.title = document.getElementById('hw-t').value; f.any = !f.any; if (f.any) f.time = ''; rerender(); },
    hwSave: async () => {
      const f = ui.hwSheet; const title = document.getElementById('hw-t').value.trim(); const time = f.any ? '' : document.getElementById('hw-time').value;
      if (!title) { toast('할 일을 적어 주세요'); return; }
      try {
        if (f.id) { await updateTask(f.id, { title, time }); toast('고쳤어요'); }
        else { await addTask({ title, date: ymd(), time }); toast('오늘 할 일에 넣었어요'); }
        ui.hwSheet = null; rerender();
      } catch (e) { console.error(e); toast('저장하지 못했어요'); }
    },
    hwDel: async () => {
      const f = ui.hwSheet; if (!f.id || !confirm(`'${f.title}'을(를) 지울까요?`)) return;
      try { await deleteTask(f.id); ui.hwSheet = null; toast('지웠어요'); rerender(); } catch (e) { console.error(e); toast('지우지 못했어요'); }
    },
    hwMic: (el) => micTo('hw', el),
    logOpen: (el) => { ui.logBook = ui.logBook === el.dataset.arg ? null : el.dataset.arg; rerender(); },
    logSave: async (el) => {
      const b = state.books.find((x) => x.id === el.dataset.arg);
      const v = document.getElementById('log-' + el.dataset.arg).value;
      if (!b || v === '') return;
      try { await logBook(b, v); ui.logBook = null; toast('진도를 기록했어요'); rerender(); } catch (e) { console.error(e); toast('저장하지 못했어요'); }
    },
    alarmOk: () => { state.alarm = null; rerender(); },
    ...planHandlers(),
    ...unitHandlers(),
    kidTab: (el) => { ui.kidTab = el.dataset.arg; rerender(); window.scrollTo(0, 0); },
    arrive: async (el) => {
      const [sid, type] = el.dataset.arg.split('|');
      const it = itemsFor(ymd()).find((i) => i.id === sid); if (!it) return;
      el.disabled = true;
      try {
        await arrive(it, ymd(), type);
        confettiFrom(el, type === 'arrive' ? 50 : 30); buzz(30);
        const ap = type === 'arrive' ? it.arrivePts || 0 : 0;
        if (type === 'arrive') { if (ap) floatText(el, '+⭐' + ap); yay(); }
        toast(type === 'arrive' ? '부모님께 도착을 알렸어요!' + (ap ? ' +⭐' + ap : '') : '부모님께 출발을 알렸어요');
      } catch (e) { console.error(e); toast('알리지 못했어요'); el.disabled = false; }
    },
    snooze: (el) => { snoozed[el.dataset.arg] = Date.now() + 10 * 60000; toast('알겠어, 조심히 가! 조금 뒤에 다시 물어볼게'); rerender(); },
    pushOn: async (el) => {
      el.disabled = true; el.textContent = '켜는 중…';
      try { await enablePush(); toast('알림을 켰어요! 앱을 닫아도 알려줄게요'); rerender(); }
      catch (e) {
        console.error(e); el.disabled = false; el.textContent = '알림 켜기';
        toast(e.message === 'denied' ? '알림이 꺼져 있어요. 설정 → 스케줄버디 → 알림을 켜주세요' : '알림을 켜지 못했어요');
      }
    },
    camAskClose: () => { state.ui.camAsk = null; rerender(); },
    celebrateOk: () => { state.celebrate = null; rerender(); }
  };
  const askIt = state.ui.camAsk && find(state.ui.camAsk);
  const camAskSheet = askIt ? `<div class="sheet-back" data-act="camAskClose"></div>
    <div class="sheet" role="dialog" aria-label="확인 방법 고르기">
      <div class="row between"><h2 style="font-size:18px">${esc(askIt.title)}</h2><button class="icon-btn" data-act="camAskClose" aria-label="닫기">✕</button></div>
      <p class="lbl">부모님이 확인하는 숙제예요. 어떻게 알릴까요?</p>
      <button class="btn primary full big-btn" data-act="done" data-arg="${esc(askIt.key)}" data-how="photo">📷 사진 올려서 보내기</button>
      <button class="btn soft full big-btn" data-act="done" data-arg="${esc(askIt.key)}" data-how="mom">🙋 엄마 확인 요청</button>
    </div>` : '';
  const hf = ui.hwSheet;
  const hwSheet = hf ? `<div class="sheet-back" data-act="hwClose"></div>
    <div class="sheet" role="dialog" aria-label="할 일 ${hf.id ? '고치기' : '넣기'}">
      <div class="row between"><h2 style="font-size:18px">${hf.id ? '이 할 일을 고치거나 지울까요?' : '몇 시에 할까요?'}</h2><button class="icon-btn" data-act="hwClose" aria-label="닫기">✕</button></div>
      <div class="field"><label for="hw-t">할 일</label><input id="hw-t" class="inp" value="${esc(hf.title)}" maxlength="60"></div>
      <div class="field"><label for="hw-time">시간</label><input id="hw-time" class="inp big-inp" type="time" value="${esc(hf.time || '')}" ${hf.any ? 'disabled' : ''}></div>
      <button class="link-btn" data-act="hwAny" style="align-self:flex-start">${hf.any ? '✓ ' : ''}시간 없이 아무 때나 할래요</button>
      <button class="btn primary full big-btn" data-act="hwSave">${hf.id ? '고치기' : '오늘 할 일에 넣기'}</button>
      ${hf.id ? '<button class="btn ghost full" data-act="hwDel" style="color:#DC2626">지우기</button>' : ''}
    </div>` : '';
  return { html: html + camAskSheet + hwSheet + starLogSheet(true), handlers: { ...handlers, ...starHandlers() }, after };
}

// 학원 시작 무렵 "도착했어?", 끝날 무렵 "집에 가요?" 묻기
const snoozed = {};
function arrivalPrompt(items, today, nowM) {
  for (const i of items) {
    if (!i.arrive || !i.start) continue;
    const st = toMin(i.start), en = i.end ? toMin(i.end) : st + 60;
    const arrived = state.arrivals[arrivalKey(today, i.id, 'arrive')];
    const left = state.arrivals[arrivalKey(today, i.id, 'leave')];
    if (!arrived && nowM >= st - 10 && nowM <= st + 40 && !(snoozed[i.id] > Date.now())) {
      return `<div class="arrive-card" role="alert"><p class="arrive-q">${esc(i.title)}에 도착했어?</p><p class="lbl">부모님께 알릴까요?${i.arrivePts ? ` 알리면 +⭐${i.arrivePts}` : ''}</p>
        <div class="row"><button class="btn ghost grow" data-act="snooze" data-arg="${esc(i.id)}">아직 가는 중</button>
        <button class="btn primary grow" data-act="arrive" data-arg="${esc(i.id)}|arrive">도착했어요</button></div></div>`;
    }
    if (arrived && !left && i.end && nowM >= en - 5 && nowM <= en + 40 && !(snoozed[i.id + 'L'] > Date.now())) {
      return `<div class="arrive-card leave" role="alert"><p class="arrive-q">${esc(i.title)} 끝났어?</p><p class="lbl">집에 간다고 부모님께 알릴까요?</p>
        <div class="row"><button class="btn ghost grow" data-act="snooze" data-arg="${esc(i.id)}L">아직이요</button>
        <button class="btn primary grow" data-act="arrive" data-arg="${esc(i.id)}|leave">집에 가요</button></div></div>`;
    }
  }
  return '';
}

function pushCard() {
  const st = pushStatus();
  if (st === 'on') return '';
  const msg = {
    off: ['앱을 닫아도 알림 받기', '공부 시작 10분 전, 놀이 끝나기 10분 전에 폰으로 알려줘요.', true],
    'need-home': ['알림을 받으려면', '먼저 Safari 공유 버튼 → "홈 화면에 추가"를 하고, 홈 화면 아이콘으로 열어주세요.', false],
    denied: ['알림이 꺼져 있어요', '아이폰 설정 → 알림 → 스케줄버디에서 알림을 켜주세요.', false],
    unsupported: ['이 기기는 알림을 받을 수 없어요', '앱이 열려 있을 때만 알려줄게요.', false]
  }[st];
  return `<div class="card push-card"><h2>${msg[0]}</h2><p class="lbl">${msg[1]}</p>${msg[2] ? '<button class="btn primary full" data-act="pushOn">알림 켜기</button>' : ''}</div>`;
}

// 목표 달성 축하는 목표마다 한 번만
function checkGoalCelebrate(goals) {
  if (state.celebrate) return;
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem('sb-celebrated') || '[]'); } catch (e) { /* 저장 불가 */ }
  for (const g of goals) {
    if (!goalProgress(g).done || seen.includes(g.id)) continue;
    seen.push(g.id);
    try { localStorage.setItem('sb-celebrated', JSON.stringify(seen)); } catch (e) { /* 저장 불가 */ }
    state.celebrate = { title: `${g.reward} 받을 수 있어요!`, sub: `${goalCond(g)} 성공! 부모님께 알려드렸어요.` };
    setTimeout(() => { confettiFrom(null, 140); yay(); buzz([40, 60, 40, 60, 80]); rerender(); }, 300);
    return;
  }
}

// ---- 앱이 열려 있을 때 일정 알림 ----
// 공부: 시작 10분 전, 시작할 때 / 여가: 끝나기 10분 전, 끝날 때 (소리)
const fired = new Set();
function wasFired(k) {
  try { return JSON.parse(localStorage.getItem('sb-fired') || '[]').includes(k); } catch (e) { return fired.has(k); }
}
function setFired(k) {
  fired.add(k);
  try {
    const s = JSON.parse(localStorage.getItem('sb-fired') || '[]').filter((x) => x.startsWith(ymd()));
    s.push(k); localStorage.setItem('sb-fired', JSON.stringify(s));
  } catch (e) { /* 이번 실행 동안만 기억 */ }
}
export function checkAlarms() {
  if (!state.profile || state.profile.role !== 'child') return;
  const today = ymd();
  const nowM = toMin(nowHM());
  for (const i of itemsFor(today)) {
    if ((i.kind !== 'schedule' && i.kind !== 'book') || !i.start) continue;
    const s = i.kind === 'schedule' ? state.schedules.find((x) => x.id === i.id) : null;
    if (s && s.alarm === false) continue;
    let alarm = null;
    if (i.leisure) {
      if (!i.end) continue;
      const en = toMin(i.end);
      const pre = `${today}_${i.id}_lpre`, at = `${today}_${i.id}_lend`;
      if (nowM >= en && nowM <= en + 3 && !wasFired(at)) { setFired(at); setFired(pre); alarm = { sub: '놀이 시간이 끝났어요', title: `${i.title} 끝! 이제 정리하자`, leisure: true }; }
      else if (nowM >= en - 10 && nowM < en && !wasFired(pre)) { setFired(pre); alarm = { sub: `놀이 시간 ${en - nowM}분 남았어요`, title: `${i.end}에 ${i.title} 끝나요`, leisure: true }; }
    } else {
      if (i.status !== 'todo') continue;
      const st = toMin(i.start);
      const pre = `${today}_${i.id}_pre`, at = `${today}_${i.id}_at`;
      if (nowM >= st && nowM <= st + 3 && !wasFired(at)) { setFired(at); setFired(pre); alarm = { sub: '지금 시작할 시간이에요', title: `${i.start} ${i.title}` }; }
      else if (nowM >= st - 10 && nowM < st && !wasFired(pre)) { setFired(pre); alarm = { sub: `${st - nowM}분 뒤에 시작해요`, title: `${i.start} ${i.title}` }; }
    }
    if (alarm) {
      state.alarm = alarm; state.ui.kidTab = 'today';
      chime(alarm.leisure ? 'leisure' : 'study');
      buzz(alarm.leisure ? [400, 200, 400, 200, 400] : [300, 150, 300]);
      rerender();
      break;
    }
  }
}

function getTimerKey() { try { const t = JSON.parse(localStorage.getItem('sb-timer-' + (state.kid || '')) || 'null'); return t && t.key; } catch { return null; } }
