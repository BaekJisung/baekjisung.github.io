// 오답 노트 + 복습 일정 넣기 + 주간 리포트
import { state, rerender, addTask, setWrongs, itemsFor, childName, kidDoc } from './store.js';
import { homeMinutes, studyMins, freeMins } from './timer.js';
import { esc, toast, ymd, addDays, parseYmd, fmtMD, DAYS } from './util.js';

const openWrongs = () => state.wrongs.filter((w) => w.status !== 'done');
const bookName = (id) => (state.books.find((b) => b.id === id) || {}).name || '';

// 진도 탭 카드
export function wrongCard() {
  const w = openWrongs();
  if (!w.length && !state.wrongs.length) return '';
  const planned = w.filter((x) => x.status === 'planned').length;
  return `<div class="card wrong-card">
    <div class="row between"><h2>📕 오답 노트</h2><span class="chip ${w.length ? 'orange' : 'green'}">${w.length ? `${w.length}문제 남음` : '모두 복습!'}</span></div>
    <p class="lbl">AI 채점에서 틀리거나 안 푼 문제가 모여요.${planned ? ` 복습 일정에 들어간 문제 ${planned}개.` : ''}</p>
    <div class="row"><button class="btn soft small grow" data-act="wrongOpen">오답 노트 보기</button>
    ${w.some((x) => x.status === 'open') ? '<button class="btn primary small grow" data-act="reviewPlan">복습 일정 넣기</button>' : ''}</div>
  </div>`;
}

export function wrongView() {
  if (!state.ui.wrongOpen) return '';
  const w = state.wrongs.slice().reverse();
  const groups = {};
  w.forEach((x) => { const k = `${bookName(x.bookId) || x.title}`; (groups[k] = groups[k] || []).push(x); });
  const ST = { open: ['아직', 'orange'], planned: ['복습 예정', 'blue'], done: ['복습 끝', 'green'] };
  return `<div class="ovl" role="dialog" aria-label="오답 노트">
    <div class="ovl-top"><h2>📕 ${esc(childName())} 오답 노트</h2><button class="btn ghost small" data-act="wrongClose">닫기</button></div>
    <div class="ovl-body grade-body">
      ${w.length ? Object.entries(groups).map(([g, xs]) => `<h3 class="grade-page">${esc(g)}</h3>
        ${xs.map((x) => `<div class="grade-item ${x.status === 'done' ? '' : 'wrong'}">
          <div class="grow"><p><b>${x.page ? x.page + '쪽 ' : ''}${esc(x.no)}번</b> <span class="lbl">${fmtMD(x.date)}</span></p>
          <p class="grade-ans">아이 답 <b>${esc(x.child || '—')}</b> · 정답 <b>${esc(x.answer || '?')}</b></p>
          ${x.explain ? `<p class="lbl">${esc(x.explain)}</p>` : ''}</div>
          <button class="chip-btn ${ST[x.status || 'open'][1]}" data-act="wrongToggle" data-arg="${esc(x.id)}">${ST[x.status || 'open'][0]}</button></div>`).join('')}`).join('')
        : '<p class="lbl">아직 모인 오답이 없어요.</p>'}
      <p class="lbl">표시를 누르면 '아직 ↔ 복습 끝'을 바꿀 수 있어요.</p>
    </div></div>`;
}

// 복습할 날: 3~6일 뒤 중 집공부가 가장 적은 날 (잊어버릴 즈음 다시 보게)
function bestReviewDay() {
  let best = null;
  for (let k = 3; k <= 6; k++) { const d = addDays(ymd(), k); const m = homeMinutes(d); if (!best || m < best.m) best = { d, m }; }
  return best.d;
}
export function reviewSheet() {
  const r = state.ui.reviewPlan;
  if (!r) return '';
  return `<div class="sheet-back" data-act="reviewClose"></div>
    <div class="sheet" role="dialog" aria-label="복습 일정 넣기">
      <h2 style="font-size:18px">📕 오답 복습 일정 넣기</h2>
      <p>아직 복습 안 한 <b>${r.ids.length}문제</b>를 하루 숙제로 넣어요.</p>
      <div class="field"><label for="rv-date">언제 할까요?</label><input id="rv-date" class="inp" type="date" min="${ymd()}" value="${esc(r.date)}"></div>
      <p class="lbl">틀리고 며칠 지나 다시 풀면 더 오래 기억해요. 그래서 3~6일 뒤 중 집공부가 가장 적은 날(${fmtMD(r.date)} ${DAYS[parseYmd(r.date).getDay()]}요일)을 골랐어요.</p>
      <button class="btn primary full big-btn" data-act="reviewSave">숙제로 넣기</button>
    </div>`;
}

