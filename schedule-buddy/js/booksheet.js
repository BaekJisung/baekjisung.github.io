// 부모 화면: 교재 계획 설정(교재 등록 화면 안)과, 메인 스케줄에서 교재 일정 바꾸기
import { state, rerender, setOverride, moveSession, setWeekRule, syncBookAlarms, setBookFields } from './store.js';
import { linkIds, DEFAULT_WEEK, hasPlan, planSummary, unitText, parseUnitText, assignments, timeFor, PACES, targetCheck, amt, uniqExtras, hasExtra, exKey, parseTocPaste, EX_PRESET, buildToc, tocFromUnits, orderUnits, sessionsOf } from './bookplan.js';
import { warnOverlap } from './overlap.js';
import { catchupNote } from './catchup.js';
import { isPremium, premiumBadge } from './member.js';
import { listen, voiceSupported } from './voice.js';
import { icon, esc, toast, DAYS, ymd, addDays, parseYmd, fmtMD } from './util.js';

const MODES = [['off', '안 함'], ['any', '아무 때나'], ['time', '시간']];

// ---------- 교재 등록 화면의 "단원·회차"와 "언제 할까요" ----------
export function planFormSection(bf) {
  const plan = bf.plan || (bf.plan = { on: false, week: DEFAULT_WEEK(), extras: [], points: 0, camCheck: true, alarm: true, startDate: ymd() });
  return `${unitsSection(bf)}
    <div class="row between"><span><b>메인 스케줄에 넣기</b><br><span class="lbl">공부하는 날마다 그날 할 분량(회차나 쪽수)이 오늘 할 일로 떠요</span></span>
      <button class="toggle ${plan.on ? 'on' : ''}" data-act="bfPlanOn" aria-pressed="${!!plan.on}">${plan.on ? '켜짐' : '꺼짐'}</button></div>
    ${plan.on ? whenSection(plan) : ''}`;
}
// 차례 글 붙여넣기 + 단원·회차 + 단원마다 추가로 하는 것
export function unitsSection(bf) {
  const plan = bf.plan; const ex = plan.extras || (plan.extras = []);
  const tp = bf._toc || (bf._toc = { text: '', note: '', err: '' });
  return `
    <div class="ai-box">
      <p class="ai-title">📷 차례 사진을 고르면 단원·쪽수·회차를 자동으로 채워요</p>
      <p class="lbl">차례 쪽을 미리 찍어 두고 여기서 골라요 (여러 장 한 번에). 폰 안에서 읽어서 AI를 쓰지 않아요. 처음 한 번은 글자 인식 준비로 조금 걸려요.</p>
      <label class="btn primary full ai-file ${tp.busy ? 'disabled' : ''}">${tp.busy ? `<span class="spin"></span> ${esc(tp.busy)}` : '📷 차례 사진 고르기'}<input id="toc-photo" type="file" accept="image/*" multiple hidden ${tp.busy ? 'disabled' : ''}></label>
      <details class="toc-paste-box" ${tp.text ? 'open' : ''}><summary class="lbl">글자를 직접 붙여 넣기</summary>
      <textarea id="toc-paste" class="inp area" rows="5" placeholder="사진 앱 글자 인식으로 복사한 글을 여기에 붙여 넣기">${esc(tp.text)}</textarea>
      <button class="btn soft full" data-act="tocParse">목차로 정리하기</button></details>
      ${tp.note ? `<p class="ai-done">✅ ${esc(tp.note)}<br><span class="lbl">아래 목차를 확인하고, 틀린 곳은 고친 다음 넘어가세요.</span></p>` : ''}
      ${tp.err ? `<p class="err">${esc(tp.err)}</p>` : ''}
    </div>
    <div class="field"><label>단원 없이 1회차, 2회차…로만 되어 있나요?</label>
      <div class="row"><input id="fl-from" class="inp" type="number" inputmode="numeric" min="1" value="1" style="width:80px"><span>회차부터</span>
        <input id="fl-to" class="inp" type="number" inputmode="numeric" min="1" placeholder="40" style="width:80px"><span>회차까지</span>
        <button class="btn soft small" data-act="flatFill">넣기</button></div></div>
    <div class="field"><label for="b-units">단원과 회차 (목차)</label>
      <textarea id="b-units" class="inp area" rows="8" placeholder="단원마다 한 줄: 단원 이름과 회차 (쪽은 안 적어도 돼요)\n예)\n1 큰 수 1-1~1-5\n2 각도 2-1~2-5\n3 곱셈과 나눗셈 3-1~3-6">${esc(bf._unitText ?? unitText(bf.units))}</textarea>
      <p class="lbl">1-1~1-5처럼 회차를 적으면 하루에 한 회차씩 배정해요. 목차가 있는 교재는 쪽수를 안 적어도 돼요. 회차 없이 쪽만 적은 단원(예: 1 큰 수 6쪽)은 쪽수로 나눠요. <b>목차가 큰 의미 없는 문제집은 비워 두세요.</b> 끝낼 날짜까지 하루 몇 쪽씩 할지 저절로 나눠요. (예: 180쪽 문제집을 1월 31일까지, 평일마다 하면 → 하루 5쪽)</p></div>
`;
}
// ---------- 목차를 숫자로: 대분류(단원) · 중분류(챕터) · 소분류(회차) ----------
const T2 = (bf) => bf._toc2 || (bf._toc2 = tocFromUnits(bf.units));
export function readToc2(bf) {
  const g = (id) => document.getElementById(id); if (!g('t2-n1')) return false;
  const t = T2(bf); const v = (id, old) => (!g(id) ? old : g(id).value === '' ? '' : Math.max(0, Number(g(id).value) || 0));
  const top = [v('t2-n1', t.n1), v('t2-n2', t.n2), v('t2-n3', t.n3)];
  const wasUnits = Number(t.n1) > 0;
  const changed = top[0] !== t.n1 || top[1] !== t.n2 || top[2] !== t.n3;
  // 단원(대분류)이 있으면 챕터·회차는 단원마다 직접 적어요 → 표는 지우지 않고 그대로 써요
  if (wasUnits || !changed) document.querySelectorAll('[data-t2row]').forEach((el) => { const i = Number(el.dataset.t2row); t.rows = t.rows || []; const r = t.rows[i] || (t.rows[i] = {}); r[el.dataset.t2k] = el.value === '' ? '' : Math.max(0, Number(el.value) || 0); });
  [t.n1, t.n2, t.n3] = top;
  if (Number(t.n1) > 0) { t.n2 = 0; t.n3 = 0; t.rows = (t.rows || []).slice(0, Number(t.n1)); }
  else if (changed) t.rows = []; // 위 숫자를 바꾸면 아래 표를 다시 만들어요
  return changed;
}
export function tocNumSection(bf) {
  const t = T2(bf); const n1 = Number(t.n1) || 0, n2 = Number(t.n2) || 0;
  const us = buildToc(t); const total = us.reduce((n, u) => n + u.lessons.length, 0);
  const ss = sessionsOf({ total: 1, units: us, plan: { extras: [] } });
  const top = n1 > 0 ? n1 : n2;
  const unitRows = n1 > 0 ? `<p class="lbl" style="margin-top:14px">단원마다 챕터와 회차를 적어 주세요. 챕터가 없으면 0이나 빈칸으로 두세요.</p>
    <div class="t2-rows">${Array.from({ length: n1 }, (_, i) => { const r = (t.rows || [])[i] || {}; const val = (x) => (x == null || x === '' ? '' : esc(x));
      return `<div class="row t2-row"><b style="min-width:64px">${i + 1}단원</b>
        <input class="inp" type="number" inputmode="numeric" min="0" placeholder="0" value="${val(r.c)}" data-t2row="${i}" data-t2k="c" id="t2-c-${i}" style="width:70px"><span>챕터 ×</span>
        <input class="inp" type="number" inputmode="numeric" min="0" placeholder="회차" value="${val(r.l)}" data-t2row="${i}" data-t2k="l" id="t2-l-${i}" style="width:70px"><span>회차</span></div>`; }).join('')}</div>
    ${n1 > 1 ? '<button class="link-btn" data-t2copy="1" type="button">2단원부터 1단원과 똑같이 채우기</button>' : ''}` : '';
  const rowsHtml = n1 > 0 ? unitRows : top > 0 && (t.n3 !== '' || (t.rows || []).length) ? `<p class="lbl" style="margin-top:14px">${n1 > 0 ? '단원' : '챕터'}마다 다르면 고쳐요</p>
    <div class="t2-rows">${Array.from({ length: top }, (_, i) => { const r = (t.rows || [])[i] || {}; const c = r.c != null ? r.c : n2; const l = r.l != null ? r.l : t.n3;
      return `<div class="row t2-row"><b style="min-width:64px">${i + 1}${n1 > 0 ? '단원' : '챕터'}</b>
        ${n1 > 0 && n2 > 0 ? `<input class="inp" type="number" inputmode="numeric" min="0" value="${esc(c)}" data-t2row="${i}" data-t2k="c" id="t2-c-${i}" style="width:70px"><span>챕터 ×</span>` : ''}
        <input class="inp" type="number" inputmode="numeric" min="0" value="${esc(l)}" data-t2row="${i}" data-t2k="l" id="t2-l-${i}" style="width:70px"><span>회차</span></div>`; }).join('')}</div>` : '';
  return `
    <div class="field"><label for="t2-n1">대분류는 몇 단원인가요?</label><div class="row"><input id="t2-n1" class="inp big-inp" type="number" inputmode="numeric" min="0" value="${esc(t.n1)}" placeholder="예: 6" style="width:120px"><span class="lbl">단원 (없으면 0)</span></div></div>
    ${n1 > 0 ? '' : `<div class="field"><label for="t2-n2">중분류는 ${n1 > 0 ? '단원마다 ' : ''}몇 챕터인가요?</label><div class="row"><input id="t2-n2" class="inp big-inp" type="number" inputmode="numeric" min="0" value="${esc(t.n2)}" placeholder="0" style="width:120px"><span class="lbl">챕터 (없으면 0)</span></div></div>
    <div class="field"><label for="t2-n3">소분류는 ${n2 > 0 ? '챕터마다 ' : n1 > 0 ? '단원마다 ' : '모두 '}몇 회차인가요?</label><div class="row"><input id="t2-n3" class="inp big-inp" type="number" inputmode="numeric" min="0" value="${esc(t.n3)}" placeholder="예: 5" style="width:120px"><span class="lbl">회차</span></div></div>`}
    ${rowsHtml}
    ${total ? `<p class="ai-done">✅ 모두 ${total}회차 · ${esc(ss[0].short)}부터 ${esc(ss[ss.length - 1].short)}까지</p>` : ''}`;
}
// 1단원과 똑같이 채우기
document.addEventListener('click', (e) => {
  if (!e.target || !e.target.closest || !e.target.closest('[data-t2copy]')) return;
  const f = state.ui.bookForm; if (!f) return;
  readToc2(f); const t = T2(f); const r0 = (t.rows || [])[0] || {};
  for (let i = 1; i < (Number(t.n1) || 0); i++) t.rows[i] = { c: r0.c ?? '', l: r0.l ?? '' };
  rerender();
});
// 숫자를 바꾸면(칸에서 나오면) 바로 다시 그려요
document.addEventListener('change', (e) => {
  if (!e.target || !/^t2-/.test(e.target.id || '')) return;
  const f = state.ui.bookForm; if (!f) return;
  readToc2(f); rerender();
});
// 단원마다 추가로 하는 것 + 회차 몇 개 분량인지
export function extrasSection(bf) {
  const plan = bf.plan; const ex = plan.extras || (plan.extras = []); const W = plan.extraW || (plan.extraW = {});
  const on = (x) => hasExtra(ex, x);
  return `
    <div class="row wrap wz-hints">
      ${EX_PRESET.map((x) => `<button class="chip-sel big ${on(x) ? 'on' : ''}" data-act="bfExtra" data-arg="${x}" aria-pressed="${on(x)}">${x}</button>`).join('')}
      ${ex.filter((x) => !EX_PRESET.some((p) => exKey(p) === exKey(x))).map((x) => `<button class="chip-sel big on" data-act="bfExtra" data-arg="${esc(x)}">${esc(x)} ✕</button>`).join('')}
    </div>
    <div class="row"><input id="bf-extra" class="inp grow" placeholder="다른 것 추가 (예: 서술형 연습)" maxlength="20"><button class="btn soft small" data-act="bfExtraAdd">추가</button></div>
    ${ex.length ? `<h2 class="wz-q" style="margin-top:18px">각각 회차 몇 개 분량인가요?</h2>
    <p class="lbl">1-1, 1-2 같은 회차 하나를 1로 봤을 때예요. 예) 회차는 하루 4개쯤 하는데 단원평가는 하루에 하나밖에 못 하면 → 4</p>
    ${ex.map((x) => { const w = Math.max(1, Number(W[x]) || 1); return `<div class="field"><label>${esc(x)}</label><div class="row wrap">${[1, 2, 3, 4, 5].map((n) => `<button class="chip-sel ${w === n ? 'on' : ''}" data-act="bfExtraW" data-arg="${esc(x)}|${n}">${n}개</button>`).join('')}</div></div>`; }).join('')}` : ''}`;
}

