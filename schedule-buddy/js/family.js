// 가족 첫 화면: 아이 고르기 + 오늘 이동(픽업·드랍) 일정 + 가족 설정
import {
  db, doc, collection, onSnapshot, setDoc, deleteDoc, serverTimestamp, query, where
} from './firebase.js';
import { state, rerender, selectKid, addKid, saveFamilyFields, notifyUid, fid, kidById } from './store.js';
import { esc, toast, ymd, addDays, parseYmd, fmtMD, toMin, DAYS } from './util.js';
import { peventSheet, peventHandlers } from './pevents.js';
import { voiceSupported } from './voice.js';
import { icon, ringKid } from './util.js';

export const EMOJIS = ['🐰', '🦁', '🐻', '🐼', '🦊', '🐯', '🐶', '🐱', '🐥', '🐬', '🦄', '🌟'];
export const KID_COLORS = ['#2563EB', '#E8590C', '#16A34A', '#9333EA', '#DB2777', '#0891B2'];
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// ---------- 아이별 요약 (첫 화면 카드·이동 일정용) ----------
let sumSubs = [];
let sumKids = '';
export function watchSummaries() {
  const ids = state.kids.map((k) => k.id).join(',');
  if (ids === sumKids) return;
  sumKids = ids;
  sumSubs.forEach((u) => u && u()); sumSubs = [];
  state.sum = {};
  const today = ymd(), since = addDays(today, -1);
  state.kids.forEach((k) => {
    const S = state.sum[k.id] = { schedules: [], tasks: [], comps: [], requested: 0, wishes: 0 };
    const c = (name) => collection(db, 'families', fid(), 'kids', k.id, name);
    sumSubs.push(onSnapshot(c('schedules'), (qs) => { S.schedules = qs.docs.map((d) => ({ id: d.id, ...d.data() })); rerender(); }, () => {}));
    sumSubs.push(onSnapshot(query(c('tasks'), where('date', '>=', since)), (qs) => { S.tasks = qs.docs.map((d) => ({ id: d.id, ...d.data() })); rerender(); }, () => {}));
    sumSubs.push(onSnapshot(query(c('completions'), where('date', '>=', since)), (qs) => { S.comps = qs.docs.map((d) => ({ id: d.id, ...d.data() })); rerender(); }, () => {}));
    sumSubs.push(onSnapshot(c('ledger'), (qs) => { S.requested = qs.docs.filter((d) => d.data().kind === 'spend' && d.data().status === 'requested').length; rerender(); }, () => {}));
    sumSubs.push(onSnapshot(c('wishes'), (qs) => { S.wishes = qs.docs.filter((d) => d.data().status === 'pending').length; rerender(); }, () => {}));
  });
}
export function stopSummaries() { sumSubs.forEach((u) => u && u()); sumSubs = []; sumKids = ''; }

const skipOn = (d) => state.events.some((e) => (e.skipDates || []).includes(d));
// 그날 실제로 있는 일정 (이날만 바꾼 것 반영)
function schedOn(s, d) {
  const o = (s.over || {})[d] || {};
  if (o.skip) return null;
  const wd = parseYmd(d).getDay();
  if (!o.extra) {
    if (skipOn(d) || !(s.days || []).includes(wd)) return null;
    if (s.startDate && d < s.startDate) return null;
    if (s.until && d > s.until) return null;
  }
  return { ...s, start: o.any ? '' : (o.start || s.start), end: o.any ? '' : (o.start ? (o.end || '') : s.end) };
}
function kidSummary(k) {
  const S = (state.sum || {})[k.id] || { schedules: [], tasks: [], comps: [] };
  const today = ymd();
  const sch = S.schedules.map((s) => schedOn(s, today)).filter((s) => s && s.type !== 'leisure' && s.kind !== 'school');
  const tasks = S.tasks.filter((t) => t.date === today);
  const comps = S.comps.filter((c) => c.date === today);
  const done = comps.filter((c) => !String(c.id).includes('_bk_')).length + tasks.filter((t) => t.status !== 'todo').length + comps.filter((c) => String(c.id).includes('_bk_')).length;
  const waiting = comps.filter((c) => c.status === 'done').length + tasks.filter((t) => t.status === 'done').length;
  return { total: sch.length + tasks.length, done, waiting, alerts: waiting + (S.requested || 0) + (S.wishes || 0) };
}

