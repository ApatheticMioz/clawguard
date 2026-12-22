'use strict';
// Funding checker: BTC (mempool.space), ETH + USDT (public JSON-RPC).
// No accounts, no API keys. Prints JSON; exit 0 always (caller parses).
const fs = require('fs');
const path = require('path');
const KEYFILE = path.join(__dirname, '..', '..', 'WALLET-KEYS.json');

async function post(url, body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

async function main() {
  const out = { checkedAt: new Date().toISOString(), btc: null, eth: null, usdt: null, error: null };
  let keys;
  try {
    keys = JSON.parse(fs.readFileSync(KEYFILE, 'utf8'));
  } catch (e) {
    out.error = 'no wallet: ' + e.message;
    console.log(JSON.stringify(out, null, 2));
    return;
  }
  try {
    const r = await fetch('https://mempool.space/api/address/' + keys.btcSegwit, { signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    const sat = (j.chain_stats?.funded_txo_sum || 0) - (j.chain_stats?.spent_txo_sum || 0);
    out.btc = { address: keys.btcSegwit, sats: sat, txs: j.chain_stats?.tx_count || 0 };
  } catch (e) {
    out.btc = { address: keys.btcSegwit, sats: null, err: String(e.message || e).slice(0, 80) };
  }
  const rpcs = ['https://ethereum-rpc.publicnode.com', 'https://cloudflare-eth.com', 'https://eth.llamarpc.com'];
  for (const rpc of rpcs) {
    try {
      const bal = await post(rpc, { jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [keys.eth, 'latest'] });
      const usdt = await post(rpc, {
        jsonrpc: '2.0', id: 2, method: 'eth_call',
        params: [{ to: '0xdAC17F958D2ee523a2206206994597C13D831ec7', data: '0x70a08231' + keys.eth.slice(2).toLowerCase().padStart(64, '0') }, 'latest'],
      });
      out.eth = { rpc, wei: bal.result, eth: Number(BigInt(bal.result || '0x0')) / 1e18 };
      out.usdt = { raw: usdt.result, units: Number(BigInt(usdt.result || '0x0')) / 1e6 };
      break;
    } catch (e) {
      out.error = (out.error || '') + rpc + ':' + String(e.message || e).slice(0, 60) + ' ';
    }
  }
  console.log(JSON.stringify(out, null, 2));
}

main();