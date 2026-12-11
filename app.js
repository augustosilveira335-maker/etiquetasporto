import { TAMANHOS, CONSERVACOES, desenhar, desenharTeste, paraBits, pintarBits, dataCurta, dataHoraCurta, diaSemana } from './etiqueta.js';
import { impressora, montarBytes, viaRawBT, viaSistema } from './impressora.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
const dois = (n) => String(n).padStart(2, '0');
const normal = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmtDias = (n) => (n === 0 ? 'mesmo dia' : n === 1 ? '1 dia' : `${n} dias`);
const NOMES_LING = { escpos: 'ESC/POS', tspl: 'TSPL', zpl: 'ZPL', cpcl: 'CPCL' };

// ---------------------------------------------------------------- dados (ficam no aparelho)
const K = { prod: 'etq.produtos', hist: 'etq.historico', cfg: 'etq.config', lote: 'etq.lote' };
function ler(k, padrao) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : padrao; } catch { return padrao; } }
function gravar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { aviso('Não consegui salvar neste aparelho.'); return false; } }

const MODELOS = {
  'mtp3-cupom': { ling: 'escpos', papel: 80, tamanho: 'c80', avanco: 12, gsff: false },
  'mtp3-etiqueta': { ling: 'tspl', papel: 80, tamanho: '50x30', gap: 2, avanco: 0 },
};
const CFG0 = {
  estab: '', responsaveis: [], modelo: 'mtp3-cupom', ling: 'escpos', papel: 80, tamanho: 'c80', gap: 2, avanco: 12,
  girar: false, offX: 0, offY: 0, dpi: 203, densidade: 10, pacote: 128, pausa: 20, inverter: true, gsff: false,
  impressoraId: '', ultimoResp: '',
};
let cfg = { ...CFG0, ...ler(K.cfg, {}) };
let produtos = ler(K.prod, []);
let historico = ler(K.hist, []);
const salvarCfg = () => gravar(K.cfg, cfg);
const salvarProdutos = () => gravar(K.prod, produtos);
const salvarHistorico = () => gravar(K.hist, historico);
const salvarTudo = () => { salvarCfg(); salvarProdutos(); salvarHistorico(); };

const EXEMPLOS = [
  { nome: 'Salsicha', grupo: 'Frios e embutidos', dias: { resfriado: 3, congelado: 30 } },
  { nome: 'Presunto fatiado', grupo: 'Frios e embutidos', dias: { resfriado: 3 } },
  { nome: 'Queijo muçarela fatiado', grupo: 'Laticínios', dias: { resfriado: 5 } },
  { nome: 'Bacon em cubos', grupo: 'Frios e embutidos', dias: { resfriado: 5, congelado: 30 } },
  { nome: 'Creme de leite', grupo: 'Laticínios', dias: { resfriado: 3 } },
  { nome: 'Molho de tomate', grupo: 'Molhos', dias: { resfriado: 3, congelado: 30 } },
  { nome: 'Frango desfiado', grupo: 'Preparações', dias: { resfriado: 3, congelado: 30 } },
  { nome: 'Carne moída', grupo: 'Carnes', dias: { resfriado: 1, congelado: 30 } },
];

