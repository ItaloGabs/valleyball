import http from 'node:http';
import https from 'node:https';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, X509Certificate, createPrivateKey } from 'node:crypto';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { createSelfSignedCertificate } from './selfsigned.js';
import { lanAddresses } from './network.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const publicDir = resolve(root, 'public');
// Opções por linha de comando (valem em qualquer sistema, inclusive no Windows) ou
// pelas variáveis de ambiente de mesmo sentido:
//   --http        só HTTP (celulares jogam pelo toque)            HTTPS=0
//   --offline     sem local-ip.sh: certificado próprio            LOCAL_IP_SH=0
//   --port=4173   porta da TV                                      PORT
//   --https-port=4443                                              HTTPS_PORT
//   --ip=192.168.1.10   IP da rede usado no QR (se a escolha automática errar)   LAN_IP
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? true];
}));
const port = Number(args.port || process.env.PORT || 4173);
// HTTPS fica ligado por padrão: o sensor de movimento do celular só funciona em contexto seguro.
const httpsPort = Number(args['https-port'] || process.env.HTTPS_PORT || 4443);
const wantHttps = !args.http && process.env.HTTPS !== '0';
const useLocalIpSh = !args.offline && process.env.LOCAL_IP_SH !== '0';
const MAX_CONTROLLERS = 4;
const rooms = new Map();
const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
  '.glb': 'model/gltf-binary',
};
const vendorFiles = new Map([
  ['/vendor/three.module.js', 'node_modules/three/build/three.module.js'],
  ['/vendor/three.core.js', 'node_modules/three/build/three.core.js'],
]);

const addresses = lanAddresses();
const lanAddress = args.ip || process.env.LAN_IP || addresses[0]?.address || 'localhost';

// Certificado autoassinado para o IP da rede (gerado em Node, sem openssl: funciona
// também no Windows e no macOS); refeito se o IP mudar.
function loadCertificate() {
  const dir = resolve(root, '.cert');
  const keyPath = resolve(dir, 'key.pem');
  const certPath = resolve(dir, 'cert.pem');
  const ipPath = resolve(dir, 'ip.txt');
  const stale = !existsSync(ipPath) || readFileSync(ipPath, 'utf8') !== lanAddress;
  if (!existsSync(keyPath) || !existsSync(certPath) || stale) {
    mkdirSync(dir, { recursive: true });
    const hosts = ['localhost', '127.0.0.1', ...(lanAddress === 'localhost' ? [] : [lanAddress])];
    const { key, cert } = createSelfSignedCertificate({ commonName: 'volley-party.local', hosts });
    writeFileSync(keyPath, key);
    writeFileSync(certPath, cert);
    writeFileSync(ipPath, lanAddress);
  }
  return { key: readFileSync(keyPath), cert: readFileSync(certPath) };
}

