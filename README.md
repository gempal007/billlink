# BillLink 🧾

**Share an invoice link. Get paid in Pi.**

BillLink is an invoice / payment-request app for sellers, freelancers and
creators in the Pi ecosystem, built for the **Pi Next** hackathon
(200,000 USDT pool; submission deadline 6 Jan 2027 14:59 WIB).

## How it works

1. **Sign in with Pi** — Pi Authentication only (`username` + `payments`
   scopes); the server verifies identity via the Platform API `/me`.
2. **Create an invoice** — item, amount in Pi, note, expiry. You get a
   shareable link (`#inv=<id>`).
3. **Buyer pays in Pi Browser** — `Pi.createPayment` with the invoice id in
   metadata; the server approves and completes through the Platform API
   (`/payments/:id/approve`, `/payments/:id/complete`) only after checking
   the exact amount, invoice binding, expiry and replay — the same
   settlement rules proven in our InvoiceLink / Stellar402 builds.
4. **Dashboard** — sent / paid / expired invoices with buyer and payment proof.

Transactions are in Pi only. No passwords, no seed phrases, no other wallets.

## Run it

```bash
npm start          # http://localhost:8080 — demo mode
npm test           # 5/5
```

Zero dependencies, Node ≥ 20. Without configuration the server runs in
**demo mode** (full create → pay → PAID flow with a simulated settlement)
so anyone can clone and run it. Set `PI_API_KEY` (Server API Key from the
Pi Developer Console) and register the app there to activate real Pi
Authentication verification and Pi payments; the frontend loads the official
SDK from `https://sdk.minepi.com/pi-sdk.js` and initializes
`Pi.init({ version: "2.0", sandbox })`.

## Deploy (free)

- **Demo (live):** https://gempal007.github.io/billlink/ — GitHub Pages
  serves `public/`; outside Pi Browser the UI falls back to a localStorage
  demo so the full flow works with no server. No real Pi moves there.
- **Full server (real Pi payments):** Vercel free tier. `api/[...slug].js`
  wraps the same handler as `node server.js`; `public/` is served static.
  Import this repo in Vercel, add env var `PI_API_KEY` (start empty = demo
  mode; paste the Server API Key from Pi Developer Console only into
  Vercel's env settings — see `.env.example`), deploy. Note: invoices are
  in-memory, so on serverless they reset on cold start — fine for the
  hackathon demo, add a database before real users.
- **Pi Developer Console:** Development URL = the Vercel deployment URL
  (Sandbox loads it); Public URL = same URL once verified. Domain must not
  start with "pi" — `*.vercel.app` / `*.github.io` are fine.

## Pi integration points

- `Pi.init` + `Pi.authenticate(['username','payments'], onIncompletePaymentFound)`
- `Pi.createPayment({ amount, memo, metadata: { invoiceId } }, callbacks)`
- Backend: `GET /v2/me` (Bearer access token), `GET /v2/payments/:id`,
  `POST /v2/payments/:id/approve`, `POST /v2/payments/:id/complete`
  (Authorization: Key PI_API_KEY — server-side only, never in client code)

## Status / blockers

- [x] MVP: auth, invoice create/link, payment handshake, dashboard, privacy policy
- [x] Registered for Pi Next as @gempal007 (region Indonesia)
- [x] App registered in Developer Web Console (Staging/Testnet, Draft); API key exists masked — regenerate once server is deployed and store only in hosting env
- [x] Public HTTPS demo on GitHub Pages; Vercel serverless entry ready (needs Vercel account connect, free)
- [ ] Test payment inside Pi Browser (sandbox, then mainnet)
- [ ] Developer KYC for Mainnet listing — document acceptance (KTP vs passport) unconfirmed; build proceeds, stop at listing/payout if rejected
- [ ] Demo video ≤3 min (public), preview images, submit in console before 6 Jan 2027 14:59 WIB

MIT — NEXORA INTELLIGENCE
