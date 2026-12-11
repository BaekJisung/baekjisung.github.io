// 유료 회원(프리미엄): 숙제 사진 확인 + AI 채점 + 정답지
// 결제 기능을 붙이기 전까지는 운영자가 정해 준 가족만 프리미엄이에요.
import { state, rerender } from './store.js';

const PREMIUM_FAMILIES = ['5qTPieIdumLikcAm6EnA']; // 운영자 가족 (지성네)
// 테스트 기간: 모든 가족이 유료 기능을 써요. 정식 출시할 때 false로 바꾸면 제한이 걸려요.
export const TEST_PERIOD = true;

export function isPremium() {
  const f = state.profile && state.profile.familyId;
  if (!f) return false;
  if (TEST_PERIOD) return true;
  return PREMIUM_FAMILIES.includes(f) || (state.plan && state.plan.plan === 'premium' && (!state.plan.until || state.plan.until >= new Date().toISOString().slice(0, 10)));
}

export const premiumBadge = TEST_PERIOD ? '' : '<span class="crown">👑 유료</span>';

export function upsellSheet() {
  if (!state.ui.upsell) return '';
  return `<div class="sheet-back" data-act="upsellClose"></div>
    <div class="sheet" role="dialog" aria-label="유료 회원 기능">
      <h2 style="font-size:19px">👑 유료 회원 기능이에요</h2>
      <ul class="perks">
        <li>📷 <b>숙제 사진으로 다 했는지 확인</b> · 책장을 넘기면 저절로 찍혀요</li>
        <li>🤖 <b>AI 채점</b> · 틀린 문제를 찾아 주고, 아이에게 보낼 범위를 골라요</li>
        <li>🔑 <b>정답지 등록</b> · 정답지와 맞춰 더 정확하게 채점해요</li>
      </ul>
      <p class="lbl">결제 기능은 준비 중이에요. 열리면 설정 탭에서 바로 신청할 수 있어요.</p>
      <button class="btn primary full" data-act="upsellClose">알겠어요</button>
    </div>`;
}

export function planCard() {
  const p = isPremium();
  return `<div class="card plan-card ${p ? 'on' : ''}">
    <div class="row between"><h2>요금제</h2><span class="chip ${p ? 'orange' : ''}">${TEST_PERIOD ? '🎁 테스트 기간' : p ? '👑 유료 회원' : '무료'}</span></div>
    <p class="lbl">${TEST_PERIOD ? '지금은 테스트 기간이라 유료 기능(숙제 사진 확인, AI 채점, 정답지 등록)도 모두 무료로 쓸 수 있어요.' : p ? '숙제 사진 확인, AI 채점, 정답지 등록을 쓸 수 있어요.' : '스케줄·알림·보상·교재 계획은 무료예요. 숙제 사진 확인과 AI 채점은 유료 회원 기능이에요.'}</p>
    ${p ? '' : '<button class="btn soft full" data-act="upsellOpen">유료 회원 기능 보기</button>'}
  </div>`;
}

export function memberHandlers() {
  return {
    upsellOpen: () => { state.ui.upsell = true; rerender(); },
    upsellClose: () => { state.ui.upsell = false; rerender(); }
  };
}
