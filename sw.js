const VERSAO = 'agrorent-v1';
const ARQUIVOS = [
  './', 'index.html', 'creditos.html', 'css/style.css', 'js/app.js', 'data/catalog.json', 'manifest.webmanifest',
  'assets/images/hero.jpg',
  'assets/images/brand/logo.svg', 'assets/images/brand/logo-dark.svg', 'assets/images/brand/icon.svg',
  'assets/images/machines/trator-140.jpg', 'assets/images/machines/trator-75.jpg', 'assets/images/machines/trator-compacto.jpg',
  'assets/images/machines/colheitadeira-graos.jpg', 'assets/images/machines/colheitadeira-graos-2.jpg',
  'assets/images/machines/colheitadeira-cabine.jpg', 'assets/images/machines/colheitadeira-case.jpg',
  'assets/images/machines/pulverizador-autopropelido.jpg', 'assets/images/machines/pulverizador-arrasto.jpg',
  'assets/images/machines/pulverizador-arrasto-2.jpg'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => {
      const copia = r.clone();
      caches.open(VERSAO).then(c => c.put('index.html', copia));
      return r;
    }).catch(() => caches.match('index.html')));
    return;
  }

  e.respondWith(caches.match(req).then(cache => {
    const rede = fetch(req).then(r => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then(c => c.put(req, copia)); }
      return r;
    }).catch(() => cache);
    return cache || rede;
  }));
});
