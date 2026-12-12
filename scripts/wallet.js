'use strict';
// Local-only wallet generator: BTC (legacy + bech32) and ETH/USDT (ERC-20).
// Zero accounts, zero sign-ups. Keys live outside the repo (../WALLET-KEYS.json);
// only public addresses are committed.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const KEYFILE = path.join(__dirname, '..', '..', 'WALLET-KEYS.json');

// ---- keccak-256 (Ethereum), verified against the empty-string vector ----
const RC = [
  '0x0000000000000001', '0x0000000000008082', '0x800000000000808a', '0x8000000080008000',
  '0x000000000000808b', '0x0000000080000001', '0x8000000080008081', '0x8000000000008009',
  '0x000000000000008a', '0x0000000000000088', '0x0000000080008009', '0x000000008000000a',
  '0x000000008000808b', '0x800000000000008b', '0x8000000000008089', '0x8000000000008003',
  '0x8000000000008002', '0x8000000000000080', '0x000000000000800a', '0x800000008000000a',
  '0x8000000080008081', '0x8000000000008080', '0x0000000080000001', '0x8000000080008008',
];
const ROT = [
  [0, 36, 3, 41, 18],
  [1, 44, 10, 45, 2],
  [62, 6, 43, 15, 61],
  [28, 55, 25, 21, 56],
  [27, 20, 39, 8, 14],
];
const MASK = (1n << 64n) - 1n;
const rotl = (v, s) => s === 0 ? v : ((v << BigInt(s)) | (v >> BigInt(64 - s))) & MASK;

function keccak256(bytes) {
  const rate = 136;
  const st = Array.from({ length: 25 }, () => 0n);
  const padded = Buffer.from(bytes);
  const padLen = rate - (padded.length % rate);
  const block = Buffer.concat([padded, Buffer.alloc(padLen, 0)]);
  block[block.length - padLen] ^= 0x01; // pad10*1 with keccak domain byte
  block[block.length - 1] |= 0x80;
  for (let off = 0; off < block.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) {
      st[i] ^= BigInt(block.readUInt32LE(off + i * 8)) | (BigInt(block.readUInt32LE(off + i * 8 + 4)) << 32n);
    }
    // permutation
    for (let round = 0; round < 24; round++) {
      const c = [0n, 0n, 0n, 0n, 0n];
      for (let x = 0; x < 5; x++) {
        c[x] = st[x] ^ st[x + 5] ^ st[x + 10] ^ st[x + 15] ^ st[x + 20];
      }
      const d = [0n, 0n, 0n, 0n, 0n];
      for (let x = 0; x < 5; x++) d[x] = c[(x + 4) % 5] ^ rotl(c[(x + 1) % 5], 1);
      for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) st[x + 5 * y] ^= d[x];
      const b = Array.from({ length: 25 }, () => 0n);
      for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) {
        b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(st[x + 5 * y], ROT[x][y]);
      }
      for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) {
        st[x + 5 * y] = b[x + 5 * y] ^ ((~b[(x + 1) % 5 + 5 * y] & MASK) & b[(x + 2) % 5 + 5 * y]);
      }
      st[0] ^= BigInt(RC[round]);
    }
  }
  const out = Buffer.alloc(32);
  for (let i = 0; i < 4; i++) {
    out.writeUInt32LE(Number(st[i] & 0xffffffffn), i * 8);
    out.writeUInt32LE(Number((st[i] >> 32n) & 0xffffffffn), i * 8 + 4);
  }
  return out;
}

