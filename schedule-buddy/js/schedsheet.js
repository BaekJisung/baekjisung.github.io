// 일반 일정(학원 등)을 이날만 바꾸기. 전체를 바꿀 때는 스케줄 탭의 수정 화면으로 보내요
import { state, rerender, setSchedOverride, setAddOverride, moveSched, normOv } from './store.js';
import { warnOverlap } from './overlap.js';
import { esc, toast, DAYS, ymd, addDays, parseYmd, fmtMD } from './util.js';

export function schedSheet() {
  const f = state.ui.schedEdit;
  if (!f) return '';
  const s = state.schedules.find((x) => x.id === f.id);
  if (!s) return '';
  const d = f.date;
  const wd = parseYmd(d).getDay();
  const isAdd = f.ai != null && f.ai !== '';
  const o = normOv(s, d); const a = isAdd ? (o.add || [])[Number(f.ai)] : null;
  if (isAdd && !a) return '';
  const over = isAdd ? a : (Object.keys(o).filter((k) => k !== 'add').length ? o : null);
  const it = isAdd ? { start: a.start || '', end: a.end || '' } : { start: o.start ? o.start : (o.any ? '' : s.start), end: o.start ? (o.end || '') : (o.any ? '' : s.end) };
  const opt = f.opt || 'time';
  return `
    <div class="sheet-back" data-act="seClose"></div>
    <div class="sheet" role="dialog" aria-label="일정 바꾸기">
      <div class="row between"><h2 style="font-size:18px">${esc(s.title)}</h2><button class="icon-btn" data-act="seClose" aria-label="닫기">✕</button></div>
      <p class="lbl">${fmtMD(d)} ${DAYS[wd]}요일 · ${it.start ? esc(it.start) + (it.end ? '~' + esc(it.end) : '') : '아무 때나'}${isAdd ? ` · ${a.from ? fmtMD(a.from) + '에서 ' : '다른 날에서 '}옮겨 온 일정` : over ? ' · 이날만 바뀐 일정' : ''}</p>
      <div class="seg col">
        ${[['time', '이날만 시간 바꾸기'], ['skip', '이날 쉬기 (이날 일정 취소)'], ['move', '다른 날로 옮기기']].map(([k, l]) => `<button class="${opt === k ? 'on' : ''}" data-act="seOpt" data-arg="${k}">${l}</button>`).join('')}
      </div>
      ${opt === 'time' ? `
        <div class="row"><input id="se-s" class="inp" type="time" value="${esc(it.start)}" aria-label="시작"><span>~</span><input id="se-e" class="inp" type="time" value="${esc(it.end)}" aria-label="끝"></div>` : ''}
      ${opt === 'move' ? `
        <div class="grid2"><div class="field"><label for="se-to">옮길 날짜</label><input id="se-to" class="inp" type="date" min="${ymd()}" value="${esc(addDays(d, 1))}"></div>
        <div class="field"><label for="se-ts">시작 시간</label><input id="se-ts" class="inp" type="time" value="${esc(it.start)}"></div></div>` : ''}
      ${opt === 'skip' ? '<p class="lbl">이날 하루만 빠지고, 다른 날 일정은 그대로예요.</p>' : ''}
      <button class="btn primary full big-btn" data-act="seSave">이날만 바꾸기</button>
      ${over ? `<button class="btn ghost full" data-act="seReset">${isAdd ? (a.from && a.from >= ymd() ? `옮기기 취소 (${fmtMD(a.from)}로 되돌리기)` : '옮겨 온 일정 지우기') : '이날을 원래 일정대로'}</button>` : ''}
      <button class="btn soft full" data-act="seAll">📅 전체 일정 바꾸기 (스케줄 탭에서)</button>
      <p class="lbl center">요일이나 시간을 매주 바꾸려면 위 버튼을 눌러 주세요.</p>
    </div>`;
}

export function schedSheetHandlers() {
  const ui = state.ui;
  const done = (msg) => { const id = ui.schedEdit.id; ui.schedEdit = null; toast(msg); rerender(); warnOverlap('sc_' + id); };
  const fail = (e, el) => { console.error(e); if (el) el.disabled = false; toast('저장하지 못했어요'); };
  return {
    schedItem: (el) => { const [id, date, ai] = el.dataset.arg.split('|'); ui.schedEdit = { id, date, ai: ai === undefined || ai === '' ? null : Number(ai), opt: 'time' }; rerender(); },
    seClose: () => { ui.schedEdit = null; rerender(); },
    seOpt: (el) => { ui.schedEdit.opt = el.dataset.arg; rerender(); },
    seReset: async () => { const f = ui.schedEdit; try { if (f.ai != null) await setAddOverride(f.id, f.date, f.ai, null, true); else await setSchedOverride(f.id, f.date, null); done('원래 일정대로 돌렸어요'); } catch (e) { fail(e); } },
    seAll: () => {
      const s = state.schedules.find((x) => x.id === ui.schedEdit.id);
      ui.schedEdit = null; ui.bookEdit = null; ui.tab = 'sched'; ui.schedView = 'day';
      if (s) { ui.day = s.days[0] ?? ui.day; ui.form = { type: 'study', points: 0, ...s, days: [...s.days] }; }
      rerender(); window.scrollTo(0, 0);
    },
    seSave: async (el) => {
      const f = ui.schedEdit; const g = (id) => document.getElementById(id);
      el.disabled = true;
      try {
        if (f.opt === 'time') {
          const st = g('se-s').value, en = g('se-e').value;
          if (!st) { el.disabled = false; toast('시작 시간을 넣어 주세요'); return; }
          if (f.ai != null) await setAddOverride(f.id, f.date, f.ai, { start: st, end: en || '' });
          else await setSchedOverride(f.id, f.date, { start: st, end: en || '' });
          done('이날만 시간을 바꿨어요');
        } else if (f.opt === 'skip') {
          if (f.ai != null) await setAddOverride(f.id, f.date, f.ai, null);
          else await setSchedOverride(f.id, f.date, { skip: true });
          done('이날은 쉬어요');
        } else {
          const to = g('se-to').value, ts = g('se-ts').value;
          if (!to || to === f.date) { el.disabled = false; toast('옮길 날짜를 골라 주세요'); return; }
          const s = state.schedules.find((x) => x.id === f.id);
          const a = f.ai != null ? (normOv(s, f.date).add || [])[f.ai] : null;
          const len = a && a.start && a.end ? (toM(a.end) - toM(a.start)) : s && s.start && s.end ? (toM(s.end) - toM(s.start)) : 0;
          await moveSched(f.id, f.date, to, ts ? { start: ts, end: len > 0 ? fromM(toM(ts) + len) : '' } : {}, f.ai);
          done(`${fmtMD(to)}로 옮겼어요`);
        }
      } catch (e) { fail(e, el); }
    }
  };
}
const toM = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const fromM = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
