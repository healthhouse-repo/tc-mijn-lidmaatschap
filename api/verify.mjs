import { ggLogin, buildMember, hashCode, sign, codeGet, codeSet, codeDel, norm } from './_lib.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { identifier, code } = req.body || {};
  const id = norm(identifier);
  if (!id || !code) return res.status(400).json({ error: 'leeg' });

  const rec = await codeGet(id);
  if (!rec) return res.status(400).json({ error: 'geen_code' });
  if (Date.now() > rec.exp) { await codeDel(id); return res.status(400).json({ error: 'verlopen' }); }
  if ((rec.tries || 0) >= 5) { await codeDel(id); return res.status(429).json({ error: 'te_vaak' }); }
  if (hashCode(id, String(code)) !== rec.hash) {
    rec.tries = (rec.tries || 0) + 1;
    await codeSet(id, rec);
    return res.status(401).json({ error: 'fout', resterend: 5 - rec.tries });
  }
  await codeDel(id);

  try {
    const cookie = await ggLogin();
    const members = [];
    for (const m of rec.members) members.push(await buildMember(cookie, m));
    const token = sign({ mids: members.map((x) => x.id), nrs: members.map((x) => x.memberNr), iat: Date.now() });
    return res.status(200).json({ ok: true, token, members });
  } catch (e) {
    return res.status(500).json({ error: 'server', detail: String(e && e.message || e) });
  }
}