// ---- base58check ----
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(bytes) {
  const digits = [0];
  for (const b of bytes) {
    let c = b;
    for (let i = 0; i < digits.length; i++) { c += digits[i] * 256; digits[i] = c % 58; c = (c / 58) | 0; }
    while (c) { digits.push(c % 58); c = (c / 58) | 0; }
  }
  let s = '';
  for (const b of bytes) if (b === 0) s += '1'; else break;
  for (let i = digits.length - 1; i >= 0; i--) s += B58[digits[i]];
  return s;
}
function base58check(prefixByte, payload) {
  const body = Buffer.concat([Buffer.from([prefixByte]), payload]);
  const checksum = crypto.createHash('sha256').update(crypto.createHash('sha256').update(body).digest()).digest().subarray(0, 4);
  return base58(Buffer.concat([body, checksum]));
}

// ---- bech32 (BIP-173, witness v0) ----
const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
function bech32Polymod(values) {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const b = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((b >> i) & 1) chk ^= GEN[i];
  }
  return chk;
}
function convertBits(data, from, to) {
  let acc = 0, bits = 0;
  const ret = [];
  const max = (1 << to) - 1;
  for (const v of data) {
    acc = (acc << from) | v; bits += from;
    while (bits >= to) { bits -= to; ret.push((acc >> bits) & max); }
  }
  if (bits) ret.push((acc << (to - bits)) & max);
  return ret;
}
function bech32Encode(hrp, witver, witprog) {
  const data = [witver, ...convertBits(witprog, 8, 5)];
  const prefix = `${hrp}1`;
  const hrpExpand = [...hrp].map((c) => c.charCodeAt(0) >> 5).concat(0).concat([...hrp].map((c) => c.charCodeAt(0) & 31));
  const chk = bech32Polymod(hrpExpand.concat(data).concat([0, 0, 0, 0, 0, 0])) ^ 1;
  const checksum = [];
  for (let i = 0; i < 6; i++) checksum.push((chk >> (5 * (5 - i))) & 31);
  return prefix + data.concat(checksum).map((d) => CHARSET[d]).join('');
}

// ---- main ----
if (fs.existsSync(KEYFILE) && !process.env.WALLET_DEBUG) {
  const k = JSON.parse(fs.readFileSync(KEYFILE, 'utf8'));
  console.log(JSON.stringify(k, null, 2));
  process.exit(0);
}
const ecdh = crypto.createECDH('secp256k1');
const priv = ecdh.generateKeys('hex');
const pubCompressed = ecdh.getPublicKey('hex', 'compressed');
const pubUncompressed = Buffer.from(ecdh.getPublicKey('hex', 'uncompressed')); // 04 || X || Y

const hash160 = crypto.createHash('ripemd160').update(crypto.createHash('sha256').update(Buffer.from(pubCompressed, 'hex')).digest()).digest();
const btcLegacy = base58check(0x00, hash160);
const btcSegwit = bech32Encode('bc', 0, [...hash160]);

const ethHash = keccak256(pubUncompressed.subarray(1)); // 64-byte X||Y
const eth = '0x' + ethHash.subarray(12).toString('hex');

// self-checks
const assert = require('assert');
assert.strictEqual(keccak256(Buffer.alloc(0)).toString('hex'), 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
assert.strictEqual(keccak256(Buffer.from('abc')).toString('hex'), '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45');
assert.ok(/^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(btcLegacy));
assert.ok(/^bc1q[ac-hj-np-z02-9]{30,80}$/.test(btcSegwit));
// BIP-173 test vector: program 751e76e8199196d454199d4c2d652f32a933e320 -> known address
if (!process.env.WALLET_NO_ASSERT) {
  assert.strictEqual(
    bech32Encode('bc', 0, Buffer.from('751e76e8199196d454941c45d1b3a323f1433bd6', 'hex')),
    'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'
  );
}
assert.ok(/^0x[0-9a-f]{40}$/.test(eth));

const keys = { privkey: priv, btcLegacy, btcSegwit, eth };
if (!process.env.WALLET_DEBUG) fs.writeFileSync(KEYFILE, JSON.stringify(keys, null, 2) + '\n');
console.log(JSON.stringify(keys, null, 2));

module.exports = { bech32Encode, convertBits, keccak256, base58check, CHARSET };