// ---------- 주간 리포트 ----------
export function weekReport() {
  const end = addDays(ymd(), (state.ui.reportShift || 0) * 7);
  const days = [...Array(7)].map((_, i) => addDays(end, i - 6));
  let total = 0, done = 0, mins = 0;
  const perDay = days.map((d) => {
    const xs = itemsFor(d).filter((i) => !i.leisure && i.skind !== 'school');
    const dn = xs.filter((i) => i.status !== 'todo').length;
    total += xs.length; done += dn;
    const m = xs.reduce((n, i) => n + studyMins(i.key), 0) + freeMins(d); mins += m;
    return { d, n: xs.length, dn, m };
  });
  const earned = state.ledger.filter((l) => (l.kind === 'earn' || l.kind === 'bonus') && l.status !== 'requested' && days.includes(l.date)).reduce((n, l) => n + (l.amount || 0), 0);
  const wrong = state.wrongs.filter((w) => days.includes(w.date)).length;
  const fixed = state.wrongs.filter((w) => w.status === 'done' && days.includes(w.doneAt)).length;
  const missed = perDay.filter((x) => x.n && x.dn < x.n).map((x) => `${DAYS[parseYmd(x.d).getDay()]}(${x.n - x.dn})`);
  return { days, total, done, mins, earned, wrong, fixed, perDay, missed };
}
export function reportView() {
  if (!state.ui.report) return '';
  const r = weekReport();
  const pct = r.total ? Math.round((r.done / r.total) * 100) : 0;
  const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`);
  const max = Math.max(1, ...r.perDay.map((x) => x.n));
  return `<div class="ovl" role="dialog" aria-label="주간 리포트">
    <div class="ovl-top"><button class="icon-btn" data-act="reportPrev" aria-label="지난주">‹</button><h2>📊 ${esc(kidDoc().emoji || '')} ${esc(childName())} 주간 리포트</h2>${state.ui.reportShift ? '<button class="icon-btn" data-act="reportNext" aria-label="다음 주">›</button>' : ''}<button class="btn ghost small" data-act="reportClose">닫기</button></div>
    <div class="ovl-body grade-body">
      <p class="lbl">${fmtMD(r.days[0])} ~ ${fmtMD(r.days[6])}</p>
      <div class="rep-grid">
        <div><p class="rep-num">${pct}%</p><p class="lbl">완료 (${r.done}/${r.total})</p></div>
        <div><p class="rep-num">${r.mins ? hm(r.mins) : '-'}</p><p class="lbl">잰 공부 시간</p></div>
        <div><p class="rep-num">+${r.earned.toLocaleString()}</p><p class="lbl">받은 포인트</p></div>
        <div><p class="rep-num">${r.wrong}</p><p class="lbl">새 오답 · 복습 ${r.fixed}</p></div>
      </div>
      <div class="rep-bars">${r.perDay.map((x) => `<div class="rep-bar"><div class="rep-col" style="height:${(x.n / max) * 100}%"><div style="height:${x.n ? (x.dn / x.n) * 100 : 0}%"></div></div><span>${DAYS[parseYmd(x.d).getDay()]}</span></div>`).join('')}</div>
      <p class="lbl">막대 전체는 할 일, 진한 부분은 완료한 만큼이에요.</p>
      ${r.missed.length ? `<p>못 한 일이 있던 날: ${r.missed.join(', ')}</p>` : r.total ? '<p>🎉 이번 주 할 일을 모두 해냈어요!</p>' : ''}
      ${openWrongs().length ? `<p>📕 아직 복습 안 한 오답 ${openWrongs().length}문제</p>` : ''}
    </div></div>`;
}

export function reviewHandlers() {
  const ui = state.ui;
  return {
    wrongOpen: () => { ui.wrongOpen = true; rerender(); },
    wrongClose: () => { ui.wrongOpen = false; rerender(); },
    wrongToggle: async (el) => { const w = state.wrongs.find((x) => x.id === el.dataset.arg); if (!w) return; try { await setWrongs([w.id], w.status === 'done' ? { status: 'open' } : { status: 'done', doneAt: ymd() }); } catch (e) { toast('저장하지 못했어요'); } },
    reviewPlan: () => { const ids = state.wrongs.filter((w) => w.status === 'open').map((w) => w.id); if (!ids.length) return; ui.reviewPlan = { ids, date: bestReviewDay() }; rerender(); },
    reviewClose: () => { ui.reviewPlan = null; rerender(); },
    reviewSave: async (el) => {
      const r = ui.reviewPlan; const date = document.getElementById('rv-date').value || r.date;
      const xs = state.wrongs.filter((w) => r.ids.includes(w.id));
      const byPage = {}; xs.forEach((x) => { const k = `${bookName(x.bookId) || x.title}`; (byPage[k] = byPage[k] || []).push(`${x.page ? x.page + '쪽 ' : ''}${x.no}번`); });
      const note = Object.entries(byPage).map(([b, a]) => `${b}: ${a.join(', ')}`).join(' / ');
      el.disabled = true;
      try {
        await addTask({ title: `📕 오답 다시 풀기 (${xs.length}문제)`, date, note: note.slice(0, 200), wrongIds: r.ids });
        await setWrongs(r.ids, { status: 'planned', planDate: date });
        ui.reviewPlan = null; toast(`${fmtMD(date)} 숙제로 넣었어요`);
      } catch (e) { console.error(e); el.disabled = false; toast('넣지 못했어요'); }
      rerender();
    },
    reportOpen: () => { ui.report = true; ui.reportShift = 0; rerender(); },
    reportClose: () => { ui.report = false; rerender(); },
    reportPrev: () => { ui.reportShift = (ui.reportShift || 0) - 1; rerender(); },
    reportNext: () => { ui.reportShift = Math.min(0, (ui.reportShift || 0) + 1); rerender(); }
  };
}
