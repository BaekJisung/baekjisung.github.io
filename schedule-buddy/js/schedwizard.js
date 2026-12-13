// 일정 추가·수정: 한 화면에 하나씩 고르고 '다음'으로 넘어가는 방식
// 맨 위에는 말로 넣기 줄이 늘 떠 있어요. 매주 반복이면 요일마다 시간을 표에서 손가락으로 끌어 정해요.
import { state, rerender, saveSchedule, deleteSchedule, ALARM_OPTS, alarmList, setBookLink } from './store.js';
import { linkIds } from './bookplan.js';
import { esc, toast, DAYS, ymd, parseYmd, fmtMD, icon } from './util.js';
import { listen, voiceSupported, parseSchedule } from './voice.js';
import { isPremium, premiumBadge } from './member.js';
import { warnOverlap } from './overlap.js';

// 일정 종류 (type: 공부처럼 할 일·포인트가 있는지 / leisure: 놀이처럼 끝나기 전에 알려줘요)
export const CATS = [
  ['study', '📖', '공부', { type: 'study', kind: 'study' }],
  ['homework', '📝', '숙제', { type: 'study', kind: 'study', camCheck: true }],
  ['academy', '🏫', '학원', { type: 'study', kind: 'academy', askArrival: true }],
  ['school', '🎒', '학교', { type: 'study', kind: 'school', points: 0 }],
  ['arts', '🎹', '예체능', { type: 'study', kind: 'academy', askArrival: true }],
  ['sport', '⚽', '운동', { type: 'study', kind: 'sport', askArrival: true, points: 20 }],
  ['play', '🧸', '놀이', { type: 'leisure', kind: 'leisure' }],
  ['rest', '🎮', '여가', { type: 'leisure', kind: 'leisure' }],
  ['hospital', '🏥', '병원·치과', { type: 'study', kind: 'etc', points: 0 }],
  ['etc', '📌', '기타', { type: 'study', kind: 'etc', points: 0 }]
];
const NAME_HINTS = {
  study: ['수학 공부', '영어 공부', '독서'], homework: ['학교 숙제', '학원 숙제', '받아쓰기'], academy: ['수학 학원', '영어 학원', '논술'],
  school: ['학교', '방과후'], arts: ['피아노', '미술', '바이올린'], sport: ['태권도', '수영', '줄넘기'],
  play: ['친구네 집 놀기', '놀이터'], rest: ['게임 시간', 'TV 보기', '자유 시간'], hospital: ['치과', '소아과', '안과'], etc: ['가족 모임', '생일 파티']
};
const catOf = (fm) => CATS.find((c) => c[0] === fm.cat) || null;
const isLeisure = (fm) => fm.type === 'leisure';
const plain = (fm) => ['school', 'etc'].includes(fm.kind); // 포인트·교재·사진 확인이 필요 없는 일정

// 이 일정에서 보여 줄 화면 순서
function steps(fm) {
  const s = ['cat', 'name', 'when', 'time'];
  if (!isLeisure(fm) && !plain(fm) && state.books.some((b) => b.plan && b.plan.on)) s.push('books');
  if (!isLeisure(fm) && !plain(fm) && !(fm.linkBooks || []).length) s.push('points');
  if (!isLeisure(fm) && fm.kind !== 'school') s.push('arrive');
  if (!isLeisure(fm) && !plain(fm)) s.push('cam');
  s.push('ride', 'alarm', 'save');
  return s;
}
// 고른 요일(하루만이면 그날 요일)
const pickedDays = (fm) => (fm.once ? [parseYmd(fm.once).getDay()] : (fm.days || []));
const toM = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export function wizardInit(fm) {
  // 처음 열 때: 요일별 시간을 만들고, 수정이면 정리 화면부터 보여요
  // 다른 화면(시간표 등)에서 열었을 때도 언제·교재 정보를 맞춰요
  if (fm.once === undefined) fm.once = fm.until && !fm.range ? fm.until : '';
  if (fm.range && !fm.rangeFrom) { fm.rangeFrom = fm.startDate || ymd(); fm.rangeTo = fm.until || ''; }
  if (!fm.linkBooks) fm.linkBooks = fm.id ? state.books.filter((b) => linkIds(b).includes(fm.id)).map((b) => b.id) : [];
  if (!fm.days) fm.days = [];
  if (!fm.dayTimes) { fm.dayTimes = {}; if (fm.start) (fm.days || []).forEach((d) => { fm.dayTimes[d] = { start: fm.start, end: fm.end || hm(toM(fm.start) + 60) }; }); }
  if (!fm.cat) {
    if (fm.id) fm.cat = isLeisure(fm) ? 'play' : fm.kind === 'school' ? 'school' : fm.kind === 'academy' ? 'academy' : fm.kind === 'etc' ? 'etc' : fm.kind === 'sport' ? 'sport' : fm.camCheck ? 'homework' : 'study';
  }
  if (fm.step == null) fm.step = fm.id ? 'save' : 'cat';
  return fm;
}

