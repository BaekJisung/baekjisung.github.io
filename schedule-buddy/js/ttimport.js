// 시간표 사진으로 스케줄 한 번에 넣기 (부모)
import { state, rerender, saveSchedule, deleteSchedule } from './store.js';
import { aiReadTimetable, fileToB64 } from './ai.js';
import { esc, toast, DAYS } from './util.js';
import { listen, voiceSupported } from './voice.js';
import { icon } from './util.js';
import { allCats } from './schedwizard.js';
const KIND2CAT = { study: 'study', academy: 'academy', leisure: 'play', school: 'school' };

const isHM = (s) => /^\d{1,2}:\d{2}$/.test(s || '');
const pad = (s) => s.replace(/^(\d):/, '0$1:');
const toM = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
let rec = null;

// AI가 칸마다 준 것을 "같은 이름·같은 시간"끼리 묶어 요일을 합쳐요
export function mergeBlocks(r) {
  const notes = {};
  (r.notes || []).forEach((n) => { if (n && n.title) notes[n.title.trim()] = (n.note || '').trim(); });
  const map = new Map();
  (r.items || []).forEach((x) => {
    if (!x || !x.title || !(x.day >= 0 && x.day <= 6) || !isHM(x.start)) return;
    const title = String(x.title).replace(/\s*\(\d{1,2}:\d{2}\s*[~-]\s*\d{1,2}:\d{2}\)\s*/g, '').trim();
    const start = pad(x.start), end = isHM(x.end) ? pad(x.end) : '';
    const kind = ['study', 'academy', 'leisure', 'school'].includes(x.kind) ? x.kind : 'study';
    const k = `${title}|${start}|${end}`;
    if (!map.has(k)) map.set(k, { title, start, end, kind, cat: KIND2CAT[kind], days: [], note: notes[title] || '', on: true });
    const m = map.get(k); if (!m.days.includes(x.day)) m.days.push(x.day);
  });
  const list = [...map.values()].map((m) => ({ ...m, days: m.days.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) }));
  // 같은 활동(이름)끼리 붙여서 보여줘요: 활동은 가장 이른 시간 순, 활동 안에서는 요일·시간 순
  const first = {}; list.forEach((m) => { first[m.title] = Math.min(first[m.title] ?? 9999, toM(m.start)); });
  const dk = (m) => ((m.days[0] + 6) % 7);
  return list.sort((a, b) => first[a.title] - first[b.title] || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0) || dk(a) - dk(b) || toM(a.start) - toM(b.start));
}

