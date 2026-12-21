// Impressão: Bluetooth BLE ou comum direto do navegador, impressora instalada no aparelho, ou app RawBT no Android.
// Linguagens: ESC/POS (impressoras de cupom, como a VT MTP-III), TSPL (etiquetadoras), ZPL (Zebra) e CPCL (portáteis).

const UUID = (x) => `0000${x}-0000-1000-8000-00805f9b34fb`;
// serviço de impressão conhecido -> característica de escrita preferida
const PREFERIDAS = new Map([
  [UUID('18f0'), UUID('2af1')],
  [UUID('ff00'), UUID('ff02')],
  [UUID('ffe0'), UUID('ffe1')],
  [UUID('fff0'), UUID('fff2')],
  [UUID('ae30'), UUID('ae01')],
  [UUID('fee7'), UUID('fec7')],
  ['49535343-fe7d-4ae5-8fa9-9fafd205e455', '49535343-8841-43f4-a8d4-ecbe34729bb3'],
  ['e7810a71-73ae-499d-8c15-faa9aef0c3f2', 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'],
  ['38eb4a80-c570-11e3-9507-0002a5d5c51b', '38eb4a82-c570-11e3-9507-0002a5d5c51b'],
  ['6e400001-b5a3-f393-e0a9-e50e24dcca9e', '6e400002-b5a3-f393-e0a9-e50e24dcca9e'],
]);
const SERVICOS = [...PREFERIDAS.keys(), UUID('ffb0'), UUID('ff10'), UUID('abf0'), UUID('af30'), UUID('ae00'), UUID('fee9'), UUID('ffd0'), UUID('ff80')];

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const comPrazo = (p, ms, msg) => Promise.race([p, new Promise((_, nao) => setTimeout(() => nao(new Error(msg)), ms))]);

export const impressora = {
  disp: null,
  carac: null,
  aoMudar: null,
  get nome() { return this.disp?.name || 'Impressora'; },
  temBluetooth() { return typeof navigator !== 'undefined' && !!navigator.bluetooth; },
  conectada() { return !!(this.carac && this.disp?.gatt?.connected); },

  async escolher() {
    const disp = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICOS });
    await this.ligar(disp);
    return disp;
  },

  // reconecta sem abrir a lista, quando o navegador lembra da impressora
  async lembrar(id) {
    if (!id || !navigator.bluetooth?.getDevices) return false;
    try {
      const disp = (await navigator.bluetooth.getDevices()).find((x) => x.id === id);
      if (!disp) return false;
      await this.ligar(disp);
      return true;
    } catch { return false; }
  },

  async ligar(disp) {
    if (!disp.__ouvindo) {
      disp.addEventListener('gattserverdisconnected', () => this.aoMudar?.());
      disp.__ouvindo = true;
    }
    const srv = await comPrazo(disp.gatt.connect(), 15000, 'A impressora não respondeu. Confira se está ligada e perto do celular.');
    let achada = null;
    for (const s of await srv.getPrimaryServices()) {
      let cs;
      try { cs = await s.getCharacteristics(); } catch { continue; }
      const pref = PREFERIDAS.get(s.uuid);
      for (const c of cs) {
        if (!(c.properties.write || c.properties.writeWithoutResponse)) continue;
        if (pref && c.uuid === pref) { achada = c; break; }
        if (!achada) achada = c;
      }
      if (achada && PREFERIDAS.get(achada.service.uuid) === achada.uuid) break;
    }
    if (!achada) {
      try { disp.gatt.disconnect(); } catch { /* nada */ }
      throw new Error('Conectou, mas a impressora não abriu um canal de impressão. Ela pode ser só Bluetooth clássico: use o RawBT.');
    }
    this.disp = disp;
    this.carac = achada;
    this.aoMudar?.();
  },

  async enviar(bytes, { pacote = 128, pausa = 8, progresso } = {}) {
    if (!this.conectada()) {
      if (!this.disp) throw new Error('Nenhuma impressora conectada.');
      await this.ligar(this.disp);
    }
    const c = this.carac;
    const semResposta = c.properties.writeWithoutResponse && typeof c.writeValueWithoutResponse === 'function';
    const inicio = performance.now();
    for (let i = 0; i < bytes.length; i += pacote) {
      const parte = bytes.slice(i, i + pacote);
      if (semResposta) {
        if (pausa) {
          const falta = inicio + (i / pacote) * pausa - performance.now();
          if (falta > 0) await espera(falta);
        }
        await c.writeValueWithoutResponse(parte);
      } else if (typeof c.writeValueWithResponse === 'function') await c.writeValueWithResponse(parte);
      else await c.writeValue(parte);
      progresso?.(Math.min(1, (i + pacote) / bytes.length));
    }
  },

  desconectar() { try { this.disp?.gatt?.disconnect(); } catch { /* nada */ } },
  async esquecer() {
    this.desconectar();
    try { await this.disp?.forget?.(); } catch { /* nada */ }
    this.disp = null;
    this.carac = null;
    this.aoMudar?.();
  },
};