// ---------------------------------------------------------------- datas
const soData = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const hoje0 = () => soData(new Date());
const deISOData = (v) => { if (!v) return null; const [a, m, d] = String(v).split('-').map(Number); return a && m && d ? new Date(a, m - 1, d) : null; };
const paraISOData = (d) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
const paraLocalDT = (d) => `${paraISOData(d)}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
const diasEntre = (a, b) => Math.round((soData(b) - soData(a)) / 864e5);
const diaLongo = (d) => d.toLocaleDateString('pt-BR', { weekday: 'long' });

function calcularValidade(manip, dias, original) {
  const pelaRegra = soData(manip);
  pelaRegra.setDate(pelaRegra.getDate() + dias);
  if (original && original < pelaRegra) return { vence: original, porOriginal: true };
  return { vence: pelaRegra, porOriginal: false };
}
function relativo(vence) {
  const n = diasEntre(hoje0(), vence);
  if (n < -1) return `venceu há ${-n} dias`;
  if (n === -1) return 'venceu ontem';
  if (n === 0) return 'vence hoje';
  if (n === 1) return 'vence amanhã';
  return `vence em ${n} dias`;
}

// ---------------------------------------------------------------- produtos
const ORDEM = ['resfriado', 'congelado', 'ambiente'];
const modos = (p) => ORDEM.filter((k) => Number.isFinite(p?.dias?.[k]));
const chipsHtml = (p) => modos(p).map((k) => `<span class="chip ${k}">${CONSERVACOES[k].nome} · ${fmtDias(p.dias[k])}</span>`).join('');
function usoRecente() {
  const n = new Map();
  const limite = Date.now() - 30 * 864e5;
  for (const h of historico) if (Date.parse(h.impressoEm) > limite) n.set(h.produtoId, (n.get(h.produtoId) || 0) + 1);
  return n;
}

// ---------------------------------------------------------------- etiqueta
function opcoesDesenho() {
  const t = TAMANHOS[cfg.tamanho] || TAMANHOS.c80;
  const util = Number(cfg.papel) === 58 ? 48 : 72; // largura que a cabeça imprime
  const w = t.continuo ? util : Math.min(t.w, util);
  return { w, h: t.h, wEtiqueta: t.continuo ? util : t.w, continuo: !!t.continuo, dpi: Number(cfg.dpi) || 203,
    girar: !!cfg.girar, offX: Number(cfg.offX) || 0, offY: Number(cfg.offY) || 0 };
}
function opImpressao(o, copias, ling = cfg.ling) {
  return { ling, wmm: o.wEtiqueta, hmm: o.h, gap: o.continuo ? 0 : Number(cfg.gap) || 0, copias,
    densidade: Math.max(0, Math.min(15, Number(cfg.densidade) || 8)), inverter: !!cfg.inverter,
    avancoMm: Number(cfg.avanco) || 0, gsff: !!cfg.gsff, dpm: o.dpi / 25.4 };
}
function dadosEtiqueta(e) {
  const manip = new Date(e.manipulado);
  const vence = deISOData(e.vence);
  const original = e.original ? deISOData(e.original) : null;
  return {
    estab: cfg.estab, produto: e.nome, conservTxt: CONSERVACOES[e.conservacao]?.etiqueta || '', obs: e.obs || '',
    manipTxt: dataHoraCurta(manip), originalTxt: original ? dataCurta(original) : '', lote: e.lote || '', resp: e.resp || '',
    venceTxt: `${diaSemana(vence)} ${dataCurta(vence)}`,
  };
}
function desenharPrevia(canvas, dados) {
  desenhar(canvas, dados, opcoesDesenho());
  const img = paraBits(canvas);
  pintarBits(canvas, img);
  return img;
}

// ---------------------------------------------------------------- impressora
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
  if (e?.name === 'NotAllowedError') return 'O Bluetooth não foi liberado. Ligue o Bluetooth e a localização do celular.';
  return m || 'Não deu para imprimir.';
}
function atualizarImpressoraUI() {
  const lig = impressora.conectada();
  const nome = impressora.disp ? impressora.nome : '';
  $('#btnImpressora').classList.toggle('ligada', lig);
  $('#txtImpressora').textContent = lig ? nome : nome ? 'Reconectar' : 'Conectar';
  $('.cartao-impressora').classList.toggle('ligada', lig);
  $('#ajImpNome').textContent = nome || 'Nenhuma impressora';
  $('#ajImpEstado').textContent = lig ? 'Conectada e pronta.' : nome ? 'Desconectada. Toque em conectar.'
    : impressora.temBluetooth() ? 'Ligue a impressora e toque em conectar.' : textoSemBluetooth();
  $('#btnConectar').textContent = lig ? 'Trocar' : 'Conectar';
  $('#btnEsquecer').hidden = !nome;
}
async function conectarManual() {
  if (!impressora.temBluetooth()) { aviso(textoSemBluetooth()); return; }
  try {
    if (impressora.conectada()) impressora.desconectar();
    const disp = await impressora.escolher();
    cfg.impressoraId = disp.id;
    salvarCfg();
    aviso(`Conectada: ${impressora.nome}`);
  } catch (e) { aviso(mensagemErro(e)); }
  atualizarImpressoraUI();
}
async function garantirConexao() {
  if (impressora.conectada()) return;
  if (!impressora.temBluetooth()) { const e = new Error(textoSemBluetooth()); e.name = 'SemBluetooth'; throw e; }
  if (impressora.disp) { await impressora.ligar(impressora.disp); return; }
  if (await impressora.lembrar(cfg.impressoraId)) return;
  const disp = await impressora.escolher();
  cfg.impressoraId = disp.id;
  salvarCfg();
}
// envia por Bluetooth mostrando o andamento no botão; devolve true se foi
async function enviarBluetooth(bytes, botao, outras) {
  const texto0 = botao ? botao.textContent : '';
  const mostra = (t) => { if (botao) { botao.disabled = true; botao.textContent = t; } };
  try {
    mostra('Conectando…');
    await garantirConexao();
    mostra('Imprimindo…');
    await impressora.enviar(bytes, { pacote: Number(cfg.pacote) || 128, pausa: Number(cfg.pausa) || 0,
      progresso: (f) => mostra(`Imprimindo ${Math.round(f * 100)}%`) });
    return true;
  } catch (e) {
    aviso(mensagemErro(e), outras ? { rotulo: 'Outras formas', fn: () => abrirOutras(outras) } : null);
    return false;
  } finally {
    if (botao) { botao.disabled = false; botao.textContent = texto0; }
    atualizarImpressoraUI();
  }
}
// imprime um registro (etiqueta nova ou reimpressão) pelo modo escolhido
async function imprimirRegistro(reg, qtd, modo, botao) {
  const o = opcoesDesenho();
  const cv = document.createElement('canvas');
  const img = desenharPrevia(cv, dadosEtiqueta(reg));
  if (modo === 'imagem') { baixar(cv.toDataURL('image/png'), `etiqueta-${normal(reg.nome).replace(/[^a-z0-9]+/g, '-')}.png`); return true; }
  if (modo === 'sistema') { await viaSistema(Array(qtd).fill(cv.toDataURL('image/png')), o.w, o.h); return true; }
  const bytes = montarBytes(img, opImpressao(o, qtd));
  if (modo === 'rawbt') { viaRawBT(bytes); return true; }
  return enviarBluetooth(bytes, botao, (m) => imprimirRegistro(reg, qtd, m));
}
async function imprimirTeste(ling, botao) {
  const o = opcoesDesenho();
  const t = TAMANHOS[cfg.tamanho] || TAMANHOS.c80;
  const cv = document.createElement('canvas');
  desenharTeste(cv, o, [NOMES_LING[ling], t.continuo ? `Bobina ${o.w} mm · ${o.dpi} dpi` : `${t.w} × ${t.h} mm · ${o.dpi} dpi`, dataHoraCurta(new Date())]);
  const bytes = montarBytes(paraBits(cv), opImpressao(o, 1, ling));
  if (await enviarBluetooth(bytes, botao, (m) => (m === 'rawbt' ? viaRawBT(bytes) : aviso('O teste é só por Bluetooth ou RawBT.')))) {
    aviso(`Teste em ${NOMES_LING[ling]} enviado. Saiu legível? Então essa é a linguagem da impressora.`);
  }
}

// ---------------------------------------------------------------- telas por cima (com o voltar do celular)
const pilha = [];
let ignorarPop = 0;
function abrirFolha(sel) {
  const el = $(sel);
  if (!el.hidden) return;
  el.hidden = false;
  pilha.push(el);
  document.body.classList.add('com-folha');
  history.pushState({ folha: sel }, '');
}
function fecharTopo() {
  const el = pilha.pop();
  if (el) el.hidden = true;
  if (!pilha.length) { document.body.classList.remove('com-folha'); rasc = null; editando = null; }
}
function fecharFolha() { if (!pilha.length) return; fecharTopo(); ignorarPop++; history.back(); }
function fecharFolhas() { const n = pilha.length; if (!n) return; while (pilha.length) fecharTopo(); ignorarPop++; history.go(-n); }
window.addEventListener('popstate', () => { if (ignorarPop > 0) { ignorarPop--; return; } fecharTopo(); });
let acaoOutras = null;
function abrirOutras(fn) { acaoOutras = fn; abrirFolha('#menuOutras'); }

// ---------------------------------------------------------------- aviso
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

// ---------------------------------------------------------------- aba Etiquetar
function renderEtiquetar() {
  const termo = normal($('#busca').value.trim());
  const uso = usoRecente();
  const lista = produtos
    .filter((p) => !termo || normal(p.nome).includes(termo) || normal(p.grupo).includes(termo))
    .sort((a, b) => (uso.get(b.id) || 0) - (uso.get(a.id) || 0) || a.nome.localeCompare(b.nome, 'pt-BR'));
  $('#vazioEtq').hidden = produtos.length > 0;
  $('#busca').closest('.busca').hidden = produtos.length === 0;
  $('#semResultado').hidden = !(produtos.length && !lista.length);
  $('#gradeEtq').innerHTML = lista.map((p) => `<button type="button" class="produto" data-id="${esc(p.id)}"><span class="p-nome">${esc(p.nome)}</span>${p.grupo ? `<span class="p-grupo">${esc(p.grupo)}</span>` : ''}<span class="chips">${chipsHtml(p)}</span></button>`).join('');
}

let rasc = null; // etiqueta sendo montada
function abrirEtiqueta(p) {
  const ms = modos(p);
  if (!ms.length) { abrirProduto(p); return; }
  rasc = { produto: p, conservacao: ms[0], qtd: 1 };
  $('#etqNome').textContent = p.nome;
  $('#etqGrupo').textContent = p.grupo || '';
  $('#etqConserv').innerHTML = ms.map((k) => `<button type="button" class="opcao" data-conserv="${k}" aria-pressed="${k === rasc.conservacao}"><strong>${CONSERVACOES[k].nome}</strong><span>${fmtDias(p.dias[k])} depois de aberto</span></button>`).join('');
  $('#etqManip').value = paraLocalDT(new Date());
  $('#etqOriginal').value = '';
  $('#etqLote').value = '';
  $('#etqResp').value = cfg.ultimoResp || '';
  $('#listaResp').innerHTML = cfg.responsaveis.map((r) => `<option value="${esc(r)}"></option>`).join('');
  $('#etqQtd').value = '1';
  abrirFolha('#folhaEtq');
  $('#folhaEtq .folha-conteudo').scrollTop = 0;
  atualizarEtiqueta();
}
function lerRascunho() {
  const p = rasc.produto;
  const lido = new Date($('#etqManip').value);
  const manipOk = !Number.isNaN(lido.getTime());
  const manip = manipOk ? lido : new Date();
  const original = deISOData($('#etqOriginal').value);
  const dias = p.dias[rasc.conservacao];
  const { vence, porOriginal } = calcularValidade(manip, dias, original);
  return { p, manip, manipOk, original, dias, vence, porOriginal, lote: $('#etqLote').value.trim(), resp: $('#etqResp').value.trim(), qtd: rasc.qtd };
}
function registroDe(r) {
  return { id: novoId(), produtoId: r.p.id, nome: r.p.nome, conservacao: rasc.conservacao, obs: r.p.obs || '',
    manipulado: r.manip.toISOString(), original: r.original ? paraISOData(r.original) : '', vence: paraISOData(r.vence),
    lote: r.lote, resp: r.resp, qtd: r.qtd, impressoEm: '', baixa: '' };
}
function atualizarEtiqueta() {
  if (!rasc) return;
  const r = lerRascunho();
  const box = $('#resultado');
  const vencido = !!(r.original && r.original < soData(r.manip));
  box.className = `resultado${vencido ? ' vencido' : r.porOriginal ? ' alerta' : ''}`;
  if (vencido) {
    box.innerHTML = `<span class="r-rotulo">Atenção</span><span class="r-data">Produto vencido</span><span class="r-sub">A validade da embalagem (${dataCurta(r.original)}) já passou. Não use e não etiquete.</span>`;
  } else {
    const sub = r.porOriginal
      ? `${diaLongo(r.vence)} · vale a data da embalagem, que vence antes dos ${fmtDias(r.dias)}`
      : `${diaLongo(r.vence)} · ${fmtDias(r.dias)} depois de aberto · ${relativo(r.vence)}`;
    box.innerHTML = `<span class="r-rotulo">Vence em</span><span class="r-data">${dataCurta(r.vence).slice(0, 6)}${r.vence.getFullYear()}</span><span class="r-sub">${esc(sub)}</span>`;
  }
  const b = $('#btnImprimir');
  b.disabled = vencido || !r.manipOk;
  b.textContent = rasc.qtd > 1 ? `Imprimir ${rasc.qtd}` : 'Imprimir';
  desenharPrevia($('#previa'), dadosEtiqueta(registroDe(r)));
}
async function imprimirRascunho(modo) {
  if (!rasc) return;
  const r = lerRascunho();
  if (!r.manipOk) { aviso('Confira a data de abertura.'); return; }
  if (r.original && r.original < soData(r.manip)) { aviso('Produto vencido: não etiquete.'); return; }
  const reg = registroDe(r);
  const ok = await imprimirRegistro(reg, r.qtd, modo, $('#btnImprimir'));
  if (!ok || modo === 'imagem') return;
  if (r.resp) { cfg.ultimoResp = r.resp; salvarCfg(); }
  reg.impressoEm = new Date().toISOString();
  historico.unshift(reg);
  if (historico.length > 3000) historico.length = 3000;
  salvarHistorico();
  renderTudo();
  fecharFolhas();
  aviso(modo === 'bluetooth' ? (r.qtd > 1 ? `${r.qtd} etiquetas enviadas para a impressora` : 'Etiqueta enviada para a impressora') : 'Etiqueta registrada nas validades');
}
function gerarLote() {
  const d = new Date();
  const dia = paraISOData(d);
  const s = ler(K.lote, { dia: '', n: 0 });
  const n = s.dia === dia ? s.n + 1 : 1;
  gravar(K.lote, { dia, n });
  return `${String(d.getFullYear()).slice(2)}${dois(d.getMonth() + 1)}${dois(d.getDate())}-${dois(n)}`;
}

// ---------------------------------------------------------------- aba Validades
let filtroVal = 'uso';
function itemValidade(h, estado) {
  const v = deISOData(h.vence);
  const meta = [CONSERVACOES[h.conservacao]?.nome, h.lote && `Lote ${h.lote}`, h.resp, `${h.qtd} ${h.qtd === 1 ? 'etiqueta' : 'etiquetas'}`, `aberto ${dataHoraCurta(new Date(h.manipulado))}`]
    .filter(Boolean).map(esc).join(' · ');
  const venceTxt = estado === 'baixa' ? `baixa ${dataCurta(new Date(h.baixa))}` : `${diaSemana(v)} ${dataCurta(v)}`;
  const acoes = estado === 'baixa'
    ? `<button type="button" class="btn btn-sec btn-p" data-desfazer="${esc(h.id)}">Voltar para em uso</button>`
    : `<button type="button" class="btn btn-sec btn-p" data-reimprimir="${esc(h.id)}">Reimprimir</button><button type="button" class="btn btn-sec btn-p" data-baixa="${esc(h.id)}">Dar baixa</button>`;
  return `<article class="item"><div class="item-topo"><span class="item-nome">${esc(h.nome)}</span><span class="vence ${estado}">${esc(venceTxt)}</span></div><div class="item-meta">${meta}${estado === 'baixa' ? '' : ` · <b>${esc(relativo(v))}</b>`}</div><div class="item-acoes">${acoes}</div></article>`;
}
function renderValidades() {
  const el = $('#listaValidades');
  const lista = historico.filter((h) => (filtroVal === 'uso' ? !h.baixa : !!h.baixa));
  if (!lista.length) {
    el.innerHTML = filtroVal === 'uso'
      ? '<div class="vazio"><p class="vazio-titulo">Nada etiquetado em uso</p><p>Cada etiqueta impressa aparece aqui, por data de vencimento, até você dar baixa.</p></div>'
      : '<div class="vazio"><p class="vazio-titulo">Nada baixado ainda</p><p>O que você der baixa (usou ou descartou) fica aqui.</p></div>';
    return;
  }
  if (filtroVal === 'baixa') {
    lista.sort((a, b) => Date.parse(b.baixa) - Date.parse(a.baixa));
    el.innerHTML = `<div class="lista">${lista.slice(0, 200).map((h) => itemValidade(h, 'baixa')).join('')}</div>`;
    return;
  }
  const hoje = hoje0();
  const grupos = { vencido: [], hoje: [], amanha: [], depois: [] };
  for (const h of lista) {
    const n = diasEntre(hoje, deISOData(h.vence));
    (n < 0 ? grupos.vencido : n === 0 ? grupos.hoje : n === 1 ? grupos.amanha : grupos.depois).push(h);
  }
  const nomes = { vencido: 'Vencidos', hoje: 'Vence hoje', amanha: 'Vence amanhã', depois: 'Próximos dias' };
  el.innerHTML = Object.entries(grupos).filter(([, v]) => v.length).map(([k, v]) => {
    v.sort((a, b) => a.vence.localeCompare(b.vence) || a.nome.localeCompare(b.nome, 'pt-BR'));
    return `<h2 class="grupo-titulo ${k}">${nomes[k]} · ${v.length}</h2><div class="lista">${v.map((h) => itemValidade(h, k)).join('')}</div>`;
  }).join('');
}
function atualizarSelo() {
  const hoje = hoje0();
  const n = historico.filter((h) => !h.baixa && deISOData(h.vence) <= hoje).length;
  const s = $('#selo');
  s.hidden = !n;
  s.textContent = n > 99 ? '99+' : String(n);
}

// ---------------------------------------------------------------- aba Produtos
function renderProdutos() {
  const el = $('#listaProdutos');
  if (!produtos.length) {
    el.innerHTML = '<div class="vazio"><p class="vazio-titulo">Nenhum produto</p><p>Toque em Novo para cadastrar o primeiro.</p><div class="vazio-acoes"><button type="button" class="btn btn-sec" data-acao="exemplos">Usar exemplos</button></div></div>';
    return;
  }
  const termo = normal($('#buscaProd').value.trim());
  const lista = produtos.filter((p) => !termo || normal(p.nome).includes(termo) || normal(p.grupo).includes(termo))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  el.innerHTML = lista.map((p) => `<article class="item"><button type="button" class="produto-linha" data-editar="${esc(p.id)}"><span class="item-nome">${esc(p.nome)}${p.exemplo ? ' <span class="tag-exemplo">exemplo</span>' : ''}</span>${p.grupo ? `<span class="item-meta">${esc(p.grupo)}</span>` : ''}<span class="chips">${chipsHtml(p)}</span></button></article>`).join('')
    || '<p class="sem-resultado">Nenhum produto com esse nome.</p>';
}
let editando = null;
function abrirProduto(p = null, nomeInicial = '') {
  editando = p;
  $('#prodTitulo').textContent = p ? 'Editar produto' : 'Novo produto';
  $('#prodNome').value = p ? p.nome : nomeInicial;
  $('#prodGrupo').value = p?.grupo || '';
  $('#diasResfriado').value = p?.dias?.resfriado ?? '';
  $('#diasCongelado').value = p?.dias?.congelado ?? '';
  $('#diasAmbiente').value = p?.dias?.ambiente ?? '';
  $('#prodObs').value = p?.obs || '';
  $('#erroProd').hidden = true;
  $('#btnExcluirProd').hidden = !p;
  abrirFolha('#folhaProd');
}
function carregarExemplos() {
  let n = 0;
  for (const e of EXEMPLOS) {
    if (produtos.some((p) => normal(p.nome) === normal(e.nome))) continue;
    produtos.push({ id: novoId(), ...e, dias: { ...e.dias }, obs: '', exemplo: true });
    n++;
  }
  salvarProdutos();
  renderTudo();
  irPara('etiquetar');
  aviso(n ? `${n} produtos de exemplo. Ajuste os dias conforme a sua cozinha.` : 'Os exemplos já estão na lista.');
}

// ---------------------------------------------------------------- aba Ajustes
const MAPA = { ajLing: 'ling', ajPapel: 'papel', ajTamanho: 'tamanho', ajGap: 'gap', ajAvanco: 'avanco', ajEstab: 'estab', ajOffX: 'offX', ajOffY: 'offY', ajDpi: 'dpi', ajDens: 'densidade', ajPacote: 'pacote', ajPausa: 'pausa' };
const NUMERICOS = new Set(['papel', 'gap', 'avanco', 'offX', 'offY', 'dpi', 'densidade', 'pacote', 'pausa']);
function preencherAjustes() {
  $('#ajTamanho').innerHTML = Object.entries(TAMANHOS).map(([k, t]) => `<option value="${k}">${t.nome}</option>`).join('');
  const v = { ajModelo: cfg.modelo, ajLing: cfg.ling, ajPapel: String(cfg.papel), ajTamanho: cfg.tamanho, ajGap: cfg.gap, ajAvanco: cfg.avanco,
    ajEstab: cfg.estab, ajResp: cfg.responsaveis.join('\n'), ajOffX: cfg.offX, ajOffY: cfg.offY, ajDpi: String(cfg.dpi), ajDens: cfg.densidade,
    ajPacote: cfg.pacote, ajPausa: cfg.pausa };
  for (const [id, val] of Object.entries(v)) $(`#${id}`).value = val;
  $('#ajGirar').checked = !!cfg.girar;
  $('#ajInverter').checked = !!cfg.inverter;
  $('#ajGsff').checked = !!cfg.gsff;
}
function atualizarMarca() { $('#nomeEstab').textContent = cfg.estab || 'de validade'; }
function confereModelo() {
  const m = MODELOS[cfg.modelo];
  if (m && (cfg.ling !== m.ling || Number(cfg.papel) !== m.papel)) { cfg.modelo = 'outra'; $('#ajModelo').value = 'outra'; }
}

