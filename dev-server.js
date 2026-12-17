import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const raiz = path.dirname(fileURLToPath(import.meta.url));
const porta = Number(process.env.PORT) || 3000;
const tipos = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webmanifest': 'application/manifest+json'
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    const arquivo = path.join(raiz, 'api', url.pathname.slice(5) + '.js');
    if (!fs.existsSync(arquivo)) { res.statusCode = 404; return res.end(); }
    const { default: handler } = await import(pathToFileURL(arquivo).href);
    return handler(req, res);
  }
  let arquivo = path.join(raiz, decodeURIComponent(url.pathname));
  if (!arquivo.startsWith(raiz)) { res.statusCode = 403; return res.end(); }
  if (fs.existsSync(arquivo) && fs.statSync(arquivo).isDirectory()) arquivo = path.join(arquivo, 'index.html');
  if (!fs.existsSync(arquivo)) { res.statusCode = 404; return res.end('Não encontrado'); }
  res.setHeader('Content-Type', tipos[path.extname(arquivo)] || 'application/octet-stream');
  fs.createReadStream(arquivo).pipe(res);
}).listen(porta, () => console.log(`AgroRent em http://localhost:${porta}`));
