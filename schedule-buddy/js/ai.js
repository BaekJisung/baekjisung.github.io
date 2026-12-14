// AI(Gemini) 연결: 차례 사진 + 부모님 말 → 교재 단원·회차·기간·요일
// 키는 앱에 없고, 구글 앱스 스크립트(서버)에만 있어요. 앱은 로그인 표시(idToken)만 보내요.
import { auth } from './firebase.js';
import { uniqExtras } from './bookplan.js';

export const AI_URL = 'https://script.google.com/macros/s/AKfycbyookv760IDYhsJHzWPyb1DzSEKiiUpR2gT_YzdLd0I4onmZ3E___vRO3pYurqPEXB6Xw/exec';

// 사진을 1600px JPEG로 줄여서 base64로
export function fileToB64(file, max = 1600) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82).split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('사진을 열지 못했어요')); };
    img.src = url;
  });
}

async function call(body) {
  const idToken = await auth.currentUser.getIdToken();
  const r = await fetch(AI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 이렇게 해야 브라우저가 따로 확인 요청을 안 보내요
    body: JSON.stringify({ ...body, idToken })
  });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'AI가 답하지 못했어요');
  return j.result;
}

const DAYK = ['일', '월', '화', '수', '목', '금', '토'];
function tocPrompt(text) {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} (${DAYK[d.getDay()]}요일)`;
  return [
    `너는 초등학생 교재 진도 계획을 돕는 도우미야. 오늘은 ${today}야.`,
    '[사진] 교재의 차례(목차)야. 단원 이름, 단원의 시작 쪽, 단원 안의 회차(작은 제목)를 순서대로 빠짐없이 읽어.',
    '- 단원 이름은 번호를 살려 "1 곱셈"처럼. 회차 이름 끝의 (1),(2) 표시는 그대로 둬.',
    '- "응용력 기르기", "단원평가", "탐구 수학" 같은 단원 끝 활동은 회차에 넣지 말고 extras에 넣어.',
    '- 책의 마지막 쪽을 알 수 있으면 total, 모르면 0.',
    `[부모님 말] "${String(text || '').slice(0, 800)}"`,
    '- startDate, due: YYYY-MM-DD. "다음 주 월요일", "1월 말"은 오늘 기준으로 계산. "1월 말까지"면 그 달의 마지막 날. 말이 없으면 빈 문자열.',
    '- studyDays: 공부하는 요일 번호 목록 (0=일,1=월,2=화,3=수,4=목,5=금,6=토). "월요일과 주말은 빼고"면 [2,3,4,5]. "평일"은 [1,2,3,4,5]. 요일 말이 없으면 빈 목록.',
    '- anyDays: 시간을 정하지 않고 "아무 때나" 하는 요일 번호 목록. 없으면 빈 목록.',
    '- start: 공부 시작 시간 HH:MM (24시간). "저녁 7시 반"=19:30, "오후 3시"=15:00. 없으면 빈 문자열.',
    '- minutes: 한 번에 하는 시간(분). "한 시간씩"=60, "40분"=40. 없으면 0.',
    '- dayTimes: 요일마다 시간이 다를 때만 [{day, start, minutes}]. 아니면 빈 목록.',
    '- extras: 부모님이 단원마다 한다고 말한 활동도 추가.',
    '- name: 교재 이름을 알 수 있으면, 아니면 빈 문자열.'
  ].join('\n');
}
const TOC_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' }, total: { type: 'INTEGER' }, startDate: { type: 'STRING' }, due: { type: 'STRING' },
    extras: { type: 'ARRAY', items: { type: 'STRING' } },
    units: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: { type: 'STRING' }, start: { type: 'INTEGER' }, lessons: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['name', 'start'] } },
    studyDays: { type: 'ARRAY', items: { type: 'INTEGER' } },
    anyDays: { type: 'ARRAY', items: { type: 'INTEGER' } },
    start: { type: 'STRING' }, minutes: { type: 'INTEGER' },
    dayTimes: { type: 'ARRAY', items: { type: 'OBJECT', properties: { day: { type: 'INTEGER' }, start: { type: 'STRING' }, minutes: { type: 'INTEGER' } } } }
  },
  required: ['units']
};

export async function aiToc({ images, text }) {
  try {
    return await call({ kind: 'gen', prompt: tocPrompt(text), schema: TOC_SCHEMA, images });
  } catch (e) {
    if (/알 수 없는 요청/.test(e.message)) throw new Error('AI 서버를 새 버전으로 배포해야 해요 (배포 → 배포 관리 → 수정 → 새 버전)');
    throw e;
  }
}

// ---- 말에서 요일·시간을 직접 읽기 (AI가 놓쳐도 부모님 말이 우선) ----
const NUMK = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };
const num = (x) => (x == null ? null : /^\d+$/.test(x) ? Number(x) : NUMK[x] ?? null);
export function parseWeekText(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const out = { days: null, start: '', minutes: 0 };
  // 요일
  const pick = (seg) => {
    const set = new Set();
    if (/매일|날마다/.test(seg)) [0, 1, 2, 3, 4, 5, 6].forEach((d) => set.add(d));
    if (/평일|주중/.test(seg)) [1, 2, 3, 4, 5].forEach((d) => set.add(d));
    if (/주말/.test(seg)) [0, 6].forEach((d) => set.add(d));
    // "월요일", "월욜", 또는 "월수금"처럼 붙여 쓴 요일 (시작일을 말하는 "○요일부터"는 빼요)
    const seg2 = seg.replace(/(다음\s*주|이번\s*주)?\s*[월화수목금토일]요일\s*부터/g, ' ');
    let m; const re1 = /([월화수목금토일])(?:요일|욜)/g;
    while ((m = re1.exec(seg2))) set.add('일월화수목금토'.indexOf(m[1]));
    const re2 = /(?:^|[^가-힣])([월화수목금토일]{2,7})(?=[^가-힣]|은|는|에|만|$)/g;
    while ((m = re2.exec(seg2))) [...m[1]].forEach((c) => set.add('일월화수목금토'.indexOf(c)));
    return set;
  };
  const ex = t.match(/(.*?)(?:은|는|을|를)?\s*(?:빼고|제외하고|제외|말고|쉬고)/);
  if (ex) {
    const excl = pick(ex[1].split(/[,.]/).pop());
    if (excl.size) out.days = [0, 1, 2, 3, 4, 5, 6].filter((d) => !excl.has(d));
  } else {
    const inc = pick(t.split(/까지/).slice(-1)[0] + ' ' + t);
    if (inc.size) out.days = [...inc].sort();
  }
  // 시작 시간
  const tm = t.match(/(오전|아침|오후|저녁|밤)?\s*(\d{1,2}|열두|열한|열|아홉|여덟|일곱|여섯|다섯|네|세|두|한)\s*시\s*(반|(\d{1,2})\s*분)?(?!\s*간)/) || t.match(/(\d{1,2}):(\d{2})/);
  if (tm) {
    let h, mi;
    if (tm[0].includes(':')) { h = Number(tm[1]); mi = Number(tm[2]); }
    else { h = num(tm[2]); mi = tm[3] === '반' ? 30 : Number(tm[4] || 0); if (/오후|저녁|밤/.test(tm[1] || '') && h < 12) h += 12; else if (!tm[1] && h >= 1 && h <= 9) h += 12; }
    if (h != null && h < 24) out.start = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
  }
  // 길이
  const du = t.match(/(\d+|한|두|세)\s*시간\s*(반)?\s*(씩|동안|정도)?/);
  const dm = t.match(/(?<!시\s*)(?<!\d)(\d{2,3})\s*분(?!\s*(에|부터))/);
  if (du) out.minutes = num(du[1]) * 60 + (du[2] ? 30 : 0);
  else if (dm) out.minutes = Number(dm[1]);
  // 끝낼 날짜: "(2027년) 1월 말까지", "2월 15일까지"
  const dd = t.match(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(말|(\d{1,2})\s*일)?\s*(?:까지|안에|내로)/);
  if (dd) {
    const now = new Date();
    const mo = Number(dd[2]);
    let y = dd[1] ? Number(dd[1]) : now.getFullYear();
    if (!dd[1] && mo < now.getMonth() + 1) y += 1;
    const day = dd[4] ? Number(dd[4]) : new Date(y, mo, 0).getDate();
    if (mo >= 1 && mo <= 12 && day >= 1 && day <= 31) out.due = `${y}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return out;
}

