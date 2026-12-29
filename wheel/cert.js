// A certificate for this computer only: iPhones share their tilt with encrypted pages alone.
// Written out by hand (X.509 v3, ECDSA P-256), so that nothing has to be installed. It is
// never added to any list of trusted certificates; Safari asks once whether to go on.
import { createSign, generateKeyPairSync, randomBytes } from 'node:crypto';

const DAY = 86400e3;

const size = (n) => {
  if (n < 128) return Buffer.from([n]);
  const bytes = [];
  for (let v = n; v; v >>= 8) bytes.unshift(v & 255);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
};
const tlv = (tag, ...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), size(body.length), body]);
};
const seq = (...parts) => tlv(0x30, ...parts);
const octets = (...parts) => tlv(0x04, ...parts);
const YES = Buffer.from([0x01, 0x01, 0xff]);

function oid(text) {
  const [a, b, ...rest] = text.split('.').map(Number);
  const out = [a * 40 + b];
  for (const n of rest) {
    const part = [n & 127];
    for (let v = Math.floor(n / 128); v; v = Math.floor(v / 128)) part.unshift((v & 127) | 128);
    out.push(...part);
  }
  return tlv(0x06, Buffer.from(out));
}
const time = (ms) => tlv(0x17, Buffer.from(`${new Date(ms).toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`));

// addresses: IPv4 addresses the certificate is good for.
export function makeCertificate(addresses, now = Date.now()) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const algorithm = seq(oid('1.2.840.10045.4.3.2')); // ECDSA with SHA-256
  const name = seq(tlv(0x31, seq(oid('2.5.4.3'), tlv(0x0c, Buffer.from('Harbor Drive')))));
  const serial = randomBytes(12);
  serial[0] = (serial[0] & 0x7f) | 0x40; // positive, no leading zero
  const extension = (id, body, critical = false) => seq(oid(id), ...(critical ? [YES] : []), octets(body));
  const content = seq(
    tlv(0xa0, tlv(0x02, Buffer.from([2]))),
    tlv(0x02, serial),
    algorithm,
    name,
    seq(time(now - DAY), time(now + 800 * DAY)), // Apple takes no more than 825 days
    name,
    publicKey.export({ type: 'spki', format: 'der' }),
    tlv(0xa3, seq(
      extension('2.5.29.19', seq(), true), // not an authority: it can vouch for no other site
      extension('2.5.29.15', tlv(0x03, Buffer.from([7, 0x80])), true), // signs handshakes only
      extension('2.5.29.37', seq(oid('1.3.6.1.5.5.7.3.1'))), // for servers
      extension('2.5.29.17', seq(...addresses.map((ip) => tlv(0x87, Buffer.from(ip.split('.').map(Number)))))),
    )),
  );
  const signature = createSign('SHA256').update(content).sign(privateKey);
  const der = seq(content, algorithm, tlv(0x03, Buffer.from([0]), signature));
  const lines = der.toString('base64').match(/.{1,64}/g).join('\n');
  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    cert: `-----BEGIN CERTIFICATE-----\n${lines}\n-----END CERTIFICATE-----\n`,
  };
}
