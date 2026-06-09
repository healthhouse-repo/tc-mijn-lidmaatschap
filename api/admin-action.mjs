import { adminOk, handleApproval } from './_lib.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { pass, id, action, note } = req.body || {};
  if (!adminOk(pass)) return res.status(401).json({ error: 'auth' });
  const result = await handleApproval(id, action, note);
  if (result.error) return res.status(404).json({ error: result.error });
  return res.status(200).json({ ok: true, already: !!result.already, gotgrib: result.rec?.gotgrib || null });
}