function stepCat(fm) {
  return `<h2 class="wz-q">어떤 일정인가요?</h2>
    <div class="wz-cats">${CATS.map(([k, e, l]) => `<button class="wz-cat ${fm.cat === k ? 'on' : ''}" data-act="wzCat" data-arg="${k}"><span>${e}</span>${l}</button>`).join('')}</div>`;
}
function stepName(fm) {
  return `<h2 class="wz-q">일정 이름을 정해 주세요</h2>
    <input id="wz-title" class="inp big-inp" value="${esc(fm.title || '')}" placeholder="예: ${esc((NAME_HINTS[fm.cat] || ['수학 학원'])[0])}" maxlength="40" enterkeyhint="next">
    <div class="row wrap wz-hints">${(NAME_HINTS[fm.cat] || []).map((n) => `<button class="chip-sel" data-act="wzHint" data-arg="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
}
function stepWhen(fm) {
  const mode = fm.once ? 'once' : fm.range ? 'range' : 'week';
  return `<h2 class="wz-q">언제 하나요?</h2>
    <div class="seg col wz-seg">
      ${[['week', '🔁 매주 반복', '정한 요일마다 계속'], ['range', '📆 기간 반복', '시작일부터 종료일까지'], ['once', '1️⃣ 하루만', '정한 날 한 번']].map(([k, l, d]) => `<button class="${mode === k ? 'on' : ''}" data-act="wzWhen" data-arg="${k}"><b>${l}</b><span class="lbl">${d}</span></button>`).join('')}
    </div>
    ${mode === 'once' ? `<div class="field"><label for="wz-date">날짜</label><input id="wz-date" type="date" class="inp" value="${esc(fm.once)}"></div>`
      : `${mode === 'range' ? `<div class="grid2"><div class="field"><label for="wz-rfrom">시작일</label><input id="wz-rfrom" type="date" class="inp" value="${esc(fm.rangeFrom || ymd())}"></div>
        <div class="field"><label for="wz-rto">종료일</label><input id="wz-rto" type="date" class="inp" value="${esc(fm.rangeTo || '')}"></div></div>` : ''}
        <div class="field"><label>무슨 요일에 하나요?</label>
        <div class="daybar">${ORDER.map((i) => `<button class="day ${fm.days.includes(i) ? 'on' : ''} ${i === 0 ? 'sun' : ''}" data-act="wzDay" data-arg="${i}" aria-pressed="${fm.days.includes(i)}">${DAYS[i]}</button>`).join('')}</div></div>`}`;
}
// 요일(가로) × 시간(세로, 15분) 표. 고른 요일 칸을 손가락으로 끌어 시간을 정해요
const ROW = 9;
function gridRange(fm) {
  let lo = 7 * 60, hi = 23 * 60;
  Object.values(fm.dayTimes || {}).forEach((t) => { lo = Math.min(lo, Math.floor(toM(t.start) / 60) * 60); hi = Math.max(hi, Math.ceil(toM(t.end) / 60) * 60); });
  if (fm._early) lo = Math.min(lo, 5 * 60);
  if (fm._late) hi = 24 * 60;
  return [lo, hi];
}
function stepTime(fm) {
  const days = pickedDays(fm);
  const [lo, hi] = gridRange(fm);
  const rows = (hi - lo) / 15;
  const tag = days.filter((d) => fm.dayTimes[d]).length;
  return `<h2 class="wz-q">몇 시에 하나요?</h2>
    <div class="wz-times">${ORDER.filter((d) => days.includes(d)).map((d) => { const t = fm.dayTimes[d]; return `<span class="${t ? 'set' : ''}"><b>${DAYS[d]}</b> ${t ? `${t.start}~${t.end}` : '—'}</span>`; }).join('')}</div>
    <p class="lbl">고른 요일 칸을 손가락으로 위에서 아래로 끌어서 시간을 칠해 주세요. 15분 단위예요.</p>
    ${tag && tag < days.length ? '<button class="link-btn" data-act="wzCopyTime">처음 정한 시간을 다른 요일에도 똑같이</button>' : ''}
    <div class="tg" id="tg" data-lo="${lo}" style="--row:${ROW}px">
      <div class="tg-head"><span></span>${ORDER.map((d) => `<span class="${days.includes(d) ? 'on' : ''} ${d === 0 ? 'sun' : ''}">${DAYS[d]}</span>`).join('')}</div>
      <div class="tg-body" style="height:${rows * ROW}px">
        <div class="tg-hours">${[...Array((hi - lo) / 60)].map((_, i) => `<span style="top:${i * 4 * ROW}px">${(lo / 60 + i) % 24}시</span>`).join('')}</div>
        ${ORDER.map((d, c) => { const t = fm.dayTimes[d]; return `<div class="tg-col ${days.includes(d) ? 'on' : 'off'}" data-day="${d}" data-c="${c}">${t ? `<div class="tg-sel" style="top:${(toM(t.start) - lo) / 15 * ROW}px;height:${(toM(t.end) - toM(t.start)) / 15 * ROW}px"></div>` : ''}</div>`; }).join('')}
      </div>
    </div>
    <div class="row wz-more">${lo > 5 * 60 ? '<button class="link-btn" data-act="wzEarly">더 이른 시간 보기</button>' : '<span></span>'}${hi < 24 * 60 ? '<button class="link-btn" data-act="wzLate">더 늦은 시간 보기</button>' : ''}</div>`;
}
function stepBooks(fm) {
  const lb = fm.linkBooks || [];
  return `<h2 class="wz-q">이 시간에 할 교재가 있나요?</h2><p class="lbl">여러 권 고를 수 있어요. 없으면 그냥 다음을 누르세요.</p>
    <div class="col-btns">${state.books.filter((b) => b.plan && b.plan.on).map((b) => `<button class="wz-opt ${lb.includes(b.id) ? 'on' : ''}" data-act="wzBook" data-arg="${esc(b.id)}">📘 ${esc(b.name)}${lb.includes(b.id) ? ' ✓' : ''}</button>`).join('')}</div>
    ${lb.length ? '<p class="lbl">고른 교재의 그날 분량이 이 일정 안에 같이 보이고, 포인트는 교재 포인트로 줘요.</p>' : ''}`;
}
function stepPoints(fm) {
  return `<h2 class="wz-q">완료하면 몇 포인트 줄까요?</h2>
    <div class="row wrap wz-hints">${[0, 10, 20, 30, 50].map((p) => `<button class="chip-sel ${Number(fm.points ?? 30) === p ? 'on' : ''}" data-act="wzPoints" data-arg="${p}">${p}점</button>`).join('')}</div>
    <input id="wz-points" class="inp big-inp" type="number" inputmode="numeric" min="0" max="1000" value="${esc(fm.points ?? 30)}">`;
}
const yesNo = (q, sub, on, act, extra = '') => `<h2 class="wz-q">${q} ${extra}</h2><p class="lbl">${sub}</p>
  <div class="col-btns"><button class="wz-opt ${on ? 'on' : ''}" data-act="${act}" data-arg="1">네, 켜 주세요</button><button class="wz-opt ${!on ? 'on' : ''}" data-act="${act}" data-arg="0">아니요</button></div>`;