// ---------------------------------------------------------------- navegação
function irPara(aba) {
  $$('.abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === aba));
  $$('.aba').forEach((s) => { s.hidden = s.id !== `aba-${aba}`; });
  if (aba === 'validades') renderValidades();
  window.scrollTo(0, 0);
  try { sessionStorage.setItem('etq.aba', aba); } catch { /* nada */ }
}
function renderTudo() { renderEtiquetar(); renderProdutos(); renderValidades(); atualizarSelo(); }

// ---------------------------------------------------------------- eventos
$$('.abas button').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.aba)));
$('#busca').addEventListener('input', renderEtiquetar);
$('#buscaProd').addEventListener('input', renderProdutos);
$('#gradeEtq').addEventListener('click', (ev) => {
  const b = ev.target.closest('.produto');
  const p = b && produtos.find((x) => x.id === b.dataset.id);
  if (p) abrirEtiqueta(p);
});
document.addEventListener('click', (ev) => {
  const a = ev.target.closest('[data-acao]');
  if (!a) return;
  if (a.dataset.acao === 'novo-produto') abrirProduto(null, a.closest('#semResultado') ? $('#busca').value.trim() : '');
  if (a.dataset.acao === 'exemplos') carregarExemplos();
});
$$('[data-fecha]').forEach((b) => b.addEventListener('click', fecharFolha));
$('#menuOutras').addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) fecharFolha(); });
$$('#menuOutras [data-modo]').forEach((b) => b.addEventListener('click', async () => {
  const fn = acaoOutras;
  fecharFolha();
  if (fn) await fn(b.dataset.modo);
}));

