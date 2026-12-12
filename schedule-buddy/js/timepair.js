// 시작·끝 시간 짝: 먼저 바꾼 쪽에 맞춰 다른 쪽을 같은 길이만큼 자동으로 옮겨요.
// 자동으로 옮겨진 쪽을 사용자가 다시 바꾸면, 먼저 바꾼 쪽은 그대로 두고 그 칸만 바뀌어요.
const PAIRS = [[/^f-start$/, 'f-start', 'f-end'], [/^qstart$/, 'qstart', 'qend'], [/^se-s$/, 'se-s', 'se-e'], [/^be-s$/, 'be-s', 'be-e'],
  [/^bw-s(-\d+)?$/, 'bw-s', 'bw-e'], [/^ti-s-\d+$/, 'ti-s', 'ti-e']];
function partnerId(id) {
  for (const [, s, e] of PAIRS) {
    if (id === s || id.startsWith(s + '-')) return e + id.slice(s.length);
    if (id === e || id.startsWith(e + '-')) return s + id.slice(e.length);
  }
  return null;
}
const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const fmt = (m) => { m = Math.max(0, Math.min(23 * 60 + 59, m)); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const isTime = (el) => el && el.tagName === 'INPUT' && el.type === 'time' && el.id;

document.addEventListener('focusin', (e) => { const el = e.target; if (isTime(el) && el.dataset.prev === undefined) el.dataset.prev = el.value; });
document.addEventListener('change', (e) => {
  const el = e.target; if (!isTime(el)) return;
  const pid = partnerId(el.id); const p = pid && document.getElementById(pid);
  const prev = el.dataset.prev !== undefined ? el.dataset.prev : el.defaultValue;
  if (p && p.dataset.manual !== '1' && prev && el.value && p.value) {
    p.value = fmt(toMin(p.value) + (toMin(el.value) - toMin(prev)));
    p.dataset.prev = p.value;
  }
  el.dataset.manual = '1';
  el.dataset.prev = el.value;
}, true);
