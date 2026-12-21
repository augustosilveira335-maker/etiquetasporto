// Dados do app (ficam no aparelho), regras de validade e listas sugeridas.

export const ORIGEM = 'https://etiquetasporto.anvilmarketing.com.br';
const dois = (n) => String(n).padStart(2, '0');

// ---------------------------------------------------------------- guardar e ler
const K = {
  cfg: 'etq2.cfg', produtos: 'etq2.produtos', etiquetas: 'etq2.etiquetas', equipe: 'etq2.equipe',
  equipamentos: 'etq2.equipamentos', temperaturas: 'etq2.temperaturas', checklists: 'etq2.checklists', execucoes: 'etq2.execucoes', recebimentos: 'etq2.recebimentos', lote: 'etq2.lote',
};
function ler(k, padrao) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : padrao; } catch { return padrao; } }
let aoFalhar = null;
export function quandoFalharGravar(fn) { aoFalhar = fn; }
function gravar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { aoFalhar?.(); return false; } }

export const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
export function novoCodigo() {
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  return [...a].map((b) => (b % 36).toString(36)).join('') + (Date.now() % 1296).toString(36).padStart(2, '0');
}
export const normal = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const CFG0 = {
  versao: 2,
  configurado: false,
  estab: { nome: '', cnpj: '', endereco: '', telefone: '', logo: '' },
  imp: { via: 'bluetooth', modelo: 'mtp3-cupom', ling: 'escpos', papel: 80, tamanho: 'c80', gap: 2, avanco: 15, alinhar: 'esquerda', girar: false, offX: 0, offY: 0, dpi: 203, densidade: 10, pacote: 128, pausa: 8, inverter: true, gsff: false, id: '' },
  campos: { estab: true, logo: true, alergenicos: true, temperatura: true, original: true, lote: true, resp: true, peso: true, marca: true, sif: false, local: false, obs: true, qr: true },
  equipeTrava: false, // só gerente mexe em produtos e ajustes
  usuario: '',
  telaLigada: false,
  fuso: 'America/Sao_Paulo',
};

export const db = {
  cfg: null, produtos: [], etiquetas: [], equipe: [], equipamentos: [], temperaturas: [], checklists: [], execucoes: [], recebimentos: [],
  carregar() {
    const c = ler(K.cfg, null);
    this.cfg = c ? { ...CFG0, ...c, estab: { ...CFG0.estab, ...c.estab }, imp: { ...CFG0.imp, ...c.imp }, campos: { ...CFG0.campos, ...c.campos } } : structuredClone(CFG0);
    this.produtos = ler(K.produtos, []);
    this.etiquetas = ler(K.etiquetas, []);
    this.equipe = ler(K.equipe, []);
    this.equipamentos = ler(K.equipamentos, null) ?? EQUIPAMENTOS0.map((e) => ({ id: novoId(), ...e }));
    this.temperaturas = ler(K.temperaturas, []);
    this.checklists = ler(K.checklists, null) ?? CHECKLISTS0.map((c) => ({ id: novoId(), ...c, itens: [...c.itens] }));
    this.execucoes = ler(K.execucoes, []);
    this.recebimentos = ler(K.recebimentos, []);
    if (!c) migrarV1(this);
    if (!this.cfg.imp.velocidadeRevisada) {
      const i = this.cfg.imp;
      if (Number(i.pacote) === 128 && Number(i.pausa) === 20) i.pausa = 8;
      i.velocidadeRevisada = true;
      this.salvar('cfg');
    }
  },
  salvar(...q) { for (const k of q.length ? q : Object.keys(K)) if (k in K && k !== 'lote') gravar(K[k], this[k]); },
  tudo() { return { app: 'porto-etiquetas', versao: 2, salvoEm: new Date().toISOString(), cfg: { ...this.cfg, imp: { ...this.cfg.imp, id: '' } }, produtos: this.produtos, etiquetas: this.etiquetas, equipe: this.equipe, equipamentos: this.equipamentos, temperaturas: this.temperaturas, checklists: this.checklists, execucoes: this.execucoes, recebimentos: this.recebimentos }; },
  restaurar(d) {
    const okv = (x) => Array.isArray(x);
    if (!d || (d.app !== 'porto-etiquetas' && d.app !== 'etiquetas-validade')) throw new Error('formato');
    if (d.app === 'etiquetas-validade') { // cópia da versão 1
      this.produtos = (d.produtos || []).map(produtoDaV1);
      this.etiquetas = (d.historico || []).map(etiquetaDaV1);
    } else {
      if (!okv(d.produtos) || !okv(d.etiquetas)) throw new Error('formato');
      const idImp = this.cfg.imp.id;
      this.cfg = { ...CFG0, ...d.cfg, estab: { ...CFG0.estab, ...d.cfg?.estab }, imp: { ...CFG0.imp, ...d.cfg?.imp, id: idImp }, campos: { ...CFG0.campos, ...d.cfg?.campos } };
      for (const k of ['produtos', 'etiquetas', 'equipe', 'equipamentos', 'temperaturas', 'checklists', 'execucoes', 'recebimentos']) if (okv(d[k])) this[k] = d[k];
    }
    this.salvar();
  },
};

