// 숙제 AI 채점: 부모님이 확인할 때 채점하고, 아이에게 무엇을 보낼지 고르기
import { state, rerender, loadCheckPages, deleteSharp, saveGrade, saveKeyPages, clearKey, notifyChild, notifyParent, saveCheck, requestRetake } from './store.js';
import { openCamera } from './camera.js';
import { aiReadHomework, aiReadKey, gradeHomework, fileToB64 } from './ai.js';
import { esc, toast, fmtMD } from './util.js';
import { dot } from './badges.js';

const MARK = { ok: ['✅', '맞음'], wrong: ['❌', '틀림'], unsure: ['❓', '확인 필요'], blank: ['⬜', '안 풀었음'] };
const busy = {};
const tally = (items) => items.reduce((m, x) => { m[x.mark] = (m[x.mark] || 0) + 1; return m; }, {});

// 부모 오늘 목록의 사진 아래
export function gradeRow(i) {
  const c = state.checks[i.key];
  const g = state.grades[i.key];
  if ((!c || !(c.frames || []).length) && !(g && g.items)) return '';
  if (busy[i.key]) return `<p class="grade-row"><span class="spin dark"></span> AI가 채점하는 중… (30초~1분)</p>`;
  if (c && c.retake) return `<p class="grade-row">📷 아이에게 다시 찍어 달라고 보냈어요. 새 사진이 오면 채점할 수 있어요.</p>`;
  if (!g || !g.items) return `<button class="btn soft small" data-act="gradeRun" data-arg="${esc(i.key)}">🤖 AI 채점하기</button>`;
  const t = tally(g.items);
  return `<button class="grade-sum" data-act="gradeOpen" data-arg="${esc(i.key)}">📝 채점 ${g.items.length}문제 · ❌ ${t.wrong || 0}${t.unsure ? ` · ❓ ${t.unsure}` : ''}${t.blank ? ` · ⬜ ${t.blank}` : ''}${g.share && g.share !== 'none' ? ' · 아이에게 보냄' : ''} <span>결과 보기 ›</span></button>`;
}

async function runGrade(key, bookId) {
  const c = state.checks[key];
  busy[key] = true; rerender();
  try {
    const imgs = (await loadCheckPages(key)).map((d) => d.split(',')[1]);
    if (!imgs.length) throw new Error('사진이 없어요');
    const bid = bookId ?? c.bookId ?? '';
    const book = state.books.find((b) => b.id === bid);
    const hw = await aiReadHomework(imgs, book ? book.name : '');
    const items = gradeHomework(hw, state.keys[bid]);
    if (!items.length) throw new Error('사진에서 문제를 찾지 못했어요');
    await saveGrade(key, { date: c.date, title: c.title, bookId: bid, hw, items, share: 'none', redone: false, lowRes: !c.pages });
    deleteSharp(key); // 채점이 끝났으니 선명한 사진은 지워요
    state.ui.gradeKey = key;
  } catch (e) { console.error(e); toast('채점하지 못했어요: ' + (e.message || e)); }
  busy[key] = false; rerender();
}

