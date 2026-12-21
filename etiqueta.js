// Desenho da etiqueta em pontos reais da impressora (203 dpi = 8 pontos por mm) e conversão para preto e branco.

export const TAMANHOS = {
  c80: { nome: 'Bobina contínua 80 mm', w: 72, h: 44, continuo: true },
  c58: { nome: 'Bobina contínua 58 mm', w: 48, h: 40, continuo: true },
  '40x25': { nome: 'Etiqueta 40 × 25 mm', w: 40, h: 25 },
  '40x30': { nome: 'Etiqueta 40 × 30 mm', w: 40, h: 30 },
  '40x40': { nome: 'Etiqueta 40 × 40 mm', w: 40, h: 40 },
  '50x30': { nome: 'Etiqueta 50 × 30 mm', w: 50, h: 30 },
  '50x40': { nome: 'Etiqueta 50 × 40 mm', w: 50, h: 40 },
  '50x50': { nome: 'Etiqueta 50 × 50 mm', w: 50, h: 50 },
  '60x40': { nome: 'Etiqueta 60 × 40 mm', w: 60, h: 40 },
  '60x60': { nome: 'Etiqueta 60 × 60 mm', w: 60, h: 60 },
  '70x50': { nome: 'Etiqueta 70 × 50 mm', w: 70, h: 50 },
  '80x50': { nome: 'Etiqueta 80 × 50 mm', w: 80, h: 50 },
};

const FONTE = 'Arial, "Helvetica Neue", Helvetica, Roboto, sans-serif';

function preparar(canvas, o) {
  const dpm = o.dpi / 25.4;
  const Wlab = Math.round(o.w * dpm);
  const W = Math.ceil(Wlab / 8) * 8; // a impressora recebe linhas em bytes inteiros
  const H = Math.round(o.h * dpm);
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.fillStyle = '#fff';
  c.fillRect(0, 0, W, H);
  c.save();
  if (o.girar) { c.translate(W, H); c.rotate(Math.PI); }
  return { c, dpm, Wlab, H };
}

// Inclui a posição na imagem da impressão do sistema, cortando o que passar da altura.
export function colocarNaCabeca(canvas, x = 0, y = 0) {
  const novo = document.createElement('canvas');
  novo.width = x + canvas.width;
  novo.height = canvas.height;
  const c = novo.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, novo.width, novo.height);
  c.drawImage(canvas, x, y);
  return novo;
}

// QR code (biblioteca qrcode-generator, carregada pelo index.html)
export function fazerQR(texto) {
  if (typeof window === 'undefined' || typeof window.qrcode !== 'function') return null;
  try {
    const q = window.qrcode(0, 'M');
    q.addData(texto);
    q.make();
    const n = q.getModuleCount();
    return { n, escuro: (l, c) => q.isDark(l, c) };
  } catch { return null; }
}

// d: { estab, selo, produto, linhas: [[rótulo, valor]], obs, venceRot, venceTxt, qr }
// o: { w, h (mm), dpi, girar }
export function desenhar(canvas, d, o) {
  const { c, dpm, Wlab, H } = preparar(canvas, o);
  const mm = (v) => v * dpm;
  const M = mm(1.3);
  const L = Wlab - 2 * M;
  let plano = null;
  for (const comQR of d.qr ? [true, false] : [false]) {
    for (let s = 1.8; s >= 0.5 && !plano; s -= 0.05) plano = medir(c, { H, M, L, mm, d, s, comQR });
    if (plano) break;
  }
  pintar(c, plano || medir(c, { H, M, L, mm, d, s: 0.5, comQR: false, forcar: true }));
  c.restore();
}

// Etiqueta de teste: moldura na borda, marcas de centro e o nome da linguagem bem grande.
export function desenharTeste(canvas, o, linhas) {
  const { c, dpm, Wlab, H } = preparar(canvas, o);
  const mm = (v) => v * dpm;
  c.fillStyle = '#000';
  const e = Math.max(2, Math.round(mm(0.35)));
  c.fillRect(0, 0, Wlab, e); c.fillRect(0, H - e, Wlab, e); c.fillRect(0, 0, e, H); c.fillRect(Wlab - e, 0, e, H);
  c.fillRect(Wlab / 2 - e / 2, 0, e, mm(2.5)); c.fillRect(Wlab / 2 - e / 2, H - mm(2.5), e, mm(2.5));
  c.fillRect(0, H / 2 - e / 2, mm(2.5), e); c.fillRect(Wlab - mm(2.5), H / 2 - e / 2, mm(2.5), e);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  let f = Math.min(mm(7), H / 4);
  c.font = `900 ${f}px ${FONTE}`;
  while (c.measureText(linhas[0]).width > Wlab - mm(6) && f > mm(2)) { f *= 0.92; c.font = `900 ${f}px ${FONTE}`; }
  c.fillText(linhas[0], Wlab / 2, H * 0.36);
  const f2 = Math.min(mm(2.6), H / 9);
  linhas.slice(1).forEach((t, i) => {
    let ff = f2;
    c.font = `700 ${ff}px ${FONTE}`;
    while (c.measureText(t).width > Wlab - mm(6) && ff > mm(1.4)) { ff *= 0.92; c.font = `700 ${ff}px ${FONTE}`; }
    c.fillText(t, Wlab / 2, H * 0.6 + i * f2 * 1.35);
  });
  c.restore();
}