function stepArrive(fm) { return yesNo('시작할 때 도착했는지 아이에게 물을까요?', '학원처럼 가는 곳이면 켜 주세요. 아이가 누르면 부모님께 알림이 가요.', fm.askArrival, 'wzArrive'); }
function stepCam(fm) {
  if (!isPremium()) return `<h2 class="wz-q">완료할 때 카메라로 숙제 확인 ${premiumBadge}</h2><button class="btn soft full" data-act="upsellOpen">🔒 유료 기능이에요</button>`;
  return yesNo('완료할 때 카메라로 숙제를 확인할까요?', '켜면 아이가 사진을 찍어야만 완료할 수 있어요.', fm.camCheck, 'wzCam');
}
function stepRide(fm) {
  const r = fm.ride || {}; const mode = r.drop && r.pick ? 'both' : r.drop ? 'drop' : r.pick ? 'pick' : 'none';
  const ps = state.members.filter((m) => m.role === 'parent');
  return `<h2 class="wz-q">부모님이 데려다주거나 데리러 가나요?</h2>
    <div class="col-btns">${[['none', '없음'], ['drop', '🚗 데려다주기'], ['pick', '🏠 데리러 가기'], ['both', '둘 다']].map(([k, l]) => `<button class="wz-opt ${mode === k ? 'on' : ''}" data-act="wzRide" data-arg="${k}">${l}</button>`).join('')}</div>
    ${mode !== 'none' ? `<div class="field"><label>누가 맡나요?</label><div class="row wrap">${[['', '기본 담당자'], ...ps.map((m) => [m.id, m.nick || m.name || '보호자'])].map(([k, l]) => `<button class="chip-sel ${(r.who || '') === k ? 'on' : ''}" data-act="wzRideWho" data-arg="${esc(k)}">${esc(l)}</button>`).join('')}</div></div>
      <div class="field"><label>몇 분 전에 알릴까요?</label><div class="row wrap">${[5, 10, 15, 20, 30].map((m) => `<button class="chip-sel ${Number(r.lead ?? 10) === m ? 'on' : ''}" data-act="wzRideLead" data-arg="${m}">${m}분 전</button>`).join('')}</div></div>` : ''}`;
}
function stepAlarm(fm) {
  return `<h2 class="wz-q">아이 폰에 언제 알릴까요?</h2><p class="lbl">${isLeisure(fm) ? '끝나는 시간 기준이에요 (소리로 알려요).' : '시작 시간 기준이에요.'} 여러 개 고를 수 있어요.</p>
    <div class="col-btns">${ALARM_OPTS.slice().reverse().map((m) => { const on = alarmList(fm).includes(m); return `<button class="wz-opt ${on ? 'on' : ''}" data-act="wzAlarm" data-arg="${m}">${m ? m + '분 전' : (isLeisure(fm) ? '끝날 때' : '시작할 때')}${on ? ' ✓' : ''}</button>`; }).join('')}</div>
    ${alarmList(fm).length ? '' : '<p class="lbl off-note">하나도 고르지 않으면 아이 폰에 알림이 가지 않아요.</p>'}`;
}
function stepSave(fm) {
  const c = catOf(fm); const days = pickedDays(fm);
  const r = fm.ride || {};
  const row = (step, label, val) => `<button class="wz-sum" data-act="wzGo" data-arg="${step}"><span class="lbl">${label}</span><b>${val}</b><span class="go">바꾸기 ›</span></button>`;
  const books = state.books.filter((b) => (fm.linkBooks || []).includes(b.id)).map((b) => b.name);
  const st = steps(fm);
  return `<h2 class="wz-q">이대로 저장할까요?</h2>
    ${row('cat', '종류', c ? `${c[1]} ${c[2]}` : '-')}
    ${row('name', '이름', esc(fm.title || '-'))}
    ${row('when', '언제', fm.once ? `${fmtMD(fm.once)} 하루만` : `${fm.range ? `${fmtMD(fm.rangeFrom)}~${fmtMD(fm.rangeTo)} · ` : '매주 '}${ORDER.filter((d) => days.includes(d)).map((d) => DAYS[d]).join('·')}`)}
    ${row('time', '시간', ORDER.filter((d) => days.includes(d)).map((d) => fm.dayTimes[d] ? `${DAYS[d]} ${fm.dayTimes[d].start}~${fm.dayTimes[d].end}` : `${DAYS[d]} —`).join('<br>'))}
    ${st.includes('books') ? row('books', '교재', books.length ? esc(books.join(', ')) : '없음') : ''}
    ${st.includes('points') ? row('points', '포인트', `${fm.points ?? 30}점`) : ''}
    ${st.includes('arrive') ? row('arrive', '도착 확인', fm.askArrival ? '켜짐' : '꺼짐') : ''}
    ${st.includes('cam') ? row('cam', '사진 확인', fm.camCheck ? '켜짐' : '꺼짐') : ''}
    ${row('ride', '픽드랍', r.drop && r.pick ? '둘 다' : r.drop ? '데려다주기' : r.pick ? '데리러 가기' : '없음')}
    ${row('alarm', '아이 폰 알림', alarmList(fm).length ? alarmList(fm).map((m) => m ? `${m}분 전` : (isLeisure(fm) ? '끝날 때' : '시작할 때')).join(', ') : '없음')}
    <div class="field"><label for="wz-note">메모 <span class="opt">(선택)</span></label><input id="wz-note" class="inp" value="${esc(fm.note || '')}" placeholder="예: 교재 챙기기" maxlength="60"></div>
    <p class="err" id="wz-err" hidden></p>
    <p class="lbl">저장하면 아이 폰에 바로 보여요.</p>
    ${fm.id ? '<button class="btn ghost full" data-act="formDelete">이 일정 지우기</button>' : ''}`;
}
const VIEWS = { cat: stepCat, name: stepName, when: stepWhen, time: stepTime, books: stepBooks, points: stepPoints, arrive: stepArrive, cam: stepCam, ride: stepRide, alarm: stepAlarm, save: stepSave };