// 결과 화면 (부모)
export function gradeView() {
  const key = state.ui.gradeKey;
  const g = key && state.grades[key];
  if (!g) return '';
  const t = tally(g.items);
  const aiCnt = g.items.filter((x) => x.src === 'ai').length;
  const keyBooks = state.books.filter((b) => state.keys[b.id]);
  const pages = [...new Set(g.items.map((x) => x.page))];
  return `<div class="ovl" role="dialog" aria-label="숙제 채점 결과">
    <div class="ovl-top"><h2>📝 ${esc(g.title)}</h2><button class="btn ghost small" data-act="gradeClose">닫기</button></div>
    <div class="ovl-body grade-body">
      <p class="grade-tally">✅ ${t.ok || 0} · ❌ ${t.wrong || 0} · ❓ ${t.unsure || 0} · ⬜ ${t.blank || 0} <span class="lbl">/ ${g.items.length}문제</span></p>
      ${aiCnt ? `<div class="warn-box">⚠️ ${aiCnt === g.items.length ? '정답지가 없어서' : `${aiCnt}문제는 정답지에 없어서`} AI가 직접 풀어 채점했어요. <b>오류가 있을 수 있으니</b> 꼭 한 번 확인해 주세요.</div>` : '<div class="ok-box">정답지와 맞춰 채점했어요.</div>'}
      ${g.lowRes ? '<div class="warn-box">예전 방식으로 찍은 작은 사진이라 글씨를 잘못 읽었을 수 있어요.</div>' : ''}
      <div class="row wrap grade-book"><span class="lbl">정답지</span>
        <select id="g-book" class="inp" aria-label="정답지로 쓸 교재">
          <option value="">정답지 없이 (AI가 풀기)</option>
          ${keyBooks.map((b) => `<option value="${esc(b.id)}" ${g.bookId === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
        </select>
        <button class="btn ghost small" data-act="gradeRekey" data-arg="${esc(key)}">이 정답지로 다시 맞추기</button></div>
      <p class="lbl">표시를 누르면 ✅ → ❌ → ❓ 순서로 바꿀 수 있어요.</p>
      ${pages.map((pg) => `<h3 class="grade-page">${pg ? pg + '쪽' : '쪽 번호 모름'}</h3>
        ${g.items.map((x, n) => x.page !== pg ? '' : `<div class="grade-item ${x.mark}">
          <button class="grade-mark" data-act="gradeFlip" data-arg="${n}" aria-label="${x.no}번 ${MARK[x.mark][1]}, 눌러서 바꾸기">${MARK[x.mark][0]}</button>
          <div class="grow"><p><b>${esc(x.no)}번</b> ${x.question ? `<span class="lbl">${esc(x.question)}</span>` : ''}</p>
            <p class="grade-ans">아이 답 <b>${esc(x.child || '—')}</b>${x.mark !== 'ok' ? ` · 정답 <b>${esc(x.answer || '?')}</b> <span class="src ${x.src}">${x.src === 'key' ? '정답지' : 'AI 풀이'}</span>` : ''}</p>
            ${x.explain ? `<p class="lbl">${esc(x.explain)}</p>` : ''}</div></div>`).join('')}`).join('')}
      <div class="card grade-share">
        <h2>아이에게 보내기</h2>
        <p class="lbl">❌·⬜ 문제를 다시 풀어보라고 보내요. ❓는 확인해서 바꾼 다음 보내세요.</p>
        ${[['nums', '틀린 번호만 보내기', '정답은 안 보여요. 스스로 다시 풀어요'], ['full', '정답과 풀이까지 보내기', '정답을 보고 고쳐요'], ['none', '보내지 않기', '부모님만 봐요']].map(([k, l, d]) => `
          <button class="share-opt ${g.share === k ? 'on' : ''}" data-act="gradeShare" data-arg="${k}"><b>${l}</b><span>${d}</span></button>`).join('')}
      </div>
      ${state.checks[key] ? `<button class="btn ghost full" data-act="gradeRun" data-arg="${esc(key)}">사진부터 다시 채점하기${state.checks[key].pages ? '' : ' (작은 사진이라 정확도가 낮아요)'}</button>` : '<p class="lbl center">숙제 사진은 7일이 지나 지워졌고, 채점 결과만 남아 있어요.</p>'}
    </div></div>`;
}

// 아이 오늘 탭
export function childGradeCards() {
  const list = Object.values(state.grades).filter((g) => g.share && g.share !== 'none' && !g.redone && g.items && g.items.some((x) => x.mark === 'wrong' || x.mark === 'blank'));
  return list.map((g) => {
    const xs = g.items.filter((x) => x.mark === 'wrong' || x.mark === 'blank');
    const byPage = {};
    xs.forEach((x) => { (byPage[x.page] = byPage[x.page] || []).push(x); });
    return `<div class="card redo-card">
      <h2>📝 다시 풀어볼 문제${dot(true)}</h2>
      <p class="lbl">${esc(g.title)} · ${fmtMD(g.date)}</p>
      ${g.share === 'nums'
        ? Object.entries(byPage).map(([pg, a]) => `<p class="redo-nums"><b>${pg > 0 ? pg + '쪽' : ''}</b> ${a.map((x) => esc(x.no) + '번').join(', ')}</p>`).join('')
        : xs.map((x) => `<div class="redo-item"><p><b>${x.page > 0 ? x.page + '쪽 ' : ''}${esc(x.no)}번</b> · 내 답 ${esc(x.child || '—')} → 정답 <b>${esc(x.answer)}</b></p>${x.explain ? `<p class="lbl">${esc(x.explain)}</p>` : ''}</div>`).join('')}
      <button class="btn primary full" data-act="redoDone" data-arg="${esc(g.id)}">다시 풀었어요</button>
    </div>`;
  }).join('');
}
export const childGradeDot = () => Object.values(state.grades).some((g) => g.share && g.share !== 'none' && !g.redone && (g.items || []).some((x) => x.mark === 'wrong' || x.mark === 'blank'));

// 정답지 등록 (교재 카드 → 🔑 정답지)
export function keySheet() {
  const id = state.ui.keyBook;
  const b = id && state.books.find((x) => x.id === id);
  if (!b) return '';
  const k = state.keys[id];
  const pages = k ? Object.keys(k.answers || {}).map(Number).filter((n) => n > 0).sort((a, c) => a - c) : [];
  const cnt = k ? Object.values(k.answers || {}).reduce((n, m) => n + Object.keys(m).length, 0) : 0;
  return `<div class="sheet-back" data-act="keyClose"></div>
    <div class="sheet" role="dialog" aria-label="정답지 등록">
      <div class="row between"><h2 style="font-size:18px">🔑 ${esc(b.name)} 정답지</h2><button class="icon-btn" data-act="keyClose" aria-label="닫기">✕</button></div>
      <p class="lbl">교재 뒤 '정답과 풀이'를 찍어 올리면 AI가 쪽별 정답을 읽어 저장해요. 사진은 저장하지 않고 정답 글자만 남아요. 처음 한 번만 하면 돼요.</p>
      ${k ? `<div class="ok-box">정답 <b>${cnt}개</b> 저장됨${pages.length ? ` · ${pages[0]}~${pages[pages.length - 1]}쪽` : ''}</div>` : ''}
      ${state.ui.keyBusy ? `<p class="grade-row"><span class="spin dark"></span> 정답을 읽는 중… ${esc(state.ui.keyBusy)}</p>` : `
      <label class="btn primary full">📷 정답지 사진 ${k ? '더 ' : ''}올리기 (여러 장 가능)<input id="key-file" type="file" accept="image/*" multiple hidden></label>`}
      ${k ? '<button class="btn ghost full" data-act="keyClear">저장한 정답 모두 지우기</button>' : ''}
    </div>`;
}

document.addEventListener('change', async (e) => {
  if (!e.target || e.target.id !== 'key-file') return;
  const id = state.ui.keyBook; if (!id) return;
  const files = [...e.target.files].slice(0, 20);
  if (!files.length) return;
  try {
    const imgs = [];
    for (let n = 0; n < files.length; n++) { state.ui.keyBusy = `사진 준비 ${n + 1}/${files.length}`; rerender(); imgs.push(await fileToB64(files[n], 1800)); }
    state.ui.keyBusy = `(${files.length}장, 장당 10~20초)`; rerender();
    const pages = await aiReadKey(imgs);
    const n = pages.reduce((s, p) => s + (p.answers || []).length, 0);
    if (!n) throw new Error('정답을 찾지 못했어요. 글씨가 잘 보이게 다시 찍어 주세요');
    await saveKeyPages(id, pages, files.length);
    toast(`정답 ${n}개를 저장했어요`);
  } catch (err) { console.error(err); toast('정답지를 읽지 못했어요: ' + (err.message || err)); }
  state.ui.keyBusy = null; rerender();
});

export function gradeHandlers() {
  const ui = state.ui;
  return {
    gradeRun: (el) => {
      const key = el.dataset.arg; if (busy[key]) return;
      const c = state.checks[key];
      if (c && !c.pages) { ui.gradeAsk = key; rerender(); return; } // 작은 사진만 남았으면 먼저 물어봐요
      runGrade(key);
    },
    gaSmall: () => { const key = ui.gradeAsk; ui.gradeAsk = null; runGrade(key); },
    gaRetake: async () => {
      const key = ui.gradeAsk; ui.gradeAsk = null; ui.gradeKey = null; rerender();
      try { await requestRetake(key); await notifyChild('📷 숙제 사진을 다시 찍어 줘', `${state.checks[key].title} · 채점하려면 선명한 사진이 필요해요`); toast('아이에게 다시 찍어 달라고 보냈어요'); }
      catch (e) { console.error(e); toast('보내지 못했어요'); }
    },
    gaClose: () => { ui.gradeAsk = null; rerender(); },
    retakeShoot: (el) => {
      const key = el.dataset.arg; const c = state.checks[key]; if (!c) return;
      openCamera({
        title: c.title,
        onSend: async ({ frames, hi, range }) => {
          await saveCheck({ key, title: c.title, kind: c.bookId ? 'book' : '', id: c.bookId }, c.date, frames, range, hi);
          await notifyParent('📷 숙제 사진을 다시 보냈어요', `${c.title} · 이제 채점할 수 있어요`);
          toast('다시 보냈어요!');
        }
      });
    },
    gradeOpen: (el) => { ui.gradeKey = el.dataset.arg; rerender(); },
    gradeClose: () => { ui.gradeKey = null; rerender(); },
    gradeFlip: async (el) => {
      const g = state.grades[ui.gradeKey]; const n = Number(el.dataset.arg);
      const order = ['ok', 'wrong', 'unsure'];
      const items = g.items.map((x, i) => (i === n ? { ...x, mark: order[(order.indexOf(x.mark) + 1) % 3] } : x));
      g.items = items; rerender();
      try { await saveGrade(ui.gradeKey, { items }); } catch (e) { toast('저장하지 못했어요'); }
    },
    gradeRekey: async (el) => {
      const key = el.dataset.arg; const g = state.grades[key];
      const bid = document.getElementById('g-book').value;
      const items = gradeHomework(g.hw || [], state.keys[bid]);
      try { await saveGrade(key, { items, bookId: bid }); toast(bid ? '정답지로 다시 맞췄어요' : 'AI 풀이로 다시 맞췄어요'); } catch (e) { toast('저장하지 못했어요'); }
    },
    gradeShare: async (el) => {
      const key = ui.gradeKey; const g = state.grades[key]; const share = el.dataset.arg;
      const bad = g.items.filter((x) => x.mark === 'wrong' || x.mark === 'blank').length;
      try {
        await saveGrade(key, { share, redone: false });
        if (share !== 'none' && bad) { await notifyChild('📝 다시 풀어볼 문제가 있어요', `${g.title} · ${bad}문제`); toast('아이에게 보냈어요'); }
        else toast(share === 'none' ? '부모님만 보기로 했어요' : '틀린 문제가 없어서 보낼 게 없어요');
      } catch (e) { toast('저장하지 못했어요'); }
    },
    redoDone: async (el) => {
      const g = state.grades[el.dataset.arg];
      try { await saveGrade(el.dataset.arg, { redone: true }); await notifyParent('📝 다시 풀었어요', `${g.title} 틀린 문제를 다시 풀었어요`); toast('잘했어! 부모님께 알렸어요'); } catch (e) { toast('저장하지 못했어요'); }
    },
    keyOpen: (el) => { ui.keyBook = el.dataset.arg; rerender(); },
    keyClose: () => { if (!ui.keyBusy) { ui.keyBook = null; rerender(); } },
    keyClear: async () => { try { await clearKey(ui.keyBook); toast('지웠어요'); } catch (e) { toast('지우지 못했어요'); } }
  };
}

// 작은 사진만 있을 때 묻기 (부모)
export function gradeAskSheet() {
  const key = state.ui.gradeAsk;
  const c = key && state.checks[key];
  if (!c) return '';
  return `<div class="sheet-back" data-act="gaClose"></div>
    <div class="sheet" role="dialog" aria-label="작은 사진으로 채점">
      <h2 style="font-size:18px">선명한 사진이 없어요</h2>
      <p class="lbl">${esc(c.title)}</p>
      <p>이 숙제는 작은 사진만 남아 있어서 <b>AI가 글씨를 잘못 읽을 수 있어요.</b> 아이에게 다시 찍어 달라고 할까요?</p>
      <button class="btn primary full" data-act="gaRetake">📷 아이에게 다시 찍어 달라고 하기</button>
      <button class="btn soft full" data-act="gaSmall">그냥 작은 사진으로 채점하기</button>
      <button class="btn ghost full" data-act="gaClose">취소</button>
    </div>`;
}
// 다시 찍어 달라는 요청 (아이)
export function childRetakeCards() {
  return Object.values(state.checks).filter((c) => c.retake).map((c) => `<div class="card redo-card">
    <h2>📷 숙제 사진을 다시 찍어 줘${dot(true)}</h2>
    <p class="lbl">${esc(c.title)} · 부모님이 채점하려면 선명한 사진이 필요해요</p>
    <button class="btn primary full" data-act="retakeShoot" data-arg="${esc(c.id)}">📷 다시 찍기</button>
  </div>`).join('');
}
export const childRetakeDot = () => Object.values(state.checks).some((c) => c.retake);