const WD = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const isHM = (s) => /^\d{1,2}:\d{2}$/.test(s || '');
const pad = (s) => s.replace(/^(\d):/, '0$1:');

// AI 결과를 교재 입력 화면(bf)에 채워요. 바뀐 것을 글로 돌려줘요
export function applyToc(bf, r, unitText, text = '') {
  const notes = [];
  if (r.name && !String(bf.name || '').trim()) { bf.name = r.name; notes.push('교재 이름'); }
  if (r.total > 0 && !(Number(bf.total) > 0)) { bf.total = r.total; notes.push(`전체 ${r.total}쪽`); }
  const units = (r.units || []).filter((u) => u && u.name && u.start > 0)
    .map((u) => ({ name: String(u.name).trim(), start: u.start, lessons: (u.lessons || []).map((l) => String(l).trim()).filter(Boolean) }))
    .sort((a, b) => a.start - b.start);
  if (units.length) {
    bf.units = units; bf._unitText = unitText(units);
    notes.push(`단원 ${units.length}개 · 회차 ${units.reduce((n, u) => n + u.lessons.length, 0)}개`);
    if (!(Number(bf.total) > 0)) { bf.total = units[units.length - 1].start + 10; notes.push('전체 쪽수는 짐작했어요(확인 필요)'); }
  }
  const p = bf.plan;
  const extras = (r.extras || []).map((x) => String(x).trim()).filter(Boolean);
  p.extras = uniqExtras([...(p.extras || []), ...extras]);
  if (extras.length) notes.push('단원마다: ' + extras.join(', '));
  if (isDate(r.startDate)) { p.startDate = r.startDate; notes.push('시작 ' + r.startDate); }
  const locDue = parseWeekText(text).due;
  const due = locDue || (isDate(r.due) ? r.due : '');
  if (due) { bf.due = due; notes.push('끝 ' + due); }
  // 요일·시간: 부모님 말을 직접 읽은 것 → AI가 읽은 것 순서로
  const loc = parseWeekText(text);
  const norm = (x) => { const m = String(x || '').match(/(\d{1,2}):(\d{2})/); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : ''; };
  const addMin = (hm, mins) => { const [h, m] = hm.split(':').map(Number); const t = h * 60 + m + mins; return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
  const okDays = (a) => (Array.isArray(a) ? a.filter((d) => d >= 0 && d <= 6) : []);
  const days = loc.days || (okDays(r.studyDays).length ? okDays(r.studyDays) : null);
  const anyDays = okDays(r.anyDays);
  const start = loc.start || norm(r.start);
  const mins = loc.minutes || (r.minutes > 0 ? r.minutes : 0) || 40;
  const dayTimes = {};
  (r.dayTimes || []).forEach((x) => { const st = norm(x.start); if (x.day >= 0 && x.day <= 6 && st) dayTimes[x.day] = { start: st, minutes: x.minutes > 0 ? x.minutes : mins }; });
  const set = days || anyDays.length || Object.keys(dayTimes).length || start;
  if (set) {
    for (let d = 0; d < 7; d++) {
      const studies = days ? days.includes(d) || anyDays.includes(d) || dayTimes[d] : (p.week[d] && p.week[d].mode !== 'off');
      if (!studies) { p.week[d] = { mode: 'off' }; continue; }
      if (dayTimes[d]) p.week[d] = { mode: 'time', start: dayTimes[d].start, end: addMin(dayTimes[d].start, dayTimes[d].minutes) };
      else if (anyDays.includes(d) || !start) p.week[d] = { mode: 'any' };
      else p.week[d] = { mode: 'time', start, end: addMin(start, mins) };
    }
    const on = [1, 2, 3, 4, 5, 6, 0].filter((d) => p.week[d].mode !== 'off');
    notes.push(on.length ? on.map((d) => DAYK[d]).join('·') + (start ? ` ${start}~${addMin(start, mins)}` : ' 아무 때나') : '공부하는 요일 없음');
  }
  if (units.length || set || due) p.on = true;
  return notes;
}

// ================= 숙제 채점 =================
const KEY_SCHEMA = {
  type: 'OBJECT',
  properties: { pages: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
    page: { type: 'INTEGER' },
    answers: { type: 'ARRAY', items: { type: 'OBJECT', properties: { no: { type: 'STRING' }, answer: { type: 'STRING' } }, required: ['no', 'answer'] } }
  }, required: ['page', 'answers'] } } },
  required: ['pages']
};
// 정답지(해설지) 사진 → 쪽별·문제별 정답 (교재마다 처음 한 번만)
export async function aiReadKey(images) {
  const prompt = [
    '사진은 초등학생 문제집 뒤쪽의 정답과 해설(정답지)이야.',
    '정답지에 적힌 "몇 쪽"(문제가 있는 본문 쪽 번호)별로, 문제 번호와 정답만 읽어.',
    '- page: 본문 쪽 번호(정수). 정답지 자체의 쪽 번호가 아니라, 정답지에 "12쪽", "12~13쪽"처럼 적힌 본문 쪽이야. 두 쪽이 묶여 있으면 문제가 있는 쪽을 각각 나눠 적어. 모르면 앞쪽 번호.',
    '- no: 문제 번호 그대로 ("1", "2", "3-(1)", "서술형 1" 등).',
    '- answer: 정답만 짧게 ("42", "3/4", "②", "직각삼각형"). 풀이 설명은 빼. 답이 여러 개면 쉼표로.',
    '- 보이는 것만 적고 지어내지 마.'
  ].join('\n');
  const out = [];
  for (let i = 0; i < images.length; i += 2) {
    const r = await call({ kind: 'gen', prompt, schema: KEY_SCHEMA, images: images.slice(i, i + 2) });
    (r.pages || []).forEach((p) => out.push(p));
  }
  return out;
}

