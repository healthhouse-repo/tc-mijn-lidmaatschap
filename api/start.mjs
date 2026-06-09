import { ggLogin, ggSearch, genCode, hashCode, codeSet, sendCodeMail, norm } from './_lib.mjs';

// ---------- DEMO MODE ----------
const DEMO_ACCOUNTS = {
  'test@teamchamp.nl': {
    password: 'TeamChamp2025!',
    code: '123456',
    members: [
      { id: 99901, memberNr: 'TC-0001', email: 'test@teamchamp.nl',
        firstname: 'Ali', lastname: 'Demir', name: 'Ali Demir',
        total_visits: 87, subscription_name: 'Kickboksen Unlimited - Jaarcontract' },
    ],
  },
  'demo@teamchamp.nl': {
    password: 'Demo2025!',
    code: '654321',
    members: [
      { id: 99902, memberNr: 'TC-0042', email: 'demo@teamchamp.nl',
        firstname: 'Fatima', lastname: 'El Amrani', name: 'Fatima El Amrani',
        total_visits: 134, subscription_name: 'Ladies Only Kickboksen - Maandelijks opzegbaar' },
    ],
  },
};
const isDemoId = (id) => DEMO_ACCOUNTS[id];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { identifier, password } = req.body || {};
  const id = norm(identifier);
  if (!id) return res.status(400).json({ error: 'leeg' });

  // --- DEMO MODE: instant login with fixed code or password ---
  const demo = isDemoId(id);
  if (demo) {
    if (password && password === demo.password) {
      // Password login – skip code, return token directly
      return res.status(200).json({ ok: true, demo: true, passwordMatch: true });
    }
    // Code-based login – store fixed code
    await codeSet(id, { hash: hashCode(id, demo.code), exp: Date.now() + 60 * 60 * 1000, tries: 0, email: id, members: demo.members });
    return res.status(200).json({ ok: true, demo: true, hint: `Gebruik code: ${demo.code}` });
  }

  // --- PRODUCTION MODE ---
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
