// Funciona sem internet: guarda o app no aparelho. Rede primeiro (pega atualização), cache quando estiver sem sinal.
const VERSAO = 'porto-etiquetas-v3';
const ARQUIVOS = ['./', 'index.html', 'estilo.css', 'app.js', 'dados.js', 'etiqueta.js', 'impressora.js', 'leitor.js', 'demo.js', 'manifest.webmanifest',
  'vendor/qrcode.js', 'vendor/jsQR.js', 'fontes/barlow-400.woff2', 'fontes/barlow-500.woff2', 'fontes/barlow-600.woff2', 'fontes/barlow-700.woff2', 'fontes/barlow-semi-condensed-600.woff2', 'fontes/barlow-semi-condensed-700.woff2', 'fontes/barlow-semi-condensed-800.woff2', 'marca/porto-logo-branco.png', 'marca/porto-selo-96.png', 'icone-192.png', 'icone-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))),
  );
});
