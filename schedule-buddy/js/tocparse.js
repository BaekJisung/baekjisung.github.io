// 사진에서 읽은(OCR) 차례 글 → 단원·시작 쪽·회차 수
// 글자가 조금 틀려도 회차 번호(1,2,3… 다시 1)와 쪽수로 단원을 나눠요. 제목은 틀리기 쉬워 "1단원"처럼 번호로만 둬요
const LEAD = { 'ㅣ': 1, ']': 1, '|': 1, 'l': 1, 'I': 1, ')': 1, '>': 1, '!': 1, '그': 2, 'ㄱ': 2, 'ㅋ': 3, '수': 4, '규': 4, '교': 4 };
const LEAD_RE = /^([ㅣ\]|lI)>!그ㄱㅋ수규교])\s+(.+)$/;
const lessonEnd = /(까요|까으|까오|볼까|블까|불까|봅시다|해요|아요|어요|가요)\s*(\(\s*\d\s*\))?\s*[.。]?\s*$/;
export function parseOcrToc(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/[.·…‥_─—]{2,}/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const units = []; let cur = null; let buf = [];
  const newUnit = () => { cur = { hdr: buf, lessons: [] }; units.push(cur); buf = []; };
  for (const l of lines) {
    let lead = null, body = l, m;
    if ((m = l.match(/^(\d{1,2})[.)]?\s+(.+)$/))) { lead = Number(m[1]); if (lead > 9) lead %= 10; body = m[2]; }
    else if ((m = l.match(LEAD_RE))) { lead = LEAD[m[1]]; body = m[2]; }
    // "5 ㅣ 막대그래프를…": 앞 숫자는 단원 번호, 뒤가 회차 번호
    if (lead != null && (m = body.match(/^([ㅣ\]|lI)>!1그ㄱㅋ수규교2-9])\s+(.+)$/))) { buf.push(String(lead)); lead = LEAD[m[1]] || Number(m[1]) || null; body = m[2]; }
    const isLesson = lessonEnd.test(l) || (lead != null && lead >= 1 && /[가-힣].*[가-힣].*[가-힣]/.test(body) && body.replace(/\s/g, '').length >= 7 && !/\d{2,3}\s*$/.test(body));
    if (!isLesson) { buf.push(l); continue; }
    const hasNum = buf.some((x) => /(^|\s)\d{1,3}$/.test(x));
    const leads = cur ? cur.lessons.filter((x) => x != null) : [];
    const lastLead = leads.length ? leads[leads.length - 1] : 0;
    const maxLead = leads.length ? Math.max(...leads) : 0;
    const restart = lead != null && lead <= 2 && lastLead >= 2 && lead < lastLead; // 번호가 다시 처음으로
    if (!cur || (buf.length && hasNum && cur.lessons.length && (lead == null || lead <= 2)) || restart || (lead === 1 && maxLead >= 2)) newUnit();
    else buf = [];
    cur.lessons.push(lead);
  }
  const out = []; let last = 0;
  units.forEach((u) => {
    const alone = [], trail = [];
    u.hdr.forEach((x) => {
      if (/^\d{1,3}$/.test(x)) alone.push(Number(x));
      else { const t = x.match(/^(.*?)\s+(\d{2,3})$/); if (t && /[가-힣].*[가-힣]/.test(t[1])) trail.push(Number(t[2])); }
    });
    const no = out.length + 1;
    const ok = (n) => n > last && n >= 3 && n !== no;
    const start = alone.find(ok) || trail.find(ok) || 0;
    const leads = u.lessons.filter((x) => x != null);
    const maxLead = leads.length ? Math.max(...leads) : 0;
    const n = maxLead >= 2 ? maxLead : u.lessons.length;
    out.push({ start, n, first: leads[0] || null });
    if (start) last = start;
  });
  // 쪽수 없이 2번 이후 회차부터 시작한 덩어리는 앞 단원에 붙여요 (중간에 잡글이 끼어 나뉜 것)
  const merged = [];
  out.forEach((u) => { if (merged.length && !u.start && u.first && u.first > 2) { const p = merged[merged.length - 1]; p.n = Math.max(p.n, u.n); } else merged.push(u); });
  return merged.filter((u) => u.n > 0).map((u, i) => ({ name: `${i + 1}단원`, start: u.start, lessons: Array.from({ length: u.n }, (_, k) => String(k + 1)) }));
}
// 두 가지 읽기 결과를 합쳐요: 단원 수가 같으면 단원마다 쪽수·회차를 서로 채워요
export function mergeToc(a, b) {
  const score = (x) => x.filter((u) => u.start).length * 2 + x.length;
  if (a.length !== b.length) return score(a) >= score(b) ? a : b;
  let last = 0;
  return a.map((u, i) => {
    const v = b[i]; const nxt = (a[i + 1] && a[i + 1].start) || (b[i + 1] && b[i + 1].start) || 9999;
    const ok = (s) => s && s > last && s < nxt;
    const start = ok(u.start) ? u.start : ok(v.start) ? v.start : 0;
    if (start) last = start;
    return { name: u.name, start, lessons: u.lessons.length >= v.lessons.length ? u.lessons : v.lessons };
  });
}