function quebrar(c, texto, larg) {
  const palavras = String(texto).trim().split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = '';
  for (const p of palavras) {
    const teste = atual ? `${atual} ${p}` : p;
    if (!atual || c.measureText(teste).width <= larg) atual = teste;
    else { linhas.push(atual); atual = p; }
  }
  if (atual) linhas.push(atual);
  return linhas;
}
function cortar(c, texto, larg) {
  let t = String(texto || '');
  if (c.measureText(t).width <= larg) return t;
  while (t.length > 1 && c.measureText(`${t}…`).width > larg) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function medir(c, { H, M, L, mm, d, s, comQR, forcar = false }) {
  const f = { topo: mm(2.3 * s), nome: mm(4.6 * s), info: mm(2.4 * s), obs: mm(2.1 * s), rotRod: mm(2.1 * s), dataRod: mm(4.9 * s) };
  const temLogo = !!(d.logo && d.logo.naturalWidth);
  const hTopo = temLogo ? Math.max(f.topo * 1.45, mm(5.2 * s)) : f.topo * 1.45;
  const logoW = temLogo ? Math.min(L * 0.45, hTopo * d.logo.naturalWidth / d.logo.naturalHeight) : 0;
  c.font = `800 ${f.topo}px ${FONTE}`;
  const seloW = d.selo ? c.measureText(d.selo).width + mm(2 * s) : 0;
  if (seloW > L * 0.66 && !forcar) return null;
  c.font = `700 ${f.topo}px ${FONTE}`;
  const estab = cortar(c, d.estab || '', Math.max(0, L - seloW - logoW - mm(temLogo ? 3 : 1.5)));

  let fn = f.nome;
  let linhasNome;
  for (;;) {
    c.font = `900 ${fn}px ${FONTE}`;
    linhasNome = quebrar(c, String(d.produto || '').toUpperCase(), L);
    if (linhasNome.length <= 2 && linhasNome.every((t) => c.measureText(t).width <= L)) break;
    if (fn <= f.nome * 0.6) {
      if (!forcar) return null;
      linhasNome = linhasNome.slice(0, 2).map((t) => cortar(c, t, L));
      break;
    }
    fn *= 0.93;
  }

  const g1 = mm(0.8 * s), g2 = mm(0.9 * s), g3 = mm(0.7 * s);
  const hRod = f.dataRod * 1.5;
  const yMeio = M + hTopo + g1 + linhasNome.length * fn * 1.04 + g2;
  const yFimMeio = H - M * 0.7 - hRod - g3;
  const hMeio = yFimMeio - yMeio;
  if (hMeio < f.info * 1.3 && !forcar) return null;

  let qrLado = 0, modulo = 0;
  if (comQR && d.qr) {
    const N = d.qr.n + 4;
    modulo = Math.floor(Math.min(hMeio, L * 0.42, mm(24)) / N);
    if (modulo < 2) { if (!forcar) return null; modulo = 0; } else qrLado = modulo * N;
  }
  const Li = qrLado ? L - qrLado - mm(1) : L;

  c.font = `800 ${f.info}px ${FONTE}`;
  const textos = d.linhas.map(([r, v]) => `${r} ${v}`);
  let colunas = 1;
  const meia = (Li - mm(2)) / 2;
  if (textos.length >= 3 && Li >= mm(50) && textos.every((t) => c.measureText(t).width <= meia)) colunas = 2;
  if (colunas === 1 && textos.some((t) => c.measureText(t).width > Li) && !forcar) return null;
  let obs = '';
  if (d.obs) { c.font = `italic 700 ${f.obs}px ${FONTE}`; obs = cortar(c, d.obs, Li); }
  const passo = f.info * 1.32;
  const hInfo = Math.ceil(textos.length / colunas) * passo + (obs ? f.obs * 1.3 : 0);
  if (hInfo > hMeio + 0.5 && !forcar) return null;

  c.font = `900 ${f.dataRod}px ${FONTE}`;
  const dataW = c.measureText(d.venceTxt).width;
  c.font = `800 ${f.rotRod}px ${FONTE}`;
  const rotW = c.measureText(d.venceRot).width;
  if (rotW + dataW + mm(4) > L && !forcar) return null;
  return { H, M, L, mm, f, d, estab, seloW, hTopo, logoW, fn, linhasNome, g1, yMeio, hMeio, hRod, qrLado, modulo, Li, colunas, meia, passo, obs };
}

function retanguloRedondo(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
  c.fill();
}

function pintar(c, p) {
  const { H, M, L, mm, f, d } = p;
  c.fillStyle = '#000';
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  if (d.selo) {
    retanguloRedondo(c, M + L - p.seloW, M, p.seloW, p.hTopo, mm(0.6));
    c.fillStyle = '#fff';
    c.font = `800 ${f.topo}px ${FONTE}`;
    c.textAlign = 'center';
    c.fillText(d.selo, M + L - p.seloW / 2, M + p.hTopo / 2 + f.topo * 0.05);
    c.fillStyle = '#000';
    c.textAlign = 'left';
  }
  if (p.logoW) c.drawImage(d.logo, M, M, p.logoW, p.hTopo);
  c.font = `700 ${f.topo}px ${FONTE}`;
  c.fillText(p.estab, M + (p.logoW ? p.logoW + mm(1.5) : 0), M + p.hTopo / 2 + f.topo * 0.05);

  let y = M + p.hTopo + p.g1;
  c.textBaseline = 'top';
  c.font = `900 ${p.fn}px ${FONTE}`;
  for (const t of p.linhasNome) { c.fillText(t, M, y); y += p.fn * 1.04; }
  c.fillRect(M, p.yMeio - mm(0.55), L, Math.max(2, Math.round(mm(0.25))));

  if (p.qrLado) {
    const x0 = Math.round(M + L - p.qrLado), y0 = Math.round(p.yMeio + Math.max(0, (p.hMeio - p.qrLado) / 2));
    const q = 2 * p.modulo;
    for (let l = 0; l < d.qr.n; l++) for (let k = 0; k < d.qr.n; k++) if (d.qr.escuro(l, k)) c.fillRect(x0 + q + k * p.modulo, y0 + q + l * p.modulo, p.modulo, p.modulo);
  }

  const colW = p.meia + mm(2);
  d.linhas.forEach(([rot, val], i) => {
    const col = p.colunas === 2 ? i % 2 : 0;
    const lin = p.colunas === 2 ? Math.floor(i / 2) : i;
    const x = M + col * colW;
    const yy = p.yMeio + lin * p.passo;
    c.font = `700 ${f.info * 0.8}px ${FONTE}`;
    c.fillText(rot, x, yy + f.info * 0.14);
    const wr = c.measureText(`${rot} `).width;
    c.font = `800 ${f.info}px ${FONTE}`;
    c.fillText(String(val), x + wr, yy);
  });
  if (p.obs) { c.font = `italic 700 ${f.obs}px ${FONTE}`; c.fillText(p.obs, M, p.yMeio + Math.ceil(d.linhas.length / p.colunas) * p.passo); }

  const yR = H - M * 0.7 - p.hRod;
  retanguloRedondo(c, M, yR, L, p.hRod, mm(0.9));
  c.fillStyle = '#fff';
  c.textBaseline = 'middle';
  c.font = `800 ${f.rotRod}px ${FONTE}`;
  c.fillText(d.venceRot, M + mm(1.3), yR + p.hRod / 2 + f.rotRod * 0.05);
  c.font = `900 ${f.dataRod}px ${FONTE}`;
  c.textAlign = 'right';
  c.fillText(d.venceTxt, M + L - mm(1.3), yR + p.hRod / 2 + f.dataRod * 0.05);
  c.textAlign = 'left';
  c.fillStyle = '#000';
}

// Converte para 1 bit por ponto (1 = preto), linha a linha, 8 pontos por byte.
export function paraBits(canvas, limiar = 140) {
  const c = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width, H = canvas.height, bpr = W >> 3;
  const px = c.getImageData(0, 0, W, H).data;
  const bits = new Uint8Array(bpr * H);
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i += 4) {
      if (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114 < limiar) bits[y * bpr + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { bits, bpr, W, H };
}

// Repinta o canvas exatamente como vai sair na impressora (preto e branco puro).
export function pintarBits(canvas, { bits, bpr, W, H }) {
  const c = canvas.getContext('2d');
  const im = c.createImageData(W, H);
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i += 4) {
      const v = bits[y * bpr + (x >> 3)] & (0x80 >> (x & 7)) ? 0 : 255;
      im.data[i] = v; im.data[i + 1] = v; im.data[i + 2] = v; im.data[i + 3] = 255;
    }
  }
  c.putImageData(im, 0, 0);
}