// Certificado confiável sem aviso no celular: o serviço local-ip.sh resolve
// 192-168-1-107.local-ip.sh para o IP da rede e publica um certificado válido
// (Let's Encrypt) para *.local-ip.sh. A chave é pública de propósito — serve
// para jogos/dev na rede local, não para dados sensíveis. LOCAL_IP_SH=0 desliga.
async function loadTrustedCertificate() {
  const dir = resolve(root, '.cert', 'local-ip');
  const pemPath = resolve(dir, 'server.pem');
  const keyPath = resolve(dir, 'server.key');
  const valid = (pem, key) => {
    const cert = new X509Certificate(pem);
    const daysLeft = (Date.parse(cert.validTo) - Date.now()) / 86_400_000;
    return cert.subjectAltName?.includes('*.local-ip.sh') && cert.checkPrivateKey(createPrivateKey(key)) ? daysLeft : -1;
  };
  if (existsSync(pemPath) && existsSync(keyPath)) {
    const pem = readFileSync(pemPath);
    const key = readFileSync(keyPath);
    if (valid(pem, key) > 10) return { cert: pem, key };
  }
  const get = async (name) => {
    const res = await fetch(`https://local-ip.sh/${name}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  };
  const [pem, key] = await Promise.all([get('server.pem'), get('server.key')]);
  if (valid(pem, key) <= 0) throw new Error('certificado inválido ou vencido');
  mkdirSync(dir, { recursive: true });
  writeFileSync(pemPath, pem);
  writeFileSync(keyPath, key);
  return { cert: pem, key };
}

let tls = null;
let secureHost = lanAddress;
if (wantHttps && lanAddress !== 'localhost') {
  if (useLocalIpSh) {
    try {
      tls = await loadTrustedCertificate();
      secureHost = `${lanAddress.replace(/\./g, '-')}.local-ip.sh`;
    } catch (error) {
      console.warn(`Certificado confiável indisponível (${error.message}); usando certificado próprio (o celular mostrará um aviso).`);
    }
  }
  if (!tls) {
    try { tls = loadCertificate(); } catch (error) { console.warn(`HTTPS indisponível (${error.message}); celulares usarão toque.`); }
  }
}
const publicBase = (process.env.PUBLIC_URL || (tls ? `https://${secureHost}:${httpsPort}` : `http://${lanAddress}:${port}`)).replace(/\/$/, '');

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function makeRoomId() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id;
  do {
    id = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  } while (rooms.has(id));
  return id;
}

function send(ws, message) {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
}

function scheduleCleanup(room) {
  clearTimeout(room.cleanup);
  if (room.screen || room.controllers.size) return;
  room.cleanup = setTimeout(() => rooms.delete(room.id), 60_000);
}

async function handleRequest(req, res) {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'POST' && url.pathname === '/api/rooms') {
    const id = makeRoomId();
    rooms.set(id, { id, screen: null, controllers: new Map(), cleanup: null });
    scheduleCleanup(rooms.get(id));
    const joinUrl = `${publicBase}/phone?room=${id}`;
    const qr = await QRCode.toDataURL(joinUrl, { margin: 1, width: 360, color: { dark: '#0b1530', light: '#ffffff' } });
    return sendJson(res, 201, { id, joinUrl, qr, secure: publicBase.startsWith('https') });
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(res, 200, { status: 'ok', rooms: rooms.size });
  }

  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/phone') pathname = '/phone.html';
  let filePath;
  if (vendorFiles.has(pathname)) {
    filePath = resolve(root, vendorFiles.get(pathname));
  } else {
    filePath = resolve(publicDir, `.${pathname}`);
    if (!filePath.startsWith(`${publicDir}${sep}`)) return sendJson(res, 403, { error: 'Forbidden' });
  }
  try {
    const content = await readFile(filePath);
    res.writeHead(200, { 'content-type': mimeTypes[extname(filePath)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    return res.end(content);
  } catch {
    return sendJson(res, 404, { error: 'Not found' });
  }
}

function onRequest(req, res) {
  handleRequest(req, res).catch((error) => {
    if (!res.headersSent) sendJson(res, 500, { error: error.message || 'Internal server error' });
    else res.destroy(error);
  });
}

// A TV usa HTTP (localhost já é contexto seguro); os celulares entram pelo HTTPS.
// Os dois servidores compartilham as mesmas salas e o mesmo WebSocket.
const servers = [http.createServer(onRequest)];
if (tls) servers.push(https.createServer(tls, onRequest));
const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });

for (const srv of servers) {
  srv.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/ws') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, url));
  });
}

// Mede o RTT de cada socket para o telão compensar a latência dos gestos.
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.pingSentAt && Date.now() - ws.pingSentAt > 10_000) { ws.terminate(); continue; }
    ws.pingSentAt = Date.now();
    ws.ping();
  }
}, 1500);

