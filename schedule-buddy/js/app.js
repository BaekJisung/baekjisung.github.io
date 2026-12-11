import {
  auth, db, GoogleAuthProvider, signInWithPopup, signInAnonymously, onAuthStateChanged, signOut,
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, onSnapshot, serverTimestamp, Timestamp
} from './firebase.js';
import { state, setRenderer, rerender, clearSubs, subscribeData, cleanupOldChecks } from './store.js';
import { esc, toast, deviceName, isIOS, isStandalone, icon } from './util.js';
import { parentView } from './parent.js';
import { childView, checkAlarms } from './child.js';
import { unlockAudio } from './fx.js';
import { refreshPush } from './push.js';

const $app = document.getElementById('app');
let handlers = {};
let pending = false;

// 첫 터치 때 소리 장치를 깨워둬요 (아이폰은 이렇게 해야 나중에 알림 소리를 낼 수 있어요)
document.addEventListener('pointerdown', unlockAudio, { passive: true });

// 버튼 클릭은 한 곳에서 받아서, 지금 화면의 처리 함수로 넘겨요
$app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !$app.contains(el)) return;
  const fn = handlers[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
$app.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el && handlers[el.dataset.change]) { handlers[el.dataset.change](el, e); el.blur(); }
});
$app.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  const map = { qtask: 'quickTask', hw: 'hwAdd', wish: 'wishAdd', cname: 'create', code: 'join' };
  const act = map[e.target.id];
  if (act && handlers[act]) { e.preventDefault(); handlers[act](e.target, e); }
});
// 입력 중에는 화면을 새로 그리지 않고, 입력이 끝나면 그려요
$app.addEventListener('focusout', () => { setTimeout(() => { if (pending && !typing()) { pending = false; draw(); } }, 50); });
const typing = () => { const a = document.activeElement; return a && $app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };

function show(html, h = {}, kid = false) {
  $app.classList.toggle('kid', kid);
  $app.innerHTML = html;
  handlers = h;
}

// ---------- 지금 상태에 맞는 화면 ----------
let screen = 'loading';
function draw() {
  if (typing()) { pending = true; return; }
  if (screen === 'landing') return viewLanding();
  if (screen === 'setup') return viewParentSetup();
  if (screen === 'join') return viewChildJoin();
  if (screen === 'disconnected') return viewDisconnected();
  if (screen === 'home') {
    if (!state.family) return;
    if (state.profile.role === 'parent') {
      const { html, handlers: h } = parentView({ moreHandlers });
      show(html, h, false);
    } else {
      const { html, handlers: h, after } = childView();
      show(html, h, true);
      if (after) after();
    }
  }
}
setRenderer(draw);
const go = (s) => { screen = s; draw(); };

function viewLanding() {
  const iosTip = isIOS() && !isStandalone();
  show(`
    <div class="hero">
      <div class="logo">${icon.logo}</div>
      <h1>스케줄 버디</h1>
      <p>아이 공부 일정과 숙제를<br>부모와 아이가 함께 챙겨요</p>
    </div>
    <div class="content" style="margin-top:16px">
      ${iosTip ? '<div class="note">아이폰·아이패드는 먼저 아래쪽 공유 버튼 → <b>홈 화면에 추가</b>를 한 다음, 홈 화면 아이콘으로 열어서 시작하세요. Safari에서 시작하면 홈 화면 앱에서 한 번 더 연결해야 해요.</div>' : ''}
      <button class="choice" data-act="parent">${icon.parent}
        <span><span class="t">부모로 시작하기</span><span class="d">구글 계정으로 로그인해요</span></span></button>
      <button class="choice" data-act="kid">${icon.kid}
        <span><span class="t">아이 기기 연결하기</span><span class="d">부모님 폰에 뜬 숫자 6자리를 넣어요</span></span></button>
    </div>`, { parent: parentSignIn, kid: () => go('join') });
}

async function parentSignIn() {
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  } catch (e) {
    console.error(e);
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
    if (e.code === 'auth/popup-blocked') toast('팝업이 막혔어요. 브라우저에서 팝업을 허용해 주세요.');
    else if (e.code === 'auth/unauthorized-domain') toast('이 주소는 아직 로그인이 허용되지 않았어요.');
    else toast('로그인하지 못했어요. 잠시 후 다시 해주세요.');
  }
}

