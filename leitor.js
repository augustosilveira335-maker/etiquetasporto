// Leitor de QR pela câmera: BarcodeDetector (Chrome no Android) ou jsQR (carregado só quando precisa).
let promessaJsQR = null;
function carregarJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  promessaJsQR ||= new Promise((ok, nao) => {
    const s = document.createElement('script');
    s.src = 'vendor/jsQR.js';
    s.onload = () => ok(window.jsQR);
    s.onerror = () => nao(new Error('Não consegui carregar o leitor de QR.'));
    document.head.appendChild(s);
  });
  return promessaJsQR;
}

// liga a câmera no <video> e chama aoLer(texto) na primeira leitura; devolve a função que desliga
export async function ligarLeitor(video, aoLer) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador não abre a câmera. Use o Chrome.');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play().catch(() => {});
  let detector = null;
  if ('BarcodeDetector' in window) {
    try { if ((await window.BarcodeDetector.getSupportedFormats()).includes('qr_code')) detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch { /* cai no jsQR */ }
  }
  const jsQR = detector ? null : await carregarJsQR();
  const cv = document.createElement('canvas');
  const cx = cv.getContext('2d', { willReadFrequently: true });
  let parado = false;
  const desligar = () => { parado = true; stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  const passo = async () => {
    if (parado) return;
    if (video.readyState >= 2 && video.videoWidth) {
      try {
        let txt = '';
        if (detector) { const r = await detector.detect(video); if (r.length) txt = r[0].rawValue; }
        else {
          const esc = Math.min(1, 720 / video.videoWidth);
          cv.width = Math.round(video.videoWidth * esc);
          cv.height = Math.round(video.videoHeight * esc);
          cx.drawImage(video, 0, 0, cv.width, cv.height);
          const im = cx.getImageData(0, 0, cv.width, cv.height);
          txt = jsQR(im.data, im.width, im.height, { inversionAttempts: 'dontInvert' })?.data || '';
        }
        if (txt && !parado) { desligar(); aoLer(txt); return; }
      } catch { /* tenta de novo */ }
    }
    setTimeout(passo, 150);
  };
  passo();
  return desligar;
}
