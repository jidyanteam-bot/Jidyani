/* SHA-256 and the password hash used since v1. The format is unchanged on purpose: accounts and
   backups keep working in both directions. This version reuses typed arrays and is much faster. */
const K = new Uint32Array(64), H0 = new Uint32Array(8);
(() => {
  let n = 0;
  for (let c = 2; n < 64; c++) {
    let prime = true; for (let i = 2; i * i <= c; i++) if (c % i === 0) { prime = false; break; }
    if (!prime) continue;
    if (n < 8) H0[n] = (Math.sqrt(c) * 2 ** 32) | 0;
    K[n++] = (Math.cbrt(c) * 2 ** 32) | 0;
  }
})();
const W = new Uint32Array(64);
const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

export function sha256(text: string): string {
  const src = new TextEncoder().encode(text);
  const len = src.length, buf = new Uint8Array(((len + 8 >> 6) + 1) << 6);
  buf.set(src); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(buf.length - 8, Math.floor(len / 2 ** 29)); dv.setUint32(buf.length - 4, len << 3);
  const h = H0.slice();
  for (let p = 0; p < buf.length; p += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(p + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = W[i - 15], y = W[i - 2];
      W[i] = W[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + W[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10);
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i] + W[i]) | 0;
      const t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c)) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  let out = '';
  for (let i = 0; i < 8; i++) out += HEX[h[i] >>> 24] + HEX[h[i] >>> 16 & 255] + HEX[h[i] >>> 8 & 255] + HEX[h[i] & 255];
  return out;
}
export function hashPw(pw: string, salt: string) {
  let h = sha256(salt + ':' + pw);
  for (let i = 0; i < 3000; i++) h = sha256(h + salt);
  return h;
}
export const rndSalt = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => HEX[b]).join('');