function viewParentSetup() {
  const name = state.user.displayName ? esc(state.user.displayName) + '님, ' : '';
  show(`
    <div class="top"><div><p class="lbl">처음 설정</p><h1>${name}반가워요</h1></div></div>
    <div class="content">
      <div class="card">
        <h2>아이 이름을 알려주세요</h2>
        <div class="field"><label for="cname">아이 이름 (앱에서 부를 이름)</label>
          <input id="cname" class="inp" maxlength="20" placeholder="예: 민준" autocomplete="off"></div>
        <p class="err" id="err" hidden></p>
        <button class="btn primary full" data-act="create">시작하기</button>
      </div>
      <button class="link-btn" data-act="logout">다른 계정으로 로그인</button>
    </div>`, { create: createFamily, logout: () => signOut(auth) });
}

async function createFamily() {
  const name = $app.querySelector('#cname').value.trim();
  const err = $app.querySelector('#err');
  if (!name) { err.textContent = '아이 이름을 적어주세요.'; err.hidden = false; return; }
  const btn = $app.querySelector('[data-act=create]'); btn.disabled = true;
  try {
    const uid = state.user.uid;
    const fref = doc(collection(db, 'families'));
    await setDoc(fref, { ownerUid: uid, childName: name, createdAt: serverTimestamp() });
    await setDoc(doc(db, 'families', fref.id, 'members', uid), {
      role: 'parent', name: state.user.displayName || '부모', device: deviceName(), joinedAt: serverTimestamp()
    });
    await setDoc(doc(db, 'users', uid), { familyId: fref.id, role: 'parent', updatedAt: serverTimestamp() });
    $app.querySelector('#cname').blur();
    await loadProfile();
  } catch (e) {
    console.error(e); btn.disabled = false;
    err.textContent = '저장하지 못했어요. 인터넷 연결을 확인해 주세요.'; err.hidden = false;
  }
}

const moreHandlers = {
  newCode: (el) => makeInvite(el),
  removeMember: (el) => removeMember(el.dataset.arg),
  logout: () => { clearSubs(); signOut(auth); }
};

async function makeInvite(btn) {
  if (btn) btn.disabled = true;
  for (let i = 0; i < 5; i++) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
    const code = String(n).padStart(6, '0');
    const ref = doc(db, 'invites', code);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) continue;
      const expires = new Date(Date.now() + 30 * 60 * 1000);
      await setDoc(ref, { familyId: state.profile.familyId, createdBy: state.user.uid, createdAt: serverTimestamp(), expiresAt: Timestamp.fromDate(expires) });
      state.invite = { code, expiresAt: expires.getTime() };
      draw();
      return;
    } catch (e) { console.error(e); }
  }
  toast('코드를 만들지 못했어요. 다시 눌러주세요.');
  if (btn) btn.disabled = false;
}

async function removeMember(uid) {
  if (!uid) return;
  if (!window.confirm('이 기기의 연결을 끊을까요? 다시 쓰려면 새 코드로 연결해야 해요.')) return;
  try { await deleteDoc(doc(db, 'families', state.profile.familyId, 'members', uid)); toast('연결을 끊었어요.'); }
  catch (e) { console.error(e); toast('연결을 끊지 못했어요.'); }
}

function viewChildJoin() {
  show(`
    <div class="top"><button class="back" data-act="back" aria-label="뒤로">${icon.back}</button><div class="grow"><h1>아이 기기 연결</h1></div></div>
    <div class="content">
      <div class="card">
        <h2>부모님 폰에 뜬 숫자 6자리</h2>
        <label for="code" class="sr">연결 코드</label>
        <input id="code" class="inp code-inp" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" placeholder="000000">
        <p class="err" id="err" hidden></p>
        <button class="btn primary full" data-act="join">연결하기</button>
      </div>
      <p class="lbl center">부모님 앱의 '연결·설정' 탭에서 '연결 코드 만들기'를 누르면 숫자가 나와요.</p>
    </div>`, { back: () => go('landing'), join: joinFamily }, true);
  const c = $app.querySelector('#code');
  c.addEventListener('input', () => { c.value = c.value.replace(/\D/g, '').slice(0, 6); if (c.value.length === 6) joinFamily(); });
}