// 언제부터·언제 할지·포인트·카메라 (문제집과 매일 하는 교재가 같이 써요)
export function whenSection(plan) {
  return startField(plan) + linkField(plan) + weekField(plan) + pointsField(plan);
}
export const startField = (plan) => `<div class="field"><label for="bf-startdate">언제부터 시작할까요?</label><input id="bf-startdate" class="inp" type="date" value="${esc(plan.startDate || ymd())}"></div>`;
export function linkField(plan, noDirect = false) {
  return `${(() => { const hosts = state.schedules.filter((x) => x.type !== 'leisure' && x.kind !== 'school' && (!x.until || x.range));
        const titles = [...new Set(hosts.map((x) => x.title))].sort();
        const ids = linkIds({ plan }).filter((id) => hosts.some((x) => x.id === id));
        const on = (t) => hosts.filter((x) => x.title === t).every((x) => ids.includes(x.id));
        const days = (t) => [...new Set(hosts.filter((x) => x.title === t).flatMap((x) => x.days))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAYS[d]).join('·');
        const picked = titles.filter(on);
        return `<div class="field"><label>언제 할까요?</label><div class="row wrap">
          ${noDirect ? '' : `<button class="chip-sel ${!ids.length ? 'on' : ''}" data-act="bfLink" data-arg="">직접 시간 정하기</button>`}
          ${titles.map((t) => `<button class="chip-sel ${on(t) ? 'on' : ''}" data-act="bfLink" data-arg="${esc(t)}">📌 ${esc(t)} 시간에 <span class="lbl">${days(t)}</span></button>`).join('')}</div>
          ${ids.length ? `<p class="lbl link-note">${picked.map((t) => `'${esc(t)}'`).join(', ')} 일정이 있는 날 그 시간에 해요. 시간표에는 그 일정 칸 하나로 보이고, 포인트는 이 교재 포인트로 줘요.</p>` : ''}</div>`; })()}`;
}
export const isLinked = (plan) => linkIds({ plan }).some((id) => state.schedules.some((x) => x.id === id));
export function weekField(plan) {
  return `${linkIds({ plan }).some((id) => state.schedules.some((x) => x.id === id)) ? '' : `<div class="field"><label>요일마다 언제 할까요?</label>
        <div class="weekrules">
          ${[1, 2, 3, 4, 5, 6, 0].map((wd) => { const r = plan.week[wd] || { mode: 'off' }; return `
            <div class="wr">
              <b class="${wd === 0 ? 'sun' : ''}">${DAYS[wd]}</b>
              <div class="mini-seg">${MODES.map(([k, l]) => `<button class="${r.mode === k ? 'on' : ''}" data-act="bfMode" data-arg="${wd}|${k}" aria-pressed="${r.mode === k}">${l}</button>`).join('')}</div>
              ${r.mode === 'time' ? `<div class="wr-times"><input id="bw-s-${wd}" class="inp t" type="time" value="${esc(r.start || '')}" aria-label="${DAYS[wd]}요일 시작"><span>~</span><input id="bw-e-${wd}" class="inp t" type="time" value="${esc(r.end || '')}" aria-label="${DAYS[wd]}요일 끝"></div>` : '<span class="lbl wr-note">' + (r.mode === 'any' ? '시간 없이 그날 할 일로' : '쉬어요') + '</span>'}
            </div>`; }).join('')}
        </div>
        <button class="link-btn" data-act="bfCopyMon">월요일 설정을 화~금에 똑같이</button>
      </div>`}`;
}
export function pointsField(plan, noPts = false) {
  return `<div class="grid2">
        ${noPts ? '' : `<div class="field"><label for="bf-points">하루 분량 포인트</label><input id="bf-points" class="inp" type="number" inputmode="numeric" min="0" value="${esc(plan.points ?? 0)}"></div>`}
        <div class="field"><label>완료 확인 ${premiumBadge}</label>${isPremium()
          ? `<button class="toggle ${plan.camCheck ? 'on' : ''}" data-act="bfCam" style="min-height:50px">${plan.camCheck ? '📷 카메라 켜짐' : '카메라 꺼짐'}</button>`
          : '<button class="toggle locked" data-act="upsellOpen" style="min-height:50px">🔒 카메라 확인</button>'}</div>
      </div>`;
}

