// 빨간 점: 부모·아이가 확인해야 할 것이 있을 때
import { state, itemsFor, goalProgress, kidPushOff } from './store.js';
import { upcomingOverlaps } from './overlap.js';
import { hasPlan, planSummary, earlyItems } from './bookplan.js';
import { ymd, toMin } from './util.js';

export const dot = (on, label = '확인할 것이 있어요') => (on ? `<span class="rdot" role="status" aria-label="${label}"></span>` : '');

// 부모 탭별
export function parentBadges() {
  const today = itemsFor(ymd());
  const waiting = today.filter((i) => i.status === 'done' && !i.leisure).length + earlyItems().length;
  const overlaps = upcomingOverlaps().length + (kidPushOff().length ? 1 : 0);
  const requested = state.ledger.filter((l) => l.kind === 'spend' && l.status === 'requested').length;
  const goals = state.goals.filter((g) => g.status !== 'paid' && goalProgress(g).done).length;
  const wishes = state.wishes.filter((w) => w.status === 'pending').length;
  const late = state.books.filter((b) => hasPlan(b) && planSummary(b).late).length;
  return { today: waiting + overlaps, reward: requested + goals + wishes, prog: late };
}

// 아이: 본 시각을 기기에 저장해 두고, 그 뒤에 생긴 소식만 점으로
const ms = (t) => (t && t.toMillis ? t.toMillis() : typeof t === 'number' ? t : 0);
const seenKey = (k) => 'sb-seen-' + k + '-' + (state.user ? state.user.uid : '');
export function seenAt(k) { try { return Number(localStorage.getItem(seenKey(k)) || 0); } catch { return 0; } }
export function markSeen(k) { try { localStorage.setItem(seenKey(k), String(Date.now())); } catch { /* 저장 안 돼도 괜찮아요 */ } }

export function childNews() {
  const sw = seenAt('wish'), sp = seenAt('pts');
  const wishes = state.wishes.filter((w) => w.status !== 'pending' && ms(w.decidedAt) > sw);
  const pts = state.ledger.filter((l) => (l.kind === 'bonus' && ms(l.createdAt || l.createdAtMs) > sp) || (l.kind === 'spend' && l.status === 'paid' && ms(l.paidAt) > sp));
  const nowM = toMin(`${new Date().getHours()}:${new Date().getMinutes()}`);
  const missed = itemsFor(ymd()).filter((i) => !i.leisure && i.status === 'todo' && i.start && toMin(i.end || i.start) + 10 < nowM).length;
  return { wishes, pts, missed };
}
