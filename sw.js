// Funciona sem internet: guarda o app no aparelho. Rede primeiro (pega atualização), cache quando estiver sem sinal.
const VERSAO = 'porto-etiquetas-v8';
const ARQUIVOS = ['./', 'index.html', 'estilo.css?v=8', 'app.js?v=8', 'dados.js', 'etiqueta.js', 'impressora.js', 'leitor.js', 'demo.js', 'fotos.js', 'manifest.webmanifest',
  'vendor/qrcode.js', 'vendor/jsQR.js', 'marca/porto-logo-branco.png', 'marca/porto-selo-96.png', 'icone-192.png', 'icone-512.png'];

self.addEventListener('install', (e) => {
  // 'reload' ignora o cache do navegador: a versão nova não mistura arquivos antigos
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== self.location.origin) return;
  // módulos sem número de versão (dados.js, impressora.js...) sempre conferidos com o servidor
  const pedido = e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(
    fetch(pedido)
      .then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))),
  );
});