export function readPlanForm(bf) {
  const g = (id) => document.getElementById(id);
  const plan = bf.plan;
  if (!plan) return;
  if (g('bf-startdate')) plan.startDate = g('bf-startdate').value || ymd();
  if (g('bf-points')) plan.points = Math.max(0, Number(g('bf-points').value) || 0);
  for (let wd = 0; wd < 7; wd++) {
    const r = plan.week[wd];
    if (r && r.mode === 'time' && g('bw-s-' + wd)) { r.start = g('bw-s-' + wd).value; r.end = g('bw-e-' + wd).value; }
  }
  if (g('b-units')) bf._unitText = g('b-units').value;
  readToc2(bf);
  if (g('toc-paste') && bf._toc) bf._toc.text = g('toc-paste').value;
}

export function planFormHandlers(readAll) {
  const bf = () => state.ui.bookForm;
  return {
    bfExtra: (el) => { readAll(); const p = bf().plan; const x = el.dataset.arg; p.extras = hasExtra(p.extras, x) ? p.extras.filter((y) => exKey(y) !== exKey(x)) : uniqExtras([...p.extras, x]); rerender(); },
    bfExtraW: (el) => { readAll(); const [x, n] = el.dataset.arg.split('|'); const p = bf().plan; p.extraW = { ...(p.extraW || {}), [x]: Number(n) }; rerender(); },
    bfExtraAdd: () => { readAll(); const v = document.getElementById('bf-extra').value.trim(); if (v) bf().plan.extras = uniqExtras([...bf().plan.extras, v]); rerender(); },
    bfPlanOn: () => { readAll(); bf().plan.on = !bf().plan.on; rerender(); },
    bfLink: (el) => {
      readAll(); const p = bf().plan; const t = el.dataset.arg;
      const cur = linkIds({ plan: p }); delete p.link;
      if (!t) { p.links = []; rerender(); return; }
      const sids = state.schedules.filter((x) => x.title === t && x.type !== 'leisure' && (!x.until || x.range)).map((x) => x.id);
      const all = sids.every((id) => cur.includes(id));
      p.links = all ? cur.filter((id) => !sids.includes(id)) : [...new Set([...cur, ...sids])];
      rerender();
    },
    bfMode: (el) => {
      readAll();
      const [wd, mode] = el.dataset.arg.split('|');
      const r = bf().plan.week[wd] || {};
      bf().plan.week[wd] = { mode, start: r.start || '19:30', end: r.end || '20:10' };
      rerender();
    },
    bfCopyMon: () => { readAll(); const m = bf().plan.week[1]; [2, 3, 4, 5].forEach((d) => { bf().plan.week[d] = { ...m }; }); rerender(); },
    flatFill: () => {
      readAll(); const f = bf(); const a = Number(document.getElementById('fl-from').value) || 1, z = Number(document.getElementById('fl-to').value) || 0;
      if (!(z >= a)) { toast('마지막 회차 번호를 넣어 주세요'); return; }
      f._unitText = `${a}~${z}회차`; f.units = parseUnitText(f._unitText, 0); rerender();
    },
    tocParse: () => {
      readAll();
      const f = bf(); const tp = f._toc;
      if (!tp.text.trim()) { toast('차례 글자를 먼저 붙여 넣어 주세요'); return; }
      const units = parseTocPaste(tp.text);
      if (!units.length) { tp.note = ''; tp.err = '단원을 찾지 못했어요. 아래 목차 칸에 직접 적어 주세요.'; rerender(); return; }
      f.units = units; f._unitText = unitText(units); tp.err = '';
      const noPage = units.filter((u) => !u.start && !u.lessons.length).length;
      tp.note = `단원 ${units.length}개 · 회차 ${units.reduce((n, u) => n + u.lessons.length, 0)}개를 찾았어요${noPage ? ` · 시작 쪽을 못 찾은 단원 ${noPage}개는 쪽수를 직접 적어 주세요` : ''}`;
      rerender();
    },
    bfPace: (el) => { readAll(); bf().plan.pace = el.dataset.arg; bf()._tightOk = false; rerender(); },
    bfCam: () => { readAll(); bf().plan.camCheck = !bf().plan.camCheck; rerender(); }
  };
}

