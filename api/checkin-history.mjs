import { ciGet, verifyToken } from './_lib.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { token, memberId } = req.body || {};
  const t = verifyToken(token);
  if (!t || !Array.isArray(t.mids)) return res.status(401).json({ error: 'auth' });
  if (!t.mids.includes(String(memberId))) return res.status(403).json({ error: 'forbidden' });

  try {
    const mKey = `member-${memberId}`;
    const history = await ciGet(mKey) || [];
    return res.status(200).json({ ok: true, history });
  } catch (e) {
    // KV not configured — return empty history gracefully
    return res.status(200).json({ ok: true, history: [] });
  }
}