export function wizardView() {
  const fm = wizardInit(state.ui.form);
  const st = steps(fm); const i = Math.max(0, st.indexOf(fm.step));
  return `
    <div class="wz-top">
      <div class="row between"><button class="back" data-act="formCancel" aria-label="닫기">${icon.back}</button><h1 class="grow">${fm.id ? '일정 수정' : '일정 추가'}</h1><span class="lbl">${i + 1} / ${st.length}</span></div>
      ${voiceSupported() ? `<button class="wz-voice ${fm._listening ? 'listening' : ''}" data-act="wzMic">${icon.mic('#fff', 22)}<span><b>${fm._listening ? '듣고 있어요… 다 말하면 한 번 더 누르세요' : '말로 한 번에 넣기'}</b><span id="wz-spoken">${fm._spoken ? `“${esc(fm._spoken)}”` : '예: “월수금 3시부터 4시 반까지 수학 학원”'}</span></span></button>` : ''}
      <div class="wz-prog"><div style="width:${((i + 1) / st.length) * 100}%"></div></div>
    </div>
    <div class="wz-body">${VIEWS[st[i]](fm)}<p class="err" id="wz-err2" hidden></p></div>
    <div class="wz-nav">
      ${i > 0 ? '<button class="btn soft" data-act="wzPrev">← 이전</button>' : '<span></span>'}
      ${st[i] !== 'save' ? `<button class="btn primary" data-act="wzNext">${st[i + 1] === 'save' ? '다 했어요 →' : '다음 →'}</button>` : '<button class="btn primary" data-act="wzSave">💾 저장하기</button>'}
    </div>`;
}