export function unitsFromForm(bf, total) {
  if (bf._toc2) return buildToc(bf._toc2); // 숫자로 넣은 목차
  if (bf._unitText == null && (bf.units || []).length) return orderUnits(bf.units); // 손대지 않았으면 저장된 그대로
  const text = bf._unitText ?? unitText(bf.units);
  return parseUnitText(text, total);
}

// ---------- 교재 카드에 계획 요약 ----------
export function planSummaryHtml(b) {
  if (!hasPlan(b)) return '';
  const s = planSummary(b);
  if (!s.total) return '';
  return `<div class="plan-sum">
    ${s.next ? `<p class="lbl">다음: <b>${fmtMD(s.next.date)}${s.next.start ? ' ' + esc(s.next.start) : ''}</b> ${esc(s.next.session.short || s.next.session.title)}</p>` : ''}
    ${s.last ? `<p class="lbl ${s.late ? 'warn-text' : ''}">${s.late ? `⚠️ 이대로면 ${fmtMD(s.last)}에 끝나요 (목표 ${fmtMD(b.due)}보다 늦어요 · 공부하는 요일을 늘려 주세요)` : `이대로면 ${fmtMD(s.last)}에 끝나요`}</p>` : (s.done >= s.total ? '<p class="lbl">다 끝냈어요! 🎉</p>' : '')}
    
    ${catchupNote(b)}
  </div>`;
}