let joining = false;
async function joinFamily() {
  const c = $app.querySelector('#code'); const err = $app.querySelector('#err'); const btn = $app.querySelector('[data-act=join]');
  const code = (c.value || '').trim();
  const fail = (m) => { joining = false; err.textContent = m; err.hidden = false; btn.disabled = false; };
  if (!/^\d{6}$/.test(code)) return fail('숫자 6자리를 넣어주세요.');
  if (joining) return;
  joining = true; btn.disabled = true; err.hidden = true;
  try {
    if (!auth.currentUser) await signInAnonymously(auth);
    const uid = auth.currentUser.uid;
    const inv = await getDoc(doc(db, 'invites', code));
    if (!inv.exists()) return fail('맞지 않는 숫자예요. 부모님께 다시 확인해 주세요.');
    const d = inv.data();
    if (d.usedBy) return fail('이미 쓴 숫자예요. 부모님께 새 숫자를 받아주세요.');
    if (d.expiresAt.toMillis() < Date.now()) return fail('시간이 지난 숫자예요. 부모님께 새 숫자를 받아주세요.');
    await setDoc(doc(db, 'families', d.familyId, 'members', uid), { role: 'child', code, device: deviceName(), joinedAt: serverTimestamp() });
    await updateDoc(doc(db, 'invites', code), { usedBy: uid, usedAt: serverTimestamp() });
    await setDoc(doc(db, 'users', uid), { familyId: d.familyId, role: 'child', updatedAt: serverTimestamp() });
    c.blur();
    joining = false;
    await loadProfile();
  } catch (e) {
    console.error(e);
    fail('연결하지 못했어요. 인터넷 연결을 확인하고 다시 해주세요.');
  }
}

function viewDisconnected() {
  show(`
    <div class="hero"><h1>연결이 끊겼어요</h1><p>부모님께 새 연결 숫자를 받아서<br>다시 연결해 주세요.</p></div>
    <div class="content"><button class="btn primary full" data-act="again">다시 연결하기</button></div>`,
  { again: async () => { clearSubs(); await signOut(auth); go('join'); } }, true);
}

// ---------- 데이터 불러오기 ----------
async function loadProfile() {
  clearSubs();
  const uid = state.user.uid;
  const snap = await getDoc(doc(db, 'users', uid));
  state.profile = snap.exists() ? snap.data() : null;
  if (!state.profile || !state.profile.familyId) return go(state.user.isAnonymous ? 'join' : 'setup');
  const fid = state.profile.familyId;
  const isChild = state.profile.role === 'child';
  let first = true;
  screen = 'home';
  state.unsub.push(onSnapshot(doc(db, 'families', fid), (s) => {
    state.family = s.data() || {};
    draw();
  }, (e) => { console.error(e); if (isChild) go('disconnected'); }));
  state.unsub.push(onSnapshot(collection(db, 'families', fid, 'members'), (qs) => {
    state.members = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (state.invite && state.members.some((m) => m.role === 'child' && m.code === state.invite.code)) {
      state.invite = null;
      if (!isChild && !first) toast('아이 기기가 연결됐어요!');
    }
    if (isChild && !first && !state.members.find((m) => m.id === uid)) return go('disconnected');
    first = false;
    draw();
  }, (e) => { console.error(e); if (isChild) go('disconnected'); }));
  subscribeData();
  refreshPush();
  setTimeout(cleanupOldChecks, 5000);
}

// 연결 코드 남은 시간, 알림 확인
setInterval(() => { if (screen === 'home' && state.invite && state.profile?.role === 'parent') draw(); }, 60000);
setInterval(() => { if (screen === 'home') checkAlarms(); }, 20000);
// 시간에 따라 바뀌는 카드(다음 할 일, 도착 묻기)를 1분마다 새로 그려요
setInterval(() => { if (screen === 'home' && !document.hidden) rerender(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && screen === 'home') { checkAlarms(); rerender(); } });

onAuthStateChanged(auth, async (user) => {
  state.user = user;
  if (!user) {
    clearSubs();
    Object.assign(state, { profile: null, family: null, members: [], invite: null, schedules: [], books: [], tasks: [], comps: {}, ledger: [], menu: [], wishes: [], goals: [] });
    state.ui.tab = 'today'; state.ui.form = null; state.ui.bookForm = null;
    if (screen !== 'join') go('landing');
    return;
  }
  if (joining) return;
  try { await loadProfile(); }
  catch (e) { console.error(e); toast('정보를 불러오지 못했어요.'); go('landing'); }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'alarm') showAlarmFromParams(e.data.params); });
}

// 알림을 눌러서 들어오면 그 알림 내용을 앱 맨 위에 보여줘요
function showAlarmFromParams(p) {
  if (!p || !p.alarm) return;
  state.alarm = { sub: p.alarm, title: p.body || '', leisure: p.kind === 'leisure' };
  state.ui.kidTab = 'today';
  state.highlight = p.sid || null;
  setTimeout(() => { state.highlight = null; rerender(); }, 8000);
  rerender();
  window.scrollTo(0, 0);
}
(() => {
  const q = new URLSearchParams(location.search);
  if (q.get('alarm')) {
    showAlarmFromParams(Object.fromEntries(q.entries()));
    history.replaceState(null, '', location.pathname);
  }
})();