wss.on('connection', (ws, url) => {
  const room = rooms.get((url.searchParams.get('room') || '').toUpperCase());
  const role = url.searchParams.get('role');
  ws.rtt = 60;
  ws.on('pong', () => {
    if (!ws.pingSentAt) return;
    const sample = Date.now() - ws.pingSentAt;
    ws.rtt = ws.rtt * 0.7 + sample * 0.3;
    ws.pingSentAt = 0;
  });
  if (!room || !['screen', 'controller'].includes(role)) {
    send(ws, { type: 'error', code: 'room', message: 'Sala inválida ou expirada. Leia o QR de novo.' });
    return ws.close(1008, 'Invalid room');
  }
  clearTimeout(room.cleanup);

  if (role === 'screen') {
    if (room.screen) room.screen.close(4000, 'Replaced');
    room.screen = ws;
    send(ws, { type: 'hello', room: room.id, controllers: [...room.controllers.keys()] });
    ws.on('message', (raw) => {
      let data;
      try { data = JSON.parse(raw.toString()); } catch { return; }
      if (data?.type !== 'to' || typeof data.msg !== 'object' || data.msg === null) return;
      if (data.id === '*') for (const c of room.controllers.values()) send(c, data.msg);
      else send(room.controllers.get(String(data.id)), data.msg);
    });
    ws.on('close', () => {
      if (room.screen !== ws) return;
      room.screen = null;
      for (const c of room.controllers.values()) send(c, { type: 'screen-lost' });
      scheduleCleanup(room);
    });
    return;
  }

  const requested = url.searchParams.get('cid') || '';
  let id = /^[a-z0-9]{10}$/.test(requested) ? requested : randomBytes(5).toString('hex');
  const existing = room.controllers.get(id);
  if (existing) existing.close(4001, 'Reconnected elsewhere');
  else if (room.controllers.size >= MAX_CONTROLLERS) {
    send(ws, { type: 'error', code: 'full', message: 'A sala já tem 4 jogadores.' });
    return ws.close(1008, 'Room full');
  }
  room.controllers.set(id, ws);
  send(ws, { type: 'welcome', id, room: room.id });
  send(room.screen, { type: 'join', id });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (typeof msg?.type !== 'string') return;
    const latency = Math.round((ws.rtt + (room.screen?.rtt ?? 0)) / 2);
    send(room.screen, { type: 'c', id, lat: latency, msg });
  });
  ws.on('close', () => {
    if (room.controllers.get(id) !== ws) return;
    room.controllers.delete(id);
    send(room.screen, { type: 'leave', id });
    scheduleCleanup(room);
  });
});

let listening = 0;
const onListen = () => {
  listening += 1;
  if (listening < servers.filter(Boolean).length) return;
  const lan = lanAddress !== 'localhost';
  const lines = [
    '',
    '  🏐 Volley Park no ar',
    '',
    `  TV neste computador ....... http://localhost:${port}`,
    lan ? `  TV em outro aparelho ...... http://${lanAddress}:${port}   (smart TV, notebook, tablet)` : '  (sem rede local: só este computador)',
    lan ? `  Celulares (controle) ...... ${publicBase}/phone   ou leia o QR na tela da TV` : '',
    tls ? (secureHost === lanAddress ? '  HTTPS com certificado próprio: no celular, toque em "Avançado → continuar".' : '') : '  Sem HTTPS: o celular joga pelo toque (sensor de movimento desligado).',
    '',
    '  Todos os aparelhos precisam estar na mesma rede Wi-Fi.',
  ];
  const others = addresses.filter((a) => a.address !== lanAddress);
  if (others.length) {
    lines.push(`  Outras redes nesta máquina: ${others.map((a) => `${a.address} (${a.name}${a.virtual ? ', VPN/virtual' : ''})`).join(', ')}`);
    lines.push('  Se o celular não conectar, escolha o IP certo: npm start -- --ip=ESSE.IP');
  }
  console.log(lines.filter((l, i) => l || i === 0 || lines[i - 1]).join('\n') + '\n');
};
servers[0].listen(port, '0.0.0.0', onListen);
if (servers[1]) servers[1].listen(httpsPort, '0.0.0.0', onListen);