const SPP = '00001101-0000-1000-8000-00805f9b34fb';
export const serial = {
  porta: null,
  aoMudar: null,
  get nome() { return 'Impressora Bluetooth'; },
  temSerial() { return typeof navigator !== 'undefined' && !!navigator.serial; },
  conectada() { return !!this.porta?.writable; },

  async escolher() {
    const porta = await navigator.serial.requestPort({ filters: [{ bluetoothServiceClassId: SPP }], allowedBluetoothServiceClassIds: [SPP] });
    await this.abrir(porta);
    return porta;
  },

  // A porta já autorizada pode abrir sem mostrar a lista de impressoras.
  async lembrar() {
    if (!this.temSerial()) return false;
    try {
      const portas = await navigator.serial.getPorts();
      const porta = portas.find((p) => p.getInfo().bluetoothServiceClassId === SPP) || portas[0];
      if (!porta) return false;
      await this.abrir(porta);
      return true;
    } catch { return false; }
  },

  async abrir(porta) {
    if (this.porta !== porta && this.conectada()) await this.desconectar();
    this.porta = porta;
    if (!porta.__ouvindo) {
      porta.addEventListener('disconnect', () => { if (this.porta === porta) this.desconectar(); });
      porta.__ouvindo = true;
    }
    if (!porta.writable) {
      const abertura = porta.open({ baudRate: 9600 });
      try {
        await comPrazo(abertura, 15000, 'A impressora não respondeu. Confira se está ligada e pareada no Bluetooth do celular (senha 0000).');
      } catch (e) {
        // Se abrir depois do prazo, fecha para a próxima tentativa começar de novo.
        abertura.then(() => porta.close()).catch(() => {});
        throw e;
      }
    }
    this.aoMudar?.();
  },

  async enviar(bytes, { progresso } = {}) {
    if (!this.conectada()) {
      if (!this.porta) throw new Error('Nenhuma impressora conectada.');
      await this.abrir(this.porta);
    }
    let escritor, falhou = false;
    try {
      escritor = this.porta.writable.getWriter();
      for (let i = 0; i < bytes.length; i += 512) {
        await escritor.ready;
        await escritor.write(bytes.slice(i, i + 512));
        progresso?.(Math.min(1, (i + 512) / bytes.length));
      }
    } catch (e) { falhou = true; throw e; }
    finally {
      escritor?.releaseLock();
      if (falhou) await this.desconectar();
    }
  },

  async desconectar() {
    try { await this.porta?.close(); } catch { /* nada */ }
    this.aoMudar?.();
  },
  async esquecer() {
    await this.desconectar();
    try { await this.porta?.forget?.(); } catch { /* nada */ }
    this.porta = null;
    this.aoMudar?.();
  },
};

// ---------------------------------------------------------------- linguagens
const ascii = (s) => new TextEncoder().encode(s);
export function juntar(partes) {
  const out = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}
function hex(bits) {
  const t = '0123456789ABCDEF';
  let s = '';
  for (const b of bits) s += t[b >> 4] + t[b & 15];
  return s;
}

