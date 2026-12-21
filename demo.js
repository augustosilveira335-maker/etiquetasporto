// Modo demonstração: enche o app com uma semana de uso de um restaurante, para mostrar ao cliente.
import { db, novoId, novoCodigo, produtosDaBiblioteca, modosDe, calcular, paraISOData, partes, deCivil, CFG0 } from './dados.js';

const CUSTOS = { 'Presunto fatiado': 42, 'Salsicha': 18, 'Queijo muçarela fatiado': 45, 'Bacon': 48, 'Carne moída': 38, 'Frango cru porcionado': 22, 'Peixe cru porcionado': 55, 'Camarão cru': 95, 'Frango desfiado': 30, 'Molho de tomate caseiro': 12, 'Creme de leite': 20, 'Arroz cozido': 6, 'Feijão cozido': 9 };

export function carregarDemonstracao() {
  const agora = new Date();
  const dia = (n, h, m = 0) => { const p = partes(agora); return deCivil(p.a, p.m, p.d + n, h, m); };
  let semente = 7;
  const sorte = () => { semente = (semente * 9301 + 49297) % 233280; return semente / 233280; };
  const cfg = structuredClone(CFG0);
  cfg.configurado = true;
  cfg.estab = { nome: 'Restaurante Demonstração', cnpj: '12.345.678/0001-90', endereco: 'Av. Assis Brasil, 1000, Porto Alegre', telefone: '(51) 3000-0000', logo: '' };
  cfg.imp = { ...db.cfg.imp };
  db.cfg = cfg;
  db.produtos = produtosDaBiblioteca().map((p) => ({ ...p, custoKg: CUSTOS[p.nome] ?? null, sugestao: false }));
  const pessoas = [{ id: novoId(), nome: 'Maria Souza', papel: 'gerente', pin: '' }, { id: novoId(), nome: 'João Lima', papel: 'cozinha', pin: '' }, { id: novoId(), nome: 'Ana Costa', papel: 'cozinha', pin: '' }];
  db.equipe = pessoas;
  db.cfg.usuario = pessoas[0].id;
  const nomes = ['Salsicha', 'Presunto fatiado', 'Queijo muçarela fatiado', 'Frango desfiado', 'Molho de tomate caseiro', 'Creme de leite', 'Bacon', 'Arroz cozido', 'Feijão cozido', 'Carne moída', 'Frango cru porcionado', 'Peixe cru porcionado'];
  const etiquetas = [];
  const etiqueta = (nome, quando, tipo, extra = {}) => {
    const p = db.produtos.find((x) => x.nome === nome);
    const t = tipo || (p.tipo === 'preparado' ? 'preparado' : 'aberto');
    const [cons, regra] = modosDe(p, t)[0];
    const { vence, unidade } = calcular(quando, regra, null);
    const quem = pessoas[Math.floor(sorte() * pessoas.length)];
    const e = { id: novoId(), codigo: novoCodigo(), tipo: t, produtoId: p.id, nome: p.nome, conservacao: cons, obs: p.obs || '', manip: quando.toISOString(), original: '', vence: vence.toISOString(), unidade, lote: `L${String(Math.floor(1000 + sorte() * 8999))}`, peso: `${[250, 500, 750, 1000][Math.floor(sorte() * 4)]} g`, marca: '', sif: '', local: '', alergenicos: p.alergenicos || [], resp: quem.nome, respId: quem.id, qtd: 1 + Math.floor(sorte() * 3), impressoEm: quando.toISOString(), baixa: null, ...extra };
    etiquetas.push(e);
    return e;
  };
  // semana passada: usados e alguns descartes
  for (let n = -7; n <= -2; n++) {
    for (let k = 0; k < 4; k++) {
      const e = etiqueta(nomes[Math.floor(sorte() * nomes.length)], dia(n, 8 + k * 2, 15));
      const r = sorte();
      if (r < 0.18) e.baixa = { em: dia(n + 2, 21).toISOString(), motivo: ['vencido', 'estragado', 'sobra'][Math.floor(sorte() * 3)], pesoKg: Math.round((0.2 + sorte() * 1.3) * 10) / 10, obs: '', por: 'Maria Souza' };
      else e.baixa = { em: dia(n + 1, 12).toISOString(), motivo: 'usado', pesoKg: null, obs: '', por: 'João Lima' };
    }
  }
  // em uso: um vencido, vencendo hoje e amanhã, e o resto para os próximos dias
  etiqueta('Carne moída', dia(-3, 9));
  etiqueta('Salsicha', dia(-3, 10, 30));
  etiqueta('Creme de leite', dia(-2, 11));
  etiqueta('Presunto fatiado', dia(-2, 9, 40));
  etiqueta('Frango desfiado', dia(-2, 15));
  etiqueta('Queijo muçarela fatiado', dia(-1, 8, 20));
  etiqueta('Molho de tomate caseiro', dia(-1, 16));
  etiqueta('Arroz cozido', dia(0, 10, 45));
  etiqueta('Feijão cozido', dia(0, 10, 50));
  etiqueta('Bacon', dia(0, 9, 10));
  etiqueta('Frango cru porcionado', dia(-1, 7, 30), 'descongelando');
  etiqueta('Frango desfiado', dia(0, 11, 30), 'amostra');
  db.etiquetas = etiquetas.sort((a, b) => b.impressoEm.localeCompare(a.impressoEm));
  // temperaturas: 2 por dia, com 2 fora da faixa
  db.equipamentos = [
    { id: novoId(), nome: 'Geladeira da cozinha', tipo: 'geladeira', min: 0, max: 5, vezes: 2 },
    { id: novoId(), nome: 'Freezer', tipo: 'freezer', min: -30, max: -18, vezes: 2 },
    { id: novoId(), nome: 'Balcão refrigerado', tipo: 'balcao', min: 0, max: 5, vezes: 1 },
  ];
  db.temperaturas = [];
  for (let n = -6; n <= 0; n++) {
    for (const eq of db.equipamentos) {
      for (let v = 0; v < eq.vezes; v++) {
        if (n === 0 && v > 0) continue;
        let valor = eq.tipo === 'freezer' ? -20 - Math.round(sorte() * 30) / 10 : 2 + Math.round(sorte() * 25) / 10;
        let acao = '';
        if ((n === -4 && eq.tipo === 'geladeira' && v === 1) || (n === -2 && eq.tipo === 'freezer' && v === 0)) { valor = eq.tipo === 'freezer' ? -14 : 8.5; acao = eq.tipo === 'freezer' ? 'Chamei a manutenção' : 'Ajustei o termostato'; }
        db.temperaturas.push({ id: novoId(), equipId: eq.id, valor, em: dia(n, v ? 17 : 7, 30).toISOString(), por: pessoas[(n + v + 7) % 3].nome, fora: valor < eq.min || valor > eq.max, acao, verificadoPor: n < -2 ? pessoas[0].nome : '', verificadoEm: n < -2 ? dia(n + 1, 8).toISOString() : '' });
      }
    }
  }
  db.temperaturas.sort((a, b) => b.em.localeCompare(a.em));
  // checklists feitos (o de hoje fica pendente para aparecer no início)
  db.checklists = db.checklists.length ? db.checklists : [];
  db.execucoes = [];
  for (let n = -6; n <= -1; n++) {
    for (const ck of db.checklists.filter((c) => c.diario)) {
      db.execucoes.push({ id: novoId(), checklistId: ck.id, nome: ck.nome, em: dia(n, /Abertura/.test(ck.nome) ? 7 : 22, 10).toISOString(), por: pessoas[(n + 8) % 3].nome, itens: ck.itens.map((t, i) => ({ texto: t, ok: !(n === -3 && i === 2), obs: n === -3 && i === 2 ? 'Faltou tempo, ficou para a manhã' : '' })) });
    }
  }
  db.execucoes.sort((a, b) => b.em.localeCompare(a.em));
  // recebimentos
  const rec = (nome, n, forn, temp, cons) => { const p = db.produtos.find((x) => x.nome === nome); return { id: novoId(), em: dia(n, 9, 20).toISOString(), produtoId: p.id, nome, fornecedor: forn, nf: String(10000 + Math.floor(sorte() * 89999)), temp, fora: (cons === 'resfriado' && temp > 7) || (cons === 'congelado' && temp > -12), qtd: '10 kg', lote: `F${Math.floor(1000 + sorte() * 8999)}`, validade: paraISOData(dia(n + 20, 0)), conservacao: cons, embalagemOk: true, sifOk: true, por: 'Maria Souza' }; };
  db.recebimentos = [rec('Frango cru porcionado', -5, 'Frigorífico Sul', 3.5, 'resfriado'), rec('Carne bovina crua porcionada', -3, 'Casa de Carnes Gaúcha', 9, 'resfriado'), rec('Peixe cru porcionado', -1, 'Pescados do Litoral', -15, 'congelado')];
  db.salvar();
}
