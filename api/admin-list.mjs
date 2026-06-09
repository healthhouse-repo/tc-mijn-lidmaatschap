import { reqGet, reqKeys, adminOk } from './_lib.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { pass } = req.body || {};
  if (!adminOk(pass)) return res.status(401).json({ error: 'auth' });

  try {
    const keys = await reqKeys();
    const items = [];
    for (const k of keys) {
      const id = k.replace('req:', '');
      const rec = await reqGet(id);
      if (rec) items.push(rec);
    }
    items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return res.status(200).json({ ok: true, items });
  } catch (e) {
    return res.status(500).json({ error: 'server', detail: String(e && e.message || e) });
  }
}