// ---------- 메인 스케줄에서 교재 일정 바꾸기 ----------
export function bookSheet() {
  const f = state.ui.bookEdit;
  if (!f) return '';
  const b = state.books.find((x) => x.id === f.bookId);
  if (!b) return '';
  const d = f.date;
  const wd = parseYmd(d).getDay();
  const a = assignments(b)[d];
  const t = timeFor(b, d);
  const over = (b.over || {})[d];
  const rule = (b.plan.week || {})[wd] || { mode: 'off' };
  const opt = f.opt || 'time';
  return `
    <div class="sheet-back" data-act="beClose"></div>
    <div class="sheet" role="dialog" aria-label="교재 일정 바꾸기">
      <div class="row between"><h2 style="font-size:18px">${esc(b.name)}</h2><button class="icon-btn" data-act="beClose" aria-label="닫기">✕</button></div>
      <p class="lbl">${fmtMD(d)} ${DAYS[wd]}요일${a ? ` · ${esc(a.session.short || a.session.title)}` : ''}${t.start ? ` · ${esc(t.start)}~${esc(t.end)}` : ' · 아무 때나'}${over ? ' · 이날만 바뀐 일정' : ''}</p>
      <div class="seg col">
        ${[['time', '이날만 시간 바꾸기'], ['skip', '미루기 (뒤 회차가 전부 한 칸씩 밀려요)'], ['move', '다른 날에 하기 (뒤 일정은 그대로)'], ['week', `매주 ${DAYS[wd]}요일 바꾸기`]].map(([k, l]) => `<button class="${opt === k ? 'on' : ''}" data-act="beOpt" data-arg="${k}">${l}</button>`).join('')}
      </div>
      ${opt === 'time' ? `
        <div class="row"><input id="be-s" class="inp" type="time" value="${esc(t.start)}" aria-label="시작"><span>~</span><input id="be-e" class="inp" type="time" value="${esc(t.end)}" aria-label="끝"></div>
        <button class="link-btn" data-act="beAny" style="align-self:flex-start">시간 없이 '아무 때나'로 하기</button>` : ''}
      ${opt === 'move' ? `
        <div class="grid2"><div class="field"><label for="be-to">옮길 날짜</label><input id="be-to" class="inp" type="date" min="${ymd()}" value="${esc(addDays(d, 1))}"></div>
        <div class="field"><label for="be-ts">시간 (비우면 아무 때나)</label><input id="be-ts" class="inp" type="time" value="${esc(t.start)}"></div></div>
        <p class="lbl">그날 원래 이 교재 공부가 있으면 그날 <b>2회차</b>를 해요 (원래 시간에 하나, 고른 시간에 하나). 없으면 그날 1회차만 해요. 뒤 일정과 끝나는 날은 그대로예요.</p>` : ''}
      ${opt === 'week' ? `
        <div class="mini-seg big">${MODES.map(([k, l]) => `<button class="${(f.wmode || rule.mode) === k ? 'on' : ''}" data-act="beWMode" data-arg="${k}">${l}</button>`).join('')}</div>
        ${(f.wmode || rule.mode) === 'time' ? `<div class="row"><input id="bw-s" class="inp" type="time" value="${esc(rule.start || '19:30')}" aria-label="시작"><span>~</span><input id="bw-e" class="inp" type="time" value="${esc(rule.end || '20:10')}" aria-label="끝"></div>` : ''}
        <p class="lbl">교재 계획의 요일 설정이 바뀌고, 앞으로의 ${DAYS[wd]}요일 일정이 모두 다시 짜여요.</p>` : ''}
      ${opt === 'skip' ? '<p class="lbl">이날 할 회차부터 뒤 회차가 전부 다음 공부하는 날로 한 칸씩 밀려요. 끝나는 날이 늦어질 수 있어요.</p>' : ''}
      <button class="btn primary full big-btn" data-act="beSave">저장하고 계획에 반영</button>
      ${over ? '<button class="btn ghost full" data-act="beReset">이날을 원래 계획대로</button>' : ''}
      <button class="btn soft full" data-act="beAll">📘 교재 계획 전체 바꾸기 (진도 탭에서)</button>
    </div>`;
}