// ---------- 이동(픽업·드랍) 일정 ----------
export const parentsList = () => state.members.filter((m) => m.role === 'parent');
export const parentName = (uid) => { const m = state.members.find((x) => x.id === uid); return m ? (m.nick || m.name || '부모') : '부모'; };
// 화면에 보일 이름: 나는 '나', 다른 보호자는 호칭(엄마·아빠…)
export const whoName = (uid) => (state.user && uid === state.user.uid ? '나' : parentName(uid));
// 좁은 칸용: 역할(엄마·아빠)이 없으면 이름 첫 단어만 (예: eunji lee → eunji)
// 내 역할(아빠·엄마)이 있으면 "아빠의 일정", 없으면 "나의 일정"
export const myTitle = () => { const m = state.user && state.members.find((x) => x.id === state.user.uid); return m && m.nick ? `${m.nick}의` : '나의'; };
const shortWho = (uid) => { const n = whoName(uid); return n.length > 5 ? n.split(/\s+/)[0].slice(0, 6) : n; };
export const ROLES = ['엄마', '아빠', '할머니', '할아버지'];
// 호칭을 아직 안 정한 보호자에게 한 번 묻는 칸
export function roleAskCard() {
  const me = state.members.find((m) => m.id === state.user.uid);
  if (!me || me.role !== 'parent' || me.nick) return '';
  return `<div class="card role-ask"><h2>👋 나는 누구인가요?</h2><p class="lbl">고르면 다른 보호자 화면과 알림에 이렇게 보여요. 내 화면에는 '나'로 보여요.</p>
    <div class="chips role-chips">${ROLES.map((r) => `<button class="chip" data-act="roleSet" data-arg="${r}">${r}</button>`).join('')}</div>
    <div class="row"><input id="role-etc" class="inp grow" maxlength="10" placeholder="직접 적기 (예: 이모)"><button class="btn soft small" data-act="roleSet" data-arg="">저장</button></div></div>`;
}
export const rideKey = (d, kid, sid, type) => `${d}_${kid}_${sid}_${type}`;
export function ridesOn(d) {
  const out = [];
  state.kids.forEach((k) => {
    const S = (state.sum || {})[k.id]; if (!S) return;
    S.schedules.forEach((s0) => {
      const r = s0.ride; if (!r || (!r.drop && !r.pick)) return;
      const s = schedOn(s0, d); if (!s || !s.start) return;
      const add = (type, at) => {
        const key = rideKey(d, k.id, s.id, type);
        const doc0 = state.rides[key] || {};
        const who = doc0.status === 'me' ? doc0.by : doc0.status === 'asked' ? doc0.askedTo : (r.who || state.family.driver || '');
        out.push({ key, date: d, kid: k, s, type, at, lead: r.lead ?? 10, leads: Array.isArray(r.leads) && r.leads.length ? r.leads : [r.lead ?? 10], who, status: doc0.status || '', doc: doc0 });
      };
      if (r.drop) add('drop', s.start);
      if (r.pick && s.end) add('pick', s.end);
    });
  });
  out.sort((a, b) => toMin(a.at) - toMin(b.at));
  // 같은 사람이 30분 안에 두 곳
  out.forEach((x, i) => { x.clash = out.some((y, j) => j !== i && y.who && y.who === x.who && Math.abs(toMin(y.at) - toMin(x.at)) < 30 && y.s.id !== x.s.id); });
  return out;
}