// ---------------------------------------------------------------- PIN da equipe
export const temPin = (m) => !!(m?.pinHash || m?.pin);
export async function hashPin(pin, sal, iter = 100000) {
  if (!crypto.subtle) return null;
  const bytes = sal ? Uint8Array.from(atob(sal), (c) => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16));
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const hash = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes, iterations: iter }, chave, 256);
  return { pinHash: btoa(String.fromCharCode(...new Uint8Array(hash))), pinSal: btoa(String.fromCharCode(...bytes)), pinIter: iter };
}
export async function conferirPin(m, digitado) {
  if (m.pinHash) {
    if (!crypto.subtle || !m.pinSal || !Number.isInteger(m.pinIter) || m.pinIter < 1) return false;
    try {
      const novo = await hashPin(digitado, m.pinSal, m.pinIter);
      const atual = atob(novo.pinHash), salvo = atob(m.pinHash);
      let diferenca = salvo.length ^ 32;
      for (let i = 0; i < 32; i++) diferenca |= atual.charCodeAt(i) ^ (salvo.charCodeAt(i) || 0);
      return diferenca === 0;
    } catch { return false; }
  }
  if (!m.pin || digitado !== m.pin) return false;
  const hash = await hashPin(digitado);
  if (hash) { Object.assign(m, hash); delete m.pin; db.salvar('equipe'); }
  return true;
}
export async function migrarPins() {
  if (!crypto.subtle) return;
  let mudou = false;
  for (const m of db.equipe) {
    if (!Object.hasOwn(m, 'pin')) continue;
    if (m.pin && !m.pinHash) Object.assign(m, await hashPin(m.pin));
    delete m.pin;
    mudou = true;
  }
  if (mudou) db.salvar('equipe');
}

// ---------------------------------------------------------------- versão 1 -> 2
function regraDias(n) { return Number.isFinite(n) ? { v: n, u: 'd' } : null; }
function produtoDaV1(p) {
  return { id: p.id || novoId(), nome: p.nome, categoria: p.grupo || 'Outros', tipo: 'aberto', obs: p.obs || '', marca: '', sif: '', custoKg: null,
    regras: { resfriado: regraDias(p.dias?.resfriado), congelado: regraDias(p.dias?.congelado), ambiente: regraDias(p.dias?.ambiente), descongelando: null },
    sugestao: !!p.exemplo };
}
function etiquetaDaV1(h) {
  return { id: h.id || novoId(), codigo: novoCodigo(), tipo: 'aberto', produtoId: h.produtoId, nome: h.nome, conservacao: h.conservacao, obs: h.obs || '',
    manip: h.manipulado, original: h.original || '', vence: `${h.vence}T23:59`, unidade: 'd', lote: h.lote || '', resp: h.resp || '', peso: '', marca: '', sif: '', local: '',
    qtd: h.qtd || 1, impressoEm: h.impressoEm || h.manipulado, baixa: h.baixa ? { em: h.baixa, motivo: 'usado' } : null };
}
function migrarV1(d) {
  const c1 = ler('etq.config', null);
  if (!c1) return;
  d.cfg.estab.nome = c1.estab || '';
  d.cfg.imp = { ...d.cfg.imp, ...Object.fromEntries(['modelo', 'ling', 'papel', 'tamanho', 'gap', 'avanco', 'girar', 'offX', 'offY', 'dpi', 'densidade', 'pacote', 'pausa', 'inverter', 'gsff'].filter((k) => k in c1).map((k) => [k, c1[k]])), id: c1.impressoraId || '' };
  d.cfg.configurado = true;
  d.produtos = ler('etq.produtos', []).map(produtoDaV1);
  d.etiquetas = ler('etq.historico', []).map(etiquetaDaV1);
  d.equipe = (c1.responsaveis || []).map((nome) => ({ id: novoId(), nome, papel: 'cozinha', pin: '' }));
  d.salvar();
}

