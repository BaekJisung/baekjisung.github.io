// 부모 화면: 교재 계획 설정(교재 등록 화면 안)과, 메인 스케줄에서 교재 일정 바꾸기
import { state, rerender, setOverride, moveSession, setWeekRule, syncBookAlarms, setBookFields } from './store.js';
import { linkIds, DEFAULT_WEEK, hasPlan, planSummary, unitText, parseUnitText, assignments, timeFor, PACES, targetCheck, amt, uniqExtras, hasExtra, exKey } from './bookplan.js';
import { warnOverlap } from './overlap.js';
import { catchupNote } from './catchup.js';
import { isPremium, premiumBadge } from './member.js';
import { fileToB64, aiToc, applyToc } from './ai.js';
import { listen, voiceSupported } from './voice.js';
import { icon, esc, toast, DAYS, ymd, addDays, parseYmd, fmtMD } from './util.js';

const MODES = [['off', '안 함'], ['any', '아무 때나'], ['time', '시간']];

// ---------- 교재 등록 화면의 "단원·회차"와 "언제 할까요" ----------
export function planFormSection(bf) {
  const plan = bf.plan || (bf.plan = { on: false, week: DEFAULT_WEEK(), extras: [], points: 0, camCheck: true, alarm: true, startDate: ymd() });
  const ex = plan.extras || [];
  const ai = bf._ai || (bf._ai = { imgs: [], text: '', busy: false, notes: null });
  return `${unitsSection(bf)}
    <div class="row between"><span><b>메인 스케줄에 넣기</b><br><span class="lbl">공부하는 날마다 그날 할 분량(회차나 쪽수)이 오늘 할 일로 떠요</span></span>
      <button class="toggle ${plan.on ? 'on' : ''}" data-act="bfPlanOn" aria-pressed="${!!plan.on}">${plan.on ? '켜짐' : '꺼짐'}</button></div>
    ${plan.on ? whenSection(plan) : ''}`;
}
// 차례 사진 AI + 단원·회차 + 단원마다 추가로 하는 것
export function unitsSection(bf) {
  const plan = bf.plan; const ex = plan.extras || (plan.extras = []);
  const ai = bf._ai || (bf._ai = { imgs: [], text: '', busy: false, notes: null });
  return `
    <div class="ai-box">
      <p class="ai-title">✨ 차례 사진 + 말 한마디로 자동 입력</p>
      <p class="lbl">차례 사진을 찍고 이렇게 말해 보세요: "다음 주 월요일부터 2월 말까지, 평일 저녁 7시 반에 하고, 단원마다 응용력 기르기랑 단원평가가 있어"</p>
      ${ai.imgs.length ? `<div class="ai-thumbs">${ai.imgs.map((b, i) => `<div class="ai-th"><img src="data:image/jpeg;base64,${b}" alt="차례 사진 ${i + 1}"><button data-act="aiDel" data-arg="${i}" aria-label="사진 지우기">✕</button></div>`).join('')}</div>` : ''}
      <label class="btn soft full ai-file">📷 차례 사진 ${ai.imgs.length ? '더 넣기' : '찍기 / 고르기'} (최대 4장)<input id="ai-file" type="file" accept="image/*" multiple hidden></label>
      <div class="row"><textarea id="ai-text" class="inp area grow" rows="3" placeholder="언제부터 언제까지, 무슨 요일 몇 시에, 단원마다 추가로 하는 것">${esc(ai.text)}</textarea>
        ${voiceSupported() ? `<button class="mic-btn" data-act="aiMic" aria-label="말로 입력">${icon.mic()}</button>` : ''}</div>
      <button class="btn primary full" data-act="aiRun" ${ai.busy ? 'disabled' : ''}>${ai.busy ? '<span class="spin"></span> AI가 읽는 중… (10~30초)' : 'AI로 채우기'}</button>
      ${ai.notes ? `<p class="ai-done">✅ AI가 채웠어요: ${esc(ai.notes.join(' · '))}<br><span class="lbl">아래 내용을 확인하고 고친 다음 저장하세요.</span></p>` : ''}
      ${ai.err ? `<p class="err">${esc(ai.err)}</p>` : ''}
    </div>
    <div class="field"><label for="b-units">단원과 회차 (목차)</label>
      <textarea id="b-units" class="inp area" rows="8" placeholder="단원 이름과 시작 쪽, 회차는 '-'로 시작\n예)\n1. 곱셈 6\n- (세 자리 수)×(한 자리 수) (1)\n- (세 자리 수)×(한 자리 수) (2)\n2. 나눗셈 40\n- (몇십)÷(몇)">${esc(bf._unitText ?? unitText(bf.units))}</textarea>
      <p class="lbl">회차를 적으면 하루에 한 회차씩 배정해요. <b>목차가 큰 의미 없는 문제집은 비워 두세요.</b> 끝낼 날짜까지 하루 몇 쪽씩 할지 저절로 나눠요. (예: 180쪽 문제집을 1월 31일까지, 평일마다 하면 → 하루 5쪽)</p></div>
    <div class="field"><label>단원마다 추가로 하는 것</label>
      <div class="row wrap">
        ${['응용력 기르기', '단원평가'].map((x) => `<button class="chip-sel ${ex.includes(x) ? 'on' : ''}" data-act="bfExtra" data-arg="${x}" aria-pressed="${ex.includes(x)}">${x}</button>`).join('')}
        ${ex.filter((x) => !['응용력 기르기', '단원평가'].includes(x)).map((x) => `<button class="chip-sel on" data-act="bfExtra" data-arg="${esc(x)}">${esc(x)} ✕</button>`).join('')}
      </div>
      <div class="row"><input id="bf-extra" class="inp grow" placeholder="다른 것 추가 (예: 서술형 연습)" maxlength="20"><button class="btn soft small" data-act="bfExtraAdd">추가</button></div>
    </div>`;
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
export function pointsField(plan) {
  return `<div class="grid2">
        <div class="field"><label for="bf-points">하루 분량 포인트</label><input id="bf-points" class="inp" type="number" inputmode="numeric" min="0" value="${esc(plan.points ?? 0)}"></div>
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
  if (g('ai-text') && bf._ai) bf._ai.text = g('ai-text').value;
}

export function planFormHandlers(readAll) {
  const bf = () => state.ui.bookForm;
  return {
    bfExtra: (el) => { readAll(); const p = bf().plan; const x = el.dataset.arg; p.extras = hasExtra(p.extras, x) ? p.extras.filter((y) => exKey(y) !== exKey(x)) : uniqExtras([...p.extras, x]); rerender(); },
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
    aiDel: (el) => { readAll(); bf()._ai.imgs.splice(Number(el.dataset.arg), 1); rerender(); },
    aiMic: (el) => {
      if (aiRec) { aiRec.stop(); return; }
      const inp = document.getElementById('ai-text'); const base = inp.value ? inp.value + ' ' : '';
      el.classList.add('listening');
      aiRec = listen({
        onText: (t) => { inp.value = base + t; },
        onEnd: () => { aiRec = null; el.classList.remove('listening'); readAll(); },
        onError: (e) => { aiRec = null; el.classList.remove('listening'); if (e === 'not-allowed') toast('마이크 사용을 허용해 주세요'); }
      });
    },
    aiRun: async () => {
      readAll();
      const f = bf(); const ai = f._ai;
      if (!ai.imgs.length && !ai.text.trim()) { toast('차례 사진이나 말을 넣어 주세요'); return; }
      ai.busy = true; ai.err = ''; ai.notes = null; rerender();
      try {
        const r = await aiToc({ images: ai.imgs, text: ai.text });
        ai.notes = applyToc(f, r, unitText, ai.text); ai.raw = r;
        if (!ai.notes.length) ai.err = 'AI가 읽은 내용이 없어요. 사진이 잘 보이게 다시 찍어 주세요.';
      } catch (e) { console.error(e); ai.err = 'AI가 답하지 못했어요: ' + (e.message || e); }
      ai.busy = false; rerender();
    },
    bfPace: (el) => { readAll(); bf().plan.pace = el.dataset.arg; bf()._tightOk = false; rerender(); },
    bfCam: () => { readAll(); bf().plan.camCheck = !bf().plan.camCheck; rerender(); }
  };
}

export function unitsFromForm(bf, total) {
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
  return state.books.filter((b) => hasPlan(b) && b.plan.week && b.plan.week[wd] && b.plan.week[wd].mode !== 'off').map((b) => {
    const r = b.plan.week[wd];
    return `<div class="list-item">
      <div class="time">${r.mode === 'time' ? esc(r.start) + `<span class="lbl">${esc(r.end || '')}</span>` : '언제든'}</div>
      <div class="grow"><p class="big">📘 ${esc(b.name)}</p><p class="lbl">교재 계획 · 그날 회차가 자동으로 들어가요</p></div><button class="edit-pill" data-act="bookWeek" data-arg="${esc(b.id)}|${next}">수정</button></div>`;
  }).join('');
}

let aiRec = null;
// 사진 고르기 (클릭이 아니라 change라서 따로 들어요)
document.addEventListener('change', async (e) => {
  if (!e.target || e.target.id !== 'ai-file') return;
  const f = state.ui.bookForm; if (!f || !f._ai) return;
  readPlanForm(f);
  const files = [...e.target.files].slice(0, 4 - f._ai.imgs.length);
  for (const file of files) { try { f._ai.imgs.push(await fileToB64(file)); } catch (err) { toast(err.message); } }
  rerender();
});
