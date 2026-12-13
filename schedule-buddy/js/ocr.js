// 차례 사진을 폰 안에서 글자로 읽어요 (AI 서버 없이, Tesseract)
// 처음 한 번 글자 인식 프로그램(약 5MB)을 내려받고, 다음부터는 저장된 것을 써요
import { fileToB64 } from './ai.js';
import { parseOcrToc, mergeToc } from './tocparse.js';
const LIB = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const LANG = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/kor/4.0.0_best_int';
let libP = null;
function loadLib() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  return libP || (libP = new Promise((ok, bad) => {
    const s = document.createElement('script'); s.src = LIB; s.async = true;
    s.onload = () => ok(window.Tesseract); s.onerror = () => { libP = null; bad(new Error('글자 인식 프로그램을 받지 못했어요. 인터넷 연결을 확인해 주세요')); };
    document.head.appendChild(s);
  }));
}
// 사진들 → { units, text }
export async function readTocPhotos(files, onStep = () => {}) {
  onStep('글자 인식 준비 중… (처음엔 조금 걸려요)');
  const T = await loadLib();
  const w = await T.createWorker('kor', 1, { langPath: LANG });
  try {
    const imgs = [];
    for (const f of files) imgs.push('data:image/jpeg;base64,' + await fileToB64(f, 2000));
    const texts = { 6: [], 11: [] };
    let k = 0;
    for (const psm of ['6', '11']) { // 두 가지 방식으로 읽어서 서로 채워요
      await w.setParameters({ tessedit_pageseg_mode: psm });
      for (const im of imgs) { k++; onStep(`사진 읽는 중… (${k}/${imgs.length * 2})`); texts[psm].push((await w.recognize(im)).data.text); }
    }
    const a = parseOcrToc(texts[6].join('\n')), b = parseOcrToc(texts[11].join('\n'));
    return { units: mergeToc(a, b), text: texts[6].join('\n'), raw: texts };
  } finally { w.terminate(); }
}