// nova etiqueta
$('#etqConserv').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-conserv]');
  if (!b || !rasc) return;
  rasc.conservacao = b.dataset.conserv;
  $$('#etqConserv .opcao').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  atualizarEtiqueta();
});
['#etqManip', '#etqOriginal', '#etqLote', '#etqResp'].forEach((s) => $(s).addEventListener('input', atualizarEtiqueta));
$$('[data-qtd]').forEach((b) => b.addEventListener('click', () => {
  if (!rasc) return;
  rasc.qtd = Math.max(1, Math.min(50, rasc.qtd + Number(b.dataset.qtd)));
  $('#etqQtd').value = String(rasc.qtd);
  atualizarEtiqueta();
}));
$('#btnGerarLote').addEventListener('click', () => { $('#etqLote').value = gerarLote(); atualizarEtiqueta(); });
$('#formEtq').addEventListener('submit', (ev) => { ev.preventDefault(); imprimirRascunho('bluetooth'); });
$('#btnOutras').addEventListener('click', () => abrirOutras(imprimirRascunho));

// validades
$$('.segmento-abas button').forEach((b) => b.addEventListener('click', () => {
  filtroVal = b.dataset.filtro;
  $$('.segmento-abas button').forEach((x) => x.classList.toggle('ativo', x === b));
  renderValidades();
}));
$('#listaValidades').addEventListener('click', async (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  const id = b.dataset.reimprimir || b.dataset.baixa || b.dataset.desfazer;
  const h = historico.find((x) => x.id === id);
  if (!h) return;
  if (b.dataset.reimprimir) {
    if (await imprimirRegistro(h, 1, 'bluetooth', b)) aviso(`${h.nome}: etiqueta reimpressa`);
  } else if (b.dataset.baixa) {
    h.baixa = new Date().toISOString();
    salvarHistorico(); renderValidades(); atualizarSelo();
    aviso(`${h.nome}: baixa registrada`, { rotulo: 'Desfazer', fn: () => { h.baixa = ''; salvarHistorico(); renderValidades(); atualizarSelo(); } });
  } else {
    h.baixa = '';
    salvarHistorico(); renderValidades(); atualizarSelo();
    aviso(`${h.nome} voltou para em uso`);
  }
});