export function bookSheetHandlers() {
  const ui = state.ui;
  const done = (msg) => { const id = ui.bookEdit.bookId; ui.bookEdit = null; toast(msg); rerender(); syncBookAlarms(); warnOverlap('bk_' + id); };
  return {
    tightAck: async (el) => { const [id, d] = el.dataset.arg.split('|'); try { await setBookFields(id, { 'plan.tightAck': d }); toast('목표일을 그대로 지켜볼게요'); } catch (e) { toast('저장하지 못했어요'); } },
    dueLater: async (el) => { const [id, d] = el.dataset.arg.split('|'); try { await setBookFields(id, { due: d }); toast(`끝나는 날을 ${fmtMD(d)}로 늦췄어요`); syncBookAlarms(); } catch (e) { toast('저장하지 못했어요'); } },
    bookItem: (el) => { const [bookId, date] = el.dataset.arg.split('|'); ui.bookEdit = { bookId, date, opt: 'time' }; rerender(); },
    bookWeek: (el) => { const [bookId, date] = el.dataset.arg.split('|'); ui.bookEdit = { bookId, date, opt: 'week' }; rerender(); },
    beClose: () => { ui.bookEdit = null; rerender(); },
    beAll: () => {
      const b = state.books.find((x) => x.id === ui.bookEdit.bookId);
      ui.bookEdit = null; ui.tab = 'prog';
      if (b) { ui.bookForm = JSON.parse(JSON.stringify({ ...b, createdAt: null, updatedAt: null })); if (!ui.bookForm.plan.week) ui.bookForm.plan.week = DEFAULT_WEEK(); }
      rerender(); window.scrollTo(0, 0);
    },
    beOpt: (el) => { ui.bookEdit.opt = el.dataset.arg; rerender(); },
    beWMode: (el) => { ui.bookEdit.wmode = el.dataset.arg; rerender(); },
    beAny: async () => { const f = ui.bookEdit; try { await setOverride(f.bookId, f.date, { any: true }); done('이날은 아무 때나 하기로 바꿨어요'); } catch (e) { console.error(e); toast('저장하지 못했어요'); } },
    beReset: async () => { const f = ui.bookEdit; try { await setOverride(f.bookId, f.date, null); done('원래 계획대로 돌렸어요'); } catch (e) { console.error(e); toast('저장하지 못했어요'); } },
    beSave: async (el) => {
      const f = ui.bookEdit; const g = (id) => document.getElementById(id);
      el.disabled = true;
      try {
        if (f.opt === 'time') {
          const s = g('be-s').value, e = g('be-e').value;
          if (!s) { el.disabled = false; toast('시작 시간을 넣거나 아무 때나를 눌러주세요'); return; }
          await setOverride(f.bookId, f.date, { start: s, end: e || '' });
          done('이날 시간을 바꿨어요');
        } else if (f.opt === 'skip') {
          await setOverride(f.bookId, f.date, { skip: true });
          done('미뤘어요. 뒤 회차가 한 칸씩 밀려요');
        } else if (f.opt === 'move') {
          const to = g('be-to').value; const ts = g('be-ts').value;
          if (!to || to === f.date) { el.disabled = false; toast('옮길 날짜를 골라주세요'); return; }
          const two = await moveSession(f.bookId, f.date, to, ts ? { start: ts, end: '' } : { any: true });
          done(two ? `${fmtMD(to)}에 2회차를 하도록 했어요` : `${fmtMD(to)}에 하도록 옮겼어요`);
        } else {
          const wd = parseYmd(f.date).getDay();
          const b = state.books.find((x) => x.id === f.bookId);
          const mode = f.wmode || (b.plan.week[wd] || {}).mode || 'off';
          const rule = mode === 'time' ? { mode, start: g('bw-s').value || '19:30', end: g('bw-e').value || '' } : { mode };
          await setWeekRule(f.bookId, wd, rule);
          done(`매주 ${DAYS[wd]}요일 설정을 바꿨어요`);
        }
      } catch (e) { console.error(e); el.disabled = false; toast('저장하지 못했어요'); }
    }
  };
}