const HW_SCHEMA = {
  type: 'OBJECT',
  properties: { pages: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
    page: { type: 'INTEGER' },
    problems: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
      no: { type: 'STRING' }, question: { type: 'STRING' }, child: { type: 'STRING' },
      answer: { type: 'STRING' }, explain: { type: 'STRING' }, readable: { type: 'BOOLEAN' }
    }, required: ['no', 'child', 'answer'] } }
  }, required: ['page', 'problems'] } } },
  required: ['pages']
};
// 숙제 사진 → 쪽·문제·아이 답 + AI가 직접 푼 답
export async function aiReadHomework(images, bookName) {
  const prompt = [
    `사진은 초등학생이 푼 숙제${bookName ? ` (교재: ${bookName})` : ''}야. 책장을 넘기며 찍어서 같은 쪽이 여러 번 나올 수 있어. 같은 쪽·같은 문제는 한 번만 적어.`,
    '- page: 쪽 번호(사진 모서리의 숫자). 안 보이면 0.',
    '- no: 문제 번호 그대로.',
    '- question: 문제를 10자 안팎으로 아주 짧게.',
    '- child: 아이가 손으로 쓴 답. 안 풀었으면 빈 문자열. 지우고 다시 쓴 경우 마지막 답.',
    '- readable: 아이 글씨를 확실히 읽었으면 true, 흐리거나 애매하면 false.',
    '- answer: 네가 직접 푼 정답(짧게). explain: 아이가 틀렸을 때만 한두 문장 풀이, 맞았으면 빈 문자열.',
    '- 문제가 아닌 부분(개념 설명, 예시)은 빼.'
  ].join('\n');
  const out = [];
  for (let i = 0; i < images.length; i += 3) {
    const r = await call({ kind: 'gen', prompt, schema: HW_SCHEMA, images: images.slice(i, i + 3) });
    (r.pages || []).forEach((p) => out.push(p));
  }
  // 같은 쪽 합치기
  const m = new Map();
  out.forEach((p) => { const k = p.page || 0; if (!m.has(k)) m.set(k, new Map()); (p.problems || []).forEach((q) => { const no = String(q.no || '').trim(); if (no && (!m.get(k).has(no) || (!m.get(k).get(no).child && q.child))) m.get(k).set(no, q); }); });
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([page, qs]) => ({ page, problems: [...qs.values()] }));
}