// produtos
$('#listaProdutos').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-editar]');
  const p = b && produtos.find((x) => x.id === b.dataset.editar);
  if (p) abrirProduto(p);
});
$('#formProd').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const nome = $('#prodNome').value.trim().replace(/\s+/g, ' ');
  const dias = {};
  for (const [k, sel] of [['resfriado', '#diasResfriado'], ['congelado', '#diasCongelado'], ['ambiente', '#diasAmbiente']]) {
    const v = $(sel).value.trim();
    if (v === '') continue;
    const n = Math.floor(Number(v.replace(',', '.')));
    if (Number.isFinite(n) && n >= 0 && n <= 999) dias[k] = n;
  }
  const atual = editando;
  const erro = !nome ? 'Escreva o nome do produto.'
    : !Object.keys(dias).length ? 'Preencha os dias em pelo menos um jeito de guardar.'
      : produtos.some((x) => x !== atual && normal(x.nome) === normal(nome)) ? 'Já existe um produto com esse nome.' : '';
  if (erro) { const e = $('#erroProd'); e.textContent = erro; e.hidden = false; return; }
  const dados = { nome, grupo: $('#prodGrupo').value.trim(), dias, obs: $('#prodObs').value.trim() };
  if (atual) { Object.assign(atual, dados); delete atual.exemplo; } else produtos.push({ id: novoId(), ...dados });
  salvarProdutos();
  renderTudo();
  fecharFolhas();
  aviso(atual ? 'Produto atualizado' : `${nome} cadastrado`);
});
$('#btnExcluirProd').addEventListener('click', () => {
  const p = editando;
  if (!p) return;
  const i = produtos.indexOf(p);
  produtos.splice(i, 1);
  salvarProdutos(); renderTudo(); fecharFolhas();
  aviso(`${p.nome} excluído`, { rotulo: 'Desfazer', fn: () => { produtos.splice(i, 0, p); salvarProdutos(); renderTudo(); } });
});

