// 숙제 확인 사진: 폰의 카메라 앱이나 사진 보관함에서 골라 올려요 (앱 안에서 자동으로 찍지 않아요).
import { listen, voiceSupported } from './voice.js';
import { esc, icon } from './util.js';

const MAX_FRAMES = 10;
const W = 480; // 저장하는 사진 가로 크기

export function openCamera({ title, onSend, onSkip, check }) {
  const wrap = document.createElement('div');
  wrap.className = 'cam';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-label', '카메라로 숙제 확인');
  document.body.appendChild(wrap);
  document.body.style.overflow = 'hidden';

  let stream = null, timer = null, rec = null, frames = [], hi = [], range = '', lastSig = null, scanning = false, issues = null, checked = -1;
  const canvas = document.createElement('canvas');
  const small = document.createElement('canvas'); small.width = 32; small.height = 24;

  function close() {
    clearInterval(timer);
    if (rec) rec.stop();
    if (stream) stream.getTracks().forEach((t) => t.stop());
    wrap.remove();
    document.body.style.overflow = '';
  }

  // 앱 안 카메라 대신 폰의 사진(카메라 앱으로 찍기 / 앨범에서 고르기)으로 올려요
  function screenLive() {
    wrap.innerHTML = `
      <div class="cam-top">
        <button class="cam-x" data-c="close" aria-label="닫기"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
        <div class="grow"><p class="cam-sub">숙제 확인</p><p class="cam-title">${esc(title)}</p></div>
      </div>
      <div class="cam-pick">
        <p class="cam-pick-big">📷</p>
        <p class="cam-pick-msg">${frames.length ? `${frames.length}장 골랐어요. 더 올릴 사진이 있으면 추가하세요.` : '숙제한 쪽을 한 장씩 사진으로 찍어서 올려 주세요.'}</p>
        <p class="lbl" style="color:#cbd5e1">버튼을 누르면 <b>사진 찍기</b> 또는 <b>사진 보관함</b>을 고를 수 있어요. 여러 장을 한 번에 골라도 돼요. (최대 ${MAX_FRAMES}장)</p>
        <label class="btn primary cam-btn cam-file">${frames.length ? '사진 더 추가하기' : '사진 올리기'}<input type="file" accept="image/*" multiple hidden></label>
        <p class="cam-guide" id="cam-guide" hidden></p>
      </div>
      <div class="cam-strip" id="cam-strip"></div>
      <button class="btn cam-done" data-c="finish" id="cam-finish" hidden>다 골랐어요</button>
      ${onSkip ? '<button class="link-btn cam-skip" data-c="skip">사진 없이 완료하기</button>' : ''}`;
    wrap.querySelector('input[type=file]').addEventListener('change', async (e) => {
      const files = [...(e.target.files || [])].slice(0, MAX_FRAMES - frames.length);
      const g = wrap.querySelector('#cam-guide'); g.hidden = false; g.textContent = '사진을 불러오는 중…';
      for (const f of files) {
        try { const img = await loadImg(f); frames.push(shrink(img, W, 0.6)); hi.push(shrink(img, 1280, 0.72)); } catch (er) { console.error(er); }
      }
      if (frames.length) screenReview(); else { g.textContent = '사진을 열지 못했어요. 다시 골라 주세요.'; }
    });
    drawStrip();
  }
  function loadImg(file) {
    return new Promise((ok, no) => { const url = URL.createObjectURL(file); const img = new Image(); img.onload = () => { URL.revokeObjectURL(url); ok(img); }; img.onerror = () => { URL.revokeObjectURL(url); no(new Error('img')); }; img.src = url; });
  }
  function shrink(img, w, q) {
    const ww = Math.min(w, img.naturalWidth || w);
    const h = Math.round((img.naturalHeight / img.naturalWidth) * ww) || 360;
    canvas.width = ww; canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, ww, h);
    return canvas.toDataURL('image/jpeg', q);
  }

  function drawStrip() {
    const st = wrap.querySelector('#cam-strip');
    if (!st) return;
    st.innerHTML = frames.length ? frames.map((f) => `<img src="${f}" alt="고른 사진">`).join('') + `<span class="cam-count">${frames.length}장</span>` : '';
    const fin = wrap.querySelector('#cam-finish');
    if (fin) fin.hidden = frames.length === 0;
  }

  function screenReview() {
    clearInterval(timer); scanning = false;
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    wrap.innerHTML = `
      <div class="cam-top">
        <button class="cam-x" data-c="back" aria-label="사진 더 추가">${icon.back.replace('currentColor', '#fff')}</button>
        <div class="grow"><p class="cam-sub">이렇게 보낼게요</p><p class="cam-title">${esc(title)}</p></div>
      </div>
      <div class="cam-review">
        ${frames.map((f, i) => `<div class="cam-shot"><img src="${f}" alt="장면 ${i + 1}"><button data-c="del" data-i="${i}" aria-label="이 장면 빼기">✕</button></div>`).join('')}
      </div>
      ${range ? `<p class="cam-range">말한 범위: “${esc(range)}”</p>` : ''}
      <p class="cam-note">이 사진들은 부모님께만 보여요.</p>
      <p class="cam-keep">선명한 사진은 3일간만 보관됩니다</p>
      ${issues ? `<div class="cam-warn" role="alert"><b>⚠️ 빠뜨린 게 있는 것 같아요</b>${issues.map((x) => `<p>${esc(x)}</p>`).join('')}<p class="lbl">빠진 곳을 더 찍거나, 다 했으면 그대로 보내도 돼요.</p></div>
      <button class="btn primary cam-done" data-c="back">📷 빠진 곳 사진 추가하기</button>
      <button class="link-btn cam-skip" data-c="sendAnyway">그래도 보내기</button>` : `
      <button class="btn primary cam-done" data-c="send" ${frames.length ? '' : 'disabled'}>부모님께 보내고 완료하기</button>
      <button class="link-btn cam-skip" data-c="back">사진 더 추가하기</button>`}`;
  }

  wrap.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const c = b.dataset.c;
    if (c === 'close') close();
    else if (c === 'skip') { close(); onSkip && onSkip(); }
    else if (c === 'finish') screenReview();
    else if (c === 'say') {
      if (rec) { rec.stop(); return; }
      b.classList.add('listening'); b.textContent = '듣는 중… (다시 누르면 끝)';
      rec = listen({
        onText: (t) => { const r = wrap.querySelector('#cam-range'); if (r) { r.hidden = false; r.textContent = `말한 범위: “${t}”`; } },
        onEnd: (t) => { rec = null; if (t) range = t; b.classList.remove('listening'); b.textContent = '범위 다시 말하기'; },
        onError: () => { rec = null; b.classList.remove('listening'); b.textContent = '말로 범위 말하기'; }
      });
    } else if (c === 'back') { issues = null; screenLive(); }
    else if (c === 'del') { frames.splice(Number(b.dataset.i), 1); hi.splice(Number(b.dataset.i), 1); screenReview(); }
    else if (c === 'send' || c === 'sendAnyway') {
      // 보내기 전에 빠뜨린 쪽·문제가 있는지 한 번 봐요 (사진이 바뀌었을 때만, 오래 걸리면 그냥 보내요)
      if (c === 'send' && check && checked !== frames.length) {
        b.disabled = true; b.innerHTML = '<span class="spin"></span> 빠뜨린 게 있는지 보는 중…';
        let r = null;
        try { r = await Promise.race([check(hi.length ? hi : frames), new Promise((ok) => setTimeout(() => ok(null), 25000))]); } catch (er) { console.error(er); }
        checked = frames.length;
        if (r && r.length) { issues = r; screenReview(); return; }
      }
      b.disabled = true; b.textContent = '보내는 중…';
      try { await onSend({ frames, hi, range, missing: c === 'sendAnyway' ? issues || [] : [] }); close(); }
      catch (err) { console.error(err); b.disabled = false; b.textContent = '다시 보내기'; }
    }
  });

  screenLive();
  return { close };
}

