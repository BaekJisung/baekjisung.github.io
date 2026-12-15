import { starLogSheet, starHandlers } from './starlog.js';
// 부모용 보상 탭: 포인트, 지급할 보상, 위시리스트, 메뉴판, 조건 보상
import {
  state, rerender, points, saveMenu, deleteMenu, markPaid, cancelRedeem, decideWish, deleteWish,
  saveGoal, setGoalStatus, deleteGoal, goalProgress, goalCond, bonusPoints, childName, itemsFor, lvBadge } from './store.js';
import { esc, toast, fmtMD, ymd, addDays, parseYmd, DAYS } from './util.js';

const TEMPLATES = [['게임 30분', 50], ['좋아하는 간식', 100], ['용돈 5,000원', 500], ['보드게임 카페', 800], ['놀이공원 가기', 2000]];

// 이번 주(월~일) 할 일을 다 하면 받을 수 있는 포인트 예상
function weekForecast() {
  const today = ymd(); const off = state.ui.fcWeek || 0;
  const mon = addDays(addDays(today, -parseYmd(today).getDay()), off * 7); // 일요일부터 토요일까지 (요일 버튼 순서와 같게)
  let total = 0, got = 0, waiting = 0, left = 0;
  const days = [...Array(7)].map((_, i) => {
    const d = addDays(mon, i);
    const its = itemsFor(d).filter((x) => !x.leisure && !x.carried && (x.points || 0) > 0);
    const sum = its.reduce((n, x) => n + (x.points || 0), 0);
    its.forEach((x) => {
      if (x.status === 'approved') got += x.points; else if (x.status === 'done') waiting += x.points; else if (d >= today) left += x.points;
    });
    total += sum;
    return { d, sum, past: d < today, isToday: d === today };
  });
  const missed = total - got - waiting - left;
  return `<div class="card wk-fc">
    <div class="row between"><button class="icon-btn" data-act="fcWeek" data-arg="-1" aria-label="지난 주">‹</button>
      <h2 style="text-align:center">📅 ${off === 0 ? '이번 주' : off === 1 ? '다음 주' : off === -1 ? '지난 주' : fmtMD(mon) + ' 주'} 예상 포인트<br><span class="lbl" style="font-weight:500">${fmtMD(mon)} ~ ${fmtMD(addDays(mon, 6))}</span></h2>
      <button class="icon-btn" data-act="fcWeek" data-arg="1" aria-label="다음 주">›</button></div>
    <p class="lbl">이 주의 할 일을 다 하면 받을 수 있는 포인트예요. (놀이·여가는 빼고)</p>
    <p class="num">${total.toLocaleString()}점</p>
    <div class="wk-days">${days.map((x) => `<div class="${x.isToday ? 'today' : ''} ${x.past ? 'past' : ''}"><span>${DAYS[parseYmd(x.d).getDay()]}</span><b>${x.sum}</b></div>`).join('')}</div>
    <div class="wk-sum">
      <span>✅ 받은 것 <b>${got}점</b></span>
      ${waiting ? `<span>⏳ 확인 대기 <b>${waiting}점</b></span>` : ''}
      <span>🎯 남은 것 <b>${left}점</b></span>
      ${missed > 0 ? `<span class="miss">놓친 것 <b>${missed}점</b></span>` : ''}
    </div>
  </div>`;
}
export function rewardsTab() {
  const ui = state.ui;
  const p = points();
  const requested = state.ledger.filter((l) => l.kind === 'spend' && l.status === 'requested');
  const goalsToPay = state.goals.filter((g) => g.status !== 'paid' && goalProgress(g).done);
  const pendingWishes = state.wishes.filter((w) => w.status === 'pending');
  const doneWishes = state.wishes.filter((w) => w.status !== 'pending').slice(-5).reverse();
  const activeGoals = state.goals.filter((g) => g.status !== 'paid');
  const paidGoals = state.goals.filter((g) => g.status === 'paid').slice(-3).reverse();

  return `
    <div class="card row between" style="flex-direction:row">
      <div><p class="lbl">${esc(childName())} 포인트</p><p class="num">${p.balance.toLocaleString()}점 ${lvBadge()}</p></div>
      <div style="text-align:right"><p class="lbl">확인 대기 +${p.pending}점</p>
        <button class="btn soft small" data-act="bonusOpen" style="margin-top:6px">칭찬 포인트 주기</button>
        <button class="btn ghost small" data-act="starOpen" style="margin-top:6px">📜 포인트 내역</button></div>
    </div>
    ${starLogSheet(false)}
    ${weekForecast()}
    ${ui.bonus ? `
      <div class="card">
        <h2>칭찬 포인트</h2>
        <div class="grid2">
          <div class="field"><label for="bn-amt">포인트</label><input id="bn-amt" class="inp" type="number" inputmode="numeric" value="50" min="1"></div>
          <div class="field"><label for="bn-why">이유</label><input id="bn-why" class="inp" placeholder="예: 동생 숙제 도와줌" maxlength="40"></div>
        </div>
        <div class="row"><button class="btn ghost grow" data-act="bonusCancel">취소</button><button class="btn primary grow" data-act="bonusSave">주기</button></div>
      </div>` : ''}

    <div class="card">
      <h2>지급할 보상 ${requested.length + goalsToPay.length ? `<span class="chip orange">${requested.length + goalsToPay.length}</span>` : ''}</h2>
      ${requested.map((l) => `
        <div class="list-item"><div class="grow"><p class="big">${esc(l.reason)}</p><p class="lbl">포인트 ${Math.abs(l.amount)}점으로 교환 요청 · ${l.date ? fmtMD(l.date) : ''}</p></div>
          <button class="btn ghost small" data-act="rejectRedeem" data-arg="${esc(l.id)}">돌려주기</button>
          <button class="btn orange small" data-act="paid" data-arg="${esc(l.id)}">지급 완료</button></div>`).join('')}
      ${goalsToPay.map((g) => `
        <div class="list-item"><div class="grow"><p class="big">${esc(g.reward)}</p><p class="lbl">목표 달성: ${esc(goalCond(g))}</p></div>
          <button class="btn orange small" data-act="goalPaid" data-arg="${esc(g.id)}">지급 완료</button></div>`).join('')}
      ${!requested.length && !goalsToPay.length ? '<p class="lbl">지금 줄 보상은 없어요.</p>' : '<p class="lbl">약속한 보상은 꼭 지켜주세요. 아이의 믿음이 가장 큰 동기예요.</p>'}
    </div>

    <div class="card">
      <h2>위시리스트</h2>
      ${pendingWishes.map((w) => `
        <div class="list-item col">
          <div class="row between"><p class="big">${esc(w.title)}</p><span class="lbl">아이가 제안</span></div>
          <div class="row">
            <label class="lbl" for="wc-${esc(w.id)}">필요 포인트</label>
            <input id="wc-${esc(w.id)}" class="inp grow" type="number" inputmode="numeric" min="1" value="500">
            <button class="btn ghost small" data-act="wishHold" data-arg="${esc(w.id)}">보류</button>
            <button class="btn primary small" data-act="wishOk" data-arg="${esc(w.id)}">승인</button>
          </div>
        </div>`).join('')}
      ${doneWishes.map((w) => `<div class="list-item"><p class="grow">${esc(w.title)}</p><span class="chip ${w.status === 'approved' ? 'green' : 'gray'}">${w.status === 'approved' ? `메뉴판에 추가 · ${w.cost}점` : '보류'}</span>
        <button class="icon-btn" data-act="wishDel" data-arg="${esc(w.id)}" aria-label="지우기">✕</button></div>`).join('')}
      ${!state.wishes.length ? '<p class="lbl">아이가 갖고 싶은 걸 제안하면 여기에 떠요. 승인하면 보상 메뉴판에 추가돼요.</p>' : ''}
    </div>

    <div class="card">
      <div class="row between"><h2>보상 메뉴판</h2><button class="btn soft small" data-act="menuNew">+ 추가</button></div>
      <p class="lbl">아이가 모은 포인트로 골라서 바꾸는 보상이에요.</p>
      ${ui.menuForm ? `
        <div class="grid2">
          <div class="field"><label for="mn-name">보상</label><input id="mn-name" class="inp" value="${esc(ui.menuForm.name || '')}" placeholder="예: 게임 30분" maxlength="30"></div>
          <div class="field"><label for="mn-cost">포인트</label><input id="mn-cost" class="inp" type="number" inputmode="numeric" min="1" value="${esc(ui.menuForm.cost || '')}"></div>
        </div>
        <div class="row">
          ${ui.menuForm.id ? '<button class="btn ghost small" data-act="menuDel">지우기</button>' : ''}
          <button class="btn ghost grow" data-act="menuCancel">취소</button><button class="btn primary grow" data-act="menuSave">저장</button></div>` : ''}
      ${state.menu.map((m) => `
        <button class="list-item clickable" data-act="menuEdit" data-arg="${esc(m.id)}"><p class="grow">${esc(m.name)}</p><span class="chip pts">${m.cost.toLocaleString()}점</span></button>`).join('')}
      ${!state.menu.length && !ui.menuForm ? '<button class="btn ghost full" data-act="menuTemplate">추천 메뉴로 채우기 (게임 30분 50점 등)</button>' : ''}
    </div>

    <div class="card">
      <div class="row between"><h2>조건 보상</h2><button class="btn soft small" data-act="goalNew">+ 만들기</button></div>
      <p class="lbl">목표를 이루면 받는 보상이에요. 작은 보상은 자주, 큰 보상은 가끔 주면 오래가요.</p>
      ${ui.goalForm ? goalForm() : ''}
      ${activeGoals.map((g) => { const pr = goalProgress(g); return `
        <div class="list-item col">
          <div class="row between"><p class="big">${esc(g.reward)}</p>${pr.done ? '<span class="chip green">달성!</span>' : ''}</div>
          <p class="lbl">조건: ${esc(goalCond(g))}</p>
          <div class="bar orange"><div style="width:${pr.pct}%"></div></div>
          <div class="row between"><p class="lbl">${esc(pr.label)}</p>
            <div class="row">${g.type === 'manual' && !pr.done ? `<button class="btn soft small" data-act="goalAchieve" data-arg="${esc(g.id)}">달성 처리</button>` : ''}
            <button class="btn ghost small" data-act="goalDel" data-arg="${esc(g.id)}">지우기</button></div></div>
        </div>`; }).join('')}
      ${paidGoals.map((g) => `<div class="list-item"><p class="grow lbl">${esc(g.reward)} · 지급 완료</p></div>`).join('')}
      ${!state.goals.length && !ui.goalForm ? '<p class="lbl">예: “포인트 1,000점 모으면 용돈 1만 원”, “수학 개념서 일찍 끝내면 놀이공원”</p>' : ''}
    </div>`;
}

