import { ciGet, todayKey, adminOk } from './_lib.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { pass } = req.body || {};
  if (!adminOk(pass)) return res.status(401).json({ error: 'auth' });

  try {
    const key = todayKey();
    const today = await ciGet(key) || [];
    return res.status(200).json({ ok: true, date: key, count: today.length, checkins: today });
  } catch (e) {
    return res.status(500).json({ error: 'server', detail: String(e && e.message || e) });
  }
}