// 화면에 적힌 값 읽기
function readWz() {
  const fm = state.ui.form; const g = (id) => document.getElementById(id);
  if (g('wz-title')) fm.title = g('wz-title').value;
  if (g('wz-date')) fm.once = g('wz-date').value || fm.once;
  if (g('wz-rfrom')) { fm.rangeFrom = g('wz-rfrom').value; fm.rangeTo = g('wz-rto').value; }
  if (g('wz-points')) fm.points = Number(g('wz-points').value) || 0;
  if (g('wz-note')) fm.note = g('wz-note').value;
  return fm;
}
// 다음으로 넘어가도 되는지
function check(fm, step) {
  if (step === 'cat' && !fm.cat) return '어떤 일정인지 골라 주세요.';
  if (step === 'name' && !(fm.title || '').trim()) return '일정 이름을 적어 주세요.';
  if (step === 'when') {
    if (fm.once) { if (fm.once < ymd() && !fm.id) return '지난 날짜에는 넣을 수 없어요.'; }
    else {
      if (fm.range) { if (!fm.rangeFrom || !fm.rangeTo) return '시작일과 종료일을 넣어 주세요.'; if (fm.rangeTo < fm.rangeFrom) return '종료일이 시작일보다 늦어야 해요.'; }
      if (!fm.days.length) return '요일을 하나 이상 골라 주세요.';
    }
  }
  if (step === 'time') { const miss = pickedDays(fm).filter((d) => !fm.dayTimes[d]); if (miss.length) return `${miss.map((d) => DAYS[d]).join('·')}요일 시간을 표에서 칠해 주세요.`; }
  return '';
}
const showErr = (m) => { const e = document.getElementById('wz-err2') || document.getElementById('wz-err'); if (e) { e.textContent = m; e.hidden = false; } else toast(m); };
const go = (fm, step) => { fm.step = step; rerender(); window.scrollTo(0, 0); };

