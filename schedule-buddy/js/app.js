import {
  auth, db, GoogleAuthProvider, signInWithPopup, signInAnonymously, onAuthStateChanged, signOut,
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, onSnapshot, serverTimestamp, Timestamp
} from './firebase.js';

const $app = document.getElementById('app');
const state = { user: null, profile: null, family: null, members: [], invite: null, unsub: [] };

// ---------- 공통 도구 ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}
function setKid(on) { $app.classList.toggle('kid', !!on); }
function clearSubs() { state.unsub.forEach((u) => u && u()); state.unsub = []; }
function deviceName() {
  const ua = navigator.userAgent;
  if (/iPad|Macintosh/.test(ua) && 'ontouchend' in document) return '아이패드';
  if (/iPhone/.test(ua)) return '아이폰';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? '안드로이드 폰' : '안드로이드 태블릿';
  return '컴퓨터';
}
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const icon = {
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  parent: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2"/><path d="M19 8v6M22 11h-6"/></svg>',
  kid: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#F08A24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>',
  logo: '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M8 15l3 3 5-6"/></svg>'
};

// ---------- 화면 그리기 ----------
function render(html, bind) {
  $app.innerHTML = html;
  if (bind) bind();
}
const on = (sel, ev, fn) => { const el = $app.querySelector(sel); if (el) el.addEventListener(ev, fn); };

function viewLanding() {
  setKid(false);
  render(`
    <div class="hero">
      <div class="logo">${icon.logo}</div>
      <h1>스케줄 버디</h1>
      <p>아이 공부 일정과 숙제를<br>부모와 아이가 함께 챙겨요</p>
    </div>
    <div class="content" style="margin-top:16px">
      <button class="choice" id="goParent">${icon.parent}
        <span><span class="t">부모로 시작하기</span><span class="d">구글 계정으로 로그인해요</span></span></button>
      <button class="choice" id="goKid">${icon.kid}
        <span><span class="t">아이 기기 연결하기</span><span class="d">부모님 폰에 뜬 숫자 6자리를 넣어요</span></span></button>
    </div>`, () => {
    on('#goParent', 'click', parentSignIn);
    on('#goKid', 'click', viewChildJoin);
  });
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
  setKid(false);
  const name = state.user.displayName ? esc(state.user.displayName) + '님, ' : '';
  render(`
    <div class="top"><div><p class="lbl">처음 설정</p><h1>${name}반가워요</h1></div></div>
    <div class="content">
      <div class="card">
        <h2>아이 이름을 알려주세요</h2>
        <div class="field"><label for="cname">아이 이름 (앱에서 부를 이름)</label>
          <input id="cname" class="inp" maxlength="20" placeholder="예: 민준" autocomplete="off"></div>
        <p class="err" id="err" hidden></p>
        <button class="btn primary full" id="create">시작하기</button>
      </div>
      <button class="link-btn" id="logout">다른 계정으로 로그인</button>
    </div>`, () => {
    on('#create', 'click', createFamily);
    on('#cname', 'keydown', (e) => { if (e.key === 'Enter') createFamily(); });
    on('#logout', 'click', () => signOut(auth));
    $app.querySelector('#cname').focus();
  });
}

async function createFamily() {
  const name = $app.querySelector('#cname').value.trim();
  const err = $app.querySelector('#err');
  if (!name) { err.textContent = '아이 이름을 적어주세요.'; err.hidden = false; return; }
  const btn = $app.querySelector('#create'); btn.disabled = true;
  try {
    const uid = state.user.uid;
    const fref = doc(collection(db, 'families'));
    await setDoc(fref, { ownerUid: uid, childName: name, createdAt: serverTimestamp() });
    await setDoc(doc(db, 'families', fref.id, 'members', uid), {
      role: 'parent', name: state.user.displayName || '부모', device: deviceName(), joinedAt: serverTimestamp()
    });
    await setDoc(doc(db, 'users', uid), { familyId: fref.id, role: 'parent', updatedAt: serverTimestamp() });
    await loadProfile();
  } catch (e) {
    console.error(e); btn.disabled = false;
    err.textContent = '저장하지 못했어요. 인터넷 연결을 확인해 주세요.'; err.hidden = false;
  }
}