function goalForm() {
  const gf = state.ui.goalForm;
  return `
    <div class="goal-form">
      <div class="seg">
        ${[['points', '포인트 모으기'], ['book', '교재 끝내기'], ['manual', '직접 정하기']].map(([k, l]) => `<button class="${gf.type === k ? 'on' : ''}" data-act="goalType" data-arg="${k}" aria-pressed="${gf.type === k}">${l}</button>`).join('')}
      </div>
      ${gf.type === 'points' ? `<div class="field"><label for="gl-target">모을 포인트</label><input id="gl-target" class="inp" type="number" inputmode="numeric" min="10" value="${esc(gf.target || 1000)}"></div>` : ''}
      ${gf.type === 'book' ? (state.books.length ? `
        <div class="grid2">
          <div class="field"><label for="gl-book">교재</label><select id="gl-book" class="inp">${state.books.map((b) => `<option value="${esc(b.id)}" ${gf.bookId === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></div>
          <div class="field"><label for="gl-early">며칠 일찍? (0이면 기한 내)</label><input id="gl-early" class="inp" type="number" inputmode="numeric" min="0" value="${esc(gf.early || 0)}"></div>
        </div>` : '<p class="lbl">먼저 진도 탭에서 교재를 등록해 주세요.</p>') : ''}
      ${gf.type === 'manual' ? `<div class="field"><label for="gl-cond">조건</label><input id="gl-cond" class="inp" value="${esc(gf.cond || '')}" placeholder="예: 받아쓰기 100점 받기" maxlength="40"></div>` : ''}
      <div class="field"><label for="gl-reward">보상</label><input id="gl-reward" class="inp" value="${esc(gf.reward || '')}" placeholder="예: 용돈 10,000원" maxlength="40"></div>
      <p class="err" id="gl-err" hidden></p>
      <div class="row"><button class="btn ghost grow" data-act="goalCancel">취소</button><button class="btn primary grow" data-act="goalSave">저장하고 아이에게 알리기</button></div>
    </div>`;
}

function readGoal() {
  const gf = state.ui.goalForm; const g = (id) => document.getElementById(id);
  if (g('gl-target')) gf.target = g('gl-target').value;
  if (g('gl-book')) gf.bookId = g('gl-book').value;
  if (g('gl-early')) gf.early = g('gl-early').value;
  if (g('gl-cond')) gf.cond = g('gl-cond').value;
  if (g('gl-reward')) gf.reward = g('gl-reward').value;
  return gf;
}

export function rewardHandlers() {
  const sh = starHandlers();
  const ui = state.ui;
  const safe = (fn, ok) => async (el) => { try { await fn(el); if (ok) toast(ok); } catch (e) { console.error(e); toast('저장하지 못했어요'); } };
  return {
    ...sh,
    fcWeek: (el) => { ui.fcWeek = (ui.fcWeek || 0) + Number(el.dataset.arg); rerender(); },
    bonusOpen: () => { ui.bonus = true; rerender(); },
    bonusCancel: () => { ui.bonus = false; rerender(); },
    bonusSave: safe(async () => {
      const a = Number(document.getElementById('bn-amt').value); const why = document.getElementById('bn-why').value.trim() || '칭찬 포인트';
      if (!(a > 0)) throw new Error('amount');
      await bonusPoints(a, why); ui.bonus = false; rerender();
    }, '칭찬 포인트를 줬어요'),
    paid: safe((el) => markPaid(el.dataset.arg), '지급 완료로 표시했어요'),
    rejectRedeem: async (el) => { if (confirm('이 요청을 취소하고 포인트를 돌려줄까요?')) { try { await cancelRedeem(el.dataset.arg); toast('포인트를 돌려줬어요'); } catch (e) { toast('처리하지 못했어요'); } } },
    goalPaid: safe((el) => setGoalStatus(el.dataset.arg, 'paid'), '지급 완료로 표시했어요'),
    wishOk: safe(async (el) => {
      const w = state.wishes.find((x) => x.id === el.dataset.arg); const cost = Number(document.getElementById('wc-' + w.id).value);
      if (!(cost > 0)) throw new Error('cost');
      await decideWish(w, true, cost);
    }, '승인해서 메뉴판에 넣었어요'),
    wishHold: safe((el) => decideWish(state.wishes.find((x) => x.id === el.dataset.arg), false), '보류했어요'),
    wishDel: safe((el) => deleteWish(el.dataset.arg)),
    menuNew: () => { ui.menuForm = { name: '', cost: '' }; rerender(); },
    menuEdit: (el) => { const m = state.menu.find((x) => x.id === el.dataset.arg); if (m) { ui.menuForm = { ...m }; rerender(); } },
    menuCancel: () => { ui.menuForm = null; rerender(); },
    menuSave: safe(async () => {
      const name = document.getElementById('mn-name').value.trim(); const cost = Number(document.getElementById('mn-cost').value);
      if (!name || !(cost > 0)) { toast('보상 이름과 포인트를 넣어주세요'); return; }
      await saveMenu({ name, cost }, ui.menuForm.id); ui.menuForm = null; rerender(); toast('저장했어요');
    }),
    menuDel: async () => { if (confirm('이 보상을 메뉴판에서 지울까요?')) { try { await deleteMenu(ui.menuForm.id); ui.menuForm = null; rerender(); } catch (e) { toast('지우지 못했어요'); } } },
    menuTemplate: safe(async () => { for (const [name, cost] of TEMPLATES) await saveMenu({ name, cost }); }, '추천 메뉴를 넣었어요. 눌러서 바꿀 수 있어요'),
    goalNew: () => { ui.goalForm = { type: 'points', target: 1000, reward: '', bookId: state.books[0]?.id || '', early: 0, cond: '' }; rerender(); },
    goalType: (el) => { readGoal().type = el.dataset.arg; rerender(); },
    goalCancel: () => { ui.goalForm = null; rerender(); },
    goalSave: async () => {
      const gf = readGoal(); const err = document.getElementById('gl-err');
      const fail = (m) => { err.textContent = m; err.hidden = false; };
      if (!gf.reward || !gf.reward.trim()) return fail('보상을 적어주세요.');
      if (gf.type === 'points' && !(Number(gf.target) > 0)) return fail('모을 포인트를 넣어주세요.');
      if (gf.type === 'book' && !gf.bookId) return fail('교재를 골라주세요.');
      if (gf.type === 'manual' && !(gf.cond || '').trim()) return fail('조건을 적어주세요.');
      try { await saveGoal(gf); ui.goalForm = null; rerender(); toast('조건 보상을 만들었어요'); } catch (e) { console.error(e); fail('저장하지 못했어요.'); }
    },
    goalAchieve: safe((el) => setGoalStatus(el.dataset.arg, 'achieved'), '달성으로 표시했어요'),
    goalDel: async (el) => { if (confirm('이 조건 보상을 지울까요?')) { try { await deleteGoal(el.dataset.arg); } catch (e) { toast('지우지 못했어요'); } } }
  };
}
