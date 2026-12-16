// Vercel serverless entry — same handler as `node server.js`.
// PI_API_KEY comes from the Vercel project env (empty = demo mode).
import { handler } from '../server.js';
export default handler;
