// BillLink server — zero dependencies, Node >= 20.
// Pi Platform API: https://api.minepi.com/v2  (Bearer <accessToken> for /me,
// Key <PI_API_KEY> for payment approve/complete). Without PI_API_KEY the
// server runs in demo mode so judges can clone-and-run; real Pi payments
// activate automatically once the key from the Developer Console is set.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';

const PI_API = 'https://api.minepi.com/v2';
const API_KEY = process.env.PI_API_KEY || '';
const PORT = process.env.PORT || 8080;
const pub = join(dirname(fileURLToPath(import.meta.url)), 'public');

export const invoices = new Map(); // id -> invoice
export const payments = new Map(); // paymentId -> {invoiceId, txid, status}

export function createInvoice({ seller, item, amountPi, note = '', expiresInHours = 72 }) {
  if (!seller || !item) throw new Error('seller and item required');
  const amount = Number(amountPi);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('amountPi must be > 0');
  const inv = {
    id: randomUUID().slice(0, 8), seller, item: String(item).slice(0, 120),
    amountPi: amount, note: String(note).slice(0, 200),
    status: 'OPEN', createdAt: Date.now(),
    expiresAt: Date.now() + Number(expiresInHours) * 3600e3,
    paymentId: null, txid: null, buyer: null,
  };
  invoices.set(inv.id, inv);
  return inv;
}

export function publicInvoice(inv) {
  const status = inv.status === 'OPEN' && Date.now() > inv.expiresAt ? 'EXPIRED' : inv.status;
  return { ...inv, status };
}

// Server-side settlement check: exact amount, bound to this invoice,
// not expired, not replayed. Mirrors InvoiceLink/Stellar402 rules.
export function settleCheck(inv, { amount, paymentId }) {
  if (!inv) return 'invoice not found';
  if (inv.status === 'PAID') return 'already paid (replay rejected)';
  if (Date.now() > inv.expiresAt) return 'invoice expired';
  if (Number(amount) !== inv.amountPi) return 'amount mismatch (underpay/overpay rejected)';
  for (const p of payments.values())
    if (p.paymentId === paymentId && p.status === 'COMPLETED') return 'payment already used';
  return null;
}

async function piApi(path, { method = 'GET', token, key, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (key) headers.Authorization = `Key ${key}`;
  const res = await fetch(`${PI_API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Pi API ${path} ${res.status}: ${JSON.stringify(data).slice(0, 200)}`);
  return data;
}

// CORS: Pi Browser serves the app from *.pinet.com while the API lives on
// billlink.vercel.app, so API calls are cross-origin (Bearer token, no cookies).
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization' };
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', ...CORS }); res.end(JSON.stringify(obj)); };
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => b += c); req.on('end', () => r(b ? JSON.parse(b) : {})); });

export const handler = async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }

    if (url.pathname === '/api/health') return json(res, 200, { ok: true, piPayments: API_KEY ? 'live' : 'demo' });

    if (url.pathname === '/api/verify' && req.method === 'POST') {
      if (!API_KEY) return json(res, 200, { demo: true, user: { username: 'demo-pioneer' } });
      const me = await piApi('/me', { token });
      return json(res, 200, { user: { uid: me.uid, username: me.username } });
    }

    if (url.pathname === '/api/invoices' && req.method === 'POST') {
      const b = await readBody(req);
      let seller = b.seller;
      if (API_KEY) seller = (await piApi('/me', { token })).username; // never trust client identity
      return json(res, 201, publicInvoice(createInvoice({ ...b, seller })));
    }

    const m = url.pathname.match(/^\/api\/invoices\/([\w-]+)$/);
    if (m && req.method === 'GET') {
      const inv = invoices.get(m[1]);
      return inv ? json(res, 200, publicInvoice(inv)) : json(res, 404, { error: 'not found' });
    }

    if (url.pathname === '/api/invoices' && req.method === 'GET') {
      const seller = url.searchParams.get('seller');
      return json(res, 200, [...invoices.values()].filter((i) => !seller || i.seller === seller).map(publicInvoice));
    }

    // Pi payment handshake: approve -> buyer pays in Pi Browser -> complete.
    if (url.pathname === '/api/payments/approve' && req.method === 'POST') {
      const { paymentId, invoiceId } = await readBody(req);
      const inv = invoices.get(invoiceId);
      if (!inv) return json(res, 404, { error: 'invoice not found' });
      if (API_KEY) {
        const p = await piApi(`/payments/${paymentId}`, { key: API_KEY });
        const err = settleCheck(inv, { amount: p.amount, paymentId });
        if (err) return json(res, 422, { error: err });
        if (p.metadata?.invoiceId !== invoiceId) return json(res, 422, { error: 'payment not bound to invoice' });
        await piApi(`/payments/${paymentId}/approve`, { method: 'POST', key: API_KEY });
      }
      payments.set(paymentId, { paymentId, invoiceId, status: 'APPROVED' });
      return json(res, 200, { approved: true, demo: !API_KEY });
    }

    if (url.pathname === '/api/payments/complete' && req.method === 'POST') {
      const { paymentId, txid, invoiceId, buyer } = await readBody(req);
      const inv = invoices.get(invoiceId);
      if (!inv) return json(res, 404, { error: 'invoice not found' });
      if (API_KEY) {
        const p = await piApi(`/payments/${paymentId}`, { key: API_KEY });
        const err = settleCheck(inv, { amount: p.amount, paymentId });
        if (err) return json(res, 422, { error: err });
        await piApi(`/payments/${paymentId}/complete`, { method: 'POST', key: API_KEY, body: { txid } });
      } else {
        const err = settleCheck(inv, { amount: inv.amountPi, paymentId });
        if (err) return json(res, 422, { error: err });
      }
      payments.set(paymentId, { paymentId, invoiceId, txid, status: 'COMPLETED' });
      Object.assign(inv, { status: 'PAID', paymentId, txid, buyer: buyer || null, paidAt: Date.now() });
      return json(res, 200, publicInvoice(inv));
    }

    // static
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!/^[\w.-]+$/.test(file)) return json(res, 400, { error: 'bad path' });
    const data = await readFile(join(pub, file)).catch(() => null);
    if (!data) return json(res, 404, { error: 'not found' });
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) { json(res, 500, { error: String(e.message || e) }); }
};
export const server = createServer(handler);

if (process.argv[1] === fileURLToPath(import.meta.url))
  server.listen(PORT, () => console.log(`BillLink http://localhost:${PORT} (Pi payments: ${API_KEY ? 'live' : 'demo — set PI_API_KEY'})`));
