import { db, novoId, novoCodigo, normal, soData, deISOData, paraISOData, paraLocalDT, deLocalDT, diasEntre, diaSemana, dataCurta, dataHoraCurta, horaCurta, fmtRegra, CONSERVACOES, TIPOS, modosDe, calcular, venceDe, textoVence, situacao, relativo, ativas, maisAntigas, gerarLote, linkEtiqueta, lerLinkEtiqueta, TIPOS_EQUIP, foraDaFaixa, faixaTxt, produtosDaBiblioteca, CATEGORIAS, quandoFalharGravar, TIPOS_ETIQUETAR, ALERGENICOS } from './dados.js';
import { FUSOS, fusoAtual, partes, somarDias, fimDoDia, inicioDoMes, horaDoDia, anoDe, diaSemanaLongo, dataPorExtenso } from './dados.js';
import { hashPin, conferirPin, migrarPins, temPin } from './dados.js';
import { codigoCopia, copiasEmUso, baixasDe } from './dados.js';
import { TAMANHOS, desenhar, desenharTeste, paraBits, pintarBits, fazerQR, colocarNaCabeca } from './etiqueta.js';
import { impressora, serial, montarBytes, viaRawBT, viaSistema, juntar } from './impressora.js';
import { ligarLeitor } from './leitor.js';
import { carregarDemonstracao } from './demo.js';
import { fotosDisponiveis, salvarFoto, lerFoto, todasFotos, apagarFotosAntes, limparFotos, restaurarFotos, comprimirFoto, espacoAcabando } from './fotos.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iniciais = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0];
const moeda = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtKg = (kg) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg`);
const fmtTemp = (v) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} °C`;
const num = (v) => { const n = Number(String(v ?? '').trim().replace(',', '.')); return String(v ?? '').trim() === '' || !Number.isFinite(n) ? null : n; };
const NOMES_LING = { escpos: 'ESC/POS', tspl: 'TSPL', zpl: 'ZPL', cpcl: 'CPCL' };
const FORMAS_IMPRESSAO = { bluetooth: 'Bluetooth BLE', serial: 'Bluetooth (impressora comum)', rawbt: 'App RawBT', sistema: 'Sistema (lento)' };
const DICAS_IMPRESSAO = { bluetooth: 'O mais rápido. Conecte a impressora aqui no app.', serial: 'Para a MTP-III comum: pareie a impressora no Bluetooth do celular (senha 0000) e toque em Conectar.', rawbt: 'Rápido, para impressora de Bluetooth comum no Android.', sistema: 'Mais lento: passa pelo serviço de impressão do aparelho.' };
const VELOCIDADES = { rapida: { pacote: 240, pausa: 0 }, normal: { pacote: 128, pausa: 8 }, segura: { pacote: 20, pausa: 10 } };
const POSICOES = { esquerda: 'à esquerda', centro: 'ao centro', direita: 'à direita' };
const MOTIVOS = { usado: 'Usado', vencido: 'Venceu', estragado: 'Estragou', sobra: 'Sobra descartada', outro: 'Outro motivo' };
const MODELOS = {
  'mtp3-cupom': { ling: 'escpos', papel: 80, tamanho: 'c80', avanco: 15, gsff: false, alinhar: 'esquerda', offX: 0, offY: 0 },
  'mtp3-etiqueta': { ling: 'tspl', papel: 80, tamanho: '50x40', gap: 2, avanco: 0, alinhar: 'esquerda', offX: 0, offY: 0 },
  'mtp3-60x40-dir': { ling: 'tspl', papel: 80, tamanho: '60x40', gap: 2, avanco: 0, alinhar: 'direita', offX: 0, offY: 0 },
};
const icone = (id, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
// confirmação no balcão: vibra e dá um bipe curto
let audio = null;
function confirmar() {
  try { navigator.vibrate?.(70); } catch { /* nada */ }
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sine'; o.frequency.value = 1320; g.gain.setValueAtTime(0.0001, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.16);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.17);
  } catch { /* nada */ }
}
function saudacao() { const h = horaDoDia(new Date()); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }

db.carregar();
await migrarPins().catch(() => {}); // não trava o app se falhar
quandoFalharGravar(() => aviso('Não consegui salvar neste aparelho (memória cheia?).'));
const cfg = () => db.cfg;
const usuario = () => db.equipe.find((m) => m.id === cfg().usuario) || null;
const podeGerenciar = () => !cfg().equipeTrava || !db.equipe.some((m) => m.papel === 'gerente') || usuario()?.papel === 'gerente';
const conferido = (r) => !!(r.verificadoPor && r.verificadoEm);
const antesDeHoje = (data) => !!data && soData(data) < soData(new Date());

// ================================================================ data e hora
let relogio = null, ultimaConferencia = -Infinity, conferindo = null;
function nomeFuso() {
  const f = fusoAtual();
  return f === 'America/Manaus' ? 'Manaus' : FUSOS.find(([v]) => v === f)?.[1].split(' (')[0] || f;
}
function utcCurto(min) {
  const n = Math.abs(min), h = Math.floor(n / 60), m = n % 60;
  return `UTC${min < 0 ? '−' : '+'}${h}${m ? ':' + String(m).padStart(2, '0') : ''}`;
}
function deslocamentoFuso(d) {
  const p = partes(d);
  return Math.round((Date.UTC(p.a, p.m - 1, p.d, p.h, p.mi, p.s) - d.getTime()) / 6e4);
}
function diferencaRelogio() {
  // O tempo decorrido não depende de mudanças no relógio do aparelho.
  return relogio ? relogio.diferenca + Date.now() - relogio.aparelho - (performance.now() - relogio.tempo) : 0;
}
function atrasoRelogio() {
  const dif = diferencaRelogio();
  if (Math.abs(dif) <= 5 * 6e4) return '';
  const min = Math.round(Math.abs(dif) / 6e4), h = Math.floor(min / 60), m = min % 60;
  const tempo = min >= 1440 ? `${Math.floor(min / 1440)} ${min < 2880 ? 'dia' : 'dias'}` : h ? `${h} h${m ? ` ${m} min` : ''}` : `${min} min`;
  return `${tempo} ${dif > 0 ? 'adiantado' : 'atrasado'}`;
}
function fraseRelogio() {
  const atraso = atrasoRelogio();
  return atraso ? `O relógio do tablet está ${atraso}. Acerte a data e a hora do aparelho antes de etiquetar.` : '';
}
function dicaHora() {
  const frase = fraseRelogio();
  return `Hora de ${esc(nomeFuso())}${frase ? `<br><strong class="erro">${esc(frase)}</strong>` : ''}`;
}
function atualizarAvisoHora() {
  const agora = new Date(), aparelho = -agora.getTimezoneOffset();
  const frases = [];
  const doBrasil = /^(America\/(Sao_Paulo|Araguaina|Bahia|Belem|Boa_Vista|Campo_Grande|Cuiaba|Eirunepe|Fortaleza|Maceio|Manaus|Noronha|Porto_Velho|Recife|Rio_Branco|Santarem)|Brazil\/)/.test(Intl.DateTimeFormat().resolvedOptions().timeZone || '');
  if (aparelho !== deslocamentoFuso(agora)) frases.push(`O tablet está com fuso ${doBrasil ? 'de outro estado' : 'de outro país'} (${utcCurto(aparelho)}). As etiquetas usam a hora de ${nomeFuso()}: ${horaCurta(agora)}.`);
  if (fraseRelogio()) frases.push(fraseRelogio());
  const el = $('#avisoHora');
  el.hidden = !frases.length;
  el.innerHTML = frases.length ? `${icone('i-alerta')}<span>${frases.map(esc).join('<br>')}</span><button type="button" data-mais="hora">Ver</button>` : '';
  $$('[data-dica-hora]').forEach((p) => { p.innerHTML = dicaHora(); });
  for (const f of pilha) f.el.__hora?.();
}
async function verificarRelogio(forcar = false) {
  if (conferindo) return conferindo;
  if (!navigator.onLine) { relogio = null; atualizarAvisoHora(); return; }
  if (!forcar && performance.now() - ultimaConferencia < 10 * 6e4) return;
  ultimaConferencia = performance.now();
  conferindo = (async () => {
    try {
      const inicio = performance.now();
      const resposta = await fetch(`./manifest.webmanifest?relogio=${Date.now()}`, { method: 'HEAD', cache: 'no-store' });
      const tempo = performance.now(), agora = Date.now();
      const servidor = Date.parse(resposta.headers.get('Date'));
      relogio = navigator.onLine && resposta.ok && Number.isFinite(servidor) ? { diferenca: agora - (servidor + (tempo - inicio) / 2), aparelho: agora, tempo, em: new Date(servidor + (tempo - inicio) / 2) } : null;
    } catch { relogio = null; }
  })();
  try { await conferindo; } finally { conferindo = null; atualizarAvisoHora(); }
}

// ================================================================ aviso
let tAviso;
function aviso(msg, acao) {
  const el = $('#aviso');
  el.replaceChildren();
  const s = document.createElement('span');
  s.textContent = msg;
  el.appendChild(s);
  if (acao) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = acao.rotulo;
    b.addEventListener('click', () => { el.hidden = true; acao.fn(); });
    el.appendChild(b);
  }
  el.hidden = false;
  clearTimeout(tAviso);
  tAviso = setTimeout(() => { el.hidden = true; }, acao ? 7000 : 4000);
}
function baixar(url, nome) { const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); }
function baixarCSV(nome, linhas) {
  const txt = linhas.map((l) => l.map((c) => { const v = String(c ?? ''); return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`﻿${txt}`], { type: 'text/csv;charset=utf-8' }));
  baixar(url, nome);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ================================================================ telas por cima (voltar do celular fecha)
const pilha = [];

function abrirFolha({ titulo, sobre = '', corpo = '', rodape = '', menu = false, aoFechar }) {
  const el = document.createElement('div');
  el.className = menu ? 'folha folha-menu' : 'folha';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = menu
    ? `<div class="menu-corpo"><h2>${esc(titulo)}</h2>${corpo}</div>`
    : `<div class="folha-corpo"><header class="folha-topo"><button type="button" class="btn-icone" data-fecha aria-label="Voltar"><svg><use href="#i-voltar"/></svg></button><div class="folha-titulo">${sobre ? `<span class="sobre">${esc(sobre)}</span>` : ''}<h2>${esc(titulo)}</h2></div></header><div class="folha-conteudo">${corpo}</div>${rodape ? `<footer class="folha-acoes">${rodape}</footer>` : ''}</div>`;
  document.body.appendChild(el);
  el.addEventListener('click', (ev) => { if (ev.target.closest('[data-fecha]') || (menu && ev.target === el)) fecharFolha(); });
  pilha.push({ el, aoFechar });
  document.body.classList.add('com-folha');
  if (!history.state?.folha) history.pushState({ folha: true }, '');
  return el;
}
function fecharTopo() {
  const f = pilha.pop();
  if (f) { f.el.remove(); try { f.aoFechar?.(); } catch { /* nada */ } }
  if (!pilha.length) document.body.classList.remove('com-folha');
}
// fechar pelo app não mexe no histórico (evita sair do app); o voltar do celular fecha a de cima
function fecharFolha() { fecharTopo(); }
function fecharFolhas() { while (pilha.length) fecharTopo(); }
window.addEventListener('popstate', () => { if (!pilha.length) return; fecharTopo(); if (pilha.length) history.pushState({ folha: true }, ''); });

// ================================================================ impressão
function opcoesDesenho() {
  const i = cfg().imp;
  const t = TAMANHOS[i.tamanho] || TAMANHOS.c80;
  const util = Number(i.papel) === 58 ? 48 : 72;
  return { w: t.continuo ? util : Math.min(t.w, util), h: t.h, wEtiqueta: t.continuo ? util : t.w, continuo: !!t.continuo, dpi: Number(i.dpi) || 203, girar: !!i.girar };
}
function posicaoNaCabeca(o) {
  const i = cfg().imp, dpm = o.dpi / 25.4;
  const cabecaMm = Number(i.papel) === 58 ? 48 : 72;
  const cabeca = Math.round(cabecaMm * dpm / 8) * 8;
  const W = Math.ceil(Math.round(o.w * dpm) / 8) * 8;
  const livre = Math.max(0, cabeca - W);
  const base = i.alinhar === 'direita' ? livre : i.alinhar === 'centro' ? Math.round(livre / 16) * 8 : 0;
  const x = Math.max(0, Math.min(livre, base + Math.round((Number(i.offX) || 0) * dpm)));
  const y = Math.max(0, Math.round((Number(i.offY) || 0) * dpm));
  return { x, y, cabeca, cabecaMm };
}
function opImpressao(o, copias, ling = cfg().imp.ling) {
  const i = cfg().imp;
  return { ling, wmm: o.wEtiqueta, hmm: o.h, gap: o.continuo ? 0 : Number(i.gap) || 0, copias, densidade: Math.max(0, Math.min(15, Number(i.densidade) || 8)), inverter: !!i.inverter, avancoMm: Number(i.avanco) || 0, gsff: !!i.gsff, dpm: o.dpi / 25.4, ...posicaoNaCabeca(o) };
}
function conferirModelo() {
  const i = cfg().imp, m = MODELOS[i.modelo];
  if (m && (['ling', 'tamanho', 'alinhar'].some((k) => i[k] !== m[k]) || Number(i.papel) !== m.papel)) i.modelo = 'outra';
}
function atualizarAjustesImpressao() { pilha.forEach((f) => f.el.__ajustes?.()); }
function aplicarModelo(modelo) {
  const i = cfg().imp;
  i.modelo = modelo;
  Object.assign(i, MODELOS[modelo] || {});
  atualizarAjustesImpressao();
}
function dadosDesenho(e, n) {
  const c = cfg().campos;
  const t = TIPOS[e.tipo] || TIPOS.aberto;
  const linhas = [[t.quando, dataHoraCurta(new Date(e.manip))]];
  if (c.original && e.original && t.usaOriginal) linhas.push(['VAL. ORIGINAL', dataCurta(deISOData(e.original))]);
  if (c.temperatura) linhas.push(['CONSERVAR', CONSERVACOES[e.conservacao]?.temp || '']);
  if (c.lote && e.lote) linhas.push(['LOTE', e.lote]);
  if (c.peso && e.peso) linhas.push(['PESO', e.peso]);
  if (c.marca && e.marca) linhas.push(['MARCA', e.marca]);
  if (c.sif && e.sif) linhas.push(['SIF', e.sif]);
  if (c.local && e.local) linhas.push(['LOCAL', e.local]);
  if (e.fornecedor) linhas.push(['FORNEC.', e.fornecedor]);
  if (c.alergenicos && e.alergenicos?.length) linhas.push(['CONTÉM', e.alergenicos.join(', ').toUpperCase()]);
  if (c.resp && e.resp) linhas.push(['RESP.', e.resp]);
  const selo = e.tipo === 'amostra' ? 'AMOSTRA' : e.tipo === 'descongelando' ? 'DESCONGELANDO' : CONSERVACOES[e.conservacao]?.etiqueta || '';
  return { logo: c.logo ? logoImg : null, estab: c.estab ? cfg().estab.nome : '', selo, produto: e.nome, linhas, obs: c.obs ? e.obs : '', venceRot: t.vence, venceTxt: textoVence(e), qr: c.qr ? fazerQR(linkEtiqueta(e, n)) : null };
}
let logoImg = null;
function carregarLogo(depois) {
  logoImg = null;
  const src = cfg().estab.logo;
  if (!src) return;
  const im = new Image();
  im.onload = () => { logoImg = im; depois?.(); };
  im.src = src;
}
function desenharPrevia(canvas, e, n) {
  desenhar(canvas, dadosDesenho(e, n), opcoesDesenho());
  const img = paraBits(canvas);
  pintarBits(canvas, img);
  return img;
}
function textoSemBluetooth() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return 'O iPhone não deixa site usar Bluetooth. Abra este link no app Bluefy (grátis na App Store).';
  if (/Android/i.test(ua)) return 'Abra este link no Chrome para imprimir por Bluetooth.';
  if (!window.isSecureContext) return 'Abra pelo endereço com https para imprimir por Bluetooth.';
  return 'Este navegador não imprime por Bluetooth. Use o Chrome ou o Edge.';
}
function mensagemErro(e) {
  const m = String(e?.message || '');
  if (e?.name === 'NotFoundError') return /adapter|adaptador/i.test(m) ? 'Ligue o Bluetooth do celular.' : 'Nenhuma impressora escolhida.';
  if (e?.name === 'SecurityError') return 'O navegador bloqueou o Bluetooth nesta página.';
  if (e?.name === 'NetworkError') return 'A impressora desconectou. Ligue de novo e tente outra vez.';
  if (e?.name === 'NotSupportedError') return 'A impressora recusou o comando por Bluetooth.';
  if (e?.name === 'NotAllowedError') return 'O Bluetooth ou a câmera não foram liberados.';
  return m || 'Não deu certo.';
}
function viaImpressao(via = cfg().imp.via) {
  return via === 'serial' && !serial.temSerial() ? (/Android/i.test(navigator.userAgent) ? 'rawbt' : 'bluetooth') : via;
}
function impressoraDaVia(via = viaImpressao()) { return via === 'serial' ? serial : via === 'bluetooth' ? impressora : null; }
function recomendarSerial() { return serial.temSerial() && /Android/i.test(navigator.userAgent) && cfg().imp.modelo.startsWith('mtp3-'); }
function dicaModelo() {
  if (recomendarSerial()) return 'Para a MTP-III, use Bluetooth (impressora comum). Pareie no Bluetooth do celular (senha 0000).';
  return serial.temSerial() ? 'Imprime mais rápido por Bluetooth BLE. Se a impressora não aparecer, use Bluetooth (impressora comum).' : 'Imprime mais rápido por Bluetooth BLE. Se a impressora não aparecer, use o app RawBT.';
}
const conectando = { bluetooth: null, serial: null };
function prepararConexao() {
  const via = viaImpressao(), imp = impressoraDaVia(via);
  if (!imp || imp.conectada() || conectando[via]) return;
  if (via === 'bluetooth' && (!cfg().imp.id || !navigator.bluetooth?.getDevices)) return;
  conectando[via] = imp.lembrar(cfg().imp.id).catch(() => false).finally(() => { conectando[via] = null; });
}
async function garantirConexao(via = viaImpressao()) {
  const imp = impressoraDaVia(via);
  if (imp.conectada()) return;
  if (via === 'bluetooth' && !impressora.temBluetooth()) { const e = new Error(textoSemBluetooth()); e.name = 'SemBluetooth'; throw e; }
  const emAndamento = conectando[via];
  if (emAndamento) await emAndamento;
  if (imp.conectada()) return;
  if (conectando[via]) return garantirConexao(via);
  conectando[via] = (async () => {
    if (via === 'bluetooth' && impressora.disp) { await impressora.ligar(impressora.disp); return; }
    if (!emAndamento && await imp.lembrar(cfg().imp.id)) return;
    if (via === 'serial' && navigator.userActivation?.isActive === false) throw new Error('Toque em Conectar para escolher a impressora.');
    const disp = await imp.escolher();
    if (via === 'bluetooth') { cfg().imp.id = disp.id; db.salvar('cfg'); }
  })().finally(() => { conectando[via] = null; });
  return conectando[via];
}
async function conectarManual(via = viaImpressao()) {
  const imp = impressoraDaVia(via);
  if (!imp) { telaImpressora(); return false; }
  if (via === 'bluetooth' && !impressora.temBluetooth()) { aviso(textoSemBluetooth()); return false; }
  try {
    const emAndamento = conectando[via];
    if (emAndamento) await emAndamento;
    if (!emAndamento || !imp.conectada()) {
      if (via === 'serial' && navigator.userActivation?.isActive === false) throw new Error('Toque em Conectar para escolher a impressora.');
      if (via === 'bluetooth' && impressora.conectada()) impressora.desconectar();
      conectando[via] = imp.escolher().finally(() => { conectando[via] = null; });
      const disp = await conectando[via];
      if (via === 'bluetooth') cfg().imp.id = disp.id;
    }
    db.salvar('cfg');
    aviso(`Conectada: ${imp.nome}`);
    return true;
  } catch (e) { aviso(mensagemErro(e)); return false; }
  finally { atualizarTopo(); }
}
async function enviarBluetooth(bytes, botao, outras, via = 'bluetooth') {
  const imp = impressoraDaVia(via);
  const texto0 = botao ? botao.innerHTML : '';
  const mostra = (t) => { if (botao) { botao.disabled = true; botao.textContent = t; } };
  try {
    mostra('Conectando…');
    await garantirConexao(via);
    mostra('Imprimindo…');
    await imp.enviar(bytes, { pacote: Number(cfg().imp.pacote) || 128, pausa: Number(cfg().imp.pausa) || 0, progresso: (f) => mostra(`Imprimindo ${Math.round(f * 100)}%`) });
    confirmar();
    return true;
  } catch (e) {
    aviso(mensagemErro(e), outras ? { rotulo: 'Outras formas', fn: () => abrirOutras(outras) } : null);
    return false;
  } finally {
    if (botao) { botao.disabled = false; botao.innerHTML = texto0; }
    atualizarTopo();
  }
}
function podeRawBT() {
  if (/Android/i.test(navigator.userAgent)) return true;
  aviso('O RawBT só existe no Android.');
  return false;
}
function escolherVia(via) {
  if (via === 'rawbt' && !podeRawBT()) return false;
  if (via === 'serial' && !serial.temSerial()) return false;
  cfg().imp.via = via;
  db.salvar('cfg');
  atualizarAjustesImpressao();
  atualizarTopo();
  prepararConexao();
  return true;
}
function avisoImpressao(msg, modo) {
  if (modo === 'sistema' && /Android/i.test(navigator.userAgent)) aviso('Pelo sistema do Android é lento. Imprima direto.', { rotulo: 'Como?', fn: abrirImprimirRapido });
  else if (msg) aviso(msg);
}
function imagensImpressao(cv, op) {
  const posicionado = colocarNaCabeca(cv, op.x, op.y);
  return { urls: Array(op.copias).fill(posicionado.toDataURL('image/png')), wmm: posicionado.width / op.dpm, hmm: posicionado.height / op.dpm, avancoMm: op.avancoMm };
}
async function enviarImpressao({ bytes, imagens, botao, modo = cfg().imp.via, outras }) {
  modo = viaImpressao(modo);
  if (modo === 'rawbt') {
    if (!podeRawBT()) return false;
    viaRawBT(bytes);
    return true;
  }
  if (modo === 'sistema' || modo === 'imagem') {
    try {
      const p = typeof imagens === 'function' ? imagens() : imagens;
      if (modo === 'imagem') p.urls.forEach((u, n) => baixar(u, `etiqueta-${n + 1}.png`));
      else {
        await viaSistema(p.urls, p.wmm, p.hmm, p.avancoMm);
        avisoImpressao('', modo);
      }
      return true;
    } catch (e) { aviso(mensagemErro(e)); return false; }
  }
  return enviarBluetooth(bytes, botao, outras, modo);
}
function copiasParaImprimir(e, n) {
  if (n) return [n];
  return Array.from({ length: e.qtd || 1 }, (_, i) => i + 1).filter((i) => !e.baixa && !e.baixas?.[i]);
}
function prepararImpressao(e, copias, modo) {
  const o = opcoesDesenho();
  const cv = document.createElement('canvas');
  const porCopia = cfg().campos.qr && e.qtd > 1;
  let imagens;
  const bytes = juntar((porCopia ? copias : [null]).map((n) => {
    const img = desenharPrevia(cv, e, n), op = opImpressao(o, porCopia ? 1 : copias.length);
    if (modo === 'sistema' || modo === 'imagem') {
      const pagina = imagensImpressao(cv, op);
      imagens ||= { ...pagina, urls: [] };
      imagens.urls.push(...pagina.urls);
    }
    return montarBytes(img, op);
  }));
  return { bytes, imagens };
}
async function imprimirRegistro(e, qtd, modo = cfg().imp.via, botao, outras) {
  const copias = Array.isArray(qtd) ? qtd : Array.from({ length: qtd }, (_, i) => i + 1);
  if (!copias.length) { aviso('Nenhuma cópia em uso.'); return false; }
  if (modo === 'imagem' && (!cfg().campos.qr || e.qtd <= 1)) {
    const cv = document.createElement('canvas');
    desenharPrevia(cv, e);
    baixar(cv.toDataURL('image/png'), `etiqueta-${normal(e.nome).replace(/[^a-z0-9]+/g, '-')}.png`);
    return true;
  }
  const trabalho = prepararImpressao(e, copias, modo);
  return enviarImpressao({ ...trabalho, botao, modo, outras: outras || ((m) => imprimirRegistro(e, copias, m, botao)) });
}
async function imprimirTeste(ling, botao, modo = cfg().imp.via) {
  const o = opcoesDesenho();
  const t = TAMANHOS[cfg().imp.tamanho] || TAMANHOS.c80;
  const cv = document.createElement('canvas');
  const tamanho = t.continuo ? `Bobina ${o.w} mm` : `${t.w} × ${t.h} mm`;
  desenharTeste(cv, o, [NOMES_LING[ling], `${tamanho} · ${POSICOES[cfg().imp.alinhar] || POSICOES.esquerda} · ${o.dpi} dpi`, `Porto Etiquetas · ${dataHoraCurta(new Date())}`]);
  const img = paraBits(cv), op = opImpressao(o, 1, ling);
  pintarBits(cv, img);
  const bytes = montarBytes(img, op);
  if (await enviarImpressao({ bytes, imagens: () => imagensImpressao(cv, op), botao, modo, outras: (m) => imprimirTeste(ling, botao, m) })) avisoImpressao(`Teste em ${NOMES_LING[ling]} enviado. Saiu legível? Essa é a linguagem da impressora.`, modo);
}
function abrirOutras(fn) {
  const el = abrirFolha({ titulo: 'Outras formas de imprimir', menu: true, corpo: `
    ${serial.temSerial() ? `<button type="button" class="menu-item" data-modo="serial"><strong>Bluetooth (impressora comum)</strong><span>Pareie no Bluetooth do celular (senha 0000).</span></button>` : ''}
    <button type="button" class="menu-item" data-modo="rawbt"><strong>App RawBT (Android)</strong><span>Rápido, para impressora de Bluetooth comum.</span></button>
    <button type="button" class="menu-item" data-modo="sistema"><strong>Impressora instalada</strong><span>Mais lento: passa pelo serviço de impressão do Android.</span></button>
    <button type="button" class="menu-item" data-modo="imagem"><strong>Salvar a imagem da etiqueta</strong><span>Para imprimir pelo app do fabricante.</span></button>
    <button type="button" class="btn btn-sec" data-fecha>Cancelar</button>` });
  $$('[data-modo]', el).forEach((b) => b.addEventListener('click', () => { fecharFolha(); fn(b.dataset.modo); }));
}
function abrirImprimirRapido() {
  const temSerial = serial.temSerial();
  const el = abrirFolha({ titulo: 'Imprimir mais rápido', corpo: `
    <p class="dica" id="rapidaAtual" aria-live="polite"></p>
    <div class="bloco"><p>1. Bluetooth BLE: ligue a impressora, toque em Conectar e escolha a MTP-3 na lista.</p><button type="button" class="btn btn-pri" id="rapidaConectar">Conectar</button></div>
    ${temSerial ? `<div class="bloco"><p>2. A impressora não aparece na lista do BLE? Ela é de Bluetooth comum. Pareie no Bluetooth do celular (senha 0000) e toque em Usar Bluetooth comum.</p><button type="button" class="btn btn-pri" id="rapidaSerial">Usar Bluetooth comum</button></div>` : ''}
    <div class="bloco"><p>${temSerial ? 'Não funcionou? Use o app RawBT. Instale o app (grátis), pareie a impressora nele e toque em Usar RawBT.' : '2. A impressora não aparece na lista? Ela é de Bluetooth comum. Instale o app RawBT (grátis), pareie a impressora nele e toque em Usar RawBT.'}</p><div class="linha-botoes"><a class="btn btn-sec" href="https://play.google.com/store/apps/details?id=ru.a402d.rawbtprinter" target="_blank" rel="noopener noreferrer">Baixar o RawBT</a><button type="button" class="btn btn-pri" id="rapidaRawBT">Usar RawBT</button></div></div>
    <p class="dica">3. Evite Imprimir pelo sistema: funciona, mas demora.</p>` });
  el.__ajustes = () => { $('#rapidaAtual', el).textContent = `Forma atual: ${FORMAS_IMPRESSAO[viaImpressao()]}`; };
  el.__ajustes();
  $('#rapidaConectar', el).addEventListener('click', async () => {
    if (await conectarManual('bluetooth')) { escolherVia('bluetooth'); aviso('Bluetooth BLE escolhido. Pronto para imprimir.'); }
  });
  $('#rapidaSerial', el)?.addEventListener('click', async () => {
    if (await conectarManual('serial')) { escolherVia('serial'); aviso('Bluetooth comum escolhido. Pronto para imprimir.'); }
  });
  $('#rapidaRawBT', el).addEventListener('click', () => { if (escolherVia('rawbt')) aviso('App RawBT escolhido para imprimir.'); });
}

