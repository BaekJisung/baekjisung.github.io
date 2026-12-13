// 공부 기록: 아이가 완료한 교재 회차(와 다른 할 일)를 날짜별로 모아 봐요
import { state, rerender, readKidCol, childName } from './store.js';
import { sessionsOf, joinS } from './bookplan.js';
import { esc, toast, parseYmd, DAYS } from './util.js';

async function load() {
  const [comps, logs, tasks] = await Promise.all([readKidCol(state.kid, 'completions'), readKidCol(state.kid, 'studylog'), readKidCol(state.kid, 'tasks')]);
  const mins = {}; logs.forEach((l) => { mins[l.id] = Math.round((l.secs || 0) / 60); });
  return { comps, mins, tasks };
}

export function historyView() {
  const h = state.ui.history;
  if (!h) return '';
  if (!h.data) return `<div class="ovl"><div class="ovl-top"><h2>📖 공부 기록</h2><button class="btn ghost small" data-act="histClose">닫기</button></div><div class="ovl-body"><p class="grade-row"><span class="spin dark"></span> 기록을 불러오는 중…</p></div></div>`;
  const { comps, mins, tasks } = h.data;
  const tab = h.tab || (h.bookId ? h.bookId : 'all');
  const books = state.books;
  let rows = [];
  if (tab === 'other') {
    rows = comps.filter((c) => !String(c.id).includes('_bk_')).map((c) => ({ date: c.date, what: c.title || (state.schedules.find((x) => x.id === c.scheduleId) || {}).title || '일정', status: c.status, m: mins[c.id] || 0 }))
      .concat(tasks.filter((t) => t.status && t.status !== 'todo').map((t) => ({ date: t.date, what: t.title, status: t.status, m: mins[t.id] || 0 })));
  } else {
    const list = tab === 'all' ? books : books.filter((b) => b.id === tab);
    list.forEach((b) => {
      const ss = sessionsOf(b);
      comps.filter((c) => new RegExp('_bk_' + b.id + '(_\\d+)?$').test(String(c.id))).forEach((c) => {
        const part = ss.slice(c.sessionIdx, c.sessionIdx + (c.n || 1));
        const s = part.length ? joinS(part) : null;
        rows.push({ date: c.date, book: b.name, what: s ? (s.short || s.title) : (c.sessionTitle || ''), full: s ? s.title : '', status: c.status, m: mins[c.id] || 0 });
      });
    });
  }
  rows.sort((a, b) => (a.date < b.date ? 1 : -1));
  const byMonth = {};
  rows.forEach((r) => { const k = r.date.slice(0, 7); (byMonth[k] = byMonth[k] || []).push(r); });
  const totalMin = rows.reduce((n, r) => n + r.m, 0);
  return `<div class="ovl" role="dialog" aria-label="공부 기록">
    <div class="ovl-top"><h2>📖 ${esc(childName())} 공부 기록</h2><button class="btn ghost small" data-act="histClose">닫기</button></div>
    <div class="ovl-body grade-body">
      <div class="hist-tabs">${[['all', '교재 전체'], ...books.map((b) => [b.id, b.name]), ['other', '다른 할 일']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="histTab" data-arg="${esc(k)}">${esc(l)}</button>`).join('')}</div>
      <p class="lbl">완료 ${rows.length}번${totalMin ? ` · 타이머로 잰 공부 ${totalMin >= 60 ? Math.floor(totalMin / 60) + '시간 ' : ''}${totalMin % 60}분` : ''}</p>
      ${rows.length ? Object.entries(byMonth).map(([mo, rs]) => `<h3 class="grade-page">${Number(mo.slice(0, 4))}년 ${Number(mo.slice(5))}월 <span class="lbl">${rs.length}번</span></h3>
        ${rs.map((r) => `<div class="hist-row">
          <span class="hist-date">${parseYmd(r.date).getDate()}일<span class="lbl">${DAYS[parseYmd(r.date).getDay()]}</span></span>
          <div class="grow"><p>${r.book && tab === 'all' ? `<span class="lbl">${esc(r.book)}</span> ` : ''}<b>${esc(r.what)}</b></p>${r.full && r.full !== r.what ? `<p class="lbl">${esc(r.full.replace(/ \+ /g, ', '))}</p>` : ''}</div>
          <span class="hist-st">${r.status === 'approved' ? '✅' : '☑️'}${r.m ? `<span class="lbl">${r.m}분</span>` : ''}</span></div>`).join('')}`).join('')
        : '<p class="lbl">아직 완료한 기록이 없어요.</p>'}
      <p class="lbl">☑️ 완료 (부모님 확인 전) · ✅ 확인 완료</p>
    </div></div>`;
}

export function historyHandlers() {
  const ui = state.ui;
  return {
    histOpen: async (el) => {
      ui.history = { tab: el.dataset.arg || 'all', data: null }; rerender();
      try { const d = await load(); if (ui.history) { ui.history.data = d; rerender(); } } catch (e) { console.error(e); toast('기록을 불러오지 못했어요'); ui.history = null; rerender(); }
    },
    histTab: (el) => { ui.history.tab = el.dataset.arg; rerender(); },
    histClose: () => { ui.history = null; rerender(); }
  };
}