export function ttImportView() {
  const t = state.ui.ttImport;
  if (!t) return '';
  return `<div class="ovl" role="dialog" aria-label="시간표 사진으로 넣기">
    <div class="ovl-top"><h2>📷 시간표 사진으로 넣기</h2><button class="btn ghost small" data-act="tiClose">닫기</button></div>
    <div class="ovl-body ti-body">
      ${!t.items ? `
        <p class="lbl">학원이나 학교에서 받은 시간표, 직접 만든 주간 계획표를 찍어 올리면 요일·시간별 일정을 한 번에 넣어요. 넣기 전에 하나씩 확인할 수 있어요.</p>
        ${t.imgs.length ? `<div class="ai-thumbs">${t.imgs.map((b, i) => `<div class="ai-th"><img src="data:image/jpeg;base64,${b}" alt="시간표 ${i + 1}"><button data-act="tiDel" data-arg="${i}" aria-label="사진 지우기">✕</button></div>`).join('')}</div>` : ''}
        ${t.imgs.length < 2 ? `<label class="btn soft full">📷 시간표 사진 ${t.imgs.length ? '한 장 더' : '찍기 / 고르기'}<input id="ti-file" type="file" accept="image/*" multiple hidden></label>` : ''}
        <div class="row"><textarea id="ti-text" class="inp area grow" rows="2" placeholder="(선택) 예: 학교는 빼 줘, 영단어는 숙제야">${esc(t.text || '')}</textarea>
          ${voiceSupported() ? `<button class="mic-btn" data-act="tiMic" aria-label="말로 입력">${icon.mic()}</button>` : ''}</div>
        <button class="btn primary full" data-act="tiRun" ${t.busy || !t.imgs.length ? 'disabled' : ''}>${t.busy ? '<span class="spin"></span> AI가 시간표를 읽는 중… (20~40초)' : 'AI로 시간표 읽기'}</button>
        ${t.err ? `<p class="err">${esc(t.err)}</p>` : ''}`
      : `
        <div class="ok-box">일정 <b>${t.items.length}개</b>를 찾았어요. 맞는지 확인하고, 넣지 않을 것은 체크를 풀어 주세요.</div>
        ${groupsOf(t.items).map((g) => g.length > 1 ? `<div class="ti-group"><p class="ti-ghead">🔗 <b>${esc(t.items[g[0]].title)}</b> · 요일·시간이 다른 ${g.length}개</p>${g.map((n) => itemRow(t.items[n], n, true)).join('')}</div>` : itemRow(t.items[g[0]], g[0], false)).join('')}
        <p class="lbl">학원은 도착 알림을 묻고, 학교는 알림 없이 넣어요. 놀이는 끝나기 10분 전에 알려줘요. 넣은 뒤에 하나씩 고칠 수 있어요.</p>
        ${state.schedules.length ? `<button class="ti-replace ${t.replace ? 'on' : ''}" data-act="tiReplace">${t.replace ? '☑' : '☐'} 지금 있는 일정 ${state.schedules.length}개는 지우고 새로 넣기</button>` : ''}
        <button class="btn primary full big-btn" data-act="tiSave" ${t.saving ? 'disabled' : ''}>${t.saving ? '넣는 중…' : `체크한 ${t.items.filter((x) => x.on).length}개 스케줄에 넣기`}</button>
        <button class="btn ghost full" data-act="tiBack">사진 다시 고르기</button>`}
    </div></div>`;
}
// 붙어 있는 같은 이름끼리 묶기
function groupsOf(items) {
  const out = [];
  items.forEach((x, n) => { const last = out[out.length - 1]; if (last && items[last[0]].title.trim() === x.title.trim()) last.push(n); else out.push([n]); });
  return out;
}
function itemRow(x, n, inGroup) {
  const cats = allCats();
  return `<div class="ti-item ${x.on ? '' : 'off'} ${inGroup ? 'in-g' : ''}">
          <button class="ti-chk" data-act="tiOn" data-arg="${n}" aria-pressed="${x.on}" aria-label="${esc(x.title)} 넣기">${x.on ? '☑' : '☐'}</button>
          <div class="grow ti-main">
            <input class="inp ti-title" id="ti-t-${n}" value="${esc(x.title)}" aria-label="이름">
            <div class="row ti-time"><input class="inp t" id="ti-s-${n}" type="time" value="${esc(x.start)}" aria-label="시작"><span>~</span><input class="inp t" id="ti-e-${n}" type="time" value="${esc(x.end)}" aria-label="끝"></div>
            <div class="ti-days">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="${x.days.includes(d) ? 'on' : ''} ${d === 0 ? 'sun' : ''}" data-act="tiDay" data-arg="${n}|${d}">${DAYS[d]}</button>`).join('')}</div>
            <div class="ti-cats">${cats.map(([k, e, l]) => `<button class="${(x.cat || KIND2CAT[x.kind]) === k ? 'on' : ''}" data-act="tiCat" data-arg="${n}|${esc(k)}">${esc(e)} ${esc(l)}</button>`).join('')}</div>
            ${x.note ? `<p class="lbl">메모: ${esc(x.note)}</p>` : ''}
          </div></div>`;
}

function readItems() {
  const t = state.ui.ttImport; if (!t || !t.items) return;
  t.items.forEach((x, n) => {
    const g = (id) => document.getElementById(id);
    if (g('ti-t-' + n)) { x.title = g('ti-t-' + n).value; x.start = g('ti-s-' + n).value; x.end = g('ti-e-' + n).value; }
  });
  const tx = document.getElementById('ti-text'); if (tx) t.text = tx.value;
}

document.addEventListener('change', async (e) => {
  if (!e.target || e.target.id !== 'ti-file') return;
  const t = state.ui.ttImport; if (!t) return;
  readItems();
  for (const f of [...e.target.files].slice(0, 2 - t.imgs.length)) { try { t.imgs.push(await fileToB64(f, 2000)); } catch (err) { toast(err.message); } }
  rerender();
});

export function ttImportHandlers() {
  const ui = state.ui;
  return {
    tiOpen: () => { ui.ttImport = { imgs: [], text: '' }; rerender(); },
    tiClose: () => { if (rec) rec.stop(); ui.ttImport = null; rerender(); },
    tiDel: (el) => { readItems(); ui.ttImport.imgs.splice(Number(el.dataset.arg), 1); rerender(); },
    tiMic: (el) => {
      if (rec) { rec.stop(); return; }
      const inp = document.getElementById('ti-text'); const base = inp.value ? inp.value + ' ' : '';
      el.classList.add('listening');
      rec = listen({ onText: (x) => { inp.value = base + x; }, onEnd: () => { rec = null; el.classList.remove('listening'); readItems(); }, onError: () => { rec = null; el.classList.remove('listening'); } });
    },
    tiRun: async () => {
      readItems(); const t = ui.ttImport; t.busy = true; t.err = ''; rerender();
      try {
        const r = await aiReadTimetable(t.imgs, t.text);
        const items = mergeBlocks(r);
        if (!items.length) t.err = '시간표에서 일정을 찾지 못했어요. 표 전체가 반듯하게 보이게 다시 찍어 주세요.';
        else t.items = items;
      } catch (e) { console.error(e); t.err = 'AI가 읽지 못했어요: ' + (e.message || e); }
      t.busy = false; rerender();
    },
    tiBack: () => { ui.ttImport.items = null; rerender(); },
    tiOn: (el) => { readItems(); const x = ui.ttImport.items[Number(el.dataset.arg)]; x.on = !x.on; rerender(); },
    tiDay: (el) => { readItems(); const [n, d] = el.dataset.arg.split('|').map(Number); const x = ui.ttImport.items[n]; x.days = x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d]; rerender(); },
    tiCat: (el) => {
      readItems(); const [n, k] = el.dataset.arg.split('|'); const items = ui.ttImport.items; const me = items[Number(n)];
      const c = allCats().find((x) => x[0] === k); if (!c) return;
      // 같은 활동(같은 이름)은 종류를 한꺼번에 바꿔요
      items.forEach((x) => { if (x === me || x.title.trim() === me.title.trim()) { x.cat = k; x.kind = c[3].kind; } });
      const sc = document.querySelector('.ovl-body'); const y = sc ? sc.scrollTop : 0; rerender(); requestAnimationFrame(() => { const s2 = document.querySelector('.ovl-body'); if (s2) s2.scrollTop = y; });
    },
    tiReplace: () => { readItems(); ui.ttImport.replace = !ui.ttImport.replace; rerender(); },
    tiSave: async () => {
      readItems(); const t = ui.ttImport;
      const list = t.items.filter((x) => x.on);
      const bad = list.find((x) => !x.title.trim() || !x.start || !x.days.length);
      if (bad) { toast(`${bad.title || '이름 없는 일정'}: 이름·시작 시간·요일을 확인해 주세요`); return; }
      t.saving = true; rerender();
      try {
        if (t.replace) for (const s of [...state.schedules]) await deleteSchedule(s.id);
        for (const x of list) {
          const c = allCats().find((y) => y[0] === (x.cat || KIND2CAT[x.kind])) || allCats()[0]; const pr = c[3];
          await saveSchedule({
            title: x.title, days: x.days, start: x.start, end: x.end, note: x.note, kind: pr.kind, cat: c[0],
            type: pr.type, alarm: pr.kind !== 'school', askArrival: !!pr.askArrival,
            points: pr.points ?? (pr.type === 'leisure' ? 0 : 30), camCheck: !!pr.camCheck
          });
        }
        ui.ttImport = null; ui.schedView = 'week'; toast(`일정 ${list.length}개를 넣었어요`);
      } catch (e) { console.error(e); t.saving = false; toast('넣지 못했어요. 인터넷 연결을 확인해 주세요'); }
      rerender();
    }
  };
}

// 고른 종류가 옆으로 밀려 안 보이면 보이는 곳까지 당겨 놓아요
new MutationObserver(() => {
  document.querySelectorAll('.ti-cats:not([data-al])').forEach((row) => {
    row.dataset.al = '1'; const on = row.querySelector('.on'); if (on) row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - 8);
  });
}).observe(document.documentElement, { childList: true, subtree: true });