// ================================================================ topo e selos
function atualizarTopo() {
  const u = usuario();
  $('#topoEstab').textContent = cfg().estab.nome || 'Porto Balanças';
  const bu = $('#btnUsuario');
  bu.setAttribute('aria-label', u ? 'Trocar usuário, atual ' + u.nome : 'Escolher usuário');
  bu.hidden = !db.equipe.length;
  $('#avatarTopo').textContent = u ? iniciais(u.nome) : '?';
  $('#nomeTopo').textContent = u ? primeiroNome(u.nome) : 'Quem é você?';
  const imp = impressoraDaVia(), ligada = !!imp?.conectada();
  $('#btnImpressora').classList.toggle('ligada', ligada);
  $('#btnImpressora').setAttribute('aria-label', ligada ? `${imp.nome} conectada` : 'Conectar impressora');
  const agora = new Date();
  const n = ativas().filter((e) => ['vencido', 'hoje'].includes(situacao(e, agora))).length;
  $('#selo').hidden = !n;
  $('#selo').textContent = n > 99 ? '99+' : String(n);
  const p = pendencias().length;
  $('#seloControles').hidden = !p;
  $('#seloControles').textContent = String(p);
  atualizarAvisoHora();
}
function pendencias() {
  const agora = new Date();
  const lista = [];
  const faltam = db.equipamentos.map((eq) => ({ eq, f: Math.max(0, (eq.vezes || 1) - db.temperaturas.filter((t) => t.equipId === eq.id && diasEntre(new Date(t.em), agora) === 0).length) })).filter((x) => x.f > 0);
  if (faltam.length) lista.push({ tipo: 'temperaturas', titulo: 'Registrar temperaturas', sub: faltam.map((x) => `${x.eq.nome}: falta${x.f > 1 ? 'm' : ''} ${x.f}`).join(' · ') });
  for (const ck of db.checklists.filter((c) => c.diario)) {
    if (!db.execucoes.some((x) => x.checklistId === ck.id && diasEntre(new Date(x.em), agora) === 0)) lista.push({ tipo: 'checklists', titulo: ck.nome, sub: 'Checklist de hoje ainda não feito' });
  }
  return lista;
}
function perdasNoPeriodo(ini, fim) {
  let n = 0, kg = 0, valor = 0;
  for (const e of db.etiquetas) {
    for (const baixa of baixasDe(e)) {
      if (baixa.motivo === 'usado') continue;
      const d = new Date(baixa.em);
      if (d < ini || d > fim) continue;
      n++;
      const k = Number(baixa.pesoKg) || 0;
      kg += k;
      const p = db.produtos.find((x) => x.id === e.produtoId);
      if (p?.custoKg && k) valor += k * p.custoKg;
    }
  }
  return { n, kg, valor };
}

