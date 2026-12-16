import { test, before, after } from 'node:test';
import assert from 'node:assert';
import { server, createInvoice, settleCheck, invoices } from '../server.js';

let base;
before(async () => { await new Promise(r => server.listen(0, r)); base = `http://localhost:${server.address().port}`; });
after(() => server.close());

test('create + fetch invoice', async () => {
  const r = await fetch(base + '/api/invoices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seller: 'takumi', item: 'Logo', amountPi: 5 }) });
  const inv = await r.json();
  assert.equal(r.status, 201); assert.equal(inv.status, 'OPEN'); assert.equal(inv.amountPi, 5);
  const got = await (await fetch(base + '/api/invoices/' + inv.id)).json();
  assert.equal(got.item, 'Logo');
});

test('demo payment settles exactly once (replay rejected)', async () => {
  const inv = createInvoice({ seller: 'a', item: 'X', amountPi: 2 });
  const pay = () => fetch(base + '/api/payments/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentId: 'p1', txid: 't1', invoiceId: inv.id, buyer: 'b' }) });
  assert.equal((await pay()).status, 200);
  assert.equal(invoices.get(inv.id).status, 'PAID');
  assert.equal((await pay()).status, 422);
});

test('settleCheck rejects underpay and expiry', () => {
  const inv = createInvoice({ seller: 'a', item: 'Y', amountPi: 3 });
  assert.match(settleCheck(inv, { amount: 2.99, paymentId: 'p2' }), /mismatch/);
  assert.equal(settleCheck(inv, { amount: 3, paymentId: 'p2' }), null);
  const old = createInvoice({ seller: 'a', item: 'Z', amountPi: 1, expiresInHours: -1 });
  assert.match(settleCheck(old, { amount: 1, paymentId: 'p3' }), /expired/);
});

test('invalid amount rejected', () => assert.throws(() => createInvoice({ seller: 'a', item: 'x', amountPi: 0 })));
test('health reports demo mode without API key', async () => {
  const h = await (await fetch(base + '/api/health')).json();
  assert.equal(h.ok, true); assert.equal(h.piPayments, 'demo');
});