function viewParentHome() {
  setKid(false);
  const f = state.family || {};
  const kids = state.members.filter((m) => m.role === 'child');
  const parents = state.members.filter((m) => m.role === 'parent');
  const inv = state.invite;
  const invLeft = inv ? Math.max(0, Math.ceil((inv.expiresAt - Date.now()) / 60000)) : 0;
  render(`
    <div class="top"><div><p class="lbl">부모용</p><h1>${esc(f.childName)}의 공부</h1></div></div>
    <div class="content">
      <div class="card">
        <div class="row between"><h2>아이 기기 연결</h2><span class="chip ${kids.length ? '' : 'gray'}">${kids.length ? kids.length + '대 연결됨' : '아직 없음'}</span></div>
        ${inv && invLeft > 0 ? `
          <div class="code-box"><p class="lbl">아이 기기에서 이 숫자를 넣어주세요</p>
            <div class="code" aria-label="연결 코드">${esc(inv.code)}</div>
            <p class="lbl">${invLeft}분 동안 쓸 수 있어요 · 한 번만 쓸 수 있어요</p></div>
          <button class="btn ghost full small" id="newCode">새 코드 만들기</button>`
        : `<p class="lbl">아이 폰이나 아이패드에서 이 앱을 열고 '아이 기기 연결하기'를 누른 뒤, 여기서 만든 숫자를 넣으면 연결돼요.</p>
          <button class="btn primary full" id="newCode">연결 코드 만들기</button>`}
        ${kids.map((m) => `
          <div class="list-item"><div class="grow"><p class="big">${esc(m.device || '아이 기기')}</p>
            <p class="lbl">${m.joinedAt ? '연결: ' + fmtDate(m.joinedAt) : '방금 연결됨'}</p></div>
            <button class="btn ghost small" data-remove="${esc(m.id)}">연결 끊기</button></div>`).join('')}
      </div>
      <div class="card">
        <h2>함께 보는 부모</h2>
        ${parents.map((m) => `<div class="list-item"><div class="grow"><p class="big">${esc(m.name || '부모')}</p><p class="lbl">${esc(m.device || '')}</p></div>
          ${m.id === state.user.uid ? '<span class="chip gray">나</span>' : ''}</div>`).join('')}
        <p class="lbl">엄마·아빠가 함께 쓰는 기능은 곧 추가돼요.</p>
      </div>
      <div class="note">1단계 버전이에요. 스케줄, 할 일, 숙제 확인, 포인트가 다음 업데이트에서 차례로 들어와요.</div>
      ${!isStandalone() ? '<div class="card"><h2>홈 화면에 추가하기</h2><p class="lbl">아이폰: Safari 아래쪽 공유 버튼 → "홈 화면에 추가". 안드로이드: 크롬 메뉴(⋮) → "홈 화면에 추가". 앱처럼 쓸 수 있고, 나중에 알림도 받을 수 있어요.</p></div>' : ''}
      <button class="link-btn" id="logout">로그아웃</button>
    </div>`, () => {
    on('#newCode', 'click', makeInvite);
    on('#logout', 'click', () => { clearSubs(); signOut(auth); });
    $app.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => removeMember(b.dataset.remove)));
  });
}

function fmtDate(ts) {
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

async function makeInvite() {
  const btn = $app.querySelector('#newCode'); if (btn) btn.disabled = true;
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
      viewParentHome();
      return;
    } catch (e) { console.error(e); }
  }
  toast('코드를 만들지 못했어요. 다시 눌러주세요.');
  if (btn) btn.disabled = false;
}

async function removeMember(uid) {
  if (!uid) return;
  const ok = window.confirm('이 기기의 연결을 끊을까요? 다시 쓰려면 새 코드로 연결해야 해요.');
  if (!ok) return;
  try { await deleteDoc(doc(db, 'families', state.profile.familyId, 'members', uid)); toast('연결을 끊었어요.'); }
  catch (e) { console.error(e); toast('연결을 끊지 못했어요.'); }
}

function viewChildJoin() {
  setKid(true);
  render(`
    <div class="top"><button class="back" id="back" aria-label="뒤로">${icon.back}</button><div class="grow"><h1>아이 기기 연결</h1></div></div>
    <div class="content">
      <div class="card">
        <h2>부모님 폰에 뜬 숫자 6자리</h2>
        <label for="code" class="sr">연결 코드</label>
        <input id="code" class="inp code-inp" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" placeholder="000000">
        <p class="err" id="err" hidden></p>
        <button class="btn primary full" id="join">연결하기</button>
      </div>
      <p class="lbl center">부모님 앱의 '연결 코드 만들기'를 누르면 숫자가 나와요.</p>
    </div>`, () => {
    on('#back', 'click', viewLanding);
    on('#join', 'click', joinFamily);
    const c = $app.querySelector('#code');
    c.addEventListener('input', () => { c.value = c.value.replace(/\D/g, '').slice(0, 6); if (c.value.length === 6) joinFamily(); });
    c.focus();
  });
}