// ================================================================ navegação
let abaAtual = 'inicio';
function irPara(aba) {
  if (aba !== 'inicio') filtroInicio = '';
  abaAtual = aba;
  $$('.abas button').forEach((b) => {
    const ativa = b.dataset.aba === aba;
    b.classList.toggle('ativa', ativa);
    if (ativa) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  $$('.aba').forEach((s) => { s.hidden = s.id !== `aba-${aba}`; });
  renderAba();
  window.scrollTo(0, 0);
}
function renderAba() {
  ({ inicio: renderInicio, etiquetar: renderEtiquetar, validades: renderValidades, controles: renderControles, mais: renderMais })[abaAtual]();
  atualizarTopo();
}

// ================================================================ início
function itemEtiqueta(e) {
  const st = e.baixa ? 'baixa' : situacao(e);
  const t = TIPOS[e.tipo] || TIPOS.aberto;
  const emUso = copiasEmUso(e);
  const meta = [t.nome, CONSERVACOES[e.conservacao]?.nome, e.lote && `Lote ${e.lote}`, e.peso, e.resp, e.qtd > 1 && emUso > 0 && emUso < e.qtd && `${emUso} de ${e.qtd} em uso`].filter(Boolean).map(esc).join(' · ');
  const cor = { vencido: 'vermelho', hoje: 'ambar', amanha: 'amarelo', depois: '' }[st] || '';
  const rotulo = { vencido: 'Vencido', hoje: 'Vence hoje', amanha: 'Amanhã' }[st];
  const selo = e.baixa
    ? `<span class="badge-suave ${e.baixa.motivo === 'usado' ? 'verde' : 'vermelho'}">${esc(MOTIVOS[e.baixa.motivo] || 'Baixa')}</span>`
    : `<span class="badge-suave ${cor}">${rotulo ? `${rotulo} · ` : ''}${esc(textoVence(e))}</span>`;
  const acoes = e.baixa
    ? `<button type="button" class="btn-xs" data-desfazer="${e.id}">Voltar para em uso</button>`
    : `<button type="button" class="btn-xs" data-usado="${e.id}">${icone('i-check')}Usado</button><button type="button" class="btn-xs perigo" data-descartar="${e.id}">${icone('i-lixo')}Descartar</button><button type="button" class="btn-xs" data-reimprimir="${e.id}">${icone('i-impressora')}Reimprimir</button>`;
  return `<div class="item"><button type="button" class="item-toque" data-detalhe="${e.id}"><span class="item-nome">${esc(e.nome)}</span><span class="item-meta">${meta}${e.baixa ? '' : ` · ${esc(relativo(e))}`}</span></button><div class="item-lado">${selo}<div class="item-acoes">${acoes}</div></div></div>`;
}
let filtroInicio = '';
function renderInicio() {
  const agora = new Date();
  const at = ativas();
  const cont = (st) => at.filter((e) => situacao(e, agora) === st).length;
  const vencidos = cont('vencido'), hoje = cont('hoje'), amanha = cont('amanha');
  const semana = Array.from({ length: 7 }, (_, i) => {
    const dia = somarDias(agora, -6 + i);
    return { dia, total: 0 };
  });
  for (const e of db.etiquetas) {
    if (!e.impressoEm) continue;
    const registro = semana[6 - diasEntre(new Date(e.impressoEm), agora)];
    if (registro) registro.total += e.qtd || 1;
  }
  const maximo = Math.max(1, ...semana.map(d => d.total));
  const impressasHoje = semana[6].total;
  const pend = pendencias();
  const pTemp = pend.find((p) => p.tipo === 'temperaturas');
  const pCheck = pend.filter((p) => p.tipo === 'checklists');
  const perdas = perdasNoPeriodo(inicioDoMes(agora), agora);
  const u = usuario();
  const recentes = [...db.etiquetas].sort((a, b) => String(b.impressoEm).localeCompare(String(a.impressoEm))).slice(0, 4);
  const rotina = (simbolo, titulo, detalhe, destino) => `
    <button type="button" class="rotina" ${destino}>
      ${icone(simbolo)}<span><strong>${titulo}</strong><small>${esc(detalhe)}</small></span>${icone('i-seta-diag')}
    </button>`;
  const data = dataPorExtenso(agora, { weekday: 'long', day: 'numeric', month: 'long' });
  const periodos = [
    ['vencido', vencidos, vencidos === 1 ? 'Vencido' : 'Vencidos'],
    ['hoje', hoje, hoje === 1 ? 'Vence hoje' : 'Vencem hoje'],
    ['amanha', amanha, 'Amanhã'],
  ];
  const fila = at.filter(e => filtroInicio ? situacao(e, agora) === filtroInicio : situacao(e, agora) !== 'depois')
    .sort((a, b) => venceDe(a) - venceDe(b));
  const linha = (e) => {
    const st = situacao(e, agora);
    const legenda = { vencido: 'Vencido', hoje: 'Hoje', amanha: 'Amanhã' }[st];
    return `<button type="button" class="registro" data-detalhe="${esc(e.id)}">
      <span><strong>${esc(e.nome)}</strong><small>${esc([CONSERVACOES[e.conservacao]?.nome, e.lote && 'Lote ' + e.lote].filter(Boolean).join(' · '))}</small></span>
      <span class="prazo ${st}">${legenda}</span>${icone('i-seta')}
    </button>`;
  };
  $('#aba-inicio').innerHTML = `
    <div class="contexto">
      <h1>${saudacao()}${u ? ', ' + esc(primeiroNome(u.nome)) : ''}</h1>
      <span>${data}</span>
      ${cfg().demo ? '<small>Demo</small>' : ''}
    </div>
    <section class="volume" aria-label="Impressões">
      <div class="turno">
        <span class="legenda">Impressões de hoje</span>
        <div><b>${impressasHoje}</b> ${impressasHoje === 1 ? 'etiqueta' : 'etiquetas'}</div>
        <button type="button" data-ir="etiquetar">${icone('i-adic')} Nova etiqueta</button>
      </div>
      <div class="grafico">
        <span class="legenda">Últimos 7 dias</span>
        <div class="barras">${semana.map(({dia, total}) => `
          <div><b>${total}</b><i style="height:${total / maximo * 64}px"></i>
          <span>${dataPorExtenso(dia, { weekday: 'short' }).slice(0, 3)}</span></div>`).join('')}
        </div>
      </div>
    </section>
    <div class="via">
      <button type="button" data-buscar>${icone('i-busca')} Buscar produto</button>
      <button type="button" data-acao="ler-qr">${icone('i-qr')} Ler etiqueta</button>
    </div>
    <div class="bancada">
    <section>
      <h2 class="secao">Validades <button type="button" data-ir="validades">Ver todas ${icone('i-seta-dir')}</button></h2>
      <div class="periodos" role="group" aria-label="Filtrar por validade">
        ${periodos.map(([st, n, nome]) => `<button type="button" class="${st}" data-prazo="${st}" aria-pressed="${filtroInicio === st}"><b>${String(n).padStart(2, '0')}</b><span>${nome}</span></button>`).join('')}
      </div>
      <div class="fila" aria-live="polite">
        ${fila.slice(0, 4).map(linha).join('') || '<p>Nenhum produto neste período.</p>'}
        ${fila.length > 4 ? '<button class="abrir-lista" type="button" data-ir="validades">Conferir lista completa ' + icone('i-seta-dir') + '</button>' : ''}
      </div>
    </section>
    <section>
    <h2 class="secao">Impressão rápida <button type="button" data-ir="etiquetar">Catálogo ${icone('i-seta-dir')}</button></h2>
    <div class="frequentes">${produtosFrequentes()}</div>
    <button type="button" class="lote" data-acao="producao">
      ${icone('i-producao')}<span><strong>Impressão em lote</strong>Selecionar vários produtos</span>${icone('i-seta-dir')}
    </button>
    </section>
    </div>
    <h2 class="secao">Controles da cozinha</h2>
    <div class="rotinas">
      ${rotina('i-termometro', 'Temperaturas', pTemp ? pTemp.sub : 'Sem pendências', 'data-ir="controles" data-controle="temperaturas"')}
      ${rotina('i-lista', 'Checklists', pCheck.length ? `${pCheck.length} ${pCheck.length === 1 ? 'pendente' : 'pendentes'} hoje` : 'Sem pendências', 'data-ir="controles" data-controle="checklists"')}
      ${rotina('i-caminhao', 'Recebimento', 'Conferir entrega', 'data-acao="recebimento"')}
      ${rotina('i-relatorio', 'Relatórios', 'Consultar e exportar', 'data-mais="relatorios"')}
    </div>
    <div class="historico"><section>
    <h2 class="secao">Perdas no mês</h2>
    <button type="button" class="cartao-linha" data-mais="relatorios">${icone('i-relatorio')}<div><strong>${perdas.valor ? moeda(perdas.valor) : `${perdas.n} ${perdas.n === 1 ? 'descarte' : 'descartes'}`}</strong><span>${perdas.n} ${perdas.n === 1 ? 'item descartado' : 'itens descartados'}${perdas.kg ? ` · ${fmtKg(perdas.kg)}` : ''}</span></div>${icone('i-seta')}</button>
    </section><section><h2 class="secao">Últimas etiquetas ${recentes.length ? '<button type="button" data-ir="validades">Ver todas</button>' : ''}</h2>
    ${recentes.length ? `<div class="lista">${recentes.map(itemEtiqueta).join('')}</div>` : '<div class="vazio"><p class="vazio-titulo">Nenhuma etiqueta ainda</p><p>Toque em Etiquetar, escolha o produto e imprima.</p></div>'}</section></div>`;
}

// ================================================================ etiquetar
let filtroCat = '';
function usoRecente() {
  const n = new Map();
  const limite = Date.now() - 30 * 864e5;
  for (const e of db.etiquetas) if (Date.parse(e.impressoEm) > limite) n.set(e.produtoId, (n.get(e.produtoId) || 0) + 1);
  return n;
}
const chipsRegras = (p) => ['resfriado', 'congelado', 'ambiente'].filter((k) => p.regras?.[k]).map((k) => `<span class="chip ${k}">${CONSERVACOES[k].nome} · ${fmtRegra(p.regras[k])}</span>`).join('');
function produtosFrequentes() {
  const uso = usoRecente();
  const produtos = [...db.produtos].sort((a, b) => (uso.get(b.id) || 0) - (uso.get(a.id) || 0)
    || a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, 4);
  return produtos.map(p => {
    const modo = modosDe(p, p.tipo === 'preparado' ? 'preparado' : 'aberto')[0];
    const detalhe = modo ? CONSERVACOES[modo[0]].nome + ' · ' + fmtRegra(modo[1]) : p.categoria;
    return `<div class="frequente">
      <button type="button" data-produto="${esc(p.id)}"><strong>${esc(p.nome)}</strong><small>${esc(detalhe)}</small></button>
      <button type="button" class="rapido" data-rapido="${esc(p.id)}" aria-label="Imprimir etiqueta de ${esc(p.nome)} agora">${icone('i-impressora')}</button>
    </div>`;
  }).join('') || '<button type="button" class="abrir-lista" data-ir="etiquetar">Cadastrar primeiro produto</button>';
}
function renderEtiquetar() {
  const termo = normal($('#busca').value.trim());
  const cats = [...new Set(db.produtos.map((p) => p.categoria || 'Outros'))].sort((a, b) => CATEGORIAS.indexOf(a) - CATEGORIAS.indexOf(b));
  if (filtroCat && !cats.includes(filtroCat)) filtroCat = '';
  $('#filtroCategorias').innerHTML = cats.length > 1 ? [['', 'Todos'], ...cats.map((c) => [c, c])].map(([v, n]) => `<button type="button" class="chip-filtro" data-cat="${esc(v)}" aria-pressed="${v === filtroCat}">${esc(n)}</button>`).join('') : '';
  const uso = usoRecente();
  const lista = db.produtos
    .filter((p) => (!filtroCat || p.categoria === filtroCat) && (!termo || normal(p.nome).includes(termo) || normal(p.categoria).includes(termo)))
    .sort((a, b) => (uso.get(b.id) || 0) - (uso.get(a.id) || 0) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const g = $('#gradeEtq');
  if (!db.produtos.length) {
    g.innerHTML = `<div class="vazio"><p class="vazio-titulo">Nenhum produto cadastrado</p><p>Comece com a lista sugerida de ${produtosDaBiblioteca().length} itens de cozinha e ajuste os prazos, ou cadastre os seus.</p><div class="vazio-acoes"><button type="button" class="btn btn-pri" data-acao="biblioteca">Usar a lista sugerida</button><button type="button" class="btn btn-sec" data-acao="novo-produto">Cadastrar produto</button></div></div>`;
    return;
  }
  g.innerHTML = lista.map((p) => {
    const ks = ['resfriado', 'congelado', 'ambiente'].filter((k) => p.regras?.[k]);
    const prazo = ks.map((k) => `<span class="pz" title="${CONSERVACOES[k].nome}">${icone('c-' + k, 'ic-c')}${fmtRegra(p.regras[k])}</span>`).join('<i class="sep"></i>');
    return `<div class="linha-produto ${ks[0] || ''}"><button type="button" class="lp-toque" data-produto="${p.id}"><span class="lp-nome">${esc(p.nome)}</span><span class="lp-grupo">${esc(p.categoria)}</span><span class="lp-prazo">${prazo}</span></button><button type="button" class="rapido" data-rapido="${p.id}" aria-label="Imprimir etiqueta de ${esc(p.nome)} agora"><svg><use href="#i-impressora"/></svg></button></div>`;
  }).join('')
    || `<p class="sem-resultado">Nenhum produto com esse nome. <button type="button" class="link" data-acao="novo-produto" data-nome="${esc($('#busca').value.trim())}">Cadastrar</button></p>`;
}

let rasc = null;
function abrirNovaEtiqueta(p) {
  prepararConexao();
  const tipo = p.tipo === 'preparado' ? 'preparado' : 'aberto';
  rasc = { p, tipo, conservacao: null, qtd: 1, codigo: novoCodigo(), resp: usuario()?.nome || cfg().ultimoResp || '' };
  const c = cfg().campos;
  const el = abrirFolha({ titulo: p.nome, sobre: p.categoria, aoFechar: () => { rasc = null; }, corpo: `
    <div class="segmento" id="etqTipo" role="group" aria-label="Tipo de etiqueta">${TIPOS_ETIQUETAR.map((k) => `<button type="button" data-tipo="${k}" aria-pressed="${k === tipo}">${TIPOS[k].nome}</button>`).join('')}</div>
    <fieldset class="campo"><legend>Como vai ser guardado</legend><div class="opcoes" id="etqConserv"></div></fieldset>
    <label class="campo"><span id="rotQuando">Aberto em</span><input id="etqManip" type="datetime-local" aria-describedby="etqDataDica"></label>
    <p class="dica" id="etqDataDica" hidden>Data antes de hoje: vai pedir o PIN do gerente.</p>
    <p class="dica" data-dica-hora>${dicaHora()}</p>
    <label class="campo" id="campoOriginal"><span>Validade da embalagem <em>se vencer antes, vale ela</em></span><input id="etqOriginal" type="date"></label>
    <details class="bloco avancado" id="etqMais"><summary>Lote, peso e mais detalhes</summary>
    <div class="duas">
      <div class="campo"><label for="etqLote">Lote</label><span class="com-botao"><input id="etqLote" maxlength="20" placeholder="Opcional"><button type="button" class="btn-mini" id="btnGerarLote">Gerar</button></span></div>
      ${c.peso ? '<label class="campo"><span>Peso</span><input id="etqPeso" maxlength="12" placeholder="Ex.: 500 g"></label>' : ''}
    </div>
    ${c.marca || c.sif ? `<div class="duas">${c.marca ? `<label class="campo"><span>Marca ou fabricante</span><input id="etqMarca" maxlength="20" value="${esc(p.marca || '')}" aria-describedby="etqMarcaDica"><small class="dica" id="etqMarcaDica" hidden>A vigilância pede a marca no produto aberto.</small></label>` : ''}${c.sif ? `<label class="campo"><span>SIF</span><input id="etqSif" maxlength="14" value="${esc(p.sif || '')}"></label>` : ''}</div>` : ''}
    ${c.local ? '<label class="campo"><span>Onde fica guardado</span><input id="etqLocal" maxlength="20" placeholder="Ex.: Geladeira 2"></label>' : ''}
    </details>
    <div class="campo"><span>Responsável</span>${db.equipe.length ? `<div class="pessoas" id="etqPessoas">${db.equipe.map((m) => `<button type="button" class="pessoa" data-pessoa="${esc(m.nome)}" aria-pressed="${m.nome === rasc.resp}"><span class="avatar">${esc(iniciais(m.nome))}</span>${esc(m.nome)}</button>`).join('')}</div>` : `<input id="etqResp" maxlength="18" placeholder="Quem está etiquetando" value="${esc(rasc.resp)}">`}</div>
    <div id="etqPvps"></div>
    <div id="resultado" class="resultado" aria-live="polite"></div>
    <div class="previa"><canvas id="previa" aria-label="Prévia da etiqueta"></canvas></div>`,
  rodape: '<div class="contador" role="group" aria-label="Quantidade"><button type="button" data-qtd="-1" aria-label="Menos uma">−</button><output id="etqQtd">1</output><button type="button" data-qtd="1" aria-label="Mais uma">+</button></div><button type="button" class="btn btn-pri btn-grande" id="btnImprimir">Imprimir</button><button type="button" class="btn-icone btn-mais" id="btnOutras" aria-label="Outras formas de imprimir">⋯</button>' });
  $('#etqManip', el).value = paraLocalDT(new Date());
  montarConservacao(el);
  el.addEventListener('input', () => atualizarEtiqueta(el));
  el.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-tipo]');
    if (t) { rasc.tipo = t.dataset.tipo; $$('[data-tipo]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === t))); montarConservacao(el); return; }
    const k = ev.target.closest('[data-conserv]');
    if (k) { rasc.conservacao = k.dataset.conserv; $$('[data-conserv]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === k))); atualizarEtiqueta(el); return; }
    const pe = ev.target.closest('[data-pessoa]');
    if (pe) { rasc.resp = pe.dataset.pessoa; $$('[data-pessoa]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === pe))); atualizarEtiqueta(el); return; }
    const q = ev.target.closest('[data-qtd]');
    if (q) { rasc.qtd = Math.max(1, Math.min(50, rasc.qtd + Number(q.dataset.qtd))); $('#etqQtd', el).value = String(rasc.qtd); atualizarEtiqueta(el); }
  });
  $('#btnGerarLote', el).addEventListener('click', () => { $('#etqLote', el).value = gerarLote(); atualizarEtiqueta(el); });
  $('#btnImprimir', el).addEventListener('click', () => imprimirRascunho(el));
  $('#btnOutras', el).addEventListener('click', () => abrirOutras((m) => imprimirRascunho(el, m)));
}
function montarConservacao(el) {
  const modos = modosDe(rasc.p, rasc.tipo);
  if (!modos.some(([k]) => k === rasc.conservacao)) rasc.conservacao = modos[0]?.[0] || 'resfriado';
  $('#etqConserv', el).innerHTML = modos.map(([k, r]) => `<button type="button" class="opcao" data-conserv="${k}" aria-pressed="${k === rasc.conservacao}"><strong>${CONSERVACOES[k].nome}</strong><span>${fmtRegra(r)}${rasc.tipo === 'amostra' ? ' guardada' : rasc.tipo === 'descongelando' ? ' na geladeira' : ' depois de aberto'}</span></button>`).join('')
    || '<p class="dica">Este produto não tem prazo para esse tipo. Edite o produto.</p>';
  const t = TIPOS[rasc.tipo];
  $('#rotQuando', el).textContent = { aberto: 'Aberto em', preparado: 'Preparado em', descongelando: 'Começou a descongelar em', amostra: 'Coletada em' }[rasc.tipo];
  $('#campoOriginal', el).hidden = !t.usaOriginal;
  atualizarEtiqueta(el);
}
function lerRascunho(el) {
  const p = rasc.p;
  const lido = deLocalDT($('#etqManip', el).value);
  const manip = lido || new Date();
  const modos = modosDe(p, rasc.tipo);
  const regra = (modos.find(([k]) => k === rasc.conservacao) || modos[0] || [null, { v: 0, u: 'd' }])[1];
  const original = TIPOS[rasc.tipo].usaOriginal ? deISOData($('#etqOriginal', el).value) : null;
  const { vence, unidade, porOriginal } = calcular(manip, regra, original);
  const v = (id) => $(id, el)?.value.trim() ?? '';
  return { p, ok: !!lido, manip, regra, original, vence, unidade, porOriginal, lote: v('#etqLote'), peso: v('#etqPeso'), marca: $('#etqMarca', el) ? v('#etqMarca') : p.marca || '', sif: $('#etqSif', el) ? v('#etqSif') : p.sif || '', local: v('#etqLocal'), resp: db.equipe.length ? rasc.resp : v('#etqResp'), qtd: rasc.qtd };
}
function registroDe(r) {
  return { id: novoId(), codigo: rasc.codigo, tipo: rasc.tipo, produtoId: r.p.id, nome: r.p.nome, conservacao: rasc.conservacao, obs: r.p.obs || '',
    manip: r.manip.toISOString(), original: r.original ? paraISOData(r.original) : '', vence: r.vence.toISOString(), unidade: r.unidade,
    lote: r.lote, peso: r.peso, marca: r.marca, sif: r.sif, local: r.local, alergenicos: r.p.alergenicos || [], resp: r.resp, respId: usuario()?.id || '', qtd: r.qtd, impressoEm: '', baixa: null };
}
function atualizarEtiqueta(el) {
  if (!rasc) return;
  const r = lerRascunho(el);
  $('#etqDataDica', el).hidden = !cfg().equipeTrava || !r.ok || !antesDeHoje(r.manip);
  const dicaMarca = $('#etqMarcaDica', el);
  if (dicaMarca) dicaMarca.hidden = rasc.tipo !== 'aberto' || !!r.marca;
  const box = $('#resultado', el);
  const vencido = !!(r.original && r.original < soData(r.manip));
  box.className = `resultado${vencido ? ' vencido' : r.porOriginal ? ' alerta' : ''}`;
  const reg = registroDe(r);
  const rot = rasc.tipo === 'amostra' ? 'Descartar a amostra em' : rasc.tipo === 'descongelando' ? 'Usar até' : 'Vence em';
  if (vencido) box.innerHTML = `<span class="r-rotulo">Atenção</span><span class="r-data">Produto vencido</span><span class="r-sub">A validade da embalagem (${dataCurta(r.original)}) já passou. Não use e não etiquete.</span>`;
  else {
    const v = r.vence;
    const sub = r.porOriginal ? `${diaSemanaLongo(v)} · vale a data da embalagem, que vence antes de ${fmtRegra(r.regra)}` : `${diaSemanaLongo(v)} · ${fmtRegra(r.regra)} · ${relativo(reg)}`;
    box.innerHTML = `<span class="r-rotulo">${rot}</span><span class="r-data">${dataCurta(v).slice(0, 6)}${anoDe(v)}${r.unidade === 'h' ? ` às ${horaCurta(v)}` : ''}</span><span class="r-sub">${esc(sub)}</span>`;
  }
  const antes = ['aberto', 'preparado'].includes(rasc.tipo) ? ativas().filter((e) => e.produtoId === r.p.id).sort((a, b) => a.vence.localeCompare(b.vence)) : [];
  $('#etqPvps', el).innerHTML = antes.length ? `<div class="aviso-pvps"><svg><use href="#i-alerta"/></svg><div>Já ${antes.length === 1 ? 'tem 1 etiqueta' : `tem ${antes.length} etiquetas`} de <b>${esc(r.p.nome)}</b> em uso. A mais antiga vence <b>${esc(textoVence(antes[0]))}</b>${antes[0].lote ? ` (lote ${esc(antes[0].lote)})` : ''}: use ela primeiro.</div></div>` : '';
  const b = $('#btnImprimir', el);
  b.disabled = vencido || !r.ok;
  b.textContent = rasc.qtd > 1 ? `Imprimir ${rasc.qtd}` : 'Imprimir';
  desenharPrevia($('#previa', el), reg);
}
async function imprimirRascunho(el, modo = cfg().imp.via) {
  if (!rasc) return;
  const r = lerRascunho(el);
  if (!r.ok) { aviso('Confira a data e a hora.'); return; }
  if (r.original && r.original < soData(r.manip)) { aviso('Produto vencido: não etiquete.'); return; }
  const reg = registroDe(r);
  const imprimir = async () => {
    const ok = await imprimirRegistro(reg, r.qtd, modo, $('#btnImprimir', el), (m) => imprimirRascunho(el, m));
    if (!ok || modo === 'imagem') return;
    if (r.resp) { cfg().ultimoResp = r.resp; db.salvar('cfg'); }
    reg.impressoEm = new Date().toISOString();
    db.etiquetas.unshift(reg);
    if (db.etiquetas.length > 5000) db.etiquetas.length = 5000;
    db.salvar('etiquetas');
    fecharFolhas();
    renderAba();
    avisoImpressao(['bluetooth', 'serial'].includes(viaImpressao(modo)) ? (r.qtd > 1 ? `${r.qtd} etiquetas enviadas para a impressora` : 'Etiqueta enviada para a impressora') : 'Etiqueta registrada nas validades', modo);
  };
  if (antesDeHoje(r.manip)) return autorizarGerente('Data antes de hoje', imprimir);
  return imprimir();
}

// ================================================================ validades, baixa, detalhe e leitor
let modoVal = 'uso';
function renderValidades() {
  const sec = $('#aba-validades');
  if (!$('#listaVal', sec)) {
    sec.innerHTML = `<div class="titulo-linha"><h1 class="titulo-aba">Validades</h1><button type="button" class="btn btn-sec btn-p" data-acao="ler-qr"><svg class="ic"><use href="#i-qr"/></svg>Ler QR</button></div>
      <div class="segmento-abas" role="group" aria-label="Filtro"><button type="button" data-modoval="uso" aria-pressed="true">Em uso</button><button type="button" data-modoval="baixa" aria-pressed="false">Baixados</button></div>
      <div class="busca"><svg class="ic" aria-hidden="true"><use href="#i-busca"/></svg><input id="buscaVal" type="search" placeholder="Buscar por produto ou lote" autocomplete="off" aria-label="Buscar"></div>
      <div id="listaVal"></div>`;
    $('#buscaVal', sec).addEventListener('input', renderListaVal);
    sec.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-modoval]');
      if (!b) return;
      modoVal = b.dataset.modoval;
      $$('[data-modoval]', sec).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      renderListaVal();
    });
  }
  renderListaVal();
}
function renderListaVal() {
  const el = $('#listaVal');
  if (!el) return;
  const termo = normal($('#buscaVal').value.trim());
  const lista = db.etiquetas.filter((e) => (modoVal === 'uso' ? copiasEmUso(e) > 0 : !!e.baixa) && (!termo || normal(e.nome).includes(termo) || normal(e.lote).includes(termo)));
  if (!lista.length) {
    el.innerHTML = modoVal === 'uso' ? '<div class="vazio"><p class="vazio-titulo">Nada etiquetado em uso</p><p>Cada etiqueta impressa aparece aqui, pela data de vencimento, até você dar baixa.</p></div>' : '<div class="vazio"><p class="vazio-titulo">Nada baixado ainda</p><p>O que for usado ou descartado fica aqui.</p></div>';
    return;
  }
  if (modoVal === 'baixa') {
    lista.sort((a, b) => b.baixa.em.localeCompare(a.baixa.em));
    el.innerHTML = `<div class="lista">${lista.slice(0, 200).map(itemEtiqueta).join('')}</div>`;
    return;
  }
  const agora = new Date();
  const grupos = { vencido: [], hoje: [], amanha: [], depois: [] };
  for (const e of lista) grupos[situacao(e, agora)].push(e);
  const nomes = { vencido: 'Vencidos: tirar de uso', hoje: 'Vence hoje', amanha: 'Vence amanhã', depois: 'Próximos dias' };
  const curtos = { vencido: 'Vencidos', hoje: 'Hoje', amanha: 'Amanhã', depois: 'Depois' };
  el.innerHTML = `<div class="painel"><div class="metricas m4">${Object.keys(grupos).map((k) => `<div class="metrica m-${{ vencido: 'vermelho', hoje: 'ambar', amanha: 'amarelo', depois: 'verde' }[k]}"><strong>${String(grupos[k].length).padStart(2, '0')}</strong><span>${curtos[k]}</span></div>`).join('')}</div></div>` + Object.entries(grupos).filter(([, v]) => v.length).map(([k, v]) => {
    v.sort((a, b) => a.vence.localeCompare(b.vence));
    return `<h2 class="grupo-titulo ${k}">${nomes[k]} · ${v.length}</h2><div class="lista">${v.map(itemEtiqueta).join('')}</div>`;
  }).join('');
}
function desfazerBaixa(e, n) {
  if (n) {
    if (e.baixa && !e.baixa.porCopias) {
      // Ao reabrir uma cópia, divide a baixa conjunta entre as cópias que ela cobria.
      const baixa = e.baixa, qtd = baixasDe(e).pop()?.qtd || 1;
      e.baixas ||= {};
      for (let i = 1; i <= (e.qtd || 1); i++) {
        if (!e.baixas[i]) e.baixas[i] = { ...baixa, pesoKg: baixa.pesoKg == null ? null : baixa.pesoKg / qtd };
      }
    }
    delete e.baixas?.[n];
  } else delete e.baixas;
  delete e.baixa;
  db.salvar('etiquetas');
  renderAba();
}
function darBaixa(e, motivo, pesoKg = null, obs = '', n) {
  if (e.baixa || (n ? e.baixas?.[n] : !copiasEmUso(e))) return;
  const baixa = { em: new Date().toISOString(), motivo, pesoKg, obs, por: usuario()?.nome || '' };
  if (n) {
    e.baixas ||= {};
    e.baixas[n] = baixa;
    if (!copiasEmUso(e)) e.baixa = { ...baixa, motivo: baixasDe(e).every((b) => b.motivo === 'usado') ? 'usado' : motivo, pesoKg: null, obs: '', porCopias: true };
  } else e.baixa = baixa;
  db.salvar('etiquetas');
  renderAba();
  // Desfazer volta só o que acabou de ser feito (as baixas de cópias anteriores continuam)
  const desfazer = () => { if (n) desfazerBaixa(e, n); else { delete e.baixa; db.salvar('etiquetas'); renderAba(); } };
  aviso(`${e.nome}${n ? ` · cópia ${n}` : ''}: ${motivo === 'usado' ? 'marcado como usado' : 'descarte registrado'}`, { rotulo: 'Desfazer', fn: desfazer });
}
function abrirDescarte(e, n) {
  const el = abrirFolha({ titulo: `Descartar ${e.nome}${n ? ` · cópia ${n} de ${e.qtd}` : ''}`, menu: true, corpo: `
    <div class="opcoes" id="motivos">${['vencido', 'estragado', 'sobra', 'outro'].map((m, i) => `<button type="button" class="opcao" data-motivo="${m}" aria-pressed="${i === 0}"><strong>${MOTIVOS[m]}</strong></button>`).join('')}</div>
    <label class="campo"><span>Quanto foi jogado fora <em>em kg, opcional</em></span><span class="com-unidade"><input id="pesoDesc" inputmode="decimal" placeholder="Ex.: 0,5"><em>kg</em></span></label>
    <label class="campo"><span>Observação <em>opcional</em></span><input id="obsDesc" maxlength="60"></label>
    <button type="button" class="btn btn-pri" id="confDesc">Registrar descarte</button><button type="button" class="btn btn-sec" data-fecha>Cancelar</button>` });
  let motivo = 'vencido';
  el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-motivo]'); if (!b) return; motivo = b.dataset.motivo; $$('[data-motivo]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
  $('#confDesc', el).addEventListener('click', () => { const kg = num($('#pesoDesc', el).value); fecharFolha(); darBaixa(e, motivo, kg && kg > 0 ? kg : null, $('#obsDesc', el).value.trim(), n); });
}
function abrirBaixaTodas(e) {
  abrirFolha({ titulo: `Dar baixa em todas (${copiasEmUso(e)} em uso)`, menu: true, corpo: `
    <button type="button" class="menu-item" data-usado="${e.id}"><strong>Usado</strong></button>
    <button type="button" class="menu-item" data-descartar="${e.id}"><strong>Descartar</strong></button>
    <button type="button" class="btn btn-sec" data-fecha>Cancelar</button>` });
}
function abrirDetalhe(e, n) {
  const t = TIPOS[e.tipo] || TIPOS.aberto;
  const baixa = n ? e.baixas?.[n] || e.baixa : e.baixa;
  const copia = n ? ` data-copia="${n}"` : '';
  const emUso = copiasEmUso(e);
  const linhas = [['Tipo', t.longo], ['Guardar', `${CONSERVACOES[e.conservacao]?.nome || ''} (${CONSERVACOES[e.conservacao]?.temp || ''})`], [t.quando.toLowerCase().replace(/^./, (x) => x.toUpperCase()), dataHoraCurta(new Date(e.manip))], ['Vence', `${textoVence(e)} · ${relativo(e)}`],
    ['Validade da embalagem', e.original ? dataCurta(deISOData(e.original)) : ''], ['Fornecedor', e.fornecedor], ['Contém', (e.alergenicos || []).join(', ')], ['Lote', e.lote], ['Peso', e.peso], ['Marca', e.marca], ['SIF', e.sif], ['Local', e.local], ['Responsável', e.resp], ['Etiquetas', e.qtd > 1 ? '' : String(e.qtd || 1)], ['Cópias', !n && e.qtd > 1 ? `${e.qtd} · ${emUso} em uso` : ''], ['Impressa em', e.impressoEm ? dataHoraCurta(new Date(e.impressoEm)) : ''], ['Código', codigoCopia(e, n)],
    ['Baixa', baixa ? `${MOTIVOS[baixa.motivo]} em ${dataHoraCurta(new Date(baixa.em))}${baixa.pesoKg ? ` · ${fmtKg(baixa.pesoKg)}` : ''}${baixa.por ? ` · ${baixa.por}` : ''}` : ''], ['Obs. da baixa', baixa?.obs]].filter(([, v]) => v);
  const antes = baixa ? [] : maisAntigas(e.produtoId, e.vence, e.id);
  const sobre = `${n ? `Cópia ${n} de ${e.qtd} · ` : ''}${baixa ? 'Etiqueta baixada' : `Etiqueta em uso · ${relativo(e)}`}`;
  const reimprimir = `<button type="button" class="btn-icone btn-mais" data-reimprimir="${e.id}"${copia} aria-label="Reimprimir"><svg><use href="#i-impressora"/></svg></button>`;
  const el = abrirFolha({ titulo: e.nome, sobre, corpo: `
    ${antes.length ? `<div class="aviso-pvps"><svg><use href="#i-alerta"/></svg><div>Tem <b>${esc(e.nome)}</b> que vence antes (${esc(textoVence(antes[0]))}${antes[0].lote ? `, lote ${esc(antes[0].lote)}` : ''}). Use aquele primeiro.</div></div>` : ''}
    <div class="detalhe"><dl>${linhas.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>
    ${n && emUso ? `<p class="dica"><button type="button" class="link" data-baixar-todas="${e.id}">Dar baixa em todas (${emUso} em uso)</button></p>` : ''}
    <div class="previa"><canvas id="previaDet" aria-label="Etiqueta"></canvas></div>`,
  rodape: baixa ? `<button type="button" class="btn btn-sec btn-grande" data-desfazer="${e.id}"${copia}>Voltar para em uso</button>${n ? reimprimir : ''}` : `<button type="button" class="btn btn-ok btn-grande" data-usado="${e.id}"${copia}>Usado</button><button type="button" class="btn btn-perigo btn-grande" data-descartar="${e.id}"${copia}>Descartar</button>${reimprimir}` });
  desenharPrevia($('#previaDet', el), e, n);
}
function abrirLeitorQR() {
  let desligar = null;
  const el = abrirFolha({ titulo: 'Ler a etiqueta', sobre: 'Aponte a câmera para o QR', aoFechar: () => desligar?.(), corpo: `
    <div class="leitor"><video muted playsinline></video><div class="leitor-mira"></div></div>
    <p class="dica" id="leitorEstado">Abrindo a câmera…</p>
    <form class="campo" id="formCodigo"><label for="codigoManual">Ou digite o código impresso</label><span class="com-botao"><input id="codigoManual" autocomplete="off" placeholder="Ex.: k3j9x2ab"><button class="btn-mini">Abrir</button></span></form>` });
  $('#formCodigo', el).addEventListener('submit', (ev) => { ev.preventDefault(); tratarCodigo($('#codigoManual', el).value, true); });
  ligarLeitor($('video', el), (txt) => tratarCodigo(txt, true)).then((d) => { desligar = d; $('#leitorEstado', el).textContent = 'Procurando o QR…'; }).catch((e) => { $('#leitorEstado', el).textContent = mensagemErro(e); });
}
function tratarCodigo(txt, doLeitor) {
  const info = lerLinkEtiqueta(txt) || (/^[a-z0-9]{6,12}$/i.test(String(txt).trim()) ? { codigo: String(txt).trim().toLowerCase() } : null);
  if (!info) { aviso('Esse QR não é de uma etiqueta da Porto Etiquetas.'); return; }
  const e = db.etiquetas.find((x) => x.codigo === info.codigo);
  if (doLeitor) fecharFolha();
  if (e) { abrirDetalhe(e); return; }
  if (info.codigo.length > 8) {
    const base = info.codigo.slice(0, 8), n = parseInt(info.codigo.slice(8), 36);
    const registro = db.etiquetas.find((x) => x.codigo === base);
    if (registro && n >= 1 && n <= (registro.qtd || 1)) { abrirDetalhe(registro, n); return; }
  }
  abrirFolha({ titulo: info.nome ? info.nome.replace(/^./, (x) => x.toUpperCase()) : 'Etiqueta', sobre: 'Impressa em outro aparelho', corpo: `<div class="detalhe"><dl><dt>Código</dt><dd>${esc(info.codigo)}</dd>${info.vence ? `<dt>Vence</dt><dd>${esc(`${diaSemana(info.vence)} ${dataCurta(info.vence)}`)}${soData(info.vence) < soData(new Date()) ? ' · <b style="color:var(--erro)">vencida</b>' : ''}</dd>` : ''}</dl></div><p class="dica">Os detalhes completos ficam no aparelho que imprimiu a etiqueta.</p>` });
}

// ================================================================ controles (temperaturas e checklists)
let abaControle = 'temperaturas';
function renderControles() {
  const sec = $('#aba-controles');
  sec.innerHTML = `<h1 class="titulo-aba">Controles do dia</h1>
    <div class="segmento" role="group" aria-label="Controles" style="margin-bottom:14px"><button type="button" data-ctrl="temperaturas" aria-pressed="${abaControle === 'temperaturas'}">Temperaturas</button><button type="button" data-ctrl="checklists" aria-pressed="${abaControle === 'checklists'}">Checklists</button></div>
    <div id="ctrlConteudo" class="lista"></div>`;
  const c = $('#ctrlConteudo', sec);
  if (abaControle === 'temperaturas') {
    const agora = new Date();
    const pendentes = registrosParaConferir().length;
    c.innerHTML = (pendentes ? `<div class="item"><div class="item-topo"><strong class="item-nome">${pendentes} ${pendentes === 1 ? 'registro para' : 'registros para'} conferir</strong><button type="button" class="btn btn-pri btn-p" data-acao="conferir-registros">Conferir</button></div></div>` : '') + db.equipamentos.map((eq) => {
      const regs = db.temperaturas.filter((t) => t.equipId === eq.id).sort((a, b) => b.em.localeCompare(a.em));
      const ult = regs[0];
      const n = regs.filter((t) => diasEntre(new Date(t.em), agora) === 0).length;
      return `<div class="equip"><div class="equip-topo"><button type="button" data-editar-equip="${eq.id}"><strong>${esc(eq.nome)}</strong><span class="item-meta">${esc(TIPOS_EQUIP[eq.tipo]?.nome || '')} · ${esc(faixaTxt(eq))} · hoje ${n} de ${eq.vezes || 1}</span></button><span class="equip-ultima ${ult?.fora ? 'fora' : ''}">${ult ? esc(fmtTemp(ult.valor)) : '·'}</span></div>
        ${ult ? `<span class="item-meta">Último: ${dataHoraCurta(new Date(ult.em))}${ult.por ? ` · ${esc(ult.por)}` : ''}${conferido(ult) ? ' · conferido' : ''}${ult.fora ? ` · <b style="color:var(--erro)">fora da faixa</b>${ult.acao ? ` · ${esc(ult.acao)}` : ''}` : ''}</span>` : ''}
        <form class="equip-form" data-registrar="${eq.id}"><span class="com-unidade"><input inputmode="decimal" placeholder="Temperatura agora" value="${eq.max < 0 ? '-' : ''}" aria-label="Temperatura de ${esc(eq.nome)}"><em>°C</em></span><button class="btn btn-pri">Registrar</button></form></div>`;
    }).join('') + '<button type="button" class="btn btn-sec btn-largo" data-acao="novo-equip"><svg class="ic"><use href="#i-adic"/></svg>Adicionar equipamento</button>';
  } else {
    const agora = new Date();
    c.innerHTML = db.checklists.map((ck) => {
      const exs = db.execucoes.filter((x) => x.checklistId === ck.id).sort((a, b) => b.em.localeCompare(a.em));
      const hoje = exs.find((x) => diasEntre(new Date(x.em), agora) === 0);
      const st = hoje ? `<button type="button" class="tag verde check-feito" data-ver-check="${esc(hoje.id)}">Feito ${horaCurta(new Date(hoje.em))}</button>` : ck.diario ? '<span class="tag">Pendente</span>' : '';
      return `<div class="item"><div class="item-topo"><span class="item-nome">${esc(ck.nome)}</span>${st}</div><span class="item-meta">${ck.itens.length} itens${ck.diario ? ' · todo dia' : ''}</span>${exs[0] ? `<button type="button" class="item-meta check-ultimo" data-ver-check="${esc(exs[0].id)}">Último: ${dataHoraCurta(new Date(exs[0].em))}${exs[0].por ? ` por ${esc(exs[0].por)}` : ''}</button>` : ''}<div class="item-acoes"><button type="button" class="btn btn-pri btn-p" data-fazer-check="${ck.id}">Fazer agora</button><button type="button" class="btn btn-sec btn-p" data-editar-check="${ck.id}">Editar</button></div></div>`;
    }).join('') + '<button type="button" class="btn btn-sec btn-largo" data-acao="novo-check"><svg class="ic"><use href="#i-adic"/></svg>Criar checklist</button>';
  }
}
function registrosParaConferir() {
  const desde = somarDias(new Date(), -60).toISOString(); // registros de até 60 dias
  return [...db.temperaturas, ...db.recebimentos].filter((r) => !conferido(r) && r.em >= desde).sort((a, b) => a.em.localeCompare(b.em));
}
function abrirConferencia() {
  const registros = registrosParaConferir();
  if (!registros.length) { aviso('Tudo conferido.'); return; }
  const el = abrirFolha({ titulo: 'Conferir registros', corpo: `<div class="lista">${registros.map((r) => {
    const nome = r.equipId ? db.equipamentos.find((e) => e.id === r.equipId)?.nome || 'Equipamento' : r.nome;
    const valor = r.equipId ? r.valor : r.temp;
    return `<div class="item"><span class="item-meta">${dataHoraCurta(new Date(r.em))} · ${r.equipId ? 'Temperatura' : 'Recebimento'}</span><strong class="item-nome">${esc(nome)}</strong><span>${valor === null || valor === undefined ? 'Sem temperatura' : esc(fmtTemp(valor))} · registrado por ${esc(r.por || 'Não informado')}</span>${r.fora ? '<b style="color:var(--erro)">fora da faixa</b>' : ''}${r.acao || r.fora ? `<span class="item-meta">Ação: ${esc(r.acao || 'Não informada')}</span>` : ''}</div>`;
  }).join('')}</div>`, rodape: '<button type="button" class="btn btn-pri btn-grande" id="conferirOk">Conferi, está certo</button>' });
  $('#conferirOk', el).addEventListener('click', () => quemConfere((nome) => {
    const em = new Date().toISOString();
    for (const r of registros) Object.assign(r, { verificadoPor: nome, verificadoEm: em });
    db.salvar('temperaturas', 'recebimentos');
    fecharFolha(); renderAba(); aviso('Registros conferidos.');
  }));
}
function registrarTemperatura(eq, valor) {
  const salvar = (acao = '') => {
    db.temperaturas.unshift({ id: novoId(), equipId: eq.id, valor, em: new Date().toISOString(), por: usuario()?.nome || cfg().ultimoResp || '', fora: foraDaFaixa(eq, valor), acao, verificadoPor: '', verificadoEm: '' });
    if (db.temperaturas.length > 10000) db.temperaturas.length = 10000;
    db.salvar('temperaturas');
    renderAba();
    aviso(`${eq.nome}: ${fmtTemp(valor)} registrado${acao ? ' com a ação corretiva' : ''}`);
  };
  if (!foraDaFaixa(eq, valor)) { salvar(); return; }
  const el = abrirFolha({ titulo: `${eq.nome} fora da faixa`, menu: true, corpo: `
    <p class="dica">${esc(fmtTemp(valor))} · o certo é ${esc(faixaTxt(eq))}. Registre o que foi feito:</p>
    ${['Ajustei o termostato', 'Transferi os alimentos', 'Chamei a manutenção', 'Vou medir de novo em 30 min'].map((a) => `<button type="button" class="menu-item" data-acao-corr="${esc(a)}"><strong>${esc(a)}</strong></button>`).join('')}
    <label class="campo"><span>Outra ação</span><span class="com-botao"><input id="acaoOutra" maxlength="60"><button type="button" class="btn-mini" id="acaoOk">Salvar</button></span></label>` });
  el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-acao-corr]'); if (b) { fecharFolha(); salvar(b.dataset.acaoCorr); } });
  $('#acaoOk', el).addEventListener('click', () => { const t = $('#acaoOutra', el).value.trim(); if (!t) return; fecharFolha(); salvar(t); });
}
function abrirEquip(eq = null) {
  if (!podeGerenciar()) { pedirGerente(); return; }
  const novo = !eq;
  const e0 = eq || { nome: '', tipo: 'geladeira', min: 0, max: 5, vezes: 2 };
  const el = abrirFolha({ titulo: novo ? 'Novo equipamento' : e0.nome, corpo: `
    <label class="campo"><span>Nome</span><input id="eqNome" maxlength="30" value="${esc(e0.nome)}" placeholder="Ex.: Geladeira da cozinha"></label>
    <label class="campo"><span>Tipo</span><select id="eqTipo">${Object.entries(TIPOS_EQUIP).map(([k, t]) => `<option value="${k}" ${k === e0.tipo ? 'selected' : ''}>${t.nome}</option>`).join('')}</select></label>
    <div class="duas"><label class="campo"><span>Mínimo</span><span class="com-unidade"><input id="eqMin" inputmode="decimal" value="${e0.min}"><em>°C</em></span></label><label class="campo"><span>Máximo</span><span class="com-unidade"><input id="eqMax" inputmode="decimal" value="${e0.max}"><em>°C</em></span></label></div>
    <label class="campo"><span>Medições por dia</span><select id="eqVezes">${[1, 2, 3, 4, 6].map((n) => `<option ${n === (e0.vezes || 2) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <p class="erro" id="eqErro" hidden></p>`,
  rodape: `${novo ? '' : '<button type="button" class="btn btn-perigo" id="eqExcluir">Excluir</button>'}<button type="button" class="btn btn-pri btn-grande" id="eqSalvar">Salvar</button>` });
  $('#eqTipo', el).addEventListener('change', (ev) => { const t = TIPOS_EQUIP[ev.target.value]; $('#eqMin', el).value = t.min; $('#eqMax', el).value = t.max; });
  $('#eqSalvar', el).addEventListener('click', () => {
    const nome = $('#eqNome', el).value.trim(), min = num($('#eqMin', el).value), max = num($('#eqMax', el).value);
    const erro = !nome ? 'Dê um nome ao equipamento.' : min === null || max === null || min >= max ? 'Confira a faixa: o mínimo tem que ser menor que o máximo.' : '';
    if (erro) { $('#eqErro', el).textContent = erro; $('#eqErro', el).hidden = false; return; }
    const dados = { nome, tipo: $('#eqTipo', el).value, min, max, vezes: Number($('#eqVezes', el).value) };
    if (novo) db.equipamentos.push({ id: novoId(), ...dados }); else Object.assign(eq, dados);
    db.salvar('equipamentos'); fecharFolha(); renderAba();
  });
  $('#eqExcluir', el)?.addEventListener('click', () => autorizarGerente('Excluir', () => { const i = db.equipamentos.indexOf(eq); db.equipamentos.splice(i, 1); db.salvar('equipamentos'); fecharFolha(); renderAba(); aviso(`${eq.nome} excluído`, { rotulo: 'Desfazer', fn: () => { db.equipamentos.splice(i, 0, eq); db.salvar('equipamentos'); renderAba(); } }); }));
}
const AVISO_ESPACO = 'O espaço do aparelho está acabando. Faça a cópia de segurança e apague fotos antigas.';
async function fazerChecklist(ck) {
  const aceitaFotos = await fotosDisponiveis();
  const resp = ck.itens.map(() => ({ ok: null, obs: '', blob: null, url: '', preparando: false }));
  const el = abrirFolha({ titulo: ck.nome, sobre: `${usuario()?.nome || 'Checklist'} · ${dataHoraCurta(new Date())}`, corpo: `<fieldset class="check-campos"><div class="lista">${ck.itens.map((t, i) => `<div class="check-item check-registro" data-i="${i}"><div class="check-linha"><p>${esc(t)}</p><div class="check-botoes"><button type="button" data-v="sim" data-item="${i}" aria-label="${esc(`Sim: ${t}`)}" aria-pressed="false">Sim</button><button type="button" data-v="nao" data-item="${i}" aria-label="${esc(`Não: ${t}`)}" aria-pressed="false">Não</button></div></div><label class="campo"><span>Observação <em>opcional</em></span><input class="obs-item" data-obs="${i}" maxlength="80" placeholder="Observação"></label>${aceitaFotos ? `<div class="check-foto"><img class="foto-mini" data-previa="${i}" alt="${esc(`Foto: ${t}`)}" hidden><button type="button" class="btn btn-sec btn-p" data-escolher-foto="${i}">Tirar foto</button><button type="button" class="btn btn-sec btn-p" data-tirar-foto="${i}" hidden>Remover</button><input type="file" accept="image/*" capture="environment" data-arquivo-foto="${i}" hidden></div>` : ''}</div>`).join('')}</div></fieldset>`,
    rodape: '<button type="button" class="btn btn-pri btn-grande" id="ckConcluir" disabled>Concluir</button>',
    aoFechar: () => resp.forEach((r) => { if (r.url) URL.revokeObjectURL(r.url); }) });
  espacoAcabando().then((acabando) => { if (acabando && el.isConnected) aviso(AVISO_ESPACO); });
  const atualizar = () => { $('#ckConcluir', el).disabled = resp.some((r) => r.ok === null || r.preparando); };
  el.addEventListener('click', (ev) => {
    const escolher = ev.target.closest('[data-escolher-foto]');
    if (escolher) { $(`[data-arquivo-foto="${escolher.dataset.escolherFoto}"]`, el).click(); return; }
    const tirar = ev.target.closest('[data-tirar-foto]');
    if (tirar) { tirarFotoChecklist(el, resp, Number(tirar.dataset.tirarFoto)); return; }
    const b = ev.target.closest('[data-item]');
    if (!b) return;
    const i = Number(b.dataset.item);
    resp[i].ok = b.dataset.v === 'sim';
    $$(`[data-item="${i}"]`, el).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    atualizar();
  });
  el.addEventListener('change', (ev) => escolherFotoChecklist(el, resp, ev.target.closest('[data-arquivo-foto]'), atualizar));
  $('#ckConcluir', el).addEventListener('click', () => concluirChecklist(ck, el, resp));
}
function tirarFotoChecklist(el, resp, i) {
  const r = resp[i];
  if (r.url) URL.revokeObjectURL(r.url);
  r.blob = null; r.url = '';
  const previa = $(`[data-previa="${i}"]`, el);
  previa.hidden = true; previa.removeAttribute('src');
  $(`[data-tirar-foto="${i}"]`, el).hidden = true;
  $(`[data-escolher-foto="${i}"]`, el).textContent = 'Tirar foto';
}
async function escolherFotoChecklist(el, resp, campo, atualizar) {
  const file = campo?.files?.[0];
  if (!file) return;
  campo.value = '';
  const i = Number(campo.dataset.arquivoFoto), r = resp[i];
  const escolher = $(`[data-escolher-foto="${i}"]`, el), tirar = $(`[data-tirar-foto="${i}"]`, el);
  r.preparando = true; escolher.disabled = true; tirar.disabled = true; atualizar();
  try {
    const blob = await comprimirFoto(file);
    if (!el.isConnected) return;
    const url = URL.createObjectURL(blob);
    if (r.url) URL.revokeObjectURL(r.url);
    r.blob = blob; r.url = url;
    const previa = $(`[data-previa="${i}"]`, el);
    previa.src = url; previa.hidden = false; tirar.hidden = false; escolher.textContent = 'Trocar foto';
  } catch { if (el.isConnected) aviso('Não deu para abrir a foto. Escolha outra.'); }
  finally { r.preparando = false; escolher.disabled = false; tirar.disabled = false; atualizar(); }
}
async function concluirChecklist(ck, el, resp) {
  if ($('#ckConcluir', el).disabled) return;
  $('#ckConcluir', el).disabled = true; $('.check-campos', el).disabled = true;
  resp.forEach((r, i) => { r.obs = $(`[data-obs="${i}"]`, el).value.trim(); });
  const execucao = { id: novoId(), checklistId: ck.id, nome: ck.nome, em: new Date().toISOString(), por: usuario()?.nome || cfg().ultimoResp || '', itens: ck.itens.map((t, i) => ({ texto: t, ok: resp[i].ok, obs: resp[i].obs })) };
  let falhou = false, guardou = false;
  for (const [i, r] of resp.entries()) {
    if (!r.blob) continue;
    const id = novoId();
    try {
      await salvarFoto({ id, execId: execucao.id, item: i, em: execucao.em, blob: r.blob });
      execucao.itens[i].fotoId = id; guardou = true;
    } catch { falhou = true; }
  }
  db.execucoes.unshift(execucao); db.salvar('execucoes');
  if (pilha[pilha.length - 1]?.el === el) fecharFolha();
  renderAba();
  const nao = resp.filter((r) => !r.ok).length;
  const acabando = guardou && await espacoAcabando();
  aviso([falhou ? 'Não deu para guardar a foto: o espaço acabou.' : '', acabando ? AVISO_ESPACO : ''].filter(Boolean).join(' ') || (nao ? `${ck.nome} registrado com ${nao} ${nao === 1 ? 'item não feito' : 'itens não feitos'}` : `${ck.nome} concluído`));
}
function verChecklist(execucao) {
  const urls = [];
  const el = abrirFolha({ titulo: execucao.nome, sobre: `${dataHoraCurta(new Date(execucao.em))}${execucao.por ? ` · ${execucao.por}` : ''}`, corpo: `<div class="lista">${execucao.itens.map((item, i) => `<div class="check-item check-registro"><div class="check-linha"><p>${esc(item.texto)}</p><span class="tag ${item.ok ? 'verde' : 'vermelho'}">${item.ok ? 'Sim' : 'Não'}</span></div>${item.obs ? `<p class="check-observacao">${esc(item.obs)}</p>` : ''}${item.fotoId ? `<div class="dica" data-foto-detalhe="${i}">Carregando foto…</div>` : ''}</div>`).join('')}</div>`,
    aoFechar: () => urls.forEach((url) => URL.revokeObjectURL(url)) });
  execucao.itens.forEach(async (item, i) => {
    if (!item.fotoId) return;
    const area = $(`[data-foto-detalhe="${i}"]`, el);
    try {
      const blob = await lerFoto(item.fotoId);
      if (!el.isConnected) return;
      if (!blob) throw new Error('sem foto');
      const url = URL.createObjectURL(blob); urls.push(url);
      area.innerHTML = `<img class="foto-detalhe" src="${esc(url)}" alt="${esc(`Foto: ${item.texto}`)}">`;
    } catch { if (el.isConnected) area.textContent = 'Foto indisponível neste aparelho.'; }
  });
}
function editarChecklist(ck = null) {
  if (!podeGerenciar()) { pedirGerente(); return; }
  const el = abrirFolha({ titulo: ck ? 'Editar checklist' : 'Novo checklist', corpo: `
    <label class="campo"><span>Nome</span><input id="ckNome" maxlength="40" value="${esc(ck?.nome || '')}" placeholder="Ex.: Limpeza da coifa"></label>
    <label class="marcar"><input type="checkbox" id="ckDiario" ${ck?.diario ?? true ? 'checked' : ''}><span>Fazer todo dia (aparece nas pendências)</span></label>
    <label class="campo"><span>Itens <em>um por linha</em></span><textarea id="ckItens" rows="8">${esc((ck?.itens || []).join('\n'))}</textarea></label><p class="erro" id="ckErro" hidden></p>`,
  rodape: `${ck ? '<button type="button" class="btn btn-perigo" id="ckExcluir">Excluir</button>' : ''}<button type="button" class="btn btn-pri btn-grande" id="ckSalvar">Salvar</button>` });
  $('#ckSalvar', el).addEventListener('click', () => {
    const nome = $('#ckNome', el).value.trim();
    const itens = $('#ckItens', el).value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 40);
    if (!nome || !itens.length) { $('#ckErro', el).textContent = 'Preencha o nome e pelo menos um item.'; $('#ckErro', el).hidden = false; return; }
    const dados = { nome, diario: $('#ckDiario', el).checked, itens };
    if (ck) Object.assign(ck, dados); else db.checklists.push({ id: novoId(), ...dados });
    db.salvar('checklists'); fecharFolha(); renderAba();
  });
  $('#ckExcluir', el)?.addEventListener('click', () => autorizarGerente('Excluir', () => { const i = db.checklists.indexOf(ck); db.checklists.splice(i, 1); db.salvar('checklists'); fecharFolha(); renderAba(); aviso(`${ck.nome} excluído`, { rotulo: 'Desfazer', fn: () => { db.checklists.splice(i, 0, ck); db.salvar('checklists'); renderAba(); } }); }));
}

// ================================================================ mais
function renderMais() {
  const it = (id, icone, titulo, sub) => `<button type="button" class="linha-menu" data-mais="${id}"><span class="icone-menu"><svg><use href="#${icone}"/></svg></span><div><strong>${titulo}</strong><span>${sub}</span></div><svg><use href="#i-seta"/></svg></button>`;
  $('#aba-mais').innerHTML = `<h1 class="titulo-aba">Mais</h1>
    ${it('produtos', 'i-lista', 'Produtos', `${db.produtos.length} cadastrados · prazos de validade`)}
    ${it('relatorios', 'i-relatorio', 'Relatórios', 'Etiquetas, perdas, temperaturas e checklists · PDF e planilha')}
    ${it('equipe', 'i-equipe', 'Equipe', db.equipe.length ? `${db.equipe.length} ${db.equipe.length === 1 ? 'pessoa' : 'pessoas'}` : 'Cadastre quem etiqueta')}
    ${it('impressora', 'i-impressora', 'Impressora', impressoraDaVia()?.conectada() ? `${impressoraDaVia().nome} conectada` : 'Conectar e testar')}
    ${it('etiqueta', 'i-etiqueta', 'Etiqueta', `${TAMANHOS[cfg().imp.tamanho]?.nome || ''} · o que sai impresso`)}
    ${it('estab', 'i-loja', 'Estabelecimento', cfg().estab.nome || 'Nome, CNPJ e endereço')}
    ${it('hora', 'i-calendario', 'Data e hora', `${esc(nomeFuso())} · confira se o relógio está certo`)}
    ${it('copia', 'i-nuvem', 'Cópia de segurança', 'Levar os dados para outro aparelho')}
    ${it('ajuda', 'i-ajuda', 'Ajuda e normas', 'Como usar, Anvisa e suporte da Porto')}
    ${it('demo', 'i-inicio', 'Demonstração', cfg().demo ? 'Dados de exemplo ligados · apagar' : 'Encher o app com uma semana de uso para mostrar')}
    <p class="rodape">Porto Etiquetas · versão 2 · Porto Balanças · suporte (51) 3095-3007<br>Feito pela <a href="https://anvilmarketing.com.br" target="_blank" rel="noopener">Anvil</a></p>`;
}
function pedirGerente() { aviso('Só gerente mexe nisso. Troque o usuário.', { rotulo: 'Trocar', fn: escolherUsuario }); }
const telasMais = {
  demo: telaDemo, produtos: telaProdutos, relatorios: telaRelatorios, equipe: telaEquipe, impressora: telaImpressora, etiqueta: telaEtiqueta, estab: telaEstab, hora: telaHora, copia: telaCopia, ajuda: telaAjuda,
};
const precisaGerente = new Set(['equipe', 'impressora', 'etiqueta', 'estab', 'copia']);

function telaHora() {
  const el = abrirFolha({ titulo: 'Data e hora', corpo: `
    <label class="campo"><span>Fuso das etiquetas</span><select id="horaFuso">${FUSOS.map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('')}</select></label>
    <div class="detalhe"><dl><dt>Hora usada nas etiquetas</dt><dd id="horaUsada"></dd><dt>Fuso do aparelho</dt><dd id="horaAparelho"></dd><dt>Relógio</dt><dd id="horaRelogio" aria-live="polite"></dd></dl></div>
    <button type="button" class="btn btn-sec" id="horaConferir">Conferir agora</button>
    <p class="dica">Se o tablet veio de fora, acerte em Configurações › Data e hora › Fuso horário: Brasília.</p>` });
  const select = $('#horaFuso', el);
  const escolhido = cfg().fuso ?? 'America/Sao_Paulo';
  if (!FUSOS.some(([v]) => v === escolhido)) {
    const op = document.createElement('option');
    op.value = escolhido; op.textContent = escolhido;
    select.appendChild(op);
  }
  select.value = escolhido;
  select.disabled = !podeGerenciar();
  const atualizar = () => {
    const agora = new Date();
    $('#horaUsada', el).textContent = dataHoraCurta(agora);
    $('#horaAparelho', el).textContent = `${Intl.DateTimeFormat().resolvedOptions().timeZone} (${utcCurto(-agora.getTimezoneOffset())})`;
    $('#horaRelogio', el).textContent = relogio ? `conferido com a internet às ${horaCurta(relogio.em)}: ${atrasoRelogio() || 'certo'}` : 'sem internet para conferir';
  };
  el.__hora = atualizar;
  atualizar();
  select.addEventListener('change', () => { cfg().fuso = select.value; db.salvar('cfg'); renderAba(); atualizar(); });
  $('#horaConferir', el).addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    try { await verificarRelogio(true); atualizar(); } finally { b.disabled = false; }
  });
}

function telaProdutos() {
  const el = abrirFolha({ titulo: 'Produtos', sobre: 'Prazos de validade', corpo: `
    <div class="linha-botoes"><button type="button" class="btn btn-pri" data-acao="novo-produto"><svg class="ic"><use href="#i-adic"/></svg>Novo produto</button><button type="button" class="btn btn-sec" data-acao="biblioteca">Lista sugerida</button></div>
    <div class="busca"><svg class="ic" aria-hidden="true"><use href="#i-busca"/></svg><input id="buscaProd" type="search" placeholder="Buscar produto" autocomplete="off" aria-label="Buscar produto"></div>
    <div id="listaProd" class="lista"></div>
    <div class="bloco"><h2>Planilha</h2><p class="dica">Colunas: nome; categoria; resfriado; congelado; ambiente; descongelando; marca; sif; custo_kg; obs. Dias em número (3) ou horas com h (12h).</p><div class="linha-botoes"><button type="button" class="btn btn-sec btn-p" id="prodExportar">Baixar planilha</button><label class="btn btn-sec btn-p" for="prodImportar">Importar planilha</label><input type="file" id="prodImportar" accept=".csv,text/csv" hidden></div></div>` });
  const lista = () => {
    const termo = normal($('#buscaProd', el).value.trim());
    const ps = db.produtos.filter((p) => !termo || normal(p.nome).includes(termo) || normal(p.categoria).includes(termo)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    $('#listaProd', el).innerHTML = ps.map((p) => `<article class="item"><button type="button" class="item-toque" data-editar-prod="${p.id}"><span class="item-nome">${esc(p.nome)} ${p.sugestao ? '<span class="tag">sugestão</span>' : ''}</span><span class="item-meta">${esc(p.categoria || '')}${p.custoKg ? ` · ${moeda(p.custoKg)}/kg` : ''}</span><span class="chips">${chipsRegras(p)}${p.regras?.descongelando ? `<span class="chip descongelando">Descongelando · ${fmtRegra(p.regras.descongelando)}</span>` : ''}</span></button></article>`).join('') || '<p class="sem-resultado">Nenhum produto.</p>';
  };
  lista();
  el.__lista = lista;
  $('#buscaProd', el).addEventListener('input', lista);
  el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-editar-prod]'); if (b) abrirProduto(db.produtos.find((p) => p.id === b.dataset.editarProd)); });
  const regraTxt = (r) => (!r ? '' : r.u === 'h' ? `${r.v}h` : String(r.v));
  $('#prodExportar', el).addEventListener('click', () => baixarCSV('produtos-porto-etiquetas.csv', [['nome', 'categoria', 'resfriado', 'congelado', 'ambiente', 'descongelando', 'marca', 'sif', 'custo_kg', 'obs'], ...db.produtos.map((p) => [p.nome, p.categoria, regraTxt(p.regras?.resfriado), regraTxt(p.regras?.congelado), regraTxt(p.regras?.ambiente), regraTxt(p.regras?.descongelando), p.marca, p.sif, p.custoKg ?? '', p.obs])]));
  $('#prodImportar', el).addEventListener('change', async (ev) => {
    const arq = ev.target.files?.[0];
    ev.target.value = '';
    if (!arq) return;
    const linhas = (await arq.text()).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
    const sep = linhas[0]?.includes(';') ? ';' : ',';
    const lerR = (t) => { const m = String(t || '').trim().match(/^(\d+)\s*(h)?$/i); return m ? { v: Number(m[1]), u: m[2] ? 'h' : 'd' } : null; };
    let n = 0;
    for (const l of linhas.slice(/nome/i.test(linhas[0]) ? 1 : 0)) {
      const c = l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ''));
      if (!c[0]) continue;
      const regras = { resfriado: lerR(c[2]), congelado: lerR(c[3]), ambiente: lerR(c[4]), descongelando: lerR(c[5]) };
      if (!regras.resfriado && !regras.congelado && !regras.ambiente) continue;
      const dados = { nome: c[0], categoria: c[1] || 'Outros', regras, marca: c[6] || '', sif: c[7] || '', custoKg: num(c[8]), obs: c[9] || '' };
      const ja = db.produtos.find((p) => normal(p.nome) === normal(c[0]));
      if (ja) { Object.assign(ja, dados); delete ja.sugestao; } else db.produtos.push({ id: novoId(), tipo: 'aberto', ...dados });
      n++;
    }
    db.salvar('produtos'); lista(); renderAba();
    aviso(n ? `${n} produtos importados` : 'Nenhuma linha válida na planilha.');
  });
}
function abrirProduto(p = null, nomeInicial = '') {
  if (!podeGerenciar()) { pedirGerente(); return; }
  const r = p?.regras || {};
  const linhaRegra = (k, nome) => `<div class="regra regra-${k}"><span>${nome}</span><input id="rv-${k}" inputmode="numeric" placeholder="·" value="${r[k]?.v ?? ''}" aria-label="Prazo ${nome}"><select id="ru-${k}" aria-label="Unidade ${nome}"><option value="d" ${r[k]?.u !== 'h' ? 'selected' : ''}>dias</option><option value="h" ${r[k]?.u === 'h' ? 'selected' : ''}>horas</option></select></div>`;
  const el = abrirFolha({ titulo: p ? 'Editar produto' : 'Novo produto', corpo: `
    <label class="campo"><span>Nome do produto</span><input id="pNome" maxlength="40" value="${esc(p?.nome || nomeInicial)}" placeholder="Ex.: Salsicha"></label>
    <div class="duas"><label class="campo"><span>Categoria</span><select id="pCat">${CATEGORIAS.map((c) => `<option ${c === (p?.categoria || 'Outros') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <div class="campo"><span>Etiqueta padrão</span><div class="segmento" id="pTipo"><button type="button" data-ptipo="aberto" aria-pressed="${p?.tipo !== 'preparado'}">Aberto</button><button type="button" data-ptipo="preparado" aria-pressed="${p?.tipo === 'preparado'}">Preparado</button></div></div></div>
    <fieldset class="campo"><legend>Quanto tempo dura <em>deixe em branco o que não se aplica</em></legend><div class="regras">${linhaRegra('resfriado', 'Resfriado')}${linhaRegra('congelado', 'Congelado')}${linhaRegra('ambiente', 'Ambiente')}${linhaRegra('descongelando', 'Descongelando')}</div><p class="dica">Siga a embalagem e o manual de boas práticas da cozinha. Os prazos da lista sugerida são um ponto de partida.</p></fieldset>
    <div class="duas"><label class="campo"><span>Marca ou fabricante <em>opcional</em></span><input id="pMarca" maxlength="20" value="${esc(p?.marca || '')}"></label><label class="campo"><span>SIF <em>opcional</em></span><input id="pSif" maxlength="14" value="${esc(p?.sif || '')}"></label></div>
    <div class="duas"><label class="campo"><span>Custo por kg <em>para calcular perdas</em></span><span class="com-unidade"><input id="pCusto" inputmode="decimal" value="${p?.custoKg ?? ''}" placeholder="0,00"><em>R$</em></span></label><label class="campo"><span>Observação na etiqueta</span><input id="pObs" maxlength="40" value="${esc(p?.obs || '')}" placeholder="Ex.: Contém lactose"></label></div>
    <div class="campo"><span>Alergênicos <em>sai na etiqueta como CONTÉM</em></span><div class="pessoas" id="pAlerg">${ALERGENICOS.map((a) => `<button type="button" class="pessoa" style="padding:7px 14px" data-alerg="${a}" aria-pressed="${(p?.alergenicos || []).includes(a)}">${a}</button>`).join('')}</div></div>
    <p class="erro" id="pErro" hidden></p>`,
  rodape: `${p ? '<button type="button" class="btn btn-perigo" id="pExcluir">Excluir</button>' : ''}<button type="button" class="btn btn-pri btn-grande" id="pSalvar">Salvar</button>` });
  let tipo = p?.tipo === 'preparado' ? 'preparado' : 'aberto';
  el.addEventListener('click', (ev) => { const a = ev.target.closest('[data-alerg]'); if (a) a.setAttribute('aria-pressed', String(a.getAttribute('aria-pressed') !== 'true')); });
  el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-ptipo]'); if (!b) return; tipo = b.dataset.ptipo; $$('[data-ptipo]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
  $('#pSalvar', el).addEventListener('click', () => {
    const nome = $('#pNome', el).value.trim().replace(/\s+/g, ' ');
    const regras = {};
    for (const k of ['resfriado', 'congelado', 'ambiente', 'descongelando']) { const v = num($(`#rv-${k}`, el).value); regras[k] = v !== null && v >= 0 && v <= 999 ? { v: Math.floor(v), u: $(`#ru-${k}`, el).value } : null; }
    const erro = !nome ? 'Escreva o nome do produto.' : !regras.resfriado && !regras.congelado && !regras.ambiente ? 'Preencha o prazo em pelo menos um jeito de guardar.' : db.produtos.some((x) => x !== p && normal(x.nome) === normal(nome)) ? 'Já existe um produto com esse nome.' : '';
    if (erro) { $('#pErro', el).textContent = erro; $('#pErro', el).hidden = false; return; }
    const dados = { nome, categoria: $('#pCat', el).value, tipo, regras, marca: $('#pMarca', el).value.trim(), sif: $('#pSif', el).value.trim(), custoKg: num($('#pCusto', el).value), obs: $('#pObs', el).value.trim(), alergenicos: $$('[data-alerg][aria-pressed=true]', el).map((b) => b.dataset.alerg) };
    if (p) { Object.assign(p, dados); delete p.sugestao; } else db.produtos.push({ id: novoId(), ...dados });
    db.salvar('produtos'); fecharFolha(); atualizarListasAbertas(); renderAba();
    aviso(p ? 'Produto atualizado' : `${nome} cadastrado`);
  });
  $('#pExcluir', el)?.addEventListener('click', () => autorizarGerente('Excluir', () => { const i = db.produtos.indexOf(p); db.produtos.splice(i, 1); db.salvar('produtos'); fecharFolha(); atualizarListasAbertas(); renderAba(); aviso(`${p.nome} excluído`, { rotulo: 'Desfazer', fn: () => { db.produtos.splice(i, 0, p); db.salvar('produtos'); atualizarListasAbertas(); renderAba(); } }); }));
}
function atualizarListasAbertas() { for (const f of pilha) f.el.__lista?.(); }
function carregarBiblioteca() {
  let n = 0;
  for (const p of produtosDaBiblioteca()) if (!db.produtos.some((x) => normal(x.nome) === normal(p.nome))) { db.produtos.push(p); n++; }
  db.salvar('produtos'); atualizarListasAbertas(); renderAba();
  aviso(n ? `${n} produtos da lista sugerida. Ajuste os prazos com a nutricionista.` : 'A lista sugerida já está toda cadastrada.');
}

function telaEquipe() {
  const el = abrirFolha({ titulo: 'Equipe', sobre: 'Quem etiqueta e registra', corpo: `
    <div id="listaEquipe" class="lista"></div>
    <button type="button" class="btn btn-pri" id="eqAdd"><svg class="ic"><use href="#i-adic"/></svg>Adicionar pessoa</button>
    <div class="bloco"><label class="marcar"><input type="checkbox" id="eqTrava" ${cfg().equipeTrava ? 'checked' : ''}><span>Só gerente mexe em produtos, equipe e ajustes</span></label><p class="dica">Com PIN, cada pessoa entra com o próprio código. O responsável sai automático na etiqueta, nas temperaturas e nos checklists. Com a trava, data antes de hoje e excluir pedem o PIN do gerente.</p></div>` });
  const lista = () => { $('#listaEquipe', el).innerHTML = db.equipe.map((m) => `<button type="button" class="linha-menu" data-membro="${m.id}"><span class="avatar" style="width:42px;height:42px;background:var(--porto-claro)">${esc(iniciais(m.nome))}</span><div><strong>${esc(m.nome)}</strong><span>${m.papel === 'gerente' ? 'Gerente' : 'Cozinha'}${temPin(m) ? ' · com PIN' : ''}${m.id === cfg().usuario ? ' · usando agora' : ''}</span></div><svg><use href="#i-seta"/></svg></button>`).join('') || '<p class="dica">Ninguém cadastrado ainda.</p>'; };
  lista();
  el.__lista = lista;
  $('#eqAdd', el).addEventListener('click', () => abrirMembro());
  el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-membro]'); if (b) abrirMembro(db.equipe.find((m) => m.id === b.dataset.membro)); });
  $('#eqTrava', el).addEventListener('change', (ev) => { cfg().equipeTrava = ev.target.checked; db.salvar('cfg'); });
}
function abrirMembro(m = null) {
  const el = abrirFolha({ titulo: m ? m.nome : 'Nova pessoa', corpo: `
    <label class="campo"><span>Nome</span><input id="mNome" maxlength="24" value="${esc(m?.nome || '')}"></label>
    <div class="campo"><span>Função</span><div class="segmento"><button type="button" data-papel="cozinha" aria-pressed="${m?.papel !== 'gerente'}">Cozinha</button><button type="button" data-papel="gerente" aria-pressed="${m?.papel === 'gerente'}">Gerente</button></div></div>
    <label class="campo"><span id="mPinRotulo">${temPin(m) ? 'PIN de 4 números (em branco mantém o atual)' : 'PIN de 4 números <em>opcional</em>'}</span><input id="mPin" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password"></label>
    ${temPin(m) ? '<button type="button" class="link" id="mTirarPin">Tirar o PIN</button>' : ''}<p class="erro" id="mErro" hidden></p>`,
  rodape: `${m ? '<button type="button" class="btn btn-perigo" id="mExcluir">Excluir</button>' : ''}<button type="button" class="btn btn-pri btn-grande" id="mSalvar">Salvar</button>` });
  let papel = m?.papel === 'gerente' ? 'gerente' : 'cozinha';
  let tirarPin = false, salvando = false;
  $('#mTirarPin', el)?.addEventListener('click', (ev) => {
    tirarPin = true; $('#mPin', el).value = ''; ev.currentTarget.hidden = true;
    $('#mPinRotulo', el).textContent = 'PIN de 4 números (opcional)';
  });
  el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-papel]'); if (!b) return; papel = b.dataset.papel; $$('[data-papel]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
  $('#mSalvar', el).addEventListener('click', async () => {
    if (salvando) return;
    const nome = $('#mNome', el).value.trim(), pin = $('#mPin', el).value.trim();
    const erro = !nome ? 'Escreva o nome.' : pin && !/^\d{4}$/.test(pin) ? 'O PIN tem 4 números.' : '';
    if (erro) { $('#mErro', el).textContent = erro; $('#mErro', el).hidden = false; return; }
    salvando = true; $('#mSalvar', el).disabled = true;
    try {
      const dados = { nome, papel };
      if (pin) Object.assign(dados, await hashPin(pin) || { pin });
      if (!el.isConnected) return;
      const pessoa = m || { id: novoId() };
      if (pin || tirarPin) for (const k of ['pin', 'pinHash', 'pinSal', 'pinIter']) delete pessoa[k];
      Object.assign(pessoa, dados);
      if (!m) { db.equipe.push(pessoa); if (!cfg().usuario) cfg().usuario = pessoa.id; }
      db.salvar('equipe', 'cfg'); fecharFolha(); atualizarListasAbertas(); renderAba();
    } catch { $('#mErro', el).textContent = 'Não consegui salvar o PIN. Tente de novo.'; $('#mErro', el).hidden = false; }
    finally { salvando = false; $('#mSalvar', el).disabled = false; }
  });
  $('#mExcluir', el)?.addEventListener('click', () => autorizarGerente('Excluir', () => { db.equipe.splice(db.equipe.indexOf(m), 1); if (cfg().usuario === m.id) cfg().usuario = ''; db.salvar('equipe', 'cfg'); fecharFolha(); atualizarListasAbertas(); renderAba(); }));
}
function escolherUsuario() {
  const el = abrirFolha({ titulo: 'Quem está usando?', menu: true, corpo: `<div class="pessoas">${db.equipe.map((m) => `<button type="button" class="pessoa" data-quem="${m.id}" aria-pressed="${m.id === cfg().usuario}"><span class="avatar">${esc(iniciais(m.nome))}</span>${esc(m.nome)}</button>`).join('')}</div><button type="button" class="btn btn-sec" data-fecha>Cancelar</button>` });
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-quem]');
    if (!b) return;
    const m = db.equipe.find((x) => x.id === b.dataset.quem);
    fecharFolha();
    const entrar = () => { cfg().usuario = m.id; db.salvar('cfg'); renderAba(); aviso(`Olá, ${primeiroNome(m.nome)}`); };
    if (temPin(m)) pedirPin(m, entrar); else entrar();
  });
}
function quemConfere(ok) {
  const atual = usuario();
  if (atual?.papel === 'gerente') { ok(atual.nome); return; }
  const gerentes = db.equipe.filter((m) => m.papel === 'gerente');
  if (gerentes.length) {
    const el = abrirFolha({ titulo: 'Qual gerente conferiu?', menu: true, corpo: `<div class="pessoas">${gerentes.map((m) => `<button type="button" class="pessoa" data-gerente="${esc(m.id)}"><span class="avatar">${esc(iniciais(m.nome))}</span>${esc(m.nome)}</button>`).join('')}</div><button type="button" class="btn btn-sec" data-fecha>Cancelar</button>` });
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-gerente]');
      if (!b) return;
      const m = gerentes.find((g) => g.id === b.dataset.gerente);
      fecharFolha();
      if (temPin(m)) pedirPin(m, () => ok(m.nome)); else ok(m.nome);
    });
    return;
  }
  const el = abrirFolha({ titulo: 'Quem conferiu?', corpo: `<label class="campo"><span>Seu nome</span><input id="confNome" maxlength="24" value="${esc(cfg().ultimoResp || '')}"></label>`, rodape: '<button type="button" class="btn btn-pri btn-grande" id="confConfirmar">Confirmar</button>' });
  $('#confConfirmar', el).addEventListener('click', () => {
    const nome = $('#confNome', el).value.trim();
    if (!nome) { aviso('Escreva seu nome.'); return; }
    cfg().ultimoResp = nome; db.salvar('cfg');
    fecharFolha(); ok(nome);
  });
}
function autorizarGerente(motivo, ok) {
  const gerentes = db.equipe.filter((m) => m.papel === 'gerente' && temPin(m));
  if (!cfg().equipeTrava || !gerentes.length) return ok();
  const titulo = `${motivo}: PIN do gerente`;
  const atual = gerentes.find((m) => m.id === cfg().usuario);
  if (atual || gerentes.length === 1) return pedirPin(atual || gerentes[0], ok, titulo);
  const el = abrirFolha({ titulo: `${motivo}: qual gerente?`, menu: true, corpo: `<div class="pessoas">${gerentes.map((m) => `<button type="button" class="pessoa" data-gerente="${esc(m.id)}"><span class="avatar">${esc(iniciais(m.nome))}</span>${esc(m.nome)}</button>`).join('')}</div><button type="button" class="btn btn-sec" data-fecha>Cancelar</button>` });
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-gerente]');
    if (!b) return;
    const m = gerentes.find((g) => g.id === b.dataset.gerente);
    if (!m) return;
    fecharFolha(); pedirPin(m, ok, titulo);
  });
}
function pedirPin(m, ok, titulo = `PIN de ${primeiroNome(m.nome)}`) {
  let dig = '', conferindo = false, ativo = true;
  const el = abrirFolha({ titulo, menu: true, aoFechar: () => { ativo = false; }, corpo: `<p class="dica">${esc(m.nome)}</p><div class="pin-pontos">${'<i></i>'.repeat(4)}</div><div class="pin">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map((d) => (d === '' ? '<span></span>' : `<button type="button" data-d="${d}">${d}</button>`)).join('')}</div>` });
  el.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-d]');
    if (!b || conferindo) return;
    dig = b.dataset.d === '⌫' ? dig.slice(0, -1) : (dig + b.dataset.d).slice(0, 4);
    $$('.pin-pontos i', el).forEach((i, k) => i.classList.toggle('cheio', k < dig.length));
    if (dig.length !== 4) return;
    conferindo = true;
    let certo = false;
    try { certo = await conferirPin(m, dig); }
    catch { if (ativo) aviso('Não consegui conferir o PIN. Tente de novo.'); return; }
    finally { conferindo = false; dig = ''; $$('.pin-pontos i', el).forEach((i) => i.classList.remove('cheio')); }
    if (!ativo) return;
    if (certo) { fecharFolha(); ok(); } else aviso('PIN errado.');
  });
}