// 부모 화면에서 사진 크게 보기
export function viewPhotos(frames, startIdx = 0, caption = '') {
  let i = startIdx;
  const wrap = document.createElement('div');
  wrap.className = 'lightbox';
  let dir = '';
  const draw = () => {
    wrap.innerHTML = `<img class="${dir ? 'lb-in-' + dir : ''}" src="${frames[i]}" alt="장면 ${i + 1}">
      <div class="lb-bar"><button data-l="prev" ${i === 0 ? 'disabled' : ''} aria-label="이전">‹</button>
      <span>${i + 1} / ${frames.length}${caption ? ' · ' + esc(caption) : ''}</span>
      <button data-l="next" ${i === frames.length - 1 ? 'disabled' : ''} aria-label="다음">›</button></div>
      <button class="lb-x" data-l="x" aria-label="닫기">✕</button>`;
  };
  wrap.addEventListener('click', (e) => {
    const b = e.target.closest('[data-l]');
    if (!b) { if (e.target === wrap) wrap.remove(); return; }
    if (b.dataset.l === 'x') wrap.remove();
    else if (b.dataset.l === 'prev' && i > 0) { i--; draw(); }
    else if (b.dataset.l === 'next' && i < frames.length - 1) { i++; draw(); }
  });
  // 손가락으로 옆으로 밀어 넘기기
  let sx = 0, sy = 0, sw = false;
  const go = (d) => { if (d > 0 && i < frames.length - 1) { i++; dir = 'r'; draw(); } else if (d < 0 && i > 0) { i--; dir = 'l'; draw(); } };
  wrap.addEventListener('touchstart', (e) => { if (e.touches.length !== 1) { sw = false; return; } sx = e.touches[0].clientX; sy = e.touches[0].clientY; sw = true; }, { passive: true });
  wrap.addEventListener('touchmove', (e) => {
    if (!sw) return; const img = wrap.querySelector('img'); const dx = e.touches[0].clientX - sx;
    if (img && Math.abs(dx) > Math.abs(e.touches[0].clientY - sy)) img.style.transform = `translateX(${dx}px)`;
  }, { passive: true });
  wrap.addEventListener('touchend', (e) => {
    if (!sw) return; sw = false;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    const img = wrap.querySelector('img'); if (img) img.style.transform = '';
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
  });
  const key = (e) => { if (!wrap.isConnected) { document.removeEventListener('keydown', key); return; } if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') wrap.remove(); };
  document.addEventListener('keydown', key);
  draw();
  document.body.appendChild(wrap);
}