let rec = null;
export function wizardHandlers() {
  const next = () => {
    const fm = readWz(); const st = steps(fm); const i = st.indexOf(fm.step);
    const m = check(fm, fm.step); if (m) return showErr(m);
    // 수정 중에 '바꾸기'로 들어왔으면 바로 정리 화면으로
    if (fm._back && fm.step !== 'when') { fm._back = false; return go(fm, 'save'); }
    go(fm, st[Math.min(st.length - 1, i + 1)]);
  };
  return {
    wzNext: next,
    wzPrev: () => { const fm = readWz(); const st = steps(fm); fm._back = false; go(fm, st[Math.max(0, st.indexOf(fm.step) - 1)]); },
    wzGo: (el) => { const fm = readWz(); fm._back = true; go(fm, el.dataset.arg); },
    wzCat: (el) => {
      const fm = readWz(); const c = CATS.find((x) => x[0] === el.dataset.arg); if (!c) return;
      fm.cat = c[0]; fm.type = c[3].type; fm.kind = c[3].kind;
      if (!fm.id) { fm.askArrival = !!c[3].askArrival; fm.camCheck = !!c[3].camCheck; fm.points = c[3].points ?? 30; }
      if (fm.type === 'leisure') { fm.linkBooks = []; fm.points = 0; }
      next();
    },
    wzHint: (el) => { const i = document.getElementById('wz-title'); if (i) i.value = el.dataset.arg; readWz(); next(); },
    wzWhen: (el) => {
      const fm = readWz(); const k = el.dataset.arg;
      fm.once = k === 'once' ? (fm.once || ymd()) : ''; fm.range = k === 'range';
      if (fm.range) { fm.rangeFrom = fm.rangeFrom || ymd(); if (fm.days.length <= 1) fm.days = [1, 2, 3, 4, 5]; }
      rerender();
    },
    wzDay: (el) => { const fm = readWz(); const d = Number(el.dataset.arg); fm.days = fm.days.includes(d) ? fm.days.filter((x) => x !== d) : [...fm.days, d].sort(); rerender(); },
    wzCopyTime: () => { const fm = state.ui.form; const days = pickedDays(fm); const src = ORDER.find((d) => days.includes(d) && fm.dayTimes[d]); if (src == null) return; days.forEach((d) => { if (!fm.dayTimes[d]) fm.dayTimes[d] = { ...fm.dayTimes[src] }; }); rerender(); },
    wzEarly: () => { state.ui.form._early = true; rerender(); },
    wzLate: () => { state.ui.form._late = true; rerender(); },
    wzBook: (el) => { const fm = state.ui.form; const id = el.dataset.arg; const l = fm.linkBooks || []; fm.linkBooks = l.includes(id) ? l.filter((x) => x !== id) : [...l, id]; rerender(); },
    wzPoints: (el) => { state.ui.form.points = Number(el.dataset.arg); rerender(); },
    wzArrive: (el) => { state.ui.form.askArrival = el.dataset.arg === '1'; next(); },
    wzCam: (el) => { state.ui.form.camCheck = el.dataset.arg === '1'; next(); },
    wzRide: (el) => { const fm = state.ui.form; const k = el.dataset.arg; const r = fm.ride || { who: '', lead: 10 }; fm.ride = { ...r, drop: k === 'drop' || k === 'both', pick: k === 'pick' || k === 'both' }; rerender(); },
    wzRideWho: (el) => { const fm = state.ui.form; fm.ride = { ...(fm.ride || {}), who: el.dataset.arg }; rerender(); },
    wzRideLead: (el) => { const fm = state.ui.form; fm.ride = { ...(fm.ride || {}), lead: Number(el.dataset.arg) }; rerender(); },
    wzAlarm: (el) => { const fm = state.ui.form; const m = Number(el.dataset.arg); const l = alarmList(fm); fm.alarmAt = l.includes(m) ? l.filter((x) => x !== m) : [...l, m]; fm.alarm = fm.alarmAt.length > 0; rerender(); },
    wzMic: () => {
      const fm = readWz();
      if (rec) { rec.stop(); return; }
      fm._listening = true; rerender();
      setTimeout(() => {
        rec = listen({
          onText: (t) => { const sp = document.getElementById('wz-spoken'); if (sp) sp.textContent = `“${t}”`; },
          onEnd: (t) => {
            rec = null; fm._listening = false;
            if (t) {
              fm._spoken = t;
              const p = parseSchedule(t);
              if (p.title) fm.title = p.title;
              if (p.days.length) { fm.days = p.days; fm.once = ''; }
              if (p.start) (p.days.length ? p.days : pickedDays(fm)).forEach((d) => { fm.dayTimes[d] = { start: p.start, end: p.end || hm(toM(p.start) + 60) }; });
              if (!fm.cat && p.title) { const k = /학원|논술/.test(p.title) ? 'academy' : /학교/.test(p.title) ? 'school' : /피아노|미술|바이올린/.test(p.title) ? 'arts' : /태권도|수영|축구|줄넘기/.test(p.title) ? 'sport' : /놀|친구/.test(p.title) ? 'play' : /숙제/.test(p.title) ? 'homework' : 'study'; const c = CATS.find((x) => x[0] === k); fm.cat = k; fm.type = c[3].type; fm.kind = c[3].kind; fm.askArrival = !!c[3].askArrival; fm.camCheck = !!c[3].camCheck; }
              if (fm.title && fm.days.length && p.start) { fm.step = 'save'; toast('들은 대로 채웠어요. 확인하고 저장하세요'); }
              else toast('들은 내용을 채웠어요. 나머지를 골라 주세요');
            }
            rerender();
          },
          onError: (e) => { rec = null; fm._listening = false; rerender(); if (e === 'not-allowed' || e === 'service-not-allowed') toast('마이크 사용을 허용해 주세요'); }
        });
        if (!rec) { fm._listening = false; rerender(); }
      }, 50);
    },
    wzSave: async (el) => {
      if (el.disabled) return;
      const fm = readWz();
      for (const s of ['cat', 'name', 'when', 'time']) { const m = check(fm, s); if (m) { fm.step = s; rerender(); setTimeout(() => showErr(m), 30); return; } }
      if (fm.once) fm.days = [parseYmd(fm.once).getDay()];
      // 시간이 같은 요일끼리 묶어 일정 하나씩 (요일마다 시간이 다르면 여러 개로 저장해요)
      const groups = new Map();
      pickedDays(fm).forEach((d) => { const t = fm.dayTimes[d]; const k = `${t.start}-${t.end}`; if (!groups.has(k)) groups.set(k, { ...t, days: [] }); groups.get(k).days.push(d); });
      el.disabled = true;
      try {
        const sids = []; let first = true;
        for (const g of groups.values()) {
          const data = { ...fm, days: g.days.sort(), start: g.start, end: g.end };
          sids.push(await saveSchedule(data, first ? fm.id : undefined)); first = false;
        }
        const want = fm.type === 'leisure' ? [] : (fm.linkBooks || []);
        for (const b of state.books) for (const sid of sids) {
          const has = linkIds(state.books.find((x) => x.id === b.id) || b).includes(sid);
          if (want.includes(b.id) !== has) await setBookLink(b.id, sid, want.includes(b.id));
        }
        toast(sids.length > 1 ? `요일마다 시간이 달라서 ${sids.length}개로 나눠 저장했어요` : '저장했어요');
        sids.forEach((sid) => warnOverlap('sc_' + sid));
        state.ui.day = fm.days.includes(state.ui.day) ? state.ui.day : fm.days[0]; state.ui.form = null; state.ui.tab = 'sched'; rerender();
      } catch (e) { console.error(e); el.disabled = false; showErr('저장하지 못했어요. 인터넷 연결을 확인해 주세요.'); }
    }
  };
}