function telaImpressora() {
  const i = cfg().imp;
  const el = abrirFolha({ titulo: 'Impressora', corpo: `
    <fieldset class="campo"><legend>Forma de imprimir</legend><div class="segmento formas" role="group" aria-label="Forma de imprimir">${Object.entries(FORMAS_IMPRESSAO).filter(([k]) => k !== 'serial' || serial.temSerial()).map(([k, n]) => `<button type="button" data-via="${k}" aria-pressed="${viaImpressao() === k}">${n}</button>`).join('')}</div><p class="dica" id="impDicaVia" aria-live="polite"></p></fieldset>
    <button type="button" class="btn btn-sec" id="impMaisRapido">Imprimir mais rápido</button>
    <div class="bloco"><div class="titulo-linha"><div><strong id="impNome">Nenhuma impressora</strong><br><span class="dica" id="impEstado"></span></div><div class="linha-botoes"><button type="button" class="btn btn-pri btn-p" id="impConectar">Conectar</button><button type="button" class="btn btn-sec btn-p" id="impEsquecer" hidden>Esquecer</button></div></div></div>
    <label class="campo"><span>Modelo</span><select id="impModelo"><option value="mtp3-cupom">VT MTP-III · papel de cupom</option><option value="mtp3-etiqueta">VT MTP-III LBT · rolo de etiqueta</option><option value="mtp3-60x40-dir">VT MTP-III · etiqueta 60×40 (alinhada à direita)</option><option value="outra">Outra impressora</option></select></label>
    <p class="dica" id="impDicaModelo"></p>
    <div class="duas"><label class="campo"><span>Linguagem</span><select id="impLing"><option value="escpos">ESC/POS (cupom)</option><option value="tspl">TSPL (etiquetadora)</option><option value="zpl">ZPL (Zebra)</option><option value="cpcl">CPCL (portátil)</option></select></label>
    <label class="campo"><span>Largura do papel</span><select id="impPapel"><option value="80">80 mm</option><option value="58">58 mm</option></select></label></div>
    <button type="button" class="btn btn-sec" id="impTeste">Imprimir teste</button>
    <details class="bloco avancado"><summary>Ajustes finos</summary>
      <div class="duas"><label class="campo"><span>Ajuste fino → direita</span><span class="com-unidade"><input id="impOffX" inputmode="decimal" value="${i.offX}"><em>mm</em></span></label><label class="campo"><span>Ajuste fino ↓ para baixo</span><span class="com-unidade"><input id="impOffY" inputmode="decimal" value="${i.offY}"><em>mm</em></span></label></div>
      <p class="dica">Use número negativo para ir para a esquerda. A posição principal fica em Etiqueta › Posição.</p>
      <div class="duas"><label class="campo"><span>Resolução</span><select id="impDpi"><option value="203">203 dpi</option><option value="300">300 dpi</option></select></label><label class="campo"><span>Escuridão (TSPL)</span><input id="impDens" inputmode="numeric" value="${i.densidade}"></label></div>
      <label class="campo"><span>Velocidade do Bluetooth</span><select id="impVelocidade"><option value="rapida">Rápida</option><option value="normal">Normal</option><option value="segura">Segura</option><option value="personalizada" disabled>Personalizada</option></select></label>
      <p class="dica">Se a etiqueta sair falhada ou riscada, escolha Segura.</p>
      <div class="duas"><label class="campo"><span>Pacote Bluetooth</span><span class="com-unidade"><input id="impPacote" inputmode="numeric" value="${i.pacote}"><em>bytes</em></span></label><label class="campo"><span>Pausa</span><span class="com-unidade"><input id="impPausa" inputmode="numeric" value="${i.pausa}"><em>ms</em></span></label></div>
      <label class="marcar"><input type="checkbox" id="impInverter" ${i.inverter ? 'checked' : ''}><span>Inverter preto e branco no TSPL</span></label>
      <label class="marcar"><input type="checkbox" id="impGsff" ${i.gsff ? 'checked' : ''}><span>Avançar até a próxima etiqueta pelo sensor (ESC/POS)</span></label>
      <div class="linha-botoes">${Object.entries(NOMES_LING).map(([k, n]) => `<button type="button" class="btn btn-sec btn-p" data-teste="${k}">Testar ${n}</button>`).join('')}</div>
      <p class="dica">Na dúvida, imprima o teste em cada linguagem: a que sair legível é a da sua impressora.</p>
    </details>
    <label class="marcar"><input type="checkbox" id="impTela" ${cfg().telaLigada ? 'checked' : ''}><span>Manter a tela ligada (tablet fixo na cozinha)</span></label>` });
  el.__ajustes = () => {
    const campos = { impModelo: 'modelo', impLing: 'ling', impPapel: 'papel', impDpi: 'dpi', impOffX: 'offX', impOffY: 'offY', impDens: 'densidade', impPacote: 'pacote', impPausa: 'pausa' };
    for (const [id, k] of Object.entries(campos)) $(`#${id}`, el).value = String(i[k]);
    $('#impInverter', el).checked = i.inverter;
    $('#impGsff', el).checked = i.gsff;
    $('#impVelocidade', el).value = Object.keys(VELOCIDADES).find((k) => VELOCIDADES[k].pacote === Number(i.pacote) && VELOCIDADES[k].pausa === Number(i.pausa)) || 'personalizada';
    $$('[data-via]', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.via === viaImpressao())));
    $('#impDicaVia', el).textContent = DICAS_IMPRESSAO[viaImpressao()];
    $('#impDicaModelo', el).hidden = !recomendarSerial();
    $('#impDicaModelo', el).textContent = recomendarSerial() ? 'Para a MTP-III, escolha Bluetooth (impressora comum).' : '';
    estado();
  };
  el.__ajustes();
  function estado() {
    const via = viaImpressao(), imp = impressoraDaVia(via), lig = !!imp?.conectada();
    const lembrada = via === 'serial' ? serial.porta : imp?.disp;
    $('#impNome', el).textContent = lembrada ? imp.nome : imp ? 'Nenhuma impressora' : FORMAS_IMPRESSAO[via];
    $('#impEstado', el).textContent = !imp ? DICAS_IMPRESSAO[via] : lig ? 'Conectada e pronta.' : lembrada ? 'Desconectada. Toque em conectar.' : via === 'serial' || impressora.temBluetooth() ? 'Ligue a impressora e toque em conectar.' : textoSemBluetooth();
    $('#impConectar', el).textContent = lig ? 'Trocar' : 'Conectar';
    $('#impConectar', el).hidden = !imp;
    $('#impEsquecer', el).hidden = !lembrada;
  }
  el.__lista = estado;
  $$('[data-via]', el).forEach((b) => b.addEventListener('click', () => escolherVia(b.dataset.via)));
  $('#impMaisRapido', el).addEventListener('click', abrirImprimirRapido);
  $('#impConectar', el).addEventListener('click', async () => { await conectarManual(); estado(); });
  $('#impEsquecer', el).addEventListener('click', async () => {
    const via = viaImpressao();
    await impressoraDaVia(via)?.esquecer();
    if (via === 'bluetooth') i.id = '';
    db.salvar('cfg'); estado(); atualizarTopo();
  });
  $('#impTeste', el).addEventListener('click', (ev) => imprimirTeste(i.ling, ev.currentTarget));
  $$('[data-teste]', el).forEach((b) => b.addEventListener('click', () => imprimirTeste(b.dataset.teste, b)));
  el.addEventListener('change', (ev) => {
    const id = ev.target.id;
    if (id === 'impModelo') { aplicarModelo(ev.target.value); aviso('Ajustes do modelo aplicados.'); }
    else if (id === 'impVelocidade') { const v = VELOCIDADES[ev.target.value]; if (v) Object.assign(i, v); }
    else if (id === 'impTela') { cfg().telaLigada = ev.target.checked; manterTela(); }
    else if (id === 'impInverter') i.inverter = ev.target.checked;
    else if (id === 'impGsff') i.gsff = ev.target.checked;
    else {
      const k = { impLing: 'ling', impPapel: 'papel', impOffX: 'offX', impOffY: 'offY', impDpi: 'dpi', impDens: 'densidade', impPacote: 'pacote', impPausa: 'pausa' }[id];
      if (!k) return;
      i[k] = k === 'ling' ? ev.target.value : (num(ev.target.value) ?? i[k]);
      if (k === 'pacote') i[k] = Math.max(1, Math.round(i[k]));
      if (k === 'pausa') i[k] = Math.max(0, Math.round(i[k]));
    }
    conferirModelo();
    db.salvar('cfg');
    atualizarAjustesImpressao();
  });
}
function telaEtiqueta() {
  const i = cfg().imp, c = cfg().campos;
  const CAMPOS = [['logo', 'Logo do restaurante (em Estabelecimento)'], ['estab', 'Nome do estabelecimento'], ['alergenicos', 'Alergênicos (CONTÉM)'], ['temperatura', 'Temperatura de conservação'], ['original', 'Validade da embalagem'], ['lote', 'Lote'], ['peso', 'Peso'], ['marca', 'Marca ou fabricante (procedência)'], ['sif', 'SIF'], ['local', 'Onde fica guardado'], ['resp', 'Responsável'], ['obs', 'Observação do produto'], ['qr', 'QR code para rastrear e dar baixa']];
  const el = abrirFolha({ titulo: 'Etiqueta', sobre: 'Tamanho e o que sai impresso', corpo: `
    <label class="campo"><span>Tamanho</span><select id="etTam">${Object.entries(TAMANHOS).map(([k, t]) => `<option value="${k}" ${k === i.tamanho ? 'selected' : ''}>${t.nome}</option>`).join('')}</select></label>
    <fieldset class="campo" id="etPosicao"><legend>Posição na impressora</legend>
      <div class="segmento">${[['esquerda', 'Esquerda'], ['centro', 'Centro'], ['direita', 'Direita']].map(([k, n]) => `<button type="button" data-alinhar="${k}" aria-pressed="${i.alinhar === k}">${n}</button>`).join('')}</div>
      <p class="dica">Etiqueta mais estreita que a impressora: escolha o lado onde o rolo encosta (o lado do sensor).</p>
      <p class="dica" id="etInicio" aria-live="polite"></p>
    </fieldset>
    <div class="duas"><label class="campo"><span>Espaço entre etiquetas</span><span class="com-unidade"><input id="etGap" inputmode="decimal" value="${i.gap}"><em>mm</em></span></label><label class="campo"><span>Avanço no fim</span><span class="com-unidade"><input id="etAvanco" inputmode="decimal" value="${i.avanco}"><em>mm</em></span></label></div>
    <p class="dica">Avanço: quanto o papel anda depois de imprimir, para destacar. Bobina: 15 mm. Etiqueta com espaço entre elas: 0.</p>
    <label class="marcar"><input type="checkbox" id="etGirar" ${i.girar ? 'checked' : ''}><span>Girar 180° (se sair de cabeça para baixo)</span></label>
    <div class="bloco"><h2>O que sai na etiqueta</h2>${CAMPOS.map(([k, n]) => `<label class="marcar"><input type="checkbox" data-campo="${k}" ${c[k] ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
    <div class="previa"><canvas id="etPrevia" aria-label="Exemplo de etiqueta"></canvas></div>` });
  const exemplo = () => {
    const agora = new Date();
    const v = fimDoDia(somarDias(agora, 3));
    desenharPrevia($('#etPrevia', el), { codigo: 'exemplo1', tipo: 'aberto', nome: 'Salsicha', conservacao: 'resfriado', obs: 'Contém glúten', manip: agora.toISOString(), original: paraISOData(somarDias(agora, 20)), vence: v.toISOString(), unidade: 'd', lote: 'L2389', peso: '500 g', marca: 'Perdigão', sif: '1234', local: 'Geladeira 1', alergenicos: ['Soja'], resp: usuario()?.nome || 'Maria', qtd: 1 });
  };
  el.__ajustes = () => {
    $('#etTam', el).value = i.tamanho;
    $('#etGap', el).value = i.gap;
    $('#etAvanco', el).value = i.avanco;
    $('#etGirar', el).checked = i.girar;
    const o = opcoesDesenho(), p = posicaoNaCabeca(o);
    $('#etPosicao', el).hidden = o.continuo || o.w >= p.cabecaMm;
    $$('[data-alinhar]', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.alinhar === i.alinhar)));
    const mm = (p.x / (o.dpi / 25.4)).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    $('#etInicio', el).textContent = `Começa a ${mm} mm da borda esquerda da cabeça.`;
    exemplo();
  };
  el.__ajustes();
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-alinhar]');
    if (!b) return;
    i.alinhar = b.dataset.alinhar;
    conferirModelo();
    db.salvar('cfg');
    atualizarAjustesImpressao();
  });
  el.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.dataset.campo) c[t.dataset.campo] = t.checked;
    else if (t.id === 'etTam') { i.tamanho = t.value; if (TAMANHOS[t.value]?.continuo) i.papel = t.value === 'c58' ? 58 : 80; }
    else if (t.id === 'etGap') i.gap = num(t.value) ?? i.gap;
    else if (t.id === 'etAvanco') { i.avanco = Math.max(0, Math.min(40, num(t.value) ?? i.avanco)); t.value = i.avanco; }
    else if (t.id === 'etGirar') i.girar = t.checked;
    conferirModelo();
    db.salvar('cfg');
    atualizarAjustesImpressao();
  });
}
function telaEstab() {
  const e = cfg().estab;
  const el = abrirFolha({ titulo: 'Estabelecimento', sobre: 'Sai na etiqueta e no relatório', corpo: `
    <label class="campo"><span>Nome</span><input id="esNome" maxlength="32" value="${esc(e.nome)}" placeholder="Ex.: Restaurante Bom Sabor"></label>
    <label class="campo"><span>CNPJ</span><input id="esCnpj" maxlength="18" inputmode="numeric" value="${esc(e.cnpj)}"></label>
    <label class="campo"><span>Endereço</span><input id="esEnd" maxlength="80" value="${esc(e.endereco)}"></label>
    <label class="campo"><span>Telefone</span><input id="esTel" maxlength="20" inputmode="tel" value="${esc(e.telefone)}"></label>
    <div class="campo"><span>Logo na etiqueta <em>sai em preto e branco</em></span><div class="linha-botoes"><label class="btn btn-sec btn-p" for="esLogo">Escolher imagem</label><input id="esLogo" type="file" accept="image/*" hidden><button type="button" class="btn btn-sec btn-p" id="esLogoTirar" ${e.logo ? '' : 'hidden'}>Tirar</button></div><img id="esLogoPrev" alt="" style="max-height:64px;max-width:240px;${e.logo ? '' : 'display:none'}" src="${e.logo || ''}"></div>` });
  $('#esLogo', el).addEventListener('change', (ev) => {
    const arq = ev.target.files?.[0];
    ev.target.value = '';
    if (!arq) return;
    const url = URL.createObjectURL(arq);
    const im = new Image();
    im.onload = () => {
      const h = Math.min(160, im.naturalHeight), w = Math.min(480, Math.round(im.naturalWidth * h / im.naturalHeight));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.drawImage(im, 0, 0, w, h);
      e.logo = cv.toDataURL('image/png'); db.salvar('cfg'); URL.revokeObjectURL(url);
      $('#esLogoPrev', el).src = e.logo; $('#esLogoPrev', el).style.display = ''; $('#esLogoTirar', el).hidden = false;
      carregarLogo(); aviso('Logo salvo. Ele sai no topo da etiqueta.');
    };
    im.src = url;
  });
  $('#esLogoTirar', el).addEventListener('click', () => { e.logo = ''; db.salvar('cfg'); carregarLogo(); $('#esLogoPrev', el).style.display = 'none'; $('#esLogoTirar', el).hidden = true; });
  el.addEventListener('input', () => { Object.assign(e, { nome: $('#esNome', el).value.trim(), cnpj: $('#esCnpj', el).value.trim(), endereco: $('#esEnd', el).value.trim(), telefone: $('#esTel', el).value.trim() }); db.salvar('cfg'); });
}
function fotoParaCopia({ id, execId, item, em, blob }) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve({ id, execId, item, em, tipo: blob.type, dados: leitor.result.split(',')[1] });
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsDataURL(blob);
  });
}
async function dicaFotos(el, aceitaFotos) {
  const fotos = aceitaFotos ? await todasFotos().catch(() => null) : [];
  let espaco;
  try { espaco = await navigator.storage?.estimate?.(); } catch { /* sem medição */ }
  const total = fotos ? `${fotos.length} ${fotos.length === 1 ? 'foto' : 'fotos'}` : 'Fotos indisponíveis';
  const uso = Number.isFinite(espaco?.usage) ? `${(espaco.usage / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB usados pelo app` : 'espaço usado indisponível';
  $('#cpEspaco', el).textContent = `${total} · ${uso}.`;
}
async function telaCopia() {
  const aceitaFotos = await fotosDisponiveis();
  const el = abrirFolha({ titulo: 'Cópia de segurança', corpo: `<p class="dica">Tudo fica guardado neste aparelho. Salve uma cópia de vez em quando e use para passar os dados para outro celular ou tablet.</p>
    <label class="marcar"><input type="checkbox" id="cpFotos" ${aceitaFotos ? '' : 'disabled'}><span>Incluir as fotos dos checklists (o arquivo fica maior)</span></label>
    <button type="button" class="btn btn-pri" id="cpSalvar">Salvar cópia</button><label class="btn btn-sec" for="cpRestaurar">Restaurar cópia</label><input id="cpRestaurar" type="file" accept="application/json,.json" hidden>
    <p class="dica" id="cpEspaco">Contando fotos…</p><button type="button" class="btn btn-perigo" id="cpApagarFotos" ${aceitaFotos ? '' : 'disabled'}>Apagar fotos de mais de 90 dias</button>` });
  dicaFotos(el, aceitaFotos);
  const ocupar = (ocupado) => {
    $('#cpSalvar', el).disabled = ocupado; $('#cpRestaurar', el).disabled = ocupado;
    $('#cpFotos', el).disabled = ocupado || !aceitaFotos; $('#cpApagarFotos', el).disabled = ocupado || !aceitaFotos;
  };
  $('#cpSalvar', el).addEventListener('click', async () => {
    ocupar(true);
    try {
      const dados = db.tudo();
      if ($('#cpFotos', el).checked) {
        dados.fotos = [];
        for (const foto of await todasFotos()) dados.fotos.push(await fotoParaCopia(foto));
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify(dados)], { type: 'application/json' }));
      baixar(url, `porto-etiquetas-copia-${paraISOData(new Date())}.json`);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { aviso('Não deu para salvar a cópia. Tente de novo.'); }
    finally { ocupar(false); }
  });
  $('#cpRestaurar', el).addEventListener('change', async (ev) => {
    const arq = ev.target.files?.[0];
    ev.target.value = '';
    if (!arq) return;
    autorizarGerente('Trocar os dados', async () => {
      ocupar(true);
      try {
        let dados;
        try { dados = JSON.parse(await arq.text()); db.restaurar(dados); await migrarPins(); }
        catch { aviso('Esse arquivo não é uma cópia deste app.'); return; }
        let falhou = false;
        if (dados.fotos?.length) { try { await restaurarFotos(dados.fotos); } catch { falhou = true; } }
        fecharFolhas(); renderAba();
        aviso(falhou ? 'Cópia restaurada, mas não deu para guardar as fotos neste aparelho.' : `Cópia restaurada: ${db.produtos.length} produtos e ${db.etiquetas.length} etiquetas`);
      } finally { ocupar(false); }
    });
  });
  let certeza = false;
  $('#cpApagarFotos', el).addEventListener('click', (ev) => {
    const botao = ev.currentTarget;
    if (!certeza) { certeza = true; botao.textContent = 'Toque de novo para apagar fotos antigas'; return; }
    autorizarGerente('Apagar fotos', async () => {
      ocupar(true);
      try {
        const quantas = await apagarFotosAntes(somarDias(new Date(), -90).toISOString());
        aviso(`${quantas} ${quantas === 1 ? 'foto apagada' : 'fotos apagadas'}.`);
        await dicaFotos(el, aceitaFotos);
      } catch { aviso('Não deu para apagar as fotos. Tente de novo.'); }
      finally { certeza = false; botao.textContent = 'Apagar fotos de mais de 90 dias'; ocupar(false); }
    });
  });
}
async function apagarTudo() {
  try { await limparFotos(); } catch { aviso('Não deu para apagar as fotos. Tente de novo.'); return; }
  for (const k of Object.keys(localStorage)) if (k.startsWith('etq2.')) localStorage.removeItem(k);
  location.replace(location.pathname);
}
function telaDemo() {
  const el = abrirFolha({ titulo: 'Demonstração', sobre: 'Para mostrar ao cliente', corpo: `<div class="bloco"><p class="dica">Carrega uma semana de uso de um restaurante: etiquetas em uso e vencendo, temperaturas com 2 fora da faixa, checklists, recebimentos e perdas em reais. Os dados atuais deste aparelho são trocados pelos de exemplo.</p><button type="button" class="btn btn-pri" id="demoCarregar">Carregar demonstração</button></div>
    <div class="bloco"><p class="dica">Apaga tudo deste aparelho (produtos, etiquetas, controles e ajustes) e volta para a tela de boas-vindas.</p><button type="button" class="btn btn-perigo" id="demoApagar">Apagar tudo e começar do zero</button></div>
    <p class="dica">Link que já abre com a demonstração num aparelho novo: ${esc(location.origin)}/?demo</p>` });
  $('#demoCarregar', el).addEventListener('click', () => autorizarGerente('Trocar os dados', () => { carregarDemonstracao(); db.cfg.demo = true; db.salvar('cfg'); fecharFolhas(); irPara('inicio'); aviso('Demonstração carregada'); }));
  let certeza = false;
  $('#demoApagar', el).addEventListener('click', (ev) => { if (!certeza) { certeza = true; ev.currentTarget.textContent = 'Toque de novo para apagar tudo'; return; } autorizarGerente('Apagar tudo', apagarTudo); });
}
function telaAjuda() {
  abrirFolha({ titulo: 'Ajuda e normas', corpo: `<div class="bloco ajuda">
    <h3>Primeira impressão</h3><ol><li>Ligue a impressora e o Bluetooth do celular.</li><li>Abra este app no Chrome (Android). No iPhone, use o app Bluefy.</li><li>Mais › Impressora › Conectar e escolha a impressora na lista (a VT MTP-III aparece como MTP-3).</li><li>Toque em Imprimir teste. Se sair estranho, teste as outras linguagens em Ajustes finos.</li></ol>
    <h3>Tipos de etiqueta</h3><p><b>Aberto:</b> embalagem aberta ou fracionada; a validade nunca passa da data da embalagem. <b>Preparado:</b> alimento feito na cozinha. <b>Descongelando:</b> produto que saiu do freezer para a geladeira. <b>Amostra:</b> porção guardada por 72 horas.</p>
    <h3>O que a Anvisa pede (RDC 216/2004)</h3><p>Produto aberto e não usado por inteiro precisa de nome, data em que foi fracionado e prazo de validade depois de aberto (item 4.8.6). Alimento preparado, guardado na geladeira ou no freezer, precisa de nome, data de preparo e prazo de validade (item 4.8.18). A Porto Etiquetas imprime tudo isso e guarda o histórico.</p>
    <h3>Validades e perdas</h3><p>Toda etiqueta impressa entra em Validades. Ao usar, toque em Usado. Se for para o lixo, toque em Descartar e informe o motivo e o peso: o relatório mostra quanto foi perdido, em reais quando o produto tem custo por kg.</p>
    <h3>QR code</h3><p>Cada etiqueta sai com um QR. Lendo pela câmera (botão no topo), o app abre a etiqueta, avisa se tem do mesmo produto vencendo antes e deixa dar baixa na hora.</p>
    <h3>Suporte</h3><p>Porto Balanças · (51) 3095-3007</p></div>` });
}

function telaRelatorios() {
  let per = 7;
  const el = abrirFolha({ titulo: 'Relatórios', sobre: 'Para a gestão e para a vigilância sanitária', corpo: `
    <div class="segmento" id="relPer"><button type="button" data-per="0" aria-pressed="false">Hoje</button><button type="button" data-per="7" aria-pressed="true">7 dias</button><button type="button" data-per="30" aria-pressed="false">30 dias</button><button type="button" data-per="mes" aria-pressed="false">Mês</button></div>
    <div id="relCorpo" class="pilha"></div>
    <div class="bloco"><h2>Baixar</h2><button type="button" class="btn btn-pri" id="relPdf">Relatório para a vigilância (PDF)</button><div class="linha-botoes"><button type="button" class="btn btn-sec btn-p" data-csv="etiquetas">Planilha de etiquetas</button><button type="button" class="btn btn-sec btn-p" data-csv="perdas">Planilha de perdas</button><button type="button" class="btn btn-sec btn-p" data-csv="temperaturas">Planilha de temperaturas</button><button type="button" class="btn btn-sec btn-p" data-csv="checklists">Planilha de checklists</button><button type="button" class="btn btn-sec btn-p" data-csv="recebimentos">Planilha de recebimentos</button></div></div>` });
  const periodo = () => {
    const fim = new Date();
    const ini = per === 'mes' ? inicioDoMes(fim) : soData(somarDias(fim, -(per || 0)));
    return { ini, fim };
  };
  const dados = () => {
    const { ini, fim } = periodo();
    const dentro = (iso) => { const d = new Date(iso); return d >= ini && d <= fim; };
    const etq = db.etiquetas.filter((e) => e.impressoEm && dentro(e.impressoEm));
    const perdas = db.etiquetas.flatMap((e) => baixasDe(e).filter((b) => b.motivo !== 'usado' && dentro(b.em)).map((baixa) => ({ ...e, baixa })));
    const temps = db.temperaturas.filter((t) => dentro(t.em));
    const checks = db.execucoes.filter((x) => dentro(x.em));
    return { ini, fim, etq, perdas, temps, checks, p: perdasNoPeriodo(ini, fim) };
  };
  const tabela = (cab, linhas) => (linhas.length ? `<div class="tabela-rolagem"><table class="tabela"><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="dica">Nada no período.</p>');
  const nomeEquip = (id) => db.equipamentos.find((e) => e.id === id)?.nome || 'Equipamento';
  const conferencia = (r) => conferido(r) ? `${r.verificadoPor} · ${dataCurta(new Date(r.verificadoEm))}` : '';
  const montar = () => {
    const d = dados();
    const porProd = new Map();
    for (const e of d.etq) porProd.set(e.nome, (porProd.get(e.nome) || 0) + (e.qtd || 1));
    const fora = d.temps.filter((t) => t.fora);
    $('#relCorpo', el).innerHTML = `<div class="kpis"><div class="kpi azul"><strong>${d.etq.reduce((n, e) => n + (e.qtd || 1), 0)}</strong><span>etiquetas</span></div><div class="kpi ${d.perdas.length ? 'vermelho' : ''}"><strong>${d.perdas.length}</strong><span>descartes${d.p.valor ? ` · ${moeda(d.p.valor)}` : ''}</span></div><div class="kpi ${fora.length ? 'laranja' : ''}"><strong>${d.temps.length}</strong><span>temperaturas · ${fora.length} fora</span></div><div class="kpi"><strong>${d.checks.length}</strong><span>checklists</span></div></div>
      <h2 class="subtitulo">Mais etiquetados</h2>${tabela(['Produto', 'Etiquetas'], [...porProd].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n, q]) => [n, q]))}
      <h2 class="subtitulo">Perdas</h2>${tabela(['Data', 'Produto', 'Cópias', 'Motivo', 'Peso', 'Por'], d.perdas.map((e) => [dataHoraCurta(new Date(e.baixa.em)), e.nome, e.baixa.qtd, MOTIVOS[e.baixa.motivo], e.baixa.pesoKg ? fmtKg(e.baixa.pesoKg) : '', e.baixa.por || '']))}
      <h2 class="subtitulo">Temperaturas fora da faixa</h2>${tabela(['Data', 'Equipamento', 'Medida', 'Ação'], fora.map((t) => [dataHoraCurta(new Date(t.em)), nomeEquip(t.equipId), fmtTemp(t.valor), t.acao || '']))}`;
  };
  montar();
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-per]');
    if (b) { per = b.dataset.per === 'mes' ? 'mes' : Number(b.dataset.per); $$('[data-per]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); montar(); return; }
    const c = ev.target.closest('[data-csv]');
    if (!c) return;
    const d = dados();
    const dia = paraISOData(new Date());
    if (c.dataset.csv === 'etiquetas') baixarCSV(`etiquetas-${dia}.csv`, [['impressa', 'produto', 'tipo', 'conservação', 'aberto/preparado', 'vence', 'lote', 'peso', 'responsável', 'quantidade', 'código', 'baixa'], ...d.etq.map((e) => [dataHoraCurta(new Date(e.impressoEm)), e.nome, TIPOS[e.tipo]?.nome, CONSERVACOES[e.conservacao]?.nome, dataHoraCurta(new Date(e.manip)), textoVence(e), e.lote, e.peso, e.resp, e.qtd, e.codigo, e.baixa ? MOTIVOS[e.baixa.motivo] : ''])]);
    if (c.dataset.csv === 'perdas') baixarCSV(`perdas-${dia}.csv`, [['data', 'produto', 'cópias', 'motivo', 'peso_kg', 'valor_rs', 'por', 'obs'], ...d.perdas.map((e) => { const p = db.produtos.find((x) => x.id === e.produtoId); return [dataHoraCurta(new Date(e.baixa.em)), e.nome, e.baixa.qtd, MOTIVOS[e.baixa.motivo], e.baixa.pesoKg ?? '', p?.custoKg && e.baixa.pesoKg ? (p.custoKg * e.baixa.pesoKg).toFixed(2).replace('.', ',') : '', e.baixa.por, e.baixa.obs]; })]);
    if (c.dataset.csv === 'temperaturas') baixarCSV(`temperaturas-${dia}.csv`, [['data', 'equipamento', 'temperatura', 'faixa', 'fora', 'ação', 'por', 'verificado por', 'verificado em'], ...d.temps.map((t) => { const eq = db.equipamentos.find((x) => x.id === t.equipId); return [dataHoraCurta(new Date(t.em)), nomeEquip(t.equipId), String(t.valor).replace('.', ','), eq ? faixaTxt(eq) : '', t.fora ? 'sim' : 'não', t.acao, t.por, t.verificadoPor || '', t.verificadoEm ? dataHoraCurta(new Date(t.verificadoEm)) : '']; })]);
    if (c.dataset.csv === 'recebimentos') baixarCSV(`recebimentos-${dia}.csv`, [['data', 'produto', 'fornecedor', 'nf', 'temperatura', 'acima_do_limite', 'quantidade', 'lote', 'validade', 'embalagem_ok', 'sif_ok', 'por', 'verificado por', 'verificado em'], ...db.recebimentos.filter((r) => { const x = new Date(r.em); return x >= d.ini && x <= d.fim; }).map((r) => [dataHoraCurta(new Date(r.em)), r.nome, r.fornecedor, r.nf, r.temp ?? '', r.fora ? 'sim' : 'não', r.qtd, r.lote, r.validade, r.embalagemOk ? 'sim' : 'não', r.sifOk ? 'sim' : 'não', r.por, r.verificadoPor || '', r.verificadoEm ? dataHoraCurta(new Date(r.verificadoEm)) : ''])]);
    if (c.dataset.csv === 'checklists') baixarCSV(`checklists-${dia}.csv`, [['data', 'checklist', 'item', 'feito', 'obs', 'por', 'foto'], ...d.checks.flatMap((x) => x.itens.map((i) => [dataHoraCurta(new Date(x.em)), x.nome, i.texto, i.ok ? 'sim' : 'não', i.obs, x.por, i.fotoId ? 'sim' : 'não']))]);
  });
  $('#relPdf', el).addEventListener('click', () => {
    const d = dados();
    const e = cfg().estab;
    const tab = (cab, linhas) => (linhas.length ? `<table><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p>Sem registros no período.</p>');
    const area = $('#areaImpressao');
    area.innerHTML = `<style>@page { size: A4; margin: 12mm }</style><div class="rel">
      <div class="rel-topo"><div><h1>Controle de segurança dos alimentos</h1><div><b>${esc(e.nome || 'Estabelecimento')}</b>${e.cnpj ? ` · CNPJ ${esc(e.cnpj)}` : ''}</div><div>${esc(e.endereco || '')}${e.telefone ? ` · ${esc(e.telefone)}` : ''}</div></div><div style="text-align:right">Período: ${dataCurta(d.ini)} a ${dataCurta(d.fim)}<br>Gerado em ${dataHoraCurta(new Date())}</div></div>
      <div class="rel-resumo"><div><strong>${d.etq.reduce((n, x) => n + (x.qtd || 1), 0)}</strong>etiquetas</div><div><strong>${d.perdas.length}</strong>descartes${d.p.valor ? ` (${moeda(d.p.valor)})` : ''}</div><div><strong>${d.temps.length}</strong>temperaturas (${d.temps.filter((t) => t.fora).length} fora)</div><div><strong>${d.checks.length}</strong>checklists</div></div>
      <h2>Etiquetas emitidas (RDC 216/2004, itens 4.8.6 e 4.8.18)</h2>${tab(['Impressa', 'Produto', 'Tipo', 'Aberto ou preparado', 'Validade', 'Lote', 'Responsável'], d.etq.map((x) => [dataHoraCurta(new Date(x.impressoEm)), x.nome, TIPOS[x.tipo]?.nome, dataHoraCurta(new Date(x.manip)), textoVence(x), x.lote, x.resp]))}
      <h2>Temperaturas dos equipamentos</h2>${tab(['Data', 'Equipamento', 'Medida', 'Faixa', 'Situação', 'Ação corretiva', 'Por', 'Conferido'], d.temps.map((t) => { const eq = db.equipamentos.find((x) => x.id === t.equipId); return [dataHoraCurta(new Date(t.em)), nomeEquip(t.equipId), fmtTemp(t.valor), eq ? faixaTxt(eq) : '', t.fora ? 'FORA' : 'ok', t.acao, t.por, conferencia(t)]; }))}
      <h2>Checklists</h2>${tab(['Data', 'Checklist', 'Item', 'Feito', 'Observação', 'Por'], d.checks.flatMap((x) => x.itens.map((i) => [dataHoraCurta(new Date(x.em)), x.nome, i.texto + (i.fotoId ? ' (foto)' : ''), i.ok ? 'Sim' : 'Não', i.obs, x.por])))}
      <h2>Recebimento de mercadorias</h2>${tab(['Data', 'Produto', 'Fornecedor', 'NF', 'Temperatura', 'Lote', 'Validade', 'Conferência', 'Por', 'Conferido'], db.recebimentos.filter((r) => { const x = new Date(r.em); return x >= d.ini && x <= d.fim; }).map((r) => [dataHoraCurta(new Date(r.em)), r.nome, r.fornecedor, r.nf, r.temp !== null && r.temp !== undefined ? fmtTemp(r.temp) + (r.fora ? ' (acima)' : '') : '', r.lote, r.validade ? dataCurta(deISOData(r.validade)) : '', [r.embalagemOk ? 'embalagem ok' : 'embalagem com problema', r.sifOk ? 'SIF ok' : 'sem SIF'].join(', '), r.por, conferencia(r)]))}
      <h2>Descartes</h2>${tab(['Data', 'Produto', 'Cópias', 'Motivo', 'Peso', 'Por'], d.perdas.map((x) => [dataHoraCurta(new Date(x.baixa.em)), x.nome, x.baixa.qtd, MOTIVOS[x.baixa.motivo], x.baixa.pesoKg ? fmtKg(x.baixa.pesoKg) : '', x.baixa.por]))}
      <div class="rel-assinaturas">${['Responsável pelo estabelecimento', 'Visto do responsável técnico'].map((titulo) => `<div class="rel-assinatura"><h2>${esc(titulo)}</h2><div class="rel-assinatura-campos"><span>Nome <i></i></span><span>Assinatura <i></i></span><span>Data ___/___/______</span></div></div>`).join('')}<p>Registros verificados, datados e rubricados (Portaria SES/RS 799/2023).</p></div>
      <div class="rel-rodape">Gerado pela Porto Etiquetas · Porto Balanças (51) 3095-3007</div></div>`;
    setTimeout(() => window.print(), 100);
  });
}

// ================================================================ boas-vindas
function boasVindas() {
  let passo = 1;
  const el = abrirFolha({ titulo: 'Bem-vindo', sobre: 'Porto Etiquetas', corpo: '<div id="bvCorpo" class="pilha"></div>', rodape: '<button type="button" class="btn btn-sec" id="bvPular">Pular</button><button type="button" class="btn btn-pri btn-grande" id="bvSeguir">Continuar</button>', aoFechar: () => { cfg().configurado = true; db.salvar('cfg'); renderAba(); } });
  const pontos = () => `<div class="passos-boasvindas">${[1, 2, 3].map((n) => `<i class="${n <= passo ? 'feito' : ''}"></i>`).join('')}</div>`;
  const montar = () => {
    const c = $('#bvCorpo', el);
    if (passo === 1) c.innerHTML = `${pontos()}<div class="heroi"><img src="marca/porto-logo-branco.png" alt="Porto Balanças"><h2>Etiqueta de validade em 3 toques</h2><p>Escolha o produto, confira a validade e imprima. O app guarda tudo: validades, temperaturas, checklists e perdas.</p></div>
      <label class="campo"><span>Nome do restaurante</span><input id="bvNome" maxlength="32" value="${esc(cfg().estab.nome)}" placeholder="Sai no topo da etiqueta"></label><label class="campo"><span>CNPJ <em>opcional, para o relatório</em></span><input id="bvCnpj" maxlength="18" inputmode="numeric" value="${esc(cfg().estab.cnpj)}"></label>`;
    if (passo === 2) c.innerHTML = `${pontos()}<h2 class="titulo-aba" style="margin:0">Seus produtos</h2><p class="dica">Comece com ${produtosDaBiblioteca().length} produtos comuns de cozinha (frios, laticínios, carnes, preparações, molhos e mais) e ajuste os prazos com a nutricionista. Dá para cadastrar os seus depois.</p>
      <button type="button" class="opcao" data-bib="sim" aria-pressed="true"><strong>Usar a lista sugerida</strong><span>${produtosDaBiblioteca().length} produtos prontos para etiquetar</span></button><button type="button" class="opcao" data-bib="nao" aria-pressed="false"><strong>Começar vazio</strong><span>Cadastro os meus produtos</span></button>`;
    if (passo === 3) c.innerHTML = `${pontos()}<h2 class="titulo-aba" style="margin:0">Sua impressora</h2><label class="campo"><span>Modelo</span><select id="bvModelo"><option value="mtp3-cupom">VT MTP-III · papel de cupom</option><option value="mtp3-etiqueta">VT MTP-III LBT · rolo de etiqueta</option><option value="mtp3-60x40-dir">VT MTP-III · etiqueta 60×40 (alinhada à direita)</option><option value="outra">Outra impressora</option></select></label><button type="button" class="btn btn-sec" id="bvConectar"><svg class="ic"><use href="#i-impressora"/></svg>Conectar agora</button><p class="dica" id="bvDicaImpressora"></p><p class="dica">Dá para conectar depois em Mais › Impressora.</p>`;
    $('#bvSeguir', el).textContent = passo === 3 ? 'Começar' : 'Continuar';
    if (passo === 3) {
      el.__ajustes = () => { $('#bvModelo', el).value = cfg().imp.modelo; $('#bvDicaImpressora', el).textContent = dicaModelo(); };
      el.__ajustes();
      $('#bvModelo', el).addEventListener('change', (ev) => { aplicarModelo(ev.target.value); db.salvar('cfg'); });
      $('#bvConectar', el).addEventListener('click', async () => {
        const via = recomendarSerial() ? 'serial' : 'bluetooth';
        if (await conectarManual(via)) escolherVia(via);
      });
    }
  };
  let usarBib = true;
  el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-bib]'); if (b) { usarBib = b.dataset.bib === 'sim'; $$('[data-bib]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); } });
  $('#bvPular', el).addEventListener('click', fecharFolha);
  $('#bvSeguir', el).addEventListener('click', () => {
    if (passo === 1) { cfg().estab.nome = $('#bvNome', el).value.trim(); cfg().estab.cnpj = $('#bvCnpj', el).value.trim(); db.salvar('cfg'); }
    if (passo === 2 && usarBib && !db.produtos.length) { db.produtos.push(...produtosDaBiblioteca()); db.salvar('produtos'); }
    if (passo === 3) { aplicarModelo($('#bvModelo', el).value); db.salvar('cfg'); fecharFolha(); irPara('etiquetar'); return; }
    passo++;
    montar();
  });
  montar();
}

// ================================================================ imprimir na hora (um toque)
async function imprimirRapido(p, botao, modo = cfg().imp.via) {
  const tipo = p.tipo === 'preparado' ? 'preparado' : 'aberto';
  const m = modosDe(p, tipo)[0];
  if (!m) { abrirNovaEtiqueta(p); return; }
  const agora = new Date();
  const { vence, unidade } = calcular(agora, m[1], null);
  const reg = { id: novoId(), codigo: novoCodigo(), tipo, produtoId: p.id, nome: p.nome, conservacao: m[0], obs: p.obs || '', manip: agora.toISOString(), original: '', vence: vence.toISOString(), unidade, lote: '', peso: '', marca: p.marca || '', sif: p.sif || '', local: '', alergenicos: p.alergenicos || [], resp: usuario()?.nome || cfg().ultimoResp || '', respId: usuario()?.id || '', qtd: 1, impressoEm: '', baixa: null };
  if (!(await imprimirRegistro(reg, 1, modo, botao, (m) => imprimirRapido(p, botao, m))) || modo === 'imagem') return;
  reg.impressoEm = new Date().toISOString();
  db.etiquetas.unshift(reg);
  db.salvar('etiquetas');
  renderAba();
  avisoImpressao(`${p.nome}: etiqueta impressa · vence ${textoVence(reg)}`, modo);
}

// ================================================================ produção do dia e recebimento
function abrirProducao() {
  if (!db.produtos.length) { aviso('Cadastre os produtos primeiro.'); return; }
  prepararConexao();
  const qt = new Map();
  const tipoDe = (p) => (p.tipo === 'preparado' ? 'preparado' : 'aberto');
  const el = abrirFolha({ titulo: 'Produção do dia', sobre: 'Várias etiquetas de uma vez', corpo: `<p class="dica">Marque quantas etiquetas de cada produto. Todas saem com a hora de agora, o jeito de guardar principal e o responsável escolhido.</p>
    <div class="busca"><svg class="ic" aria-hidden="true"><use href="#i-busca"/></svg><input id="buscaProducao" type="search" placeholder="Buscar produto" autocomplete="off" aria-label="Buscar produto"></div>
    <div id="listaProducao" class="lista"></div>`, rodape: '<button type="button" class="btn btn-pri btn-grande" id="prodImprimir" disabled>Imprimir</button>' });
  const total = () => [...qt.values()].reduce((a, b) => a + b, 0);
  const lista = () => {
    const termo = normal($('#buscaProducao', el).value.trim());
    const ps = db.produtos.filter((p) => !termo || normal(p.nome).includes(termo)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    $('#listaProducao', el).innerHTML = ps.map((p) => { const m = modosDe(p, tipoDe(p))[0]; return `<div class="check-item"><p>${esc(p.nome)}<br><span class="item-meta">${m ? `${CONSERVACOES[m[0]].nome} · ${fmtRegra(m[1])}` : 'sem prazo'}</span></p><div class="contador" style="height:46px"><button type="button" data-pq="${p.id}" data-d="-1" aria-label="Menos">−</button><output>${qt.get(p.id) || 0}</output><button type="button" data-pq="${p.id}" data-d="1" aria-label="Mais">+</button></div></div>`; }).join('');
    const n = total();
    $('#prodImprimir', el).disabled = !n;
    $('#prodImprimir', el).textContent = n ? `Imprimir ${n} ${n === 1 ? 'etiqueta' : 'etiquetas'}` : 'Imprimir';
  };
  lista();
  $('#buscaProducao', el).addEventListener('input', lista);
  el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-pq]'); if (!b) return; qt.set(b.dataset.pq, Math.max(0, Math.min(50, (qt.get(b.dataset.pq) || 0) + Number(b.dataset.d)))); lista(); });
  const botao = $('#prodImprimir', el);
  const imprimir = async (modo = cfg().imp.via) => {
    const agora = new Date();
    const regs = [];
    for (const [id, q] of qt) {
      if (!q) continue;
      const p = db.produtos.find((x) => x.id === id);
      const m = p && modosDe(p, tipoDe(p))[0];
      if (!m) continue;
      const { vence, unidade } = calcular(agora, m[1], null);
      regs.push({ id: novoId(), codigo: novoCodigo(), tipo: tipoDe(p), produtoId: p.id, nome: p.nome, conservacao: m[0], obs: p.obs || '', manip: agora.toISOString(), original: '', vence: vence.toISOString(), unidade, lote: '', peso: '', marca: p.marca || '', sif: p.sif || '', local: '', alergenicos: p.alergenicos || [], resp: usuario()?.nome || cfg().ultimoResp || '', respId: usuario()?.id || '', qtd: q, impressoEm: '', baixa: null });
    }
    if (!regs.length) return;
    let imagens;
    const bytes = juntar(regs.map((r) => {
      const trabalho = prepararImpressao(r, copiasParaImprimir(r), modo);
      if (trabalho.imagens) {
        imagens ||= { ...trabalho.imagens, urls: [] };
        imagens.urls.push(...trabalho.imagens.urls);
      }
      return trabalho.bytes;
    }));
    if (!(await enviarImpressao({ bytes, imagens, botao, modo, outras: imprimir })) || modo === 'imagem') return;
    const em = new Date().toISOString();
    for (const r of regs) { r.impressoEm = em; db.etiquetas.unshift(r); }
    db.salvar('etiquetas');
    fecharFolhas();
    renderAba();
    avisoImpressao(`${regs.reduce((n, r) => n + r.qtd, 0)} etiquetas da produção enviadas para a impressora`, modo);
  };
  botao.addEventListener('click', () => imprimir());
}
function abrirRecebimento() {
  if (!db.produtos.length) { aviso('Cadastre os produtos primeiro.'); return; }
  prepararConexao();
  const ps = [...db.produtos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  let cons = 'resfriado';
  const el = abrirFolha({ titulo: 'Receber mercadoria', sobre: 'Conferência na entrega', corpo: `
    <label class="campo"><span>Produto</span><select id="rcProd">${ps.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select></label>
    <div class="duas"><label class="campo"><span>Fornecedor</span><input id="rcForn" maxlength="24"></label><label class="campo"><span>Nota fiscal <em>opcional</em></span><input id="rcNF" maxlength="20" inputmode="numeric"></label></div>
    <fieldset class="campo"><legend>Como vai ser guardado</legend><div class="opcoes">${['resfriado', 'congelado', 'ambiente'].map((k) => `<button type="button" class="opcao" data-rcons="${k}" aria-pressed="${k === cons}"><strong>${CONSERVACOES[k].nome}</strong></button>`).join('')}</div></fieldset>
    <div class="duas"><label class="campo"><span>Temperatura na chegada</span><span class="com-unidade"><input id="rcTemp" inputmode="decimal" placeholder="Ex.: 4"><em>°C</em></span></label><label class="campo"><span>Quantidade ou peso</span><input id="rcQtd" maxlength="14" placeholder="Ex.: 5 kg"></label></div>
    <div class="duas"><label class="campo"><span>Lote</span><input id="rcLote" maxlength="20"></label><label class="campo"><span>Validade</span><input id="rcVal" type="date"></label></div>
    <div class="bloco"><label class="marcar"><input type="checkbox" id="rcEmb" checked><span>Embalagem íntegra e limpa</span></label><label class="marcar"><input type="checkbox" id="rcSif" checked><span>SIF ou registro conferido</span></label></div>
    <p class="erro" id="rcErro" hidden></p>`,
  rodape: '<button type="button" class="btn btn-sec" id="rcSalvar">Só registrar</button><button type="button" class="btn btn-pri btn-grande" id="rcImprimir">Registrar e etiquetar</button>' });
  el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-rcons]'); if (!b) return; cons = b.dataset.rcons; $$('[data-rcons]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
  const registrar = async (etiquetar, botao, modo = cfg().imp.via) => {
    const p = db.produtos.find((x) => x.id === $('#rcProd', el).value);
    const temp = num($('#rcTemp', el).value);
    const val = deISOData($('#rcVal', el).value);
    const erro = (m) => { $('#rcErro', el).textContent = m; $('#rcErro', el).hidden = false; };
    if (etiquetar && !val) { erro('Informe a validade para imprimir a etiqueta.'); return; }
    if (val && val < soData(new Date())) { erro('Essa validade já passou: não receba o produto.'); return; }
    const fora = temp !== null && ((cons === 'resfriado' && temp > 7) || (cons === 'congelado' && temp > -12));
    const rec = { id: novoId(), em: new Date().toISOString(), produtoId: p.id, nome: p.nome, fornecedor: $('#rcForn', el).value.trim(), nf: $('#rcNF', el).value.trim(), temp, fora, qtd: $('#rcQtd', el).value.trim(), lote: $('#rcLote', el).value.trim(), validade: val ? paraISOData(val) : '', conservacao: cons, embalagemOk: $('#rcEmb', el).checked, sifOk: $('#rcSif', el).checked, por: usuario()?.nome || cfg().ultimoResp || '', verificadoPor: '', verificadoEm: '' };
    if (etiquetar) {
      const fim = fimDoDia(val);
      const reg = { id: novoId(), codigo: novoCodigo(), tipo: 'recebido', produtoId: p.id, nome: p.nome, conservacao: cons, obs: p.obs || '', manip: rec.em, original: '', vence: fim.toISOString(), unidade: 'd', lote: rec.lote, peso: rec.qtd, marca: p.marca || '', sif: p.sif || '', local: '', fornecedor: rec.fornecedor, alergenicos: p.alergenicos || [], resp: rec.por, respId: usuario()?.id || '', qtd: 1, impressoEm: '', baixa: null };
      if (!(await imprimirRegistro(reg, 1, modo, botao, (m) => registrar(etiquetar, botao, m))) || modo === 'imagem') return;
      reg.impressoEm = new Date().toISOString();
      db.etiquetas.unshift(reg);
      db.salvar('etiquetas');
    }
    db.recebimentos.unshift(rec);
    db.salvar('recebimentos');
    fecharFolhas();
    renderAba();
    const msg = fora ? `${p.nome} recebido com temperatura acima do limite (${fmtTemp(temp)})` : `${p.nome} recebido${etiquetar ? ' e etiquetado' : ''}`;
    if (etiquetar) avisoImpressao(msg, modo);
    else aviso(msg);
  };
  $('#rcSalvar', el).addEventListener('click', (ev) => registrar(false, ev.currentTarget));
  $('#rcImprimir', el).addEventListener('click', (ev) => registrar(true, ev.currentTarget));
}

// ================================================================ eventos gerais
document.addEventListener('click', (ev) => {
  const t = ev.target;
  if (t.closest('[data-buscar]')) {
    filtroCat = '';
    $('#busca').value = '';
    irPara('etiquetar');
    $('#busca').focus();
    return;
  }
  const prazo = t.closest('[data-prazo]');
  if (prazo) {
    const valor = prazo.dataset.prazo;
    filtroInicio = filtroInicio === valor ? '' : valor;
    renderInicio();
    $(`[data-prazo="${valor}"]`).focus({ preventScroll: true });
    return;
  }
  const ir = t.closest('[data-ir]');
  if (ir && !t.closest('.folha')) {
    if (ir.dataset.controle) abaControle = ir.dataset.controle;
    if (ir.dataset.ir === 'validades') {
      modoVal = 'uso';
      if ($('#buscaVal')) $('#buscaVal').value = '';
      $$('[data-modoval]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modoval === modoVal)));
    }
    irPara(ir.dataset.ir);
    return;
  }
  const ac = t.closest('[data-acao]');
  if (ac) {
    const a = ac.dataset.acao;
    if (a === 'ler-qr') abrirLeitorQR();
    if (a === 'novo-produto') abrirProduto(null, ac.dataset.nome || '');
    if (a === 'biblioteca') carregarBiblioteca();
    if (a === 'novo-equip') abrirEquip();
    if (a === 'novo-check') editarChecklist();
    if (a === 'producao') abrirProducao();
    if (a === 'recebimento') abrirRecebimento();
    if (a === 'conferir-registros') abrirConferencia();
    return;
  }
  const achar = (id) => db.etiquetas.find((e) => e.id === id);
  const todas = t.closest('[data-baixar-todas]');
  if (todas) { const e = achar(todas.dataset.baixarTodas); fecharFolha(); if (e) abrirBaixaTodas(e); return; }
  const u = t.closest('[data-usado]');
  if (u) { const e = achar(u.dataset.usado); if (t.closest('.folha')) fecharFolha(); if (e) darBaixa(e, 'usado', null, '', Number(u.dataset.copia) || undefined); return; }
  const d = t.closest('[data-descartar]');
  if (d) { const e = achar(d.dataset.descartar); if (t.closest('.folha')) fecharFolha(); if (e) abrirDescarte(e, Number(d.dataset.copia) || undefined); return; }
  const r = t.closest('[data-reimprimir]');
  if (r) { const e = achar(r.dataset.reimprimir); const modo = cfg().imp.via; if (e) imprimirRegistro(e, copiasParaImprimir(e, Number(r.dataset.copia) || undefined), modo, r).then((ok) => ok && avisoImpressao(`${e.nome}: reimpressão enviada`, modo)); return; }
  const des = t.closest('[data-desfazer]');
  if (des) { const e = achar(des.dataset.desfazer); const n = Number(des.dataset.copia) || undefined; if (t.closest('.folha')) fecharFolha(); if (e) { desfazerBaixa(e, n); aviso(`${e.nome}${n ? ` · cópia ${n}` : ''} voltou para em uso`); } return; }
  const det = t.closest('[data-detalhe]');
  if (det) { const e = achar(det.dataset.detalhe); if (e) abrirDetalhe(e); return; }
  const rp = t.closest('[data-rapido]');
  if (rp) { const p = db.produtos.find((x) => x.id === rp.dataset.rapido); if (p) imprimirRapido(p, rp); return; }
  const pr = t.closest('[data-produto]');
  if (pr) { const p = db.produtos.find((x) => x.id === pr.dataset.produto); if (p) abrirNovaEtiqueta(p); return; }
  const cat = t.closest('[data-cat]');
  if (cat) { filtroCat = cat.dataset.cat; renderEtiquetar(); return; }
  const ctrl = t.closest('[data-ctrl]');
  if (ctrl) { abaControle = ctrl.dataset.ctrl; renderControles(); return; }
  const eqb = t.closest('[data-editar-equip]');
  if (eqb) { abrirEquip(db.equipamentos.find((x) => x.id === eqb.dataset.editarEquip)); return; }
  const fc = t.closest('[data-fazer-check]');
  if (fc) { fazerChecklist(db.checklists.find((x) => x.id === fc.dataset.fazerCheck)); return; }
  const vc = t.closest('[data-ver-check]');
  if (vc) { const execucao = db.execucoes.find((x) => x.id === vc.dataset.verCheck); if (execucao) verChecklist(execucao); return; }
  const ec = t.closest('[data-editar-check]');
  if (ec) { editarChecklist(db.checklists.find((x) => x.id === ec.dataset.editarCheck)); return; }
  const m = t.closest('[data-mais]');
  if (m) { if (precisaGerente.has(m.dataset.mais) && !podeGerenciar()) { pedirGerente(); return; } telasMais[m.dataset.mais](); }
});
document.addEventListener('submit', (ev) => {
  const f = ev.target.closest('[data-registrar]');
  if (!f) return;
  ev.preventDefault();
  const eq = db.equipamentos.find((x) => x.id === f.dataset.registrar);
  const v = num($('input', f).value);
  if (v === null || v < -60 || v > 150) { aviso('Digite a temperatura, por exemplo 4 ou -18.'); return; }
  registrarTemperatura(eq, v);
});
$$('[data-aba]').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.aba)));
$('#busca').addEventListener('input', renderEtiquetar);
$('#btnLerQR').addEventListener('click', abrirLeitorQR);
$('#btnUsuario').addEventListener('click', escolherUsuario);
$('#btnImpressora').addEventListener('click', () => (impressoraDaVia()?.conectada() || !impressoraDaVia() ? telaImpressora() : conectarManual()));

// busca por voz
const Reconhecer = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Reconhecer) {
  const bv = $('#btnVoz');
  bv.hidden = false;
  bv.addEventListener('click', () => {
    const rec = new Reconhecer();
    rec.lang = 'pt-BR';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    bv.classList.add('ouvindo');
    rec.onresult = (ev) => {
      const fala = ev.results[0][0].transcript.trim();
      $('#busca').value = fala;
      renderEtiquetar();
      const termo = normal(fala);
      const achados = db.produtos.filter((p) => normal(p.nome).includes(termo) || termo.includes(normal(p.nome)));
      if (achados.length === 1) abrirNovaEtiqueta(achados[0]);
    };
    rec.onerror = () => aviso('Não entendi. Tente de novo ou digite.');
    rec.onend = () => bv.classList.remove('ouvindo');
    rec.start();
  });
}

// instalar e tela ligada
let pedidoInstalar = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedidoInstalar = e; $('#btnInstalar').hidden = false; });
$('#btnInstalar').addEventListener('click', async () => { if (!pedidoInstalar) return; pedidoInstalar.prompt(); try { await pedidoInstalar.userChoice; } catch { /* nada */ } pedidoInstalar = null; $('#btnInstalar').hidden = true; });
window.addEventListener('appinstalled', () => { $('#btnInstalar').hidden = true; });
let trava = null;
async function manterTela() {
  try { if (cfg().telaLigada && 'wakeLock' in navigator && document.visibilityState === 'visible') trava = await navigator.wakeLock.request('screen'); else { await trava?.release(); trava = null; } } catch { /* nada */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { manterTela(); renderAba(); verificarRelogio(); } });
window.addEventListener('online', () => verificarRelogio());
window.addEventListener('offline', () => { relogio = null; atualizarAvisoHora(); });

// ================================================================ início
impressora.aoMudar = serial.aoMudar = () => { atualizarTopo(); atualizarListasAbertas(); };
carregarLogo(() => renderAba());
if (new URLSearchParams(location.search).has('demo')) {
  if (!db.etiquetas.length) autorizarGerente('Trocar os dados', () => { carregarDemonstracao(); db.cfg.demo = true; db.salvar('cfg'); fecharFolhas(); irPara('inicio'); });
  history.replaceState(null, '', location.pathname);
}
irPara('inicio');
if (!cfg().configurado && !db.produtos.length) boasVindas();
prepararConexao();
if (location.hash.startsWith('#e=')) { const h = location.hash; history.replaceState(null, '', location.pathname); tratarCodigo(h, false); }
manterTela();
verificarRelogio();
setInterval(() => { if (!pilha.length) renderAba(); else atualizarTopo(); }, 60000);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
