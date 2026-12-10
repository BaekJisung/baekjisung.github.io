// AI(Gemini) 연결: 차례 사진 + 부모님 말 → 교재 단원·차시·기간·요일
// 키는 앱에 없고, 구글 앱스 스크립트(서버)에만 있어요. 앱은 로그인 표시(idToken)만 보내요.
import { auth } from './firebase.js';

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

export async function aiToc({ images, text }) {
  const idToken = await auth.currentUser.getIdToken();
  const r = await fetch(AI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 이렇게 해야 브라우저가 따로 확인 요청을 안 보내요
    body: JSON.stringify({ kind: 'toc', idToken, images, text })
  });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'AI가 답하지 못했어요');
  return j.result;
}

const WD = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const isHM = (s) => /^\d{1,2}:\d{2}$/.test(s || '');
const pad = (s) => s.replace(/^(\d):/, '0$1:');

// AI 결과를 교재 입력 화면(bf)에 채워요. 바뀐 것을 글로 돌려줘요
export function applyToc(bf, r, unitText) {
  const notes = [];
  if (r.name && !String(bf.name || '').trim()) { bf.name = r.name; notes.push('교재 이름'); }
  if (r.total > 0 && !(Number(bf.total) > 0)) { bf.total = r.total; notes.push(`전체 ${r.total}쪽`); }
  const units = (r.units || []).filter((u) => u && u.name && u.start > 0)
    .map((u) => ({ name: String(u.name).trim(), start: u.start, lessons: (u.lessons || []).map((l) => String(l).trim()).filter(Boolean) }))
    .sort((a, b) => a.start - b.start);
  if (units.length) {
    bf.units = units; bf._unitText = unitText(units);
    notes.push(`단원 ${units.length}개 · 차시 ${units.reduce((n, u) => n + u.lessons.length, 0)}개`);
    if (!(Number(bf.total) > 0)) { bf.total = units[units.length - 1].start + 10; notes.push('전체 쪽수는 짐작했어요(확인 필요)'); }
  }
  const p = bf.plan;
  const extras = (r.extras || []).map((x) => String(x).trim()).filter(Boolean);
  extras.forEach((x) => { if (!p.extras.includes(x)) p.extras.push(x); });
  if (extras.length) notes.push('단원마다: ' + extras.join(', '));
  if (isDate(r.startDate)) { p.startDate = r.startDate; notes.push('시작 ' + r.startDate); }
  if (isDate(r.due)) { bf.due = r.due; notes.push('끝 ' + r.due); }
  const w = r.week || {};
  const set = Object.entries(WD).filter(([k]) => w[k] && ['off', 'any', 'time'].includes(w[k].mode));
  if (set.length) {
    set.forEach(([k, d]) => {
      const x = w[k];
      p.week[d] = x.mode === 'time' && isHM(x.start) ? { mode: 'time', start: pad(x.start), end: isHM(x.end) ? pad(x.end) : '' } : { mode: x.mode === 'time' ? 'any' : x.mode };
    });
    notes.push('요일별 시간');
  }
  if (units.length || set.length || isDate(r.due)) p.on = true;
  return notes;
}
