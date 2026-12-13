// 카메라로 숙제 확인: 책장을 넘기는 동안 바뀐 장면만 자동으로 몇 장 잡아요.
// 영상은 저장하지 않아요. 잡은 장면은 부모님이 확인하면 지워져요.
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

  function screenLive() {
    wrap.innerHTML = `
      <div class="cam-top">
        <button class="cam-x" data-c="close" aria-label="닫기"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
        <div class="grow"><p class="cam-sub">숙제 확인</p><p class="cam-title">${esc(title)}</p></div>
        <span class="cam-badge">영상 저장 안 함</span>
      </div>
      <div class="cam-view">
        <video playsinline muted autoplay></video>
        <div class="cam-frame"></div>
        <p class="cam-guide" id="cam-guide">카메라를 켜는 중이에요…</p>
      </div>
      <div class="cam-strip" id="cam-strip"></div>
      ${range ? `<p class="cam-range">말한 범위: “${esc(range)}”</p>` : '<p class="cam-range" id="cam-range" hidden></p>'}
      <div class="cam-actions">
        <button class="btn primary cam-btn" data-c="toggle" id="cam-toggle">시작</button>
      </div>
      <button class="btn cam-done" data-c="finish" id="cam-finish" hidden>다 했어요</button>
      ${onSkip ? '<button class="link-btn cam-skip" data-c="skip">사진 없이 완료하기</button>' : ''}`;
    const video = wrap.querySelector('video');
    const guide = wrap.querySelector('#cam-guide');
    if (stream) { video.srcObject = stream; video.play().catch(() => {}); guide.textContent = '책을 네모 안에 맞추고 시작을 누르세요'; }
    else {
      navigator.mediaDevices && navigator.mediaDevices.getUserMedia
        ? navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
          .then((s) => { stream = s; video.srcObject = s; video.play().catch(() => {}); guide.textContent = '책을 네모 안에 맞추고 시작을 누르세요'; }) // 아이폰은 play()를 불러야 화면이 나올 때가 있어요
          .catch(() => { guide.textContent = '카메라를 쓸 수 없어요. 아이폰 설정 → 스케줄버디(또는 Safari) → 카메라를 허용해 주세요. 이 숙제는 사진을 찍어야 완료할 수 있어요.'; })
        : (guide.textContent = '이 기기에서는 카메라를 쓸 수 없어요.');
    }
    drawStrip();
  }

  function drawStrip() {
    const st = wrap.querySelector('#cam-strip');
    if (!st) return;
    st.innerHTML = frames.length
      ? frames.map((f) => `<img src="${f}" alt="잡은 장면">`).join('') + `<span class="cam-count">${frames.length}장</span>`
      : '<span class="cam-count dim">시작을 누르고 한 장씩 천천히 넘겨주세요</span>';
    const fin = wrap.querySelector('#cam-finish');
    if (fin) fin.hidden = frames.length === 0;
  }

  // 바뀐 장면인지 확인하려고 아주 작게 줄인 흑백 그림을 비교해요
  function signature(video) {
    const c = small.getContext('2d', { willReadFrequently: true });
    c.drawImage(video, 0, 0, 32, 24);
    const d = c.getImageData(0, 0, 32, 24).data;
    const g = new Uint8Array(32 * 24);
    for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
    return g;
  }
  function diff(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; }
  function grab(video, w = W, q = 0.6) {
    const ww = Math.min(w, Math.max(W, video.videoWidth || w));
    const h = Math.round((video.videoHeight / video.videoWidth) * ww) || 360;
    canvas.width = ww; canvas.height = h;
    canvas.getContext('2d').drawImage(video, 0, 0, ww, h);
    return canvas.toDataURL('image/jpeg', q);
  }

  let stillSince = 0;
  function tick() {
    const video = wrap.querySelector('video');
    if (!video || !video.videoWidth || frames.length >= MAX_FRAMES) return;
    const sig = signature(video);
    if (!lastSig) { lastSig = sig; return; }
    const d = diff(sig, lastSig);
    // 크게 움직이면(책장 넘기는 중) 기다렸다가, 멈춘 뒤에 한 장 잡아요
    if (d > 18) { stillSince = 0; lastSig = sig; wrap.dataset.moving = '1'; return; }
    if (wrap.dataset.moving === '1') {
      stillSince = stillSince || Date.now();
      if (Date.now() - stillSince > 500) { wrap.dataset.moving = '0'; capture(video); }
    }
    lastSig = sig;
  }
  function capture(video) {
    frames.push(grab(video));
    hi.push(grab(video, 1280, 0.72)); // AI 채점용 선명한 사진
    try { navigator.vibrate && navigator.vibrate(15); } catch (e) { /* 미지원 */ }
    drawStrip();
    const g = wrap.querySelector('#cam-guide');
    if (g) g.textContent = frames.length >= MAX_FRAMES ? '충분히 잡았어요! 다 했어요를 눌러주세요' : `${frames.length}장 잡았어요. 다음 장을 넘겨주세요`;
  }

  function screenReview() {
    clearInterval(timer); scanning = false;
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    wrap.innerHTML = `
      <div class="cam-top">
        <button class="cam-x" data-c="back" aria-label="다시 찍기">${icon.back.replace('currentColor', '#fff')}</button>
        <div class="grow"><p class="cam-sub">이렇게 보낼게요</p><p class="cam-title">${esc(title)}</p></div>
      </div>
      <div class="cam-review">
        ${frames.map((f, i) => `<div class="cam-shot"><img src="${f}" alt="장면 ${i + 1}"><button data-c="del" data-i="${i}" aria-label="이 장면 빼기">✕</button></div>`).join('')}
      </div>
      ${range ? `<p class="cam-range">말한 범위: “${esc(range)}”</p>` : ''}
      <p class="cam-note">영상은 저장하지 않았어요. 이 장면들은 부모님이 확인하면 지워져요.</p>
      <p class="cam-keep">선명한 사진은 7일간만 보관됩니다</p>
      ${issues ? `<div class="cam-warn" role="alert"><b>⚠️ 빠뜨린 게 있는 것 같아요</b>${issues.map((x) => `<p>${esc(x)}</p>`).join('')}<p class="lbl">빠진 곳을 더 찍거나, 다 했으면 그대로 보내도 돼요.</p></div>
      <button class="btn primary cam-done" data-c="back">📷 빠진 곳 더 찍기</button>
      <button class="link-btn cam-skip" data-c="sendAnyway">그래도 보내기</button>` : `
      <button class="btn primary cam-done" data-c="send" ${frames.length ? '' : 'disabled'}>부모님께 보내고 완료하기</button>
      <button class="link-btn cam-skip" data-c="back">다시 찍기</button>`}`;
  }

  wrap.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const c = b.dataset.c;
    if (c === 'close') close();
    else if (c === 'skip') { close(); onSkip && onSkip(); }
    else if (c === 'toggle') {
      scanning = !scanning;
      b.textContent = scanning ? '잠깐 멈추기' : '이어서 찍기';
      const g = wrap.querySelector('#cam-guide');
      if (scanning) {
        lastSig = null; wrap.dataset.moving = '1'; stillSince = 0;
        if (g) g.textContent = frames.length ? '이어서 넘겨주세요' : '첫 장을 보여주세요. 멈추면 한 장씩 잡아요';
        timer = setInterval(tick, 250);
      } else { clearInterval(timer); if (g) g.textContent = '멈췄어요'; }
    } else if (c === 'finish') screenReview();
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