// Desloca em pontos, inclusive quando x não é um byte inteiro. Mantém a altura da etiqueta.
function deslocar(img, x, y, largura) {
  const saida = new Uint8Array(largura * img.H);
  const coluna = x >> 3, resto = x & 7;
  for (let l = 0; l < img.H - y; l++) {
    for (let b = 0; b < img.bpr && coluna + b < largura; b++) {
      const v = img.bits[l * img.bpr + b], p = (l + y) * largura + coluna + b;
      saida[p] |= v >> resto;
      if (resto && coluna + b + 1 < largura) saida[p + 1] |= v << (8 - resto);
    }
  }
  return saida;
}

function caixaUsada(bits, bpr, H) {
  let cima = H, baixo = -1, esquerda = bpr, direita = -1;
  for (let l = 0; l < H; l++) {
    for (let b = 0; b < bpr; b++) {
      if (!bits[l * bpr + b]) continue;
      cima = Math.min(cima, l); baixo = l;
      esquerda = Math.min(esquerda, b); direita = Math.max(direita, b);
    }
  }
  return baixo < 0 ? null : { cima, baixo, esquerda, direita };
}
function recortar(bits, bpr, caixa, esquerda = caixa.esquerda) {
  const largura = caixa.direita - esquerda + 1, altura = caixa.baixo - caixa.cima + 1;
  const dados = new Uint8Array(largura * altura);
  for (let l = 0; l < altura; l++) {
    const inicio = (caixa.cima + l) * bpr + esquerda;
    dados.set(bits.subarray(inicio, inicio + largura), l * largura);
  }
  return { dados, largura, altura, x: esquerda * 8, y: caixa.cima };
}
function faixasUsadas(bits, bpr, caixa) {
  const faixas = [];
  if (!caixa) return faixas;
  let faixa = null;
  for (let l = caixa.cima; l <= caixa.baixo; l++) {
    const linha = caixaUsada(bits.subarray(l * bpr, (l + 1) * bpr), bpr, 1);
    if (!linha) continue;
    if (!faixa || l - faixa.baixo > 3) {
      faixa = { ...linha, cima: l, baixo: l };
      faixas.push(faixa);
    } else {
      faixa.baixo = l;
      faixa.esquerda = Math.min(faixa.esquerda, linha.esquerda);
      faixa.direita = Math.max(faixa.direita, linha.direita);
    }
  }
  return faixas;
}
function avancar(partes, pontos) {
  for (let r = pontos; r > 0; r -= 255) partes.push(new Uint8Array([0x1b, 0x4a, Math.min(255, r)]));
}

