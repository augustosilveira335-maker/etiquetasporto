// Desenho da etiqueta em pontos reais da impressora (203 dpi = 8 pontos por mm) e conversão para preto e branco.

export const TAMANHOS = {
  c80: { nome: 'Bobina contínua 80 mm', w: 72, h: 40, continuo: true },
  c58: { nome: 'Bobina contínua 58 mm', w: 48, h: 36, continuo: true },
  '40x25': { nome: 'Etiqueta 40 × 25 mm', w: 40, h: 25 },
  '40x30': { nome: 'Etiqueta 40 × 30 mm', w: 40, h: 30 },
  '50x30': { nome: 'Etiqueta 50 × 30 mm', w: 50, h: 30 },
  '50x40': { nome: 'Etiqueta 50 × 40 mm', w: 50, h: 40 },
  '60x40': { nome: 'Etiqueta 60 × 40 mm', w: 60, h: 40 },
  '70x50': { nome: 'Etiqueta 70 × 50 mm', w: 70, h: 50 },
  '80x50': { nome: 'Etiqueta 80 × 50 mm', w: 80, h: 50 },
};

export const CONSERVACOES = {
  resfriado: { nome: 'Resfriado', etiqueta: 'RESFRIADO' },
  congelado: { nome: 'Congelado', etiqueta: 'CONGELADO' },
  ambiente: { nome: 'Ambiente', etiqueta: 'AMBIENTE' },
};

const SEMANA = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
const dois = (n) => String(n).padStart(2, '0');
export const dataCurta = (d) => `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${String(d.getFullYear()).slice(-2)}`;
export const dataHoraCurta = (d) => `${dataCurta(d)} ${dois(d.getHours())}:${dois(d.getMinutes())}`;
export const diaSemana = (d) => SEMANA[d.getDay()];

const FONTE = 'Arial, "Helvetica Neue", Helvetica, Roboto, sans-serif';

function preparar(canvas, o) {
  const dpm = o.dpi / 25.4;
  const offX = Math.max(0, Math.round((o.offX || 0) * dpm));
  const Wlab = Math.round(o.w * dpm);
  const W = Math.ceil((Wlab + offX) / 8) * 8; // a impressora recebe linhas em bytes inteiros
  const H = Math.round(o.h * dpm);
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.fillStyle = '#fff';
  c.fillRect(0, 0, W, H);
  c.save();
  if (o.girar) { c.translate(W, H); c.rotate(Math.PI); }
  c.translate(offX, Math.round((o.offY || 0) * dpm));
  return { c, dpm, Wlab, H };
}

