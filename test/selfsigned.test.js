import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { X509Certificate, createPrivateKey } from 'node:crypto';
import { createSelfSignedCertificate } from '../selfsigned.js';

test('self-signed certificate is valid X.509 for the LAN IP and localhost', () => {
  const { key, cert } = createSelfSignedCertificate({ hosts: ['localhost', '127.0.0.1', '192.168.1.106'], days: 365 });
  const x509 = new X509Certificate(cert);
  assert.ok(x509.checkPrivateKey(createPrivateKey(key)));
  assert.ok(x509.verify(x509.publicKey), 'assinado pela própria chave');
  assert.match(x509.subjectAltName, /DNS:localhost/);
  assert.match(x509.subjectAltName, /IP Address:192\.168\.1\.106/);
  assert.ok(x509.checkIP('192.168.1.106'));
  assert.ok(x509.checkHost('localhost'));
  assert.equal(x509.ca, false);
  const days = (Date.parse(x509.validTo) - Date.now()) / 86_400_000;
  assert.ok(days > 364 && days < 366);
});

test('every generated certificate is strict DER (random serials included)', () => {
  for (let i = 0; i < 300; i += 1) {
    const { cert } = createSelfSignedCertificate({ hosts: ['localhost'] });
    const x509 = new X509Certificate(cert);
    assert.ok(x509.verify(x509.publicKey), `certificado ${i} (serial ${x509.serialNumber})`);
  }
});

test('a browser-like TLS client accepts the certificate once it is trusted', async () => {
  const { key, cert } = createSelfSignedCertificate({ hosts: ['localhost', '127.0.0.1'] });
  const server = https.createServer({ key, cert }, (req, res) => res.end('ok'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  try {
    const body = await new Promise((resolve, reject) => {
      https.get({ host: '127.0.0.1', port, ca: cert }, (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => resolve(data));
      }).on('error', reject);
    });
    assert.equal(body, 'ok');
  } finally {
    server.close();
  }
});