// ================= 숙제 사진: 빠뜨린 쪽·문제 찾기 (채점은 하지 않아요) =================
const MISS_SCHEMA = { type: 'OBJECT', properties: {
  shots: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
    img: { type: 'INTEGER' }, homework: { type: 'BOOLEAN' }, pages: { type: 'ARRAY', items: { type: 'INTEGER' } },
    ids: { type: 'ARRAY', items: { type: 'STRING' } }, blanks: { type: 'ARRAY', items: { type: 'STRING' } } } } },
  notCovered: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['shots'] };
// images: base64(앞 'data:' 빼고). hint: 오늘 할 범위 글 (예: "독해력 비문학/어휘 16~17회차", "구몬 국어, 수학 하루분", "40~45쪽")
export async function aiCheckMissing(images, hint) {
  const prompt = [
    '사진은 초등학생이 다 푼 숙제를 찍은 거야. 채점은 하지 마.',
    `오늘 할 범위: "${String(hint || '').slice(0, 120)}"`,
    '사진마다 (img는 0부터):',
    '- homework: 숙제한 책·학습지 쪽이 주로 찍힌 사진이면 true. 책상·전단지·다른 물건만 찍혔거나 다른 책이면 false.',
    '- pages: 사진에 보이는 인쇄된 쪽 번호(모서리·아래 숫자). 펼친 두 쪽이면 둘 다. 안 보이면 빈 목록. 문제 번호와 헷갈리지 마. 사진 가장자리에 조금만 걸친 다른 쪽 번호는 넣지 마.',
    '- ids: 쪽 번호 말고 보이는 식별 표시. 예: "16회", "17회", "F54a", "C 41", "국어", "수학". 없으면 빈 목록.',
    '- blanks: 답을 전혀 안 쓴 문제 번호. 확실히 비어 있을 때만. 개념 설명·예시·지문은 빼. 없으면 빈 목록.',
    'notCovered: 오늘 할 범위 중 어떤 사진에도 안 보이는 부분 (예: "17회", "국어", "44쪽"). 확실할 때만. 범위에 없는 건 넣지 마. 없으면 빈 목록.'
  ].join('\n');
  const r = await call({ kind: 'gen', purpose: 'check', prompt, schema: MISS_SCHEMA, images: images.slice(0, 16) });
  const all = r.shots || [];
  const shots = all.filter((s) => s.homework !== false);
  const out = [];
  // 숙제가 아닌 사진 (빼도 돼요)
  const junk = all.filter((s) => s.homework === false).map((s) => (s.img ?? 0) + 1);
  // 번호가 하나도 안 보이는 숙제 사진 → 다시 찍기
  const noId = shots.filter((s) => !(s.pages || []).length && !(s.ids || []).length).map((s) => (s.img ?? 0) + 1);
  const seen = [...new Set(shots.flatMap((s) => s.pages || []).filter((n) => n > 0 && n < 2000))].sort((a, b) => a - b);
  // 쪽 번호가 건너뛴 곳 (두 장이 같이 넘어간 경우)
  const gaps = [];
  for (let i = 1; i < seen.length; i++) if (seen[i] - seen[i - 1] > 1 && seen[i] - seen[i - 1] <= 9) gaps.push([seen[i - 1] + 1, seen[i] - 1]);
  // 오늘 범위 안인데 안 찍힌 쪽 (범위가 쪽 번호일 때)
  const m = String(hint || '').match(/(\d+)\s*~\s*(\d+)\s*쪽/);
  if (m && seen.length) {
    const a = Number(m[1]), b = Number(m[2]);
    if (b >= a && b - a < 40) { const miss = []; for (let p = a; p <= b; p++) if (!seen.includes(p)) miss.push(p); if (miss.length && miss.length < b - a + 1) {
      let s0 = miss[0], prev = miss[0];
      miss.slice(1).concat([null]).forEach((p) => { if (p === prev + 1) { prev = p; return; } if (!gaps.some(([x, y]) => x <= s0 && prev <= y)) gaps.push([s0, prev]); s0 = p; prev = p; });
    } }
  }
  gaps.sort((x, y) => x[0] - y[0]).forEach(([x, y]) => out.push(x === y ? `${x}쪽 사진이 없어요` : `${x}~${y}쪽 사진이 없어요 (두 장이 같이 넘어갔을 수 있어요)`));
  // 오늘 범위 중 안 보이는 부분 (회차·학습지 번호·과목)
  const nc = [...new Set((r.notCovered || []).map((x) => String(x).trim()).filter(Boolean))].filter((x) => !gaps.some(([a, b]) => new RegExp(`^(${a}|${b})\\s*쪽`).test(x))).slice(0, 4);
  nc.forEach((x) => out.push(`'${x}' 사진이 없는 것 같아요`));
  // 답이 빈 문제
  const bl = new Map();
  shots.forEach((s) => { const pg = (s.pages || [])[0] || 0; (s.blanks || []).forEach((no) => { const k = pg ? `${pg}쪽` : `${(s.img ?? 0) + 1}번째 사진`; if (!bl.has(k)) bl.set(k, new Set()); bl.get(k).add(String(no).trim()); }); });
  bl.forEach((nos, k) => out.push(`${k} ${[...nos].slice(0, 6).join(', ')}번 답이 비어 있어요`));
  if (noId.length) out.push(`${noId.join(', ')}번째 사진에서 쪽 번호나 회차가 안 보여요. 번호가 보이게 다시 찍어 주세요`);
  if (junk.length) out.push(`${junk.join(', ')}번째 사진은 숙제가 아닌 것 같아요 (✕로 빼도 돼요)`);
  return out;
}

