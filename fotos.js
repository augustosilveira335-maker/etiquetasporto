// Fotos ficam só no IndexedDB. A execução guarda apenas o fotoId.
function abrirBanco() {
  return new Promise((resolve, reject) => {
    const pedido = indexedDB.open('porto-etiquetas', 1);
    let bloqueado = false;
    pedido.onupgradeneeded = () => {
      const banco = pedido.result;
      if (!banco.objectStoreNames.contains('fotos')) banco.createObjectStore('fotos', { keyPath: 'id' });
    };
    pedido.onsuccess = () => {
      if (bloqueado) { pedido.result.close(); return; }
      pedido.result.onversionchange = () => pedido.result.close();
      resolve(pedido.result);
    };
    pedido.onerror = () => reject(pedido.error);
    pedido.onblocked = () => { bloqueado = true; reject(new Error('banco ocupado')); };
  });
}
export async function fotosDisponiveis() {
  try { const banco = await abrirBanco(); banco.close(); return true; } catch { return false; }
}
async function usarFotos(modo, agir) {
  const banco = await abrirBanco();
  return new Promise((resolve, reject) => {
    let resultado;
    let transacao;
    try {
      transacao = banco.transaction('fotos', modo);
      transacao.oncomplete = () => { banco.close(); resolve(resultado); };
      transacao.onabort = () => { banco.close(); reject(transacao.error || new Error('foto não guardada')); };
      agir(transacao.objectStore('fotos'), (valor) => { resultado = valor; });
    } catch (erro) { transacao?.abort(); banco.close(); reject(erro); }
  });
}
function consultarFotos(agir) {
  return usarFotos('readonly', (loja, pronto) => { const pedido = agir(loja); pedido.onsuccess = () => pronto(pedido.result); });
}
let persistenciaPedida = false;
async function pedirPersistencia() {
  if (persistenciaPedida) return;
  persistenciaPedida = true;
  try { await navigator.storage?.persist?.(); } catch { /* pode guardar mesmo sem permissão */ }
}
export async function salvarFoto({ id, execId, item, em, blob }) {
  await pedirPersistencia();
  return usarFotos('readwrite', (loja) => { loja.put({ id, execId, item, em, blob }); });
}
export async function lerFoto(id) { return (await consultarFotos((loja) => loja.get(id)))?.blob; }
export function todasFotos() { return consultarFotos((loja) => loja.getAll()); }
export async function fotosDaExecucao(execId) { return (await todasFotos()).filter((foto) => foto.execId === execId); }
export function apagarFotosAntes(dataISO) {
  const limite = Date.parse(dataISO);
  if (!Number.isFinite(limite)) return Promise.reject(new Error('data inválida'));
  return usarFotos('readwrite', (loja, pronto) => {
    let apagadas = 0;
    const pedido = loja.openCursor();
    pedido.onsuccess = () => {
      const cursor = pedido.result;
      if (!cursor) { pronto(apagadas); return; }
      if (Date.parse(cursor.value.em) < limite) { cursor.delete(); apagadas++; }
      cursor.continue();
    };
  });
}
export async function limparFotos() {
  if (typeof indexedDB === 'undefined') return;
  return usarFotos('readwrite', (loja) => { loja.clear(); });
}
function fotoDaCopia(foto) {
  const { id, execId, item, em, tipo, dados } = foto;
  if (!id || !execId || !Number.isFinite(Date.parse(em))) throw new Error('foto inválida');
  if (foto.blob instanceof Blob) return { id, execId, item, em, blob: foto.blob };
  if (typeof dados !== 'string' || !dados || !/^image\//.test(tipo || '')) throw new Error('foto inválida');
  const texto = atob(dados);
  const bytes = Uint8Array.from(texto, (letra) => letra.charCodeAt(0));
  return { id, execId, item, em, blob: new Blob([bytes], { type: tipo }) };
}
export async function restaurarFotos(lista) {
  const fotos = lista.map(fotoDaCopia);
  if (!fotos.length) return;
  await pedirPersistencia();
  return usarFotos('readwrite', (loja) => { fotos.forEach((foto) => loja.put(foto)); });
}

// Reduz antes de guardar, respeitando a posição da câmera.
function abrirImagem(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const imagem = new Image();
    imagem.onload = () => { URL.revokeObjectURL(url); resolve(imagem); };
    imagem.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagem inválida')); };
    imagem.src = url;
  });
}
export async function comprimirFoto(file) {
  let imagem;
  try { imagem = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { imagem = await abrirImagem(file); }
  try {
    const largura = imagem.naturalWidth || imagem.width, altura = imagem.naturalHeight || imagem.height;
    if (!largura || !altura) throw new Error('imagem inválida');
    const escala = Math.min(1, 1280 / Math.max(largura, altura));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(largura * escala));
    canvas.height = Math.max(1, Math.round(altura * escala));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('imagem inválida')), 'image/jpeg', 0.7));
  } finally { imagem.close?.(); }
}
export async function espacoAcabando() {
  try {
    const espaco = await navigator.storage?.estimate?.();
    const { usage, quota } = espaco || {};
    return Number.isFinite(usage) && Number.isFinite(quota) && quota > 0 && (quota - usage < 50 * 1024 * 1024 || usage / quota > 0.9);
  } catch { return false; }
}