// d: { estab, produto, conservTxt, obs, manipTxt, originalTxt, lote, resp, venceTxt }
// o: { w, h (mm), dpi, girar, offX, offY (mm) }
export function desenhar(canvas, d, o) {
  const { c, dpm, Wlab, H } = preparar(canvas, o);
  compor(c, Wlab, H, dpm, d);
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
  c.fillText(linhas[0], Wlab / 2, H * 0.38);
  let f2 = Math.min(mm(2.6), H / 9);
  c.font = `700 ${f2}px ${FONTE}`;
  linhas.slice(1).forEach((t, i) => {
    let ff = f2;
    while (c.measureText(t).width > Wlab - mm(6) && ff > mm(1.4)) { ff *= 0.92; c.font = `700 ${ff}px ${FONTE}`; }
    c.fillText(t, Wlab / 2, H * 0.62 + i * f2 * 1.35);
    c.font = `700 ${f2}px ${FONTE}`;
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

function compor(c, W, H, dpm, d) {
  const mm = (v) => v * dpm;
  const M = mm(1.3);
  const L = W - 2 * M;
  const info = [['MANIPULADO', d.manipTxt]];
  if (d.originalTxt) info.push(['VAL. ORIGINAL', d.originalTxt]);
  if (d.lote) info.push(['LOTE', d.lote]);
  if (d.resp) info.push(['RESP.', d.resp]);
  for (let s = 1.8; s >= 0.5; s -= 0.05) {
    const plano = medir(c, { W, H, M, L, mm, d, info, s });
    if (plano) return pintar(c, plano);
  }
  pintar(c, medir(c, { W, H, M, L, mm, d, info, s: 0.5, forcar: true }));
}

function medir(c, { W, H, M, L, mm, d, info, s, forcar = false }) {
  const f = { topo: mm(2.3 * s), nome: mm(4.6 * s), info: mm(2.5 * s), obs: mm(2.2 * s), rotRod: mm(2.1 * s), dataRod: mm(4.9 * s) };
  const hTopo = f.topo * 1.45;
  c.font = `800 ${f.topo}px ${FONTE}`;
  const consW = d.conservTxt ? c.measureText(d.conservTxt).width + mm(2 * s) : 0;
  if (consW > L * 0.62 && !forcar) return null;
  c.font = `700 ${f.topo}px ${FONTE}`;
  const estab = cortar(c, d.estab || '', Math.max(0, L - consW - mm(1.5)));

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

  c.font = `800 ${f.info}px ${FONTE}`;
  const textos = info.map(([r, v]) => `${r} ${v}`);
  let colunas = 1;
  const meia = (L - mm(2)) / 2;
  if (textos.length >= 2 && textos.every((t) => c.measureText(t).width <= meia)) colunas = 2;
  if (colunas === 1 && textos.some((t) => c.measureText(t).width > L) && !forcar) return null;
  const nLin = Math.ceil(textos.length / colunas);

  let obs = '';
  if (d.obs) { c.font = `italic 700 ${f.obs}px ${FONTE}`; obs = cortar(c, d.obs, L); }

  c.font = `900 ${f.dataRod}px ${FONTE}`;
  const dataW = c.measureText(d.venceTxt).width;
  c.font = `800 ${f.rotRod}px ${FONTE}`;
  const rotW = c.measureText('VALIDADE').width;
  if (rotW + dataW + mm(4) > L && !forcar) return null;

  const g1 = mm(0.9 * s), g2 = mm(0.9 * s), g3 = mm(0.7 * s);
  const hNome = linhasNome.length * fn * 1.04;
  const hInfo = nLin * f.info * 1.34;
  const hObs = obs ? f.obs * 1.35 : 0;
  const hRod = f.dataRod * 1.5;
  const total = M + hTopo + g1 + hNome + g2 + hInfo + hObs + g3 + hRod + M * 0.7;
  if (total > H && !forcar) return null;
  return { W, H, M, L, mm, f, d, estab, consW, hTopo, fn, linhasNome, info, colunas, meia, obs, g1, g2, hRod };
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
  let y = M;
  c.fillStyle = '#000';
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  if (d.conservTxt) {
    retanguloRedondo(c, M + L - p.consW, y, p.consW, p.hTopo, mm(0.6));
    c.fillStyle = '#fff';
    c.font = `800 ${f.topo}px ${FONTE}`;
    c.textAlign = 'center';
    c.fillText(d.conservTxt, M + L - p.consW / 2, y + p.hTopo / 2 + f.topo * 0.05);
    c.fillStyle = '#000';
    c.textAlign = 'left';
  }
  c.font = `700 ${f.topo}px ${FONTE}`;
  c.fillText(p.estab, M, y + p.hTopo / 2 + f.topo * 0.05);
  y += p.hTopo + p.g1;

  c.textBaseline = 'top';
  c.font = `900 ${p.fn}px ${FONTE}`;
  for (const t of p.linhasNome) { c.fillText(t, M, y); y += p.fn * 1.04; }
  y += p.g2 * 0.35;
  c.fillRect(M, y, L, Math.max(2, Math.round(mm(0.25))));
  y += p.g2 * 0.65;

  const passo = f.info * 1.34;
  const colW = p.meia + mm(2);
  p.info.forEach(([rot, val], i) => {
    const col = p.colunas === 2 ? i % 2 : 0;
    const lin = p.colunas === 2 ? Math.floor(i / 2) : i;
    const x = M + col * colW;
    const yy = y + lin * passo;
    c.font = `700 ${f.info * 0.82}px ${FONTE}`;
    c.fillText(rot, x, yy + f.info * 0.13);
    const wr = c.measureText(`${rot} `).width;
    c.font = `800 ${f.info}px ${FONTE}`;
    c.fillText(val, x + wr, yy);
  });
  y += Math.ceil(p.info.length / p.colunas) * passo;
  if (p.obs) { c.font = `italic 700 ${f.obs}px ${FONTE}`; c.fillText(p.obs, M, y); }

  const yR = H - M * 0.7 - p.hRod;
  retanguloRedondo(c, M, yR, L, p.hRod, mm(0.9));
  c.fillStyle = '#fff';
  c.textBaseline = 'middle';
  c.font = `800 ${f.rotRod}px ${FONTE}`;
  c.fillText('VALIDADE', M + mm(1.3), yR + p.hRod / 2 + f.rotRod * 0.05);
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