// img: { bits, bpr, W, H } (1 = preto). op: { ling, wmm, hmm, gap, copias, densidade, inverter, avancoMm, gsff, dpm, x, y, cabeca, cabecaMm }
export function montarBytes(img, op) {
  const { bits, bpr, W, H } = img;
  const x = Math.max(0, Math.round(Number(op.x) || 0));
  const y = Math.max(0, Math.min(H, Math.round(Number(op.y) || 0)));
  const copias = Math.max(1, Math.min(99, op.copias | 0));
  const avanco = Number(op.avancoMm) || 0;
  const pontos = Math.round(avanco * op.dpm);
  const escpos = !['tspl', 'zpl', 'cpcl'].includes(op.ling);
  const limite = escpos && op.cabeca ? Math.floor(op.cabeca / 8) : Infinity;
  const largura = Math.min(Math.ceil((x + W) / 8), limite);
  const raster = x || y || largura !== bpr ? deslocar(img, x, y, largura) : bits;
  const caixa = caixaUsada(raster, largura, H);
  const caixas = escpos || op.ling === 'tspl' ? faixasUsadas(raster, largura, caixa) : [];
  const faixas = caixas.map((f) => recortar(raster, largura, f, escpos ? 0 : f.esquerda));
  if (op.ling === 'tspl') {
    // TSPL: no BITMAP o bit 0 imprime preto; por isso inverte (dá para desligar nos ajustes)
    const larguraMm = x > 0 ? op.cabecaMm : op.wmm;
    const offset = avanco > 0 && op.gap > 0 ? `OFFSET ${Number(avanco.toFixed(3))} mm\r\n` : '';
    const feed = avanco > 0 && op.gap === 0 ? `FEED ${pontos}\r\n` : '';
    const partes = [ascii(`SIZE ${larguraMm} mm,${op.hmm} mm\r\nGAP ${op.gap} mm,0 mm\r\nDIRECTION 1,0\r\nREFERENCE 0,0\r\nDENSITY ${op.densidade}\r\n${offset}CLS\r\n`)];
    for (const faixa of faixas) {
      partes.push(ascii(`BITMAP ${faixa.x},${faixa.y},${faixa.largura},${faixa.altura},0,`));
      partes.push(op.inverter ? faixa.dados.map((b) => ~b & 0xff) : faixa.dados);
      partes.push(ascii('\r\n'));
    }
    partes.push(ascii(`${faixas.length ? '' : '\r\n'}PRINT ${copias},1\r\n${feed}`));
    return juntar(partes);
  }
  const corte = caixa && !escpos ? recortar(raster, largura, caixa) : null;
  if (op.ling === 'zpl') {
    const imagem = corte ? `^FO${corte.x},${corte.y}^GFA,${corte.dados.length},${corte.dados.length},${corte.largura},${hex(corte.dados)}^FS` : '';
    return ascii(`^XA^PW${x + W}^LL${H + pontos}^LH0,0${imagem}^PQ${copias}^XZ\r\n`);
  }
  if (op.ling === 'cpcl') {
    const imagem = corte ? `EG ${corte.largura} ${corte.altura} ${corte.x} ${corte.y} ${hex(corte.dados)}\r\n` : '';
    return ascii(`! 0 200 200 ${H + pontos} ${copias}\r\nPAGE-WIDTH ${x + W}\r\n${imagem}FORM\r\nPRINT\r\n`);
  }
  // ESC/POS: mantém a borda esquerda; as linhas brancas viram avanço de papel.
  const partes = [];
  for (let k = 0; k < copias; k++) {
    partes.push(new Uint8Array([0x1b, 0x40]));
    let linha = 0;
    for (const faixa of faixas) {
      avancar(partes, faixa.y - linha);
      for (let y0 = 0; y0 < faixa.altura; y0 += 255) {
        const h = Math.min(255, faixa.altura - y0), w = faixa.largura;
        partes.push(new Uint8Array([0x1d, 0x76, 0x30, 0x00, w & 0xff, w >> 8, h & 0xff, h >> 8]));
        partes.push(faixa.dados.subarray(y0 * w, (y0 + h) * w));
      }
      linha = faixa.y + faixa.altura;
    }
    if (op.gsff) partes.push(new Uint8Array([0x1d, 0x0c]));
    else avancar(partes, (caixa ? H - caixa.baixo - 1 : H) + pontos);
  }
  return juntar(partes);
}

// ---------------------------------------------------------------- outras formas
// Android: o app gratuito RawBT recebe os bytes e manda para impressoras de Bluetooth clássico.
export function viaRawBT(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x2000) s += String.fromCharCode(...bytes.subarray(i, i + 0x2000));
  window.location.href = `intent:base64,${btoa(s)}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
}

// Impressora instalada no computador ou no Android (diálogo de impressão do sistema).
export async function viaSistema(urls, wmm, hmm, avancoMm = 0) {
  const mm = (v) => `${Number(v.toFixed(2))}mm`;
  const area = document.getElementById('areaImpressao');
  area.replaceChildren();
  const st = document.createElement('style');
  st.textContent = `@page { size: ${mm(wmm)} ${mm(hmm + avancoMm)}; margin: 0 }`;
  area.appendChild(st);
  await Promise.all(urls.map((u) => new Promise((ok) => {
    const im = new Image();
    im.onload = ok;
    im.onerror = ok;
    im.style.width = mm(wmm);
    im.style.height = mm(hmm);
    im.src = u;
    area.appendChild(im);
  })));
  window.print();
}

// Faixas separam 3 ou mais linhas brancas; os avanços e as posições preservam cada ponto.