// ajustes
$('#formAjustes').addEventListener('submit', (ev) => ev.preventDefault());
$('#ajEstab').addEventListener('input', (ev) => { cfg.estab = ev.target.value.trim(); atualizarMarca(); salvarCfg(); });
$('#formAjustes').addEventListener('change', (ev) => {
  const id = ev.target.id;
  if (id === 'ajModelo') {
    cfg.modelo = ev.target.value;
    Object.assign(cfg, MODELOS[cfg.modelo] || {});
    salvarCfg();
    preencherAjustes();
    aviso('Ajustes do modelo aplicados.');
    return;
  }
  if (id === 'ajResp') cfg.responsaveis = ev.target.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 30);
  else if (id === 'ajGirar') cfg.girar = ev.target.checked;
  else if (id === 'ajInverter') cfg.inverter = ev.target.checked;
  else if (id === 'ajGsff') cfg.gsff = ev.target.checked;
  else if (MAPA[id]) {
    const k = MAPA[id];
    let v = ev.target.value;
    if (NUMERICOS.has(k)) { v = Number(String(v).replace(',', '.')); if (!Number.isFinite(v)) v = CFG0[k]; }
    cfg[k] = k === 'estab' ? String(v).trim() : v;
    if (k === 'tamanho' && TAMANHOS[v]?.continuo) { cfg.papel = v === 'c58' ? 58 : 80; $('#ajPapel').value = String(cfg.papel); }
    confereModelo();
  } else return;
  salvarCfg();
});
$('#btnConectar').addEventListener('click', conectarManual);
$('#btnImpressora').addEventListener('click', () => { if (impressora.conectada()) irPara('ajustes'); else conectarManual(); });
$('#btnEsquecer').addEventListener('click', async () => { await impressora.esquecer(); cfg.impressoraId = ''; salvarCfg(); atualizarImpressoraUI(); aviso('Impressora esquecida.'); });
$('#btnTeste').addEventListener('click', (ev) => imprimirTeste(cfg.ling, ev.currentTarget));
$$('[data-teste]').forEach((b) => b.addEventListener('click', () => imprimirTeste(b.dataset.teste, b)));
$('#btnExportar').addEventListener('click', () => {
  const dados = { app: 'etiquetas-validade', versao: 1, salvoEm: new Date().toISOString(), produtos, historico, config: { ...cfg, impressoraId: '' } };
  const url = URL.createObjectURL(new Blob([JSON.stringify(dados)], { type: 'application/json' }));
  baixar(url, `etiquetas-copia-${paraISOData(new Date())}.json`);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
});
$('#inImportar').addEventListener('change', async (ev) => {
  const arq = ev.target.files?.[0];
  ev.target.value = '';
  if (!arq) return;
  try {
    const d = JSON.parse(await arq.text());
    if (d?.app !== 'etiquetas-validade' || !Array.isArray(d.produtos) || !Array.isArray(d.historico)) throw new Error('formato');
    const antes = { produtos, historico, cfg };
    produtos = d.produtos.filter((p) => p && typeof p.nome === 'string' && p.dias && typeof p.dias === 'object').map((p) => ({ ...p, id: p.id || novoId() }));
    historico = d.historico.filter((h) => h && h.nome && h.vence && h.manipulado);
    cfg = { ...CFG0, ...(d.config || {}), impressoraId: cfg.impressoraId };
    salvarTudo(); preencherAjustes(); atualizarMarca(); renderTudo();
    aviso(`Cópia restaurada: ${produtos.length} produtos`, { rotulo: 'Desfazer', fn: () => { ({ produtos, historico, cfg } = antes); salvarTudo(); preencherAjustes(); atualizarMarca(); renderTudo(); } });
  } catch { aviso('Esse arquivo não é uma cópia deste app.'); }
});

// instalar na tela inicial
let pedidoInstalar = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedidoInstalar = e; $('#btnInstalar').hidden = false; });
$('#btnInstalar').addEventListener('click', async () => {
  if (!pedidoInstalar) return;
  pedidoInstalar.prompt();
  try { await pedidoInstalar.userChoice; } catch { /* nada */ }
  pedidoInstalar = null;
  $('#btnInstalar').hidden = true;
});
window.addEventListener('appinstalled', () => { $('#btnInstalar').hidden = true; });

// ---------------------------------------------------------------- início
impressora.aoMudar = atualizarImpressoraUI;
preencherAjustes();
atualizarMarca();
renderTudo();
atualizarImpressoraUI();
let abaInicial = 'etiquetar';
try { abaInicial = sessionStorage.getItem('etq.aba') || 'etiquetar'; } catch { /* nada */ }
irPara($(`#aba-${abaInicial}`) ? abaInicial : 'etiquetar');
if (cfg.impressoraId && impressora.temBluetooth()) impressora.lembrar(cfg.impressoraId).then(atualizarImpressoraUI);
setInterval(() => { atualizarSelo(); if (!$('#aba-validades').hidden) renderValidades(); }, 60000);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