// 요일별 화면에 보여줄 "매주 교재" 줄
export function weeklyBookRows(wd) {
  const next = (() => { let d = ymd(); for (let i = 0; i < 7; i++) { if (parseYmd(d).getDay() === wd) return d; d = addDays(d, 1); } return ymd(); })();
  return state.books.filter((b) => hasPlan(b) && !linkIds(b).length && b.plan.week && b.plan.week[wd] && b.plan.week[wd].mode !== 'off').map((b) => { // 기존 일정에 붙인 교재는 그 일정 안에 보여요
    const r = b.plan.week[wd];
    return `<div class="list-item">
      <div class="time">${r.mode === 'time' ? esc(r.start) + `<span class="lbl">${esc(r.end || '')}</span>` : '언제든'}</div>
      <div class="grow"><p class="big">📘 ${esc(b.name)}</p><p class="lbl">교재 계획 · 그날 회차가 자동으로 들어가요</p></div><button class="edit-pill" data-act="bookWeek" data-arg="${esc(b.id)}|${next}">수정</button></div>`;
  }).join('');
}



// 차례 사진 고르기 → 폰 안에서 글자 인식 → 목차 칸 채우기
document.addEventListener('change', async (e) => {
  if (!e.target || e.target.id !== 'toc-photo') return;
  const f = state.ui.bookForm; if (!f || !f._toc) return;
  const files = [...e.target.files].slice(0, 6); if (!files.length) return;
  readPlanForm(f);
  const tp = f._toc; tp.err = ''; tp.note = '';
  const step = (m) => { tp.busy = m; rerender(); };
  try {
    const { readTocPhotos } = await import('./ocr.js');
    const r = await readTocPhotos(files, step);
    if (!r.units.length) tp.err = '차례를 읽지 못했어요. 차례 쪽이 화면에 크게, 반듯하게 나오게 다시 찍어 주세요.';
    else {
      f.units = r.units; f._unitText = unitText(r.units);
      const noPage = r.units.filter((u) => !u.start && !u.lessons.length).length;
      tp.note = `단원 ${r.units.length}개 · 회차 ${r.units.reduce((n, u) => n + u.lessons.length, 0)}개를 읽었어요${noPage ? ` · 시작 쪽을 못 읽은 단원 ${noPage}개는 쪽수를 직접 적어 주세요` : ''}. 사진에서 읽은 거라 틀릴 수 있어요`;
    }
  } catch (err) { console.error(err); tp.err = err.message || '사진을 읽지 못했어요'; }
  tp.busy = ''; rerender();
});