// 표에서 손가락으로 끌어 시간 칠하기 (화면을 다시 그리지 않고 칸만 움직이다가, 손을 떼면 저장해요)
let drag = null;
function cellAt(grid, x, y) {
  const body = grid.querySelector('.tg-body'); const r = body.getBoundingClientRect();
  const cols = [...body.querySelectorAll('.tg-col')];
  const col = cols.find((c) => { const b = c.getBoundingClientRect(); return x >= b.left && x < b.right; });
  const row = Math.max(0, Math.min(Math.floor((y - r.top) / ROW), Math.round(r.height / ROW) - 1));
  return { col, row };
}
document.addEventListener('pointerdown', (e) => {
  const grid = e.target.closest && e.target.closest('#tg'); if (!grid || !state.ui.form) return;
  const { col, row } = cellAt(grid, e.clientX, e.clientY);
  if (!col || !col.classList.contains('on')) return;
  e.preventDefault();
  let sel = col.querySelector('.tg-sel'); if (!sel) { sel = document.createElement('div'); sel.className = 'tg-sel'; col.appendChild(sel); }
  drag = { grid, col, a: row, b: row, sel, lo: Number(grid.dataset.lo) };
  const paint = () => { const t = Math.min(drag.a, drag.b), h = Math.abs(drag.a - drag.b) + 1; sel.style.top = `${t * ROW}px`; sel.style.height = `${h * ROW}px`; sel.textContent = `${hm(drag.lo + t * 15)}~${hm(drag.lo + (t + h) * 15)}`; };
  drag.paint = paint; paint();
  try { grid.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ }
});
document.addEventListener('pointermove', (e) => { if (!drag) return; drag.b = cellAt(drag.grid, e.clientX, e.clientY).row; drag.paint(); });
const endDrag = () => {
  if (!drag) return;
  const t = Math.min(drag.a, drag.b), h = Math.abs(drag.a - drag.b) + 1;
  const d = Number(drag.col.dataset.day); const fm = state.ui.form;
  if (fm) fm.dayTimes[d] = { start: hm(drag.lo + t * 15), end: hm(drag.lo + (t + h) * 15) };
  drag = null; rerender();
};
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);
