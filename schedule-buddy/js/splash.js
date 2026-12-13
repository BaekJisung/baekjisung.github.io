// 아이의 폰 첫 화면: 귀여운 스케줄러 인사 화면 → 눌러서(또는 잠깐 뒤) 오늘 일정으로
import { state, kidDoc } from './store.js';
import { esc } from './util.js';

// 앱을 새로 열었을 때, 그리고 날짜가 바뀌었을 때 한 번씩 보여줘요
const KEY = 'sb-splash';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
export const splashSeen = () => { try { return sessionStorage.getItem(KEY) === today(); } catch { return true; } };
export const markSplash = () => { try { sessionStorage.setItem(KEY, today()); } catch { /* 저장 불가 */ } };

// 매번 다른 좋은 말 (바로 앞에 나온 말은 다시 안 나와요)
const WORDS = [
  '조금씩 매일 하는 게 제일 멋진 거야', '어제의 나보다 한 걸음만 더!', '틀려도 괜찮아, 배우는 중이니까',
  '오늘도 할 수 있어, 버디가 응원할게', '천천히 해도 끝까지 하면 이기는 거야', '모르는 걸 알게 되는 순간이 제일 재밌어',
  '작은 일부터 하나씩, 금방 끝날 거야', '집중 10분이면 뭐든 해낼 수 있어', '열심히 한 너를 칭찬해!',
  '쉬는 것도 공부야, 힘들면 잠깐 쉬자', '실수는 실력이 자라는 신호야', '오늘 할 일 끝내고 신나게 놀자!',
  '너는 생각보다 훨씬 잘하고 있어', '포기하지 않는 마음이 최고의 재능이야', '한 문제씩 풀다 보면 어느새 끝!',
  '노력은 절대 사라지지 않아', '궁금한 건 물어보는 게 진짜 용기야', '오늘의 작은 노력이 내일의 큰 힘이 돼'
];
function pickWord() {
  let last = -1; try { last = Number(localStorage.getItem('sb-word') ?? -1); } catch { /* 없음 */ }
  let i = Math.floor(Math.random() * WORDS.length);
  if (i === last) i = (i + 1 + Math.floor(Math.random() * (WORDS.length - 1))) % WORDS.length;
  try { localStorage.setItem('sb-word', String(i)); } catch { /* 저장 불가 */ }
  return WORDS[i];
}
let word = null;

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
      <p class="splash-sub">“${esc(word || (word = pickWord()))}”</p>
      <div class="splash-dots" aria-hidden="true"><span></span><span></span><span></span></div>
    </div>
  </div>`;
}
