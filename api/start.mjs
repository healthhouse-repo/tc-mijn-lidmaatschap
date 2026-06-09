import { ggLogin, ggSearch, genCode, hashCode, codeSet, sendCodeMail, norm } from './_lib.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { identifier } = req.body || {};
  const id = norm(identifier);
  if (!id) return res.status(400).json({ error: 'leeg' });

  try {
    const cookie = await ggLogin();
    const list = await ggSearch(cookie, id);
    const matches = list.filter((m) => norm(m.email) === id || String(m.memberNr) === id);
    const email = matches[0]?.email ? norm(matches[0].email) : (id.includes('@') ? id : null);

    if (matches.length && email) {
      const code = genCode();
      const raw = matches.map((m) => ({
        id: m.id, memberNr: m.memberNr, email: m.email,
        firstname: m.firstname, lastname: m.lastname, name: m.name,
        total_visits: m.total_visits, subscription_name: m.subscription_name,
      }));
      await codeSet(id, { hash: hashCode(id, code), exp: Date.now() + 10 * 60 * 1000, tries: 0, email, members: raw });
      await sendCodeMail(email, code);
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: 'server', detail: String(e && e.message || e) });
  }
}
