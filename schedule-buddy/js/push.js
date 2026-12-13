// 앱을 닫아도 오는 알림 켜기
import { app, db, doc, setDoc, serverTimestamp, getMessaging, getToken, messagingSupported, VAPID_KEY } from './firebase.js';
import { state, fid } from './store.js';
import { deviceName, isIOS, isStandalone } from './util.js';

export function pushStatus() {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    if (isIOS() && !isStandalone()) return 'need-home';
    return 'unsupported';
  }
  if (isIOS() && !isStandalone()) return 'need-home';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'granted' && localStorage.getItem('sb-push') === fid()) return 'on';
  return 'off';
}

export async function enablePush() {
  if (!(await messagingSupported().catch(() => false))) throw new Error('unsupported');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('denied');
  const reg = await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
  if (!token) throw new Error('no-token');
  await setDoc(doc(db, 'families', fid(), 'devices', state.user.uid), {
    token, role: state.profile.role, kid: state.profile.role === 'child' ? (state.kid || '') : '', device: deviceName(), updatedAt: serverTimestamp()
  });
  try { localStorage.setItem('sb-push', fid()); } catch (e) { /* 저장 불가 */ }
  return token;
}

// 앱을 열 때마다 알림 주소를 새로 고쳐 저장해요 (가끔 바뀌어서)
export async function refreshPush() {
  try {
    if (pushStatus() !== 'on') return;
    const reg = await navigator.serviceWorker.ready;
    const token = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
    if (token) await setDoc(doc(db, 'families', fid(), 'devices', state.user.uid), { token, role: state.profile.role, kid: state.profile.role === 'child' ? (state.kid || '') : '', device: deviceName(), updatedAt: serverTimestamp() }, { merge: true });
  } catch (e) { console.warn('push refresh', e); }
}

// 아이의 폰: 알림이 켜져 있는지 부모님이 볼 수 있게 남겨요 (열 때마다, 다시 볼 때마다)
export async function reportPush() {
  try {
    if (!state.profile || state.profile.role !== 'child' || !state.kid) return;
    if (isIOS() && !isStandalone()) return; // 사파리 창은 앱이 아니라서 남기지 않아요 (홈 화면 앱이 따로 알려요)
    await setDoc(doc(db, 'families', fid(), 'devices', state.user.uid), { role: 'child', kid: state.kid, pushState: pushStatus(), seenMs: Date.now(), device: deviceName() }, { merge: true });
  } catch (e) { console.warn('push report', e); }
}