// 답 비교 (정답지가 있으면 코드로 정확하게)
export function normAns(a) {
  return String(a || '').normalize('NFKC').replace(/\s+/g, '').replace(/[,，]/g, ',').replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/[×xX＊*]/g, '×').replace(/[÷]/g, '÷').replace(/[.。]$/, '')
    .replace(/(개|명|마리|권|장|번|살|원|자루|송이|대|척|켤레|쪽|cm|㎝|mm|㎜|km|㎞|m|kg|㎏|g|L|ℓ|mL|㎖|분|초|시간|일|도|°)$/i, '')
    .replace(/^①$/, '1').replace(/^②$/, '2').replace(/^③$/, '3').replace(/^④$/, '4').replace(/^⑤$/, '5')
    .toLowerCase();
}
const numOf = (s) => { const m = s.match(/^(-?\d+)\/(\d+)$/); if (m) return Number(m[1]) / Number(m[2]); const n = Number(s); return Number.isFinite(n) && s !== '' ? n : null; };
export function sameAns(a, b) {
  const x = normAns(a), y = normAns(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const nx = numOf(x), ny = numOf(y);
  if (nx != null && ny != null) return Math.abs(nx - ny) < 1e-9;
  const xs = x.split(',').sort().join(','), ys = y.split(',').sort().join(',');
  return xs === ys;
}

// 채점 결과 만들기
export function gradeHomework(hwPages, key) {
  const items = [];
  hwPages.forEach((p) => (p.problems || []).forEach((q) => {
    const keyAns = key && key.answers && key.answers[p.page] ? key.answers[p.page][String(q.no).trim()] : undefined;
    const correct = keyAns != null && keyAns !== '' ? keyAns : q.answer;
    const src = keyAns != null && keyAns !== '' ? 'key' : 'ai';
    let mark;
    if (!String(q.child || '').trim()) mark = 'blank';
    else if (q.readable === false) mark = sameAns(q.child, correct) ? 'ok' : 'unsure';
    else mark = sameAns(q.child, correct) ? 'ok' : 'wrong';
    items.push({ page: p.page, no: String(q.no), question: q.question || '', child: q.child || '', answer: correct || '', explain: mark === 'ok' ? '' : (q.explain || ''), src, mark });
  }));
  return items;
}

// ================= 시간표 사진 → 스케줄 =================
const TT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
      title: { type: 'STRING' }, day: { type: 'INTEGER' }, start: { type: 'STRING' }, end: { type: 'STRING' }, kind: { type: 'STRING' }
    }, required: ['title', 'day', 'start'] } },
    notes: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: { type: 'STRING' }, note: { type: 'STRING' } } } }
  },
  required: ['items']
};
export async function aiReadTimetable(images, text) {
  const prompt = [
    '사진은 초등학생의 주간 계획표(시간표)야. 표의 모든 칸을 하나도 빠짐없이 읽어.',
    '- 한 칸(블록)마다 items에 하나씩: title(칸에 적힌 이름, 괄호 속 시간은 빼고), day(0=일,1=월,2=화,3=수,4=목,5=금,6=토), start·end(HH:MM 24시간).',
    '- 칸이 여러 줄(행)에 걸쳐 있으면 그 칸의 위쪽 줄 시작 시간 ~ 아래쪽 줄 끝 시간이 시작·끝이야. 칸 안에 "(15:30~17:00)"처럼 시간이 적혀 있으면 그 시간을 써.',
    '- 같은 이름이라도 요일마다 따로 적어. 빈 칸은 적지 마.',
    '- kind: 학교면 "school", 학원·과외·선생님 수업이면 "academy", 야구·운동·휴식·놀이·게임이면 "leisure", 그 밖의 공부·숙제는 "study".',
    '- 표 아래 설명(예: "구몬 : 그 날의 국어, 수학")이 있으면 notes에 title과 note로 적어.',
    `[부모님 말] "${String(text || '').slice(0, 500)}" — 부모님이 빼라고 한 것은 items에서 빼.`
  ].join('\n');
  const r = await call({ kind: 'gen', prompt, schema: TT_SCHEMA, images: images.slice(0, 2) });
  return r;
}