async function joinFamily() {
  const c = $app.querySelector('#code'); const err = $app.querySelector('#err'); const btn = $app.querySelector('#join');
  const code = (c.value || '').trim();
  const fail = (m) => { err.textContent = m; err.hidden = false; btn.disabled = false; };
  if (!/^\d{6}$/.test(code)) return fail('숫자 6자리를 넣어주세요.');
  if (btn.disabled) return;
  btn.disabled = true; err.hidden = true;
  try {
    state.joining = true;
    if (!auth.currentUser) await signInAnonymously(auth);
    const uid = auth.currentUser.uid;
    const inv = await getDoc(doc(db, 'invites', code));
    if (!inv.exists()) { state.joining = false; return fail('맞지 않는 숫자예요. 부모님께 다시 확인해 주세요.'); }
    const d = inv.data();
    if (d.usedBy) { state.joining = false; return fail('이미 쓴 숫자예요. 부모님께 새 숫자를 받아주세요.'); }
    if (d.expiresAt.toMillis() < Date.now()) { state.joining = false; return fail('시간이 지난 숫자예요. 부모님께 새 숫자를 받아주세요.'); }
    await setDoc(doc(db, 'families', d.familyId, 'members', uid), { role: 'child', code, device: deviceName(), joinedAt: serverTimestamp() });
    await updateDoc(doc(db, 'invites', code), { usedBy: uid, usedAt: serverTimestamp() });
    await setDoc(doc(db, 'users', uid), { familyId: d.familyId, role: 'child', updatedAt: serverTimestamp() });
    state.joining = false;
    await loadProfile();
  } catch (e) {
    console.error(e); state.joining = false;
    fail('연결하지 못했어요. 인터넷 연결을 확인하고 다시 해주세요.');
  }
}

function viewChildHome() {
  setKid(true);
  const f = state.family || {};
  const now = new Date();
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  render(`
    <div class="top"><div><p class="lbl">${now.getMonth() + 1}월 ${now.getDate()}일 ${days[now.getDay()]}요일</p>
      <h1>${esc(f.childName)}아, 반가워!</h1></div></div>
    <div class="content">
      <div class="card" style="align-items:center;text-align:center;padding:28px 16px">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#1E7A4F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M8 12l3 3 5-6"/></svg>
        <p class="big" style="font-size:18px">부모님과 연결됐어요</p>
        <p class="lbl">부모님이 일정을 넣으면 여기에 오늘 할 일이 나와요.</p>
      </div>
      ${!isStandalone() ? '<div class="card"><h2>홈 화면에 추가하기</h2><p class="lbl">아래쪽 공유 버튼을 누르고 "홈 화면에 추가"를 고르면 앱처럼 쓸 수 있어요.</p></div>' : ''}
    </div>`);
}

function viewDisconnected() {
  setKid(true);
  render(`
    <div class="hero"><h1>연결이 끊겼어요</h1><p>부모님께 새 연결 숫자를 받아서<br>다시 연결해 주세요.</p></div>
    <div class="content"><button class="btn primary full" id="again">다시 연결하기</button></div>`, () => {
    on('#again', 'click', async () => { clearSubs(); await signOut(auth); viewChildJoin(); });
  });
}

// ---------- 데이터 불러오기 ----------
async function loadProfile() {
  clearSubs();
  const uid = state.user.uid;
  const snap = await getDoc(doc(db, 'users', uid));
  state.profile = snap.exists() ? snap.data() : null;
  if (!state.profile || !state.profile.familyId) {
    if (state.user.isAnonymous) return viewChildJoin();
    return viewParentSetup();
  }
  const fid = state.profile.familyId;
  let first = true;
  state.unsub.push(onSnapshot(doc(db, 'families', fid), (s) => {
    state.family = s.data() || {};
    route();
  }, (e) => { console.error(e); if (state.profile.role === 'child') viewDisconnected(); }));
  state.unsub.push(onSnapshot(collection(db, 'families', fid, 'members'), (qs) => {
    state.members = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
    // 방금 만든 코드로 아이가 연결되면 코드 상자를 닫아요
    if (state.invite && state.members.some((m) => m.role === 'child' && m.code === state.invite.code)) {
      state.invite = null;
      if (state.profile.role === 'parent' && !first) toast('아이 기기가 연결됐어요!');
    }
    if (state.profile.role === 'child' && !state.members.find((m) => m.id === uid) && !first) return viewDisconnected();
    first = false;
    route();
  }, (e) => { console.error(e); if (state.profile.role === 'child') viewDisconnected(); }));
}

function route() {
  if (!state.family) return;
  if (state.profile.role === 'parent') viewParentHome();
  else viewChildHome();
}

// 연결 코드 남은 시간 표시를 1분마다 새로 그려요
setInterval(() => { if (state.invite && state.profile?.role === 'parent' && document.activeElement?.tagName !== 'INPUT') viewParentHome(); }, 60000);

onAuthStateChanged(auth, async (user) => {
  state.user = user;
  if (!user) { clearSubs(); state.profile = null; state.family = null; state.members = []; state.invite = null; return viewLanding(); }
  if (state.joining) return;
  try { await loadProfile(); }
  catch (e) { console.error(e); toast('정보를 불러오지 못했어요.'); viewLanding(); }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
