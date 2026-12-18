// Certificado autoassinado gerado só com o Node (sem openssl), para o HTTPS na
// rede local funcionar igual no Windows, no Mac e no Linux. Monta o X.509 v3 em
// DER (ASN.1) à mão e assina com uma chave ECDSA P-256.
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { isIPv4 } from 'node:net';

// ---------- DER ----------
const length = (n) => {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  for (let v = n; v > 0; v >>= 8) bytes.unshift(v & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
};
const tlv = (tag, content) => Buffer.concat([Buffer.from([tag]), length(content.length), content]);
const seq = (...items) => tlv(0x30, Buffer.concat(items));
const set = (...items) => tlv(0x31, Buffer.concat(items));
const explicit = (n, content) => tlv(0xa0 | n, content);
// inteiro positivo na forma mínima do DER: sem zeros sobrando à esquerda (um único
// 0x00 só quando o primeiro byte tem o bit alto, para não virar negativo)
const integer = (raw) => {
  let buf = raw;
  while (buf.length > 1 && buf[0] === 0 && !(buf[1] & 0x80)) buf = buf.subarray(1);
  return tlv(0x02, buf[0] & 0x80 ? Buffer.concat([Buffer.from([0]), buf]) : buf);
};
const bitString = (buf, unused = 0) => tlv(0x03, Buffer.concat([Buffer.from([unused]), buf]));
const octetString = (buf) => tlv(0x04, buf);
const utf8 = (s) => tlv(0x0c, Buffer.from(s, 'utf8'));
const boolean = (v) => tlv(0x01, Buffer.from([v ? 0xff : 0]));
const oid = (dotted) => {
  const [a, b, ...rest] = dotted.split('.').map(Number);
  const out = [40 * a + b];
  for (const n of rest) {
    const chunk = [n & 0x7f];
    for (let v = n >> 7; v > 0; v >>= 7) chunk.unshift((v & 0x7f) | 0x80);
    out.push(...chunk);
  }
  return tlv(0x06, Buffer.from(out));
};
// UTCTime (AAMMDDhhmmssZ) serve até 2049; depois disso o X.509 pede GeneralizedTime
const time = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  if (d.getUTCFullYear() >= 2050) {
    return tlv(0x18, Buffer.from(`${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`));
  }
  return tlv(0x17, Buffer.from(`${p(d.getUTCFullYear() % 100)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`));
};
const extension = (id, value, critical = false) => seq(oid(id), ...(critical ? [boolean(true)] : []), octetString(value));
const pem = (label, der) => `-----BEGIN ${label}-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

const ECDSA_SHA256 = '1.2.840.10045.4.3.2';

/**
 * Cria chave + certificado autoassinado.
 * @param {{ commonName?: string, hosts?: string[], days?: number }} opts hosts: IPs e/ou nomes (vão no subjectAltName)
 * @returns {{ key: string, cert: string }} PEM
 */
export function createSelfSignedCertificate({ commonName = 'volley-party.local', hosts = ['localhost', '127.0.0.1'], days = 365 } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const name = seq(set(seq(oid('2.5.4.3'), utf8(commonName))));
  const notBefore = new Date(Date.now() - 60 * 60 * 1000); // folga para relógios adiantados
  const notAfter = new Date(Date.now() + days * 86_400_000);
  const serial = randomBytes(16);
  serial[0] &= 0x7f; // número de série positivo

  const altNames = seq(...hosts.map((h) => (isIPv4(h)
    ? tlv(0x87, Buffer.from(h.split('.').map(Number))) // iPAddress
    : tlv(0x82, Buffer.from(h, 'ascii'))))); // dNSName
  const extensions = explicit(3, seq(
    extension('2.5.29.19', seq(), true), // basicConstraints: não é CA
    extension('2.5.29.15', bitString(Buffer.from([0x80]), 7), true), // keyUsage: digitalSignature
    extension('2.5.29.37', seq(oid('1.3.6.1.5.5.7.3.1'))), // extKeyUsage: serverAuth
    extension('2.5.29.17', altNames), // subjectAltName
  ));

  const tbs = seq(
    explicit(0, integer(Buffer.from([2]))), // versão 3
    integer(serial),
    seq(oid(ECDSA_SHA256)),
    name,
    seq(time(notBefore), time(notAfter)),
    name,
    publicKey.export({ type: 'spki', format: 'der' }),
    extensions,
  );
  const signature = sign('sha256', tbs, privateKey); // ECDSA em DER
  const certificate = seq(tbs, seq(oid(ECDSA_SHA256)), bitString(signature));
  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    cert: pem('CERTIFICATE', certificate),
  };
}