// ---------- 첫 화면 ----------
// ---------- 내 일정: 내 개인 일정 + 가족 전체 픽업·드랍 (내가 맡은 건 강조) ----------
const leadTx = (m) => (m === 0 ? '정각' : m >= 1440 ? '하루 전' : m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ' ' + (m % 60) + '분' : ''} 전` : `${m}분 전`);
function myItems(d) {
  const me = state.user.uid;
  const ev = (state.pevents || []).filter((e) => (e.uid === me || e.shared) && e.date === d).map((e) => ({ t: e.time || '', kind: 'pev', e, mine: e.uid === me }));
  const rides = ridesOn(d).map((x) => ({ t: x.at, kind: 'ride', x, mine: x.who === me }));
  return [...ev, ...rides].sort((a, b) => (a.t ? toMin(a.t) : -1) - (b.t ? toMin(b.t) : -1));
}
// 픽드랍 그림: 데리러 가기 🏠 / 데려다주기는 공부 📚, 놀이 ⚾, 잘 모르면 🚗
const STUDY_RE = /학원|학교|수업|공부|과외|교실|레슨|강의|교습|숙제|구몬|눈높이|학습|수학|영어|국어|과학|논술|독서|코딩|피아노|미술|태권도|수영|발레|바이올린|센터/;
const PLAY_RE = /놀기|놀이|놀러|친구|파티|생일|키즈카페|놀이터|캠프|영화|게임/;
function rideIcon(x) {
  if (x.type !== 'drop') return '🏠';
  const t = x.s.title || '';
  if (x.s.type === 'leisure' || PLAY_RE.test(t)) return '⚾';
  if (x.s.kind === 'school' || STUDY_RE.test(t)) return '📚';
  return '🚗';
}
function myRow(it) {
  if (it.kind === 'pev') {
    const e = it.e;
    return `<button class="my-row ${it.mine ? 'mine' : ''}" data-act="pevEdit" data-arg="${esc(e.id)}">
      <span class="my-left"><b class="my-time">${esc(e.time || '종일')}</b><span class="my-alarm">🔔 ${leadTx(e.lead ?? 30)}</span></span>
      <span class="grow"><b class="ell">${esc(e.title)}</b>${e.shared ? `<span class="lbl ell">${it.mine ? '가족과 같이 봐요' : '가족 공유 일정'}</span>` : ''}</span>
      <span class="my-who"><span class="chip ${it.mine ? 'blue' : 'gray'}">${esc(shortWho(e.uid))}</span></span></button>`;
  }
  const x = it.x;
  const st = x.status === 'me' ? `<span class="chip green">${esc(shortWho(x.who))} ✓</span>`
    : x.status === 'asked' ? `<span class="chip orange">${esc(shortWho(x.who))}에게<br>부탁함</span>`
    : x.status === 'declined' ? '<span class="chip orange">다시 정해야 해요</span>'
    : `<span class="chip ${it.mine ? 'blue' : 'gray'}">${x.who ? esc(shortWho(x.who)) : '부모님<br>모두'}</span>`;
  // 왼쪽: 시간과 알림 / 가운데 2줄: 무엇·누구, 어디 / 오른쪽: 담당
  return `<button class="my-row ride ${it.mine ? 'mine' : ''} ${x.clash ? 'clash' : ''}" data-act="rideOpen" data-arg="${esc(x.key)}">
    <span class="my-left"><b class="my-time">${esc(x.at)}</b><span class="my-alarm">🔔 ${x.leads.map((m) => (m >= 60 ? m / 60 + '시간' : m + '분')).join('·')} 전</span></span>
    <span class="grow"><b class="ell">${rideIcon(x)} 픽드랍 · ${esc(x.kid.emoji || '')}${esc(x.kid.name)}</b>
      <span class="ell">${x.type === 'drop' ? '→' : '←'} ${esc(x.s.title)}${x.clash ? ' ⚠️' : ''}</span></span>
    <span class="my-who">${st}</span></button>`;
}
export function myScheduleCard() {
  const today = ymd(), tmr = addDays(today, 1);
  const group = (d, label) => { const xs = myItems(d); return `<p class="my-day">${label} · ${fmtMD(d)} ${DAYS[parseYmd(d).getDay()]}</p>${xs.length ? xs.map(myRow).join('') : '<p class="lbl my-empty">일정이 없어요</p>'}`; };
  return `<div class="card my-card">
    <div class="row between"><h2>📅 ${esc(myTitle())} 일정</h2>
      <button class="mic-sq" data-act="${voiceSupported() ? 'pevMic' : 'pevNew'}" aria-label="일정 넣기 (말하거나 직접 적기)">${voiceSupported() ? icon.mic('#fff', 30) : '✏️'}<span class="mic-sq-tx">일정 추가</span></button></div>
    ${group(today, '오늘')}
    ${group(tmr, '내일')}
    <p class="lbl">픽업·드랍은 가족 모두의 일정이 보여요. 내가 맡은 건 파란색이에요.</p>
  </div>`;
}
// 나의 일정 전체 (앞으로 30일)
export function myAllSheet() {
  if (!state.ui.myAll || state.ui.pev || state.ui.ride) return ''; // 일정을 고치는 동안은 잠깐 숨겼다가, 닫으면 다시 보여요
  const days = [...Array(30)].map((_, i) => addDays(ymd(), i));
  const body = days.map((d) => { const xs = myItems(d); return xs.length ? `<p class="my-day">${d === ymd() ? '오늘 · ' : d === addDays(ymd(), 1) ? '내일 · ' : ''}${fmtMD(d)} ${DAYS[parseYmd(d).getDay()]}</p>${xs.map(myRow).join('')}` : ''; }).join('');
  return `<div class="sheet-back" data-act="myAllClose"></div>
    <div class="sheet tall" role="dialog" aria-label="${esc(myTitle())} 전체 일정">
      <div class="row between"><h2 style="font-size:18px">📅 ${esc(myTitle())} 전체 일정</h2><button class="icon-btn" data-act="myAllClose" aria-label="닫기">✕</button></div>
      <p class="lbl">앞으로 30일 동안의 내 일정과 가족 픽업·드랍이에요.</p>
      ${body || '<p class="lbl">앞으로 30일 동안 일정이 없어요.</p>'}
      <button class="btn soft full" data-act="pevNew">+ 내 일정 넣기</button>
    </div>`;
}
// 아이 화면(부모)에서도 쓰는 동작
export function myHandlers() {
  const h = familyHandlers(); const out = {};
  Object.keys(h).filter((k) => /^ride|^myAll|^roleSet$/.test(k)).forEach((k) => { out[k] = h[k]; });
  return out;
}
export { rideSheet };

export function familyHome() {
  const ui = state.ui;
  const now = new Date();
  const html = `
    <div class="top"><div><p class="lbl">${now.getMonth() + 1}월 ${now.getDate()}일 ${DAYS[now.getDay()]}요일</p><h1>우리 가족</h1></div>
      <div class="row top-btns"><button class="my-all-btn" data-act="myAllOpen">📅 ${esc(myTitle())} 전체 일정</button><button class="icon-btn gear-btn" data-act="famSettings" aria-label="가족 설정">⚙️</button></div></div>
    <div class="content">
      ${state.kids.length ? `<div class="kid-grid">${state.kids.map((k) => { const s = kidSummary(k); return `
        <button class="kid-card" data-act="pickKid" data-arg="${esc(k.id)}" style="--k:${esc(k.color || '#2563EB')}">
          <span class="kid-emoji">${esc(k.emoji || '🙂')}</span>
          <span class="kid-name">${esc(k.name)}${s.alerts ? '<span class="rdot"></span>' : ''}</span>
          <span class="lbl">오늘 ${s.done} / ${s.total} 완료</span>
          ${s.waiting ? `<span class="kid-alert">확인 ${s.waiting}개</span>` : ''}
        </button>`; }).join('')}</div>` : '<div class="card"><h2>아이를 추가해 주세요</h2><p class="lbl">아이마다 일정·교재·보상을 따로 관리해요.</p></div>'}
      <button class="btn soft full" data-act="kidAddOpen">+ 아이 추가</button>
      ${state.kids.length ? '<button class="btn ghost full ring-btn" data-act="ringKid">🔔 아이의 폰 소리 울리기 <span class="lbl">(무음이어도 울려요 · 나의 찾기)</span></button>' : ''}
      ${roleAskCard()}
      ${myScheduleCard()}
    </div>
    ${kidAddSheet()}
    ${rideSheet()}
    ${famSettingsSheet()}
    ${peventSheet()}
    ${myAllSheet()}`;
  return { html, handlers: { ...familyHandlers(), ...peventHandlers() } };
}

// 아이 추가
function kidAddSheet() {
  const f = state.ui.kidAdd;
  if (!f) return '';
  return `<div class="sheet-back" data-act="kidAddClose"></div>
    <div class="sheet" role="dialog" aria-label="아이 추가">
      <h2 style="font-size:18px">아이 추가</h2>
      <div class="field"><label for="kid-name">이름 (앱에서 부를 이름)</label><input id="kid-name" class="inp" maxlength="20" value="${esc(f.name || '')}" placeholder="예: 정연"></div>
      <div class="field"><label>이모티콘</label><div class="emoji-pick">${EMOJIS.map((e) => `<button class="${f.emoji === e ? 'on' : ''}" data-act="kidEmoji" data-arg="${e}">${e}</button>`).join('')}</div></div>
      <div class="field"><label>색</label><div class="color-pick">${KID_COLORS.map((c) => `<button class="${f.color === c ? 'on' : ''}" style="background:${c}" data-act="kidColor" data-arg="${c}" aria-label="색 ${c}"></button>`).join('')}</div></div>
      <button class="btn primary full" data-act="kidAddSave">추가하기</button>
    </div>`;
}

// 이동 정하기 (알림을 누르거나 목록을 누르면)
function rideSheet() {
  const key = state.ui.ride;
  if (!key) return '';
  const [d, kidId, sid, type] = key.split('_');
  const x = ridesOn(d).find((r) => r.key === key);
  const kid = kidById(kidId);
  if (!x) return `<div class="sheet-back" data-act="rideClose"></div><div class="sheet"><p>이 이동 일정을 찾지 못했어요. 일정이 바뀌었을 수 있어요.</p><button class="btn primary full" data-act="rideClose">닫기</button></div>`;
  const me = state.user.uid;
  const others = parentsList().filter((m) => m.id !== me);
  const askedMe = x.status === 'asked' && x.doc.askedTo === me;
  return `<div class="sheet-back" data-act="rideClose"></div>
    <div class="sheet" role="dialog" aria-label="이동 정하기">
      <div class="ride-head" style="--k:${esc(kid.color || '#2563EB')}">
        <p class="lbl">${fmtMD(d)} ${DAYS[parseYmd(d).getDay()]}요일</p>
        <p class="ride-big">${x.type === 'drop' ? '🚗 데려다주기' : '🏠 데리러 가기'} · ${esc(x.at)}</p>
        <p>${esc(kid.emoji || '')} ${esc(kid.name)} ${x.type === 'drop' ? '→' : '←'} <b>${esc(x.s.title)}</b></p>
        ${askedMe ? `<p class="ride-ask">🙏 ${esc(whoName(x.doc.askedBy))}가 부탁했어요</p>` : ''}
        ${x.status === 'me' ? `<p class="ride-ask">✓ ${x.doc.by === state.user.uid ? '내가 가기로 했어요' : esc(whoName(x.doc.by)) + '가 가기로 했어요'}</p>` : ''}
        ${x.status === 'declined' ? `<p class="ride-ask">${x.doc.declinedBy === state.user.uid ? '내가 못 간다고 했어요' : esc(whoName(x.doc.declinedBy)) + '가 못 간대요'}</p>` : ''}
      </div>
      <button class="btn primary full big-btn" data-act="rideMe">내가 갈게</button>
      ${askedMe ? '<button class="btn soft full" data-act="rideNo">못 가요</button>' : ''}
      ${!askedMe ? others.map((m) => `<button class="btn soft full" data-act="rideAsk" data-arg="${esc(m.id)}">${esc(m.nick || m.name || '보호자')}에게 부탁할게</button>`).join('') : ''}
      ${!others.length && !askedMe ? '<p class="lbl">다른 보호자가 아직 연결되지 않았어요. 가족 설정에서 보호자를 초대할 수 있어요.</p>' : ''}
      <button class="btn ghost full" data-act="rideClose">닫기</button>
    </div>`;
}

async function setRide(key, data) {
  const [d, kid, sid, type] = key.split('_');
  await setDoc(doc(db, 'families', fid(), 'rides', key), { date: d, kid, sid, type, ...data, updatedAt: serverTimestamp() }, { merge: true });
}

// 가족 설정: 보호자 별명·기본 담당자·보호자 초대·처음부터 다시
// 부모 알림 묶음 (Apps Script의 분류와 같아요)
const NOTI_CATS = [
  ['book', '📘 교재 완료', ''],
  ['done', '✅ 할 일·학원 완료', '숙제, 오늘 할 일, 다시 푼 문제'],
  ['arrive', '📍 도착·출발', '도착 알림이 늦을 때 알림 포함'],
  ['reward', '🎁 보상 요청·위시리스트', ''],
  ['ride', '🚗 픽업·드랍', '끄면 다른 보호자의 부탁도 못 받아요'],
  ['pev', '📅 내 일정', ''],
  ['report', '📊 일요일 주간 리포트', '']
];
function famSettingsSheet() {
  if (!state.ui.famSettings) return '';
  const me = state.members.find((m) => m.id === state.user.uid) || {};
  const ps = parentsList();
  const inv = state.invite && state.invite.role === 'parent' ? state.invite : null;
  const left = inv ? Math.max(0, Math.ceil((inv.expiresAt - Date.now()) / 60000)) : 0;
  return `<div class="sheet-back" data-act="famClose"></div>
    <div class="sheet" role="dialog" aria-label="가족 설정">
      <div class="row between"><h2 style="font-size:18px">⚙️ 가족 설정</h2><button class="icon-btn" data-act="famClose" aria-label="닫기">✕</button></div>
      <div class="field"><label for="my-nick">내 호칭 (알림에 보여요)</label>
        <div class="row"><input id="my-nick" class="inp grow" maxlength="10" value="${esc(me.nick || '')}" placeholder="예: 엄마, 아빠"><button class="btn soft small" data-act="nickSave">저장</button></div></div>
      <div class="field"><label>내 알림 받기</label>
        ${NOTI_CATS.map(([k, l, d]) => { const on = !(me.mute || {})[k]; return `<div class="row between noti-row"><span>${l}${d ? `<br><span class="lbl">${d}</span>` : ''}</span><button class="toggle ${on ? 'on' : ''}" data-act="muteSet" data-arg="${k}" aria-pressed="${on}">${on ? '켜짐' : '꺼짐'}</button></div>`; }).join('')}
        <p class="lbl">나한테만 적용돼요. 다른 보호자는 각자 정해요. 바꾸면 5분 안에 반영돼요.</p></div>
      <div class="field"><label>픽업·드랍 기본 담당자</label>
        <div class="mini-seg big">${ps.map((m) => `<button class="${state.family.driver === m.id ? 'on' : ''}" data-act="driverSet" data-arg="${esc(m.id)}">${esc(m.id === state.user.uid ? '나' : (m.nick || m.name || '보호자'))}</button>`).join('')}<button class="${!state.family.driver ? 'on' : ''}" data-act="driverSet" data-arg="">모두</button></div>
        <p class="lbl">알림은 기본 담당자에게 먼저 가요. 받은 사람이 다른 보호자에게 부탁할 수 있어요.</p></div>
      <div class="field"><label>보호자 (${ps.length}명)</label>
        ${ps.map((m) => `<p class="lbl">• ${esc(m.nick || m.name || '보호자')}${m.id === state.user.uid ? ' (나)' : ''}</p>`).join('')}
        ${inv && left > 0 ? `<div class="code-box"><p class="lbl">다른 보호자가 앱에서 구글 로그인 후 이 숫자를 넣어요</p><div class="code">${esc(inv.code)}</div><p class="lbl">${left}분 동안 쓸 수 있어요</p></div>`
          : '<button class="btn soft full" data-act="newCode" data-arg="parent">다른 보호자 초대 코드 만들기</button>'}</div>
      <div class="field"><label>아이 (${state.kids.length}명)</label>
        ${state.kids.map((k) => `<div class="row between noti-row"><span>${esc(k.emoji || '🙂')} ${esc(k.name || '아이')}</span><button class="btn ghost small del" data-act="delKidAsk" data-arg="${esc(k.id)}">지우기</button></div>
          ${state.ui.delKid === k.id ? `<div class="warn-box">⚠️ <b>${esc(k.name || '아이')}</b>의 일정, 교재, 포인트, 보상, 숙제 사진과 ${esc(k.name || '아이')} 폰 연결을 모두 지워요. <b>되돌릴 수 없어요.</b> 다른 아이 기록은 그대로예요.
            <button class="btn primary full" style="background:#DC2626;margin-top:8px" data-act="delKidGo" data-arg="${esc(k.id)}" ${state.ui.delKidBusy ? 'disabled' : ''}>네, ${esc(k.name || '아이')}를 지울게요</button>
            <button class="btn ghost full" data-act="delKidCancel">취소</button>
            ${state.ui.delKidBusy ? `<p class="grade-row"><span class="spin dark"></span> ${esc(state.ui.delKidBusy)}</p>` : ''}</div>` : ''}`).join('')}</div>
      <hr>
      <button class="btn ghost full danger" data-act="resetOpen">처음부터 다시 시작하기</button>
      ${state.ui.resetAsk ? `<div class="warn-box">⚠️ 모든 아이, 일정, 교재, 포인트, 보상, 숙제·채점, 정답지, 가족 일정, <b>아이의 폰 연결과 알림 기기</b>까지 모두 지워요. <b>되돌릴 수 없어요.</b> 다른 보호자 계정 연결은 남아요.
        <button class="btn primary full" style="background:#DC2626;margin-top:8px" data-act="resetGo">네, 모두 지울게요</button>
        <button class="btn ghost full" data-act="resetCancel">취소</button></div>` : ''}
      ${state.ui.resetBusy ? `<p class="grade-row"><span class="spin dark"></span> 지우는 중… ${esc(state.ui.resetBusy)}</p>` : ''}
    </div>`;
}

// 모든 데이터 지우기 (부모님이 직접 눌러야만)
const KID_COLS = ['schedules', 'tasks', 'completions', 'books', 'ledger', 'menu', 'wishes', 'goals', 'checks', 'grades', 'keys', 'arrivals', 'kmeta'];
const OLD_COLS = ['schedules', 'tasks', 'completions', 'books', 'ledger', 'menu', 'wishes', 'goals', 'checks', 'grades', 'keys', 'arrivals', 'meta', 'events', 'notify', 'devices', 'rides'];
function docsOf(path) {
  return new Promise((resolve) => { const un = onSnapshot(collection(db, ...path), (qs) => { un(); resolve(qs.docs); }, () => resolve([])); });
}
async function wipeCol(path) {
  const ds = await docsOf(path);
  for (const d of ds) {
    if (path[path.length - 1] === 'checks') for (let i = 0; i < 16; i++) await deleteDoc(doc(db, ...path, d.id, 'pages', 'p' + i)).catch(() => {});
    await deleteDoc(d.ref).catch(() => {});
  }
}
// 아이 한 명만 지우기: 그 아이의 일정·교재·포인트·사진 등 기록과 그 아이 폰 연결
async function deleteKidAll(kidId) {
  const f = fid();
  const k = state.kids.find((x) => x.id === kidId) || {};
  const step = (t) => { state.ui.delKidBusy = t; rerender(); };
  for (const c of KID_COLS) { step(`${k.name || '아이'} 기록 지우는 중…`); await wipeCol(['families', f, 'kids', kidId, c]); }
  step('아이의 폰 연결 지우는 중…');
  const mem = await docsOf(['families', f, 'members']);
  for (const m of mem) { const d = m.data(); if (d.role === 'child' && d.kidId === kidId) await deleteDoc(m.ref).catch(() => {}); }
  await deleteDoc(doc(db, 'families', f, 'kids', kidId));
  state.ui.delKidBusy = null; state.ui.delKid = null;
  if (state.kid === kidId) selectKid(null);
  toast(`${k.name || '아이'}를 지웠어요`); rerender();
}
async function resetAll() {
  const f = fid(); const me = state.user.uid;
  const step = (t) => { state.ui.resetBusy = t; rerender(); };
  const kids = await docsOf(['families', f, 'kids']);
  for (const k of kids) {
    step(`${k.data().name || '아이'} 기록`);
    for (const c of KID_COLS) await wipeCol(['families', f, 'kids', k.id, c]);
    await deleteDoc(k.ref).catch(() => {});
  }
  step('예전 기록');
  for (const c of OLD_COLS) await wipeCol(['families', f, c]);
  step('아이의 폰 연결');
  const mem = await docsOf(['families', f, 'members']);
  for (const m of mem) if (m.data().role === 'child') await deleteDoc(m.ref).catch(() => {});
  await saveFamilyFields({ childName: null, grade: null, capOk: null }).catch(() => {});
  state.ui.resetBusy = null; state.ui.resetAsk = false; state.ui.famSettings = false;
  selectKid(null);
  toast('모두 지웠어요. 처음부터 시작해요!');
  state.ui.kidAdd = { name: '', emoji: EMOJIS[0], color: KID_COLORS[0] };
  rerender();
}

export function familyHandlers() {
  const ui = state.ui;
  return {
    pickKid: (el) => { ui.tab = 'today'; selectKid(el.dataset.arg); window.scrollTo(0, 0); },
    kidAddOpen: () => { ui.kidAdd = { name: '', emoji: EMOJIS[state.kids.length % EMOJIS.length], color: KID_COLORS[state.kids.length % KID_COLORS.length] }; rerender(); },
    kidAddClose: () => { ui.kidAdd = null; rerender(); },
    kidEmoji: (el) => { ui.kidAdd.name = document.getElementById('kid-name').value; ui.kidAdd.emoji = el.dataset.arg; rerender(); },
    kidColor: (el) => { ui.kidAdd.name = document.getElementById('kid-name').value; ui.kidAdd.color = el.dataset.arg; rerender(); },
    kidAddSave: async (el) => {
      const name = document.getElementById('kid-name').value.trim();
      if (!name) { toast('이름을 적어 주세요'); return; }
      el.disabled = true;
      try { const id = await addKid({ name, emoji: ui.kidAdd.emoji, color: ui.kidAdd.color }); ui.kidAdd = null; toast(`${name}를 추가했어요. 처음 시작 도우미를 따라 해 보세요`); ui.tab = 'today'; selectKid(id); }
      catch (e) { console.error(e); el.disabled = false; toast('추가하지 못했어요'); }
      rerender();
    },
    rideDay: (el) => { ui.rideDay = el.dataset.arg; rerender(); },
    myAllOpen: () => { ui.myAll = true; rerender(); },
    roleSet: async (el) => {
      const v = el.dataset.arg || (document.getElementById('role-etc') || {}).value?.trim();
      if (!v) { toast('호칭을 골라 주세요'); return; }
      try { await setDoc(doc(db, 'families', fid(), 'members', state.user.uid), { nick: v }, { merge: true }); toast(`${v}(으)로 정했어요`); } catch (e) { toast('저장하지 못했어요'); }
    },
    ringKid: () => ringKid(),
    myAllClose: () => { ui.myAll = false; rerender(); },
    rideOpen: (el) => { ui.ride = el.dataset.arg; rerender(); },
    rideClose: () => { ui.ride = null; rerender(); },
    rideMe: async () => {
      const key = ui.ride; const x = ridesOn(key.split('_')[0]).find((r) => r.key === key);
      try {
        await setRide(key, { status: 'me', by: state.user.uid });
        if (x && x.doc.askedBy && x.doc.askedBy !== state.user.uid) await notifyUid(x.doc.askedBy, `✓ ${parentName(state.user.uid)}가 가요`, `${x.kid.name} ${x.s.title} ${x.type === 'drop' ? '데려다주기' : '데리러 가기'} (${x.at})`, { ride: key });
        ui.ride = null; toast('내가 가기로 했어요');
      } catch (e) { console.error(e); toast('저장하지 못했어요'); }
      rerender();
    },
    rideAsk: async (el) => {
      const key = ui.ride; const to = el.dataset.arg; const x = ridesOn(key.split('_')[0]).find((r) => r.key === key);
      try {
        await setRide(key, { status: 'asked', askedBy: state.user.uid, askedTo: to, by: null });
        await notifyUid(to, `🙏 ${parentName(state.user.uid)}가 부탁했어요`, `${x.kid.emoji || ''} ${x.kid.name} ${x.s.title} ${x.type === 'drop' ? '데려다주기' : '데리러 가기'} (${x.at})`, { ride: key });
        ui.ride = null; toast(`${parentName(to)}에게 부탁했어요`);
      } catch (e) { console.error(e); toast('보내지 못했어요'); }
      rerender();
    },
    rideNo: async () => {
      const key = ui.ride; const x = ridesOn(key.split('_')[0]).find((r) => r.key === key);
      try {
        await setRide(key, { status: 'declined', declinedBy: state.user.uid });
        if (x && x.doc.askedBy) await notifyUid(x.doc.askedBy, `😥 ${parentName(state.user.uid)}가 못 간대요`, `${x.kid.name} ${x.s.title} ${x.type === 'drop' ? '데려다주기' : '데리러 가기'} (${x.at})`, { ride: key });
        ui.ride = null; toast('못 간다고 알렸어요');
      } catch (e) { console.error(e); toast('저장하지 못했어요'); }
      rerender();
    },
    famSettings: () => { ui.famSettings = true; rerender(); },
    famClose: () => { if (!ui.resetBusy) { ui.famSettings = false; ui.resetAsk = false; rerender(); } },
    nickSave: async () => {
      const v = document.getElementById('my-nick').value.trim();
      try { await setDoc(doc(db, 'families', fid(), 'members', state.user.uid), { nick: v }, { merge: true }); toast('저장했어요'); } catch (e) { toast('저장하지 못했어요'); }
    },
    muteSet: async (el) => {
      const me = state.members.find((m) => m.id === state.user.uid) || {};
      const k = el.dataset.arg; const mute = { ...(me.mute || {}) };
      if (mute[k]) delete mute[k]; else mute[k] = true;
      try { await setDoc(doc(db, 'families', fid(), 'members', state.user.uid), { mute }, { merge: true }); } catch (e) { toast('저장하지 못했어요'); }
    },
    driverSet: async (el) => { try { await saveFamilyFields({ driver: el.dataset.arg || null }); } catch (e) { toast('저장하지 못했어요'); } },
    delKidAsk: (el) => { ui.delKid = el.dataset.arg; rerender(); },
    delKidCancel: () => { ui.delKid = null; rerender(); },
    delKidGo: async (el) => { el.disabled = true; try { await deleteKidAll(el.dataset.arg); } catch (e) { console.error(e); state.ui.delKidBusy = null; toast('지우다가 멈췄어요. 다시 눌러 주세요'); rerender(); } },
    resetOpen: () => { ui.resetAsk = true; rerender(); },
    resetCancel: () => { ui.resetAsk = false; rerender(); },
    resetGo: async (el) => { el.disabled = true; try { await resetAll(); } catch (e) { console.error(e); toast('지우다가 멈췄어요. 다시 눌러 주세요'); state.ui.resetBusy = null; rerender(); } }
  };
}