// ---------------------------------------------------------------- datas
export const FUSOS = [
  ['America/Sao_Paulo', 'Brasília (maior parte do Brasil)'],
  ['America/Manaus', 'Amazonas, MT, MS, RO, RR'],
  ['America/Rio_Branco', 'Acre'],
  ['America/Noronha', 'Fernando de Noronha'],
  ['', 'Usar o fuso do aparelho'],
];
const formatadores = new Map();
function formatador(fuso) {
  if (!formatadores.has(fuso)) formatadores.set(fuso, new Intl.DateTimeFormat('en-US', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' }));
  return formatadores.get(fuso);
}
export function fusoAtual() {
  const fuso = db.cfg?.fuso ?? 'America/Sao_Paulo';
  if (fuso) { try { formatador(fuso); return fuso; } catch { /* usar o aparelho */ } }
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
export function partes(d) {
  const p = Object.fromEntries(formatador(fusoAtual()).formatToParts(d).map(({ type, value }) => [type, value]));
  return { a: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), mi: Number(p.minute), s: Number(p.second), ds: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}
const civilUTC = (p) => Date.UTC(p.a, p.m - 1, p.d, p.h, p.mi, p.s);
function deslocamento(ms) { return civilUTC(partes(new Date(ms))) - Math.floor(ms / 1000) * 1000; }
export function deCivil(a, m, d, h = 0, mi = 0) {
  const civil = Date.UTC(a, m - 1, d, h, mi);
  const o0 = deslocamento(civil);
  let ms = civil - o0;
  const o1 = deslocamento(ms);
  if (o0 === o1) return new Date(ms);
  ms -= o1 - o0;
  const o2 = deslocamento(ms);
  // Na hora que não existe ao adiantar o relógio, segue para a próxima hora válida.
  return new Date(o1 === o2 ? ms : civil - Math.min(o1, o2));
}
export const soData = (d) => { const p = partes(d); return deCivil(p.a, p.m, p.d); };
export const hoje0 = () => soData(new Date());
export const deISOData = (v) => { if (!v) return null; const [a, m, d] = String(v).slice(0, 10).split('-').map(Number); return a && m && d ? deCivil(a, m, d) : null; };
export const paraISOData = (d) => { const p = partes(d); return `${p.a}-${dois(p.m)}-${dois(p.d)}`; };
export const paraLocalDT = (d) => `${paraISOData(d)}T${horaCurta(d)}`;
export const deLocalDT = (v) => {
  const p = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (!p) return null;
  const d = deCivil(...p.slice(1).map(Number));
  return Number.isNaN(d.getTime()) ? null : d;
};
export const diasEntre = (a, b) => { const p = partes(a), q = partes(b); return Math.round((Date.UTC(q.a, q.m - 1, q.d) - Date.UTC(p.a, p.m - 1, p.d)) / 864e5); };
const SEMANA = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
export const diaSemana = (d) => SEMANA[partes(d).ds];
export const dataCurta = (d) => { const p = partes(d); return `${dois(p.d)}/${dois(p.m)}/${String(p.a).slice(-2)}`; };
export const dataHoraCurta = (d) => `${dataCurta(d)} ${horaCurta(d)}`;
export const horaCurta = (d) => { const p = partes(d); return `${dois(p.h)}:${dois(p.mi)}`; };
export const somarDias = (d, n) => { const p = partes(d); return new Date(deCivil(p.a, p.m, p.d + n, p.h, p.mi).getTime() + p.s * 1000 + d.getUTCMilliseconds()); };
export const fimDoDia = (d) => { const p = partes(d); return deCivil(p.a, p.m, p.d, 23, 59); };
export const inicioDoMes = (d) => { const p = partes(d); return deCivil(p.a, p.m, 1); };
export const horaDoDia = (d) => partes(d).h;
export const anoDe = (d) => partes(d).a;
export const dataPorExtenso = (d, opcoes) => d.toLocaleDateString('pt-BR', { ...opcoes, timeZone: fusoAtual() });
export const diaSemanaLongo = (d) => dataPorExtenso(d, { weekday: 'long' });
export const fmtRegra = (r) => (!r ? '' : r.u === 'h' ? `${r.v} h` : r.v === 0 ? 'mesmo dia' : r.v === 1 ? '1 dia' : `${r.v} dias`);

// ---------------------------------------------------------------- regras de validade
export const CONSERVACOES = {
  resfriado: { nome: 'Resfriado', etiqueta: 'RESFRIADO', temp: '0 a 5 °C' },
  congelado: { nome: 'Congelado', etiqueta: 'CONGELADO', temp: '-18 °C ou menos' },
  ambiente: { nome: 'Ambiente', etiqueta: 'AMBIENTE', temp: 'temperatura ambiente' },
};
export const TIPOS = {
  aberto: { nome: 'Aberto', longo: 'Produto aberto ou fracionado', quando: 'ABERTO EM', vence: 'VALIDADE', usaOriginal: true },
  preparado: { nome: 'Preparado', longo: 'Preparado ou manipulado', quando: 'PREPARADO EM', vence: 'VALIDADE', usaOriginal: false },
  descongelando: { nome: 'Descongelando', longo: 'Em descongelamento', quando: 'DESCONG. DESDE', vence: 'USAR ATÉ', usaOriginal: true },
  amostra: { nome: 'Amostra', longo: 'Amostra guardada', quando: 'COLETA', vence: 'DESCARTAR EM', usaOriginal: false },
  recebido: { nome: 'Recebido', longo: 'Mercadoria recebida', quando: 'RECEBIDO EM', vence: 'VALIDADE', usaOriginal: false },
};
export const TIPOS_ETIQUETAR = ['aberto', 'preparado', 'descongelando', 'amostra'];
// alergênicos da RDC 26/2015 (resumidos para caber na etiqueta)
export const ALERGENICOS = ['Glúten', 'Leite', 'Ovos', 'Soja', 'Amendoim', 'Castanhas', 'Peixes', 'Crustáceos', 'Látex'];
export const REGRA_AMOSTRA = { v: 72, u: 'h' };
export const REGRA_DESCONG = { v: 3, u: 'd' };
// modos de guardar que o produto aceita, para o tipo de etiqueta escolhido
export function modosDe(p, tipo) {
  if (tipo === 'amostra') return [['resfriado', REGRA_AMOSTRA]];
  if (tipo === 'descongelando') return [['resfriado', p.regras?.descongelando || REGRA_DESCONG]];
  return ['resfriado', 'congelado', 'ambiente'].filter((k) => p.regras?.[k]).map((k) => [k, p.regras[k]]);
}
// validade = abertura + regra, sem passar da validade da embalagem
export function calcular(manip, regra, original) {
  let vence;
  if (regra.u === 'h') vence = new Date(manip.getTime() + regra.v * 36e5);
  else vence = fimDoDia(somarDias(manip, regra.v));
  let porOriginal = false;
  if (original) {
    const fimOriginal = fimDoDia(original);
    if (fimOriginal < vence) { vence = fimOriginal; porOriginal = true; }
  }
  return { vence, unidade: porOriginal ? 'd' : regra.u, porOriginal };
}
export const venceDe = (e) => /^\d{4}-\d{2}-\d{2}$/.test(e.vence) ? fimDoDia(deISOData(e.vence)) : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(e.vence) ? deLocalDT(e.vence) : new Date(e.vence);
export function textoVence(e) {
  const v = venceDe(e);
  return e.unidade === 'h' ? `${diaSemana(v)} ${dataCurta(v).slice(0, 5)} ${horaCurta(v)}` : `${diaSemana(v)} ${dataCurta(v)}`;
}
export function situacao(e, agora = new Date()) {
  const v = venceDe(e);
  if (v < agora) return 'vencido';
  const n = diasEntre(agora, v);
  return n === 0 ? 'hoje' : n === 1 ? 'amanha' : 'depois';
}
export function relativo(e, agora = new Date()) {
  const v = venceDe(e);
  if (e.unidade === 'h' || diasEntre(agora, v) === 0) {
    const min = Math.round((v - agora) / 6e4);
    if (min < 0) return min > -60 ? `venceu há ${-min} min` : min > -1440 ? `venceu há ${Math.round(-min / 60)} h` : `venceu há ${Math.round(-min / 1440)} dias`;
    if (min < 60) return `vence em ${min} min`;
    if (min < 1440 && e.unidade === 'h') return `vence em ${Math.round(min / 60)} h`;
  }
  const n = diasEntre(agora, v);
  if (n < -1) return `venceu há ${-n} dias`;
  if (n === -1) return 'venceu ontem';
  if (n === 0) return 'vence hoje';
  if (n === 1) return 'vence amanhã';
  return `vence em ${n} dias`;
}
export function baixasDe(e) {
  const baixas = [];
  const qtd = e.qtd || 1;
  for (let n = 1; n <= qtd; n++) {
    if (e.baixas?.[n]) baixas.push({ ...e.baixas[n], qtd: 1 });
  }
  const restantes = qtd - baixas.length;
  if (e.baixa && !e.baixa.porCopias && restantes > 0) baixas.push({ ...e.baixa, qtd: restantes });
  return baixas;
}
export const copiasEmUso = (e) => e.baixa ? 0 : (e.qtd || 1) - baixasDe(e).length;
export const ativas = () => db.etiquetas.filter((e) => copiasEmUso(e) > 0);
// outras etiquetas em uso do mesmo produto que vencem antes (usar primeiro: PVPS)
export function maisAntigas(produtoId, venceIso, exceto) {
  return ativas().filter((e) => e.produtoId === produtoId && e.id !== exceto && e.vence < venceIso).sort((a, b) => a.vence.localeCompare(b.vence));
}
export function gerarLote() {
  const d = new Date();
  const dia = paraISOData(d);
  const s = ler(K.lote, { dia: '', n: 0 });
  const n = s.dia === dia ? s.n + 1 : 1;
  gravar(K.lote, { dia, n });
  return `${dia.slice(2).replace(/-/g, '')}-${dois(n)}`;
}
export const codigoCopia = (e, n) => e.qtd > 1 && n != null ? e.codigo + n.toString(36) : e.codigo;
export const linkEtiqueta = (e, n) => `${ORIGEM}/#e=${codigoCopia(e, n)}.${paraISOData(venceDe(e)).slice(2).replace(/-/g, '')}.${normal(e.nome).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 18)}`;
export function lerLinkEtiqueta(txt) {
  const m = String(txt || '').match(/#e=([a-z0-9]{6,12})(?:\.(\d{6}))?(?:\.([a-z0-9-]*))?/i);
  if (!m) return null;
  const v = m[2] ? deCivil(2000 + Number(m[2].slice(0, 2)), Number(m[2].slice(2, 4)), Number(m[2].slice(4, 6))) : null;
  return { codigo: m[1].toLowerCase(), vence: v, nome: (m[3] || '').replace(/-/g, ' ') };
}

// ---------------------------------------------------------------- temperaturas e checklists
export const EQUIPAMENTOS0 = [
  { nome: 'Geladeira 1', tipo: 'geladeira', min: 0, max: 5, vezes: 2 },
  { nome: 'Freezer 1', tipo: 'freezer', min: -30, max: -18, vezes: 2 },
];
export const TIPOS_EQUIP = {
  geladeira: { nome: 'Geladeira', min: 0, max: 5 },
  camara: { nome: 'Câmara fria', min: 0, max: 4 },
  freezer: { nome: 'Freezer', min: -30, max: -18 },
  balcao: { nome: 'Balcão refrigerado', min: 0, max: 5 },
  quente: { nome: 'Estufa ou banho-maria', min: 60, max: 95 },
};
export const CHECKLISTS0 = [
  { nome: 'Abertura da cozinha', diario: true, itens: ['Lavar as mãos e colocar touca e uniforme limpo', 'Registrar a temperatura das geladeiras e freezers', 'Separar e descartar o que está vencido', 'Higienizar bancadas, tábuas e utensílios', 'Conferir se tudo que foi aberto está etiquetado'] },
  { nome: 'Fechamento', diario: true, itens: ['Etiquetar e guardar as sobras', 'Limpar chapa, fogão, fritadeira e equipamentos', 'Higienizar piso e bancadas', 'Retirar o lixo', 'Conferir portas de geladeiras e freezers fechadas', 'Desligar o gás e os equipamentos'] },
  { nome: 'Recebimento de mercadorias', diario: false, itens: ['Temperatura na entrega dentro do limite', 'Embalagens íntegras e limpas', 'Validade e lote conferidos', 'SIF ou registro nos produtos de origem animal', 'Entregador e veículo em condições de higiene'] },
];
export const foraDaFaixa = (eq, valor) => valor < eq.min || valor > eq.max;
export const faixaTxt = (eq) => (eq.min <= -30 ? `até ${eq.max} °C` : eq.max >= 95 ? `acima de ${eq.min} °C` : `${eq.min} a ${eq.max} °C`);

// ---------------------------------------------------------------- lista sugerida de produtos
// Prazos de partida, para o restaurante ajustar com a nutricionista ou responsável técnico.
const R = (v, u = 'd') => ({ v, u });
export const BIBLIOTECA = [
  ['Frios e embutidos', 'Presunto fatiado', { resfriado: R(3) }],
  ['Frios e embutidos', 'Mortadela fatiada', { resfriado: R(3) }],
  ['Frios e embutidos', 'Peito de peru fatiado', { resfriado: R(3) }],
  ['Frios e embutidos', 'Salame fatiado', { resfriado: R(5) }],
  ['Frios e embutidos', 'Salsicha', { resfriado: R(3), congelado: R(30) }],
  ['Frios e embutidos', 'Linguiça calabresa', { resfriado: R(5), congelado: R(30) }],
  ['Frios e embutidos', 'Bacon', { resfriado: R(5), congelado: R(30) }],
  ['Laticínios', 'Queijo muçarela fatiado', { resfriado: R(3) }],
  ['Laticínios', 'Queijo muçarela ralado', { resfriado: R(3), congelado: R(30) }],
  ['Laticínios', 'Queijo parmesão ralado', { resfriado: R(5) }],
  ['Laticínios', 'Requeijão', { resfriado: R(5) }],
  ['Laticínios', 'Creme de leite', { resfriado: R(2) }],
  ['Laticínios', 'Leite', { resfriado: R(3) }],
  ['Laticínios', 'Leite condensado', { resfriado: R(3) }],
  ['Carnes', 'Carne bovina crua porcionada', { resfriado: R(3), congelado: R(30), descongelando: R(3) }],
  ['Carnes', 'Carne moída', { resfriado: R(2), congelado: R(30), descongelando: R(2) }],
  ['Carnes', 'Carne suína crua', { resfriado: R(3), congelado: R(30), descongelando: R(3) }],
  ['Aves', 'Frango cru porcionado', { resfriado: R(3), congelado: R(30), descongelando: R(3) }],
  ['Peixes', 'Peixe cru porcionado', { resfriado: R(2), congelado: R(30), descongelando: R(1) }],
  ['Peixes', 'Camarão cru', { resfriado: R(2), congelado: R(30), descongelando: R(1) }],
  ['Preparações', 'Arroz cozido', { resfriado: R(3), congelado: R(30) }, 'preparado'],
  ['Preparações', 'Feijão cozido', { resfriado: R(3), congelado: R(30) }, 'preparado'],
  ['Preparações', 'Frango desfiado', { resfriado: R(3), congelado: R(30) }, 'preparado'],
  ['Preparações', 'Carne cozida ou assada', { resfriado: R(3), congelado: R(30) }, 'preparado'],
  ['Preparações', 'Legumes cozidos', { resfriado: R(3) }, 'preparado'],
  ['Preparações', 'Massa cozida', { resfriado: R(3) }, 'preparado'],
  ['Preparações', 'Purê', { resfriado: R(3) }, 'preparado'],
  ['Preparações', 'Caldo ou fundo', { resfriado: R(3), congelado: R(30) }, 'preparado'],
  ['Molhos', 'Molho de tomate caseiro', { resfriado: R(3), congelado: R(30) }, 'preparado'],
  ['Molhos', 'Molho branco', { resfriado: R(3) }, 'preparado'],
  ['Molhos', 'Molho de tomate industrializado', { resfriado: R(3) }],
  ['Molhos', 'Extrato de tomate', { resfriado: R(3) }],
  ['Conservas', 'Milho em conserva', { resfriado: R(3) }],
  ['Conservas', 'Ervilha em conserva', { resfriado: R(3) }],
  ['Conservas', 'Palmito', { resfriado: R(3) }],
  ['Conservas', 'Leite de coco', { resfriado: R(3) }],
  ['Hortifrúti', 'Folhas higienizadas', { resfriado: R(2) }, 'preparado'],
  ['Hortifrúti', 'Frutas cortadas', { resfriado: R(1) }, 'preparado'],
  ['Hortifrúti', 'Cebola picada', { resfriado: R(2) }, 'preparado'],
  ['Hortifrúti', 'Tomate picado', { resfriado: R(1) }, 'preparado'],
  ['Sobremesas', 'Mousse', { resfriado: R(3) }, 'preparado'],
  ['Sobremesas', 'Pudim', { resfriado: R(3) }, 'preparado'],
  ['Mercearia', 'Farinha de trigo', { ambiente: R(30) }],
  ['Mercearia', 'Açúcar', { ambiente: R(30) }],
  ['Mercearia', 'Óleo de soja', { ambiente: R(30) }],
];
export function produtosDaBiblioteca() {
  return BIBLIOTECA.map(([categoria, nome, regras, tipo = 'aberto']) => ({
    id: novoId(), nome, categoria, tipo, obs: '', marca: '', sif: '', custoKg: null,
    regras: { resfriado: regras.resfriado || null, congelado: regras.congelado || null, ambiente: regras.ambiente || null, descongelando: regras.descongelando || null },
    alergenicos: ALERG_BIB[nome] || [],
    sugestao: true,
  }));
}
const ALERG_BIB = { 'Queijo muçarela fatiado': ['Leite'], 'Queijo muçarela ralado': ['Leite'], 'Queijo parmesão ralado': ['Leite'], 'Requeijão': ['Leite'], 'Creme de leite': ['Leite'], 'Leite': ['Leite'], 'Leite condensado': ['Leite'], 'Peixe cru porcionado': ['Peixes'], 'Camarão cru': ['Crustáceos'], 'Massa cozida': ['Glúten'], 'Farinha de trigo': ['Glúten'], 'Molho branco': ['Leite', 'Glúten'], 'Pudim': ['Leite', 'Ovos'] };
export const CATEGORIAS = ['Frios e embutidos', 'Laticínios', 'Carnes', 'Aves', 'Peixes', 'Preparações', 'Molhos', 'Conservas', 'Hortifrúti', 'Sobremesas', 'Mercearia', 'Outros'];
