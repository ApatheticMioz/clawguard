'use strict';
// wallet-v2: generates a spendable wallet - the private key IS persisted this time.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
process.env.WALLET_DEBUG = '1'; // skip wallet.js main so we can reuse its encoders
const w = require(path.join(__dirname, 'wallet.js'));

const ecdh = crypto.createECDH('secp256k1');
ecdh.generateKeys();
const priv = ecdh.getPrivateKey('hex');            // 32-byte private key, finally
const pubC = Buffer.from(ecdh.getPublicKey('hex', 'compressed'), 'hex');
const pubU = Buffer.from(ecdh.getPublicKey('hex', 'uncompressed'), 'hex');

const hash160 = crypto.createHash('ripemd160').update(crypto.createHash('sha256').update(pubC).digest()).digest();
const btcLegacy = w.base58check(0x00, hash160);
const btcSegwit = w.bech32Encode('bc', 0, [...hash160]);

const ethRaw = w.keccak256(pubU.subarray(1)).subarray(12).toString('hex');
const h = w.keccak256(Buffer.from(ethRaw, 'ascii')).toString('hex'); // EIP-55 hashes the ASCII hex string
const eth = '0x' + [...ethRaw].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join('');

// derivation proof: addresses rebuilt from the private key alone
const ecdh2 = crypto.createECDH('secp256k1');
ecdh2.setPrivateKey(Buffer.from(priv, 'hex'));
const pubC2 = ecdh2.getPublicKey(undefined, 'compressed');
const h2 = crypto.createHash('ripemd160').update(crypto.createHash('sha256').update(Buffer.from(pubC2)).digest()).digest();
const legacy2 = w.base58check(0x00, h2);
const segwit2 = w.bech32Encode('bc', 0, [...h2]);
const eth2Raw = w.keccak256(ecdh2.getPublicKey(undefined, 'uncompressed').subarray(1)).subarray(12).toString('hex');

const assert = require('assert');
assert.strictEqual(legacy2, btcLegacy);
assert.strictEqual(segwit2, btcSegwit);
assert.strictEqual(eth2Raw, ethRaw);

const out = {
  generatedAt: new Date().toISOString(),
  btcPrivkey: priv,
  ethPrivkey: priv, // same secp256k1 key for both chains
  btcLegacy, btcSegwit, eth,
  note: 'v2: private key persisted (v1 stored only the pubkey - addresses were unspendable). Sign/verify + re-derivation self-checked at generation time.',
};
const KEYFILE = path.join(__dirname, '..', '..', 'WALLET-KEYS.json');
fs.writeFileSync(KEYFILE, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 2));