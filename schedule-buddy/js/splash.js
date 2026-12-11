// 아이 폰 첫 화면: 귀여운 스케줄러 인사 화면 → 눌러서(또는 잠깐 뒤) 오늘 일정으로
import { state, kidDoc } from './store.js';
import { esc } from './util.js';

const KEY = 'sb-splash';
export const splashSeen = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return true; } };
export const markSplash = () => { try { sessionStorage.setItem(KEY, '1'); } catch { /* 저장 불가 */ } };

// 웃는 달력 친구 (직접 그린 캐릭터)
const MASCOT = `<svg class="buddy" viewBox="0 0 200 200" aria-hidden="true">
  <ellipse cx="100" cy="186" rx="54" ry="8" fill="rgba(0,0,0,.08)"/>
  <rect x="34" y="40" width="132" height="132" rx="28" fill="#fff" stroke="#1E3A8A" stroke-width="5"/>
  <path d="M34 68 a28 28 0 0 1 28-28 h76 a28 28 0 0 1 28 28 v10 H34z" fill="#3B82F6" stroke="#1E3A8A" stroke-width="5"/>
  <rect x="66" y="26" width="12" height="30" rx="6" fill="#FDBA74" stroke="#1E3A8A" stroke-width="4"/>
  <rect x="122" y="26" width="12" height="30" rx="6" fill="#FDBA74" stroke="#1E3A8A" stroke-width="4"/>
  <circle class="eye" cx="78" cy="112" r="8" fill="#1E3A8A"/><circle class="eye" cx="122" cy="112" r="8" fill="#1E3A8A"/>
  <circle cx="81" cy="109" r="2.5" fill="#fff"/><circle cx="125" cy="109" r="2.5" fill="#fff"/>
  <ellipse cx="64" cy="132" rx="9" ry="6" fill="#FCA5A5" opacity=".8"/><ellipse cx="136" cy="132" rx="9" ry="6" fill="#FCA5A5" opacity=".8"/>
  <path d="M84 134 q16 16 32 0" fill="none" stroke="#1E3A8A" stroke-width="5" stroke-linecap="round"/>
  <g class="badge"><circle cx="160" cy="150" r="22" fill="#F97316" stroke="#1E3A8A" stroke-width="4"/>
  <path d="M149 150 l8 8 l15 -16" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></g>
  <path class="spark s1" d="M28 30 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4z" fill="#FBBF24"/>
  <path class="spark s2" d="M176 24 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3z" fill="#60A5FA"/>
</svg>`;

export function splashView() {
  const k = kidDoc();
  const h = new Date().getHours();
  const hello = h < 11 ? '좋은 아침이야!' : h < 17 ? '오늘도 반가워!' : '오늘 하루 수고했어!';
  return `<div class="splash" data-act="splashGo">
    <div class="splash-in">
      ${MASCOT}
      <p class="splash-app">스케줄 버디</p>
      <p class="splash-hi">${k.name ? `${esc(k.emoji || '')} ${esc(k.name)}아, ` : ''}${hello}</p>
      <p class="splash-sub">오늘 할 일을 같이 챙겨 보자</p>
      <button class="splash-btn" data-act="splashGo">오늘 일정 보러 가기 →</button>
    </div>
  </div>`;
}
