import { ggLogin, buildMember, hashCode, sign, codeGet, codeSet, codeDel, norm, memberName, contractKind, euro, memberQrToken } from './_lib.mjs';

// ---------- DEMO MODE ----------
const DEMO_MEMBERS = {
  'test@teamchamp.nl': {
    password: 'TeamChamp2025!',
    members: [
      { id: '99901', memberNr: 'TC-0001', subscriptionId: 'SUB-001', email: 'test@teamchamp.nl',
        name: 'Ali Demir', abo: 'Kickboksen Unlimited', aboFull: 'Kickboksen Unlimited - Jaarcontract',
        contractKind: 'jaarcontract', price: '49,99', visits: 87,
        contractStart: '2024-09-01', gotgribEndDate: '2025-09-01', status: 'active' },
    ],
  },
  'demo@teamchamp.nl': {
    password: 'Demo2025!',
    members: [
      { id: '99902', memberNr: 'TC-0042', subscriptionId: 'SUB-042', email: 'demo@teamchamp.nl',
        name: 'Fatima El Amrani', abo: 'Ladies Only Kickboksen', aboFull: 'Ladies Only Kickboksen - Maandelijks opzegbaar',
        contractKind: 'maandelijks opzegbaar', price: '54,99', visits: 134,
        contractStart: '2024-03-15', gotgribEndDate: null, status: 'active' },
    ],
  },
};

// Generate real JWT QR tokens for demo accounts at runtime
function getDemoAccount(email) {
  const acct = DEMO_MEMBERS[email];
  if (!acct) return null;
  return {
    ...acct,
    members: acct.members.map(m => ({ ...m, qrToken: memberQrToken(m.id, m.memberNr) })),
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { identifier, code, password } = req.body || {};
  const id = norm(identifier);
  if (!id) return res.status(400).json({ error: 'leeg' });

  // --- DEMO MODE ---
  const demo = getDemoAccount(id);
  if (demo) {
    // Password-based login
    if (password) {
      if (password === demo.password) {
        const token = sign({ mids: demo.members.map(m => m.id), nrs: demo.members.map(m => m.memberNr), iat: Date.now() });
        return res.status(200).json({ ok: true, token, members: demo.members });
      }
      return res.status(401).json({ error: 'fout' });
    }
    // Code-based login
    if (!code) return res.status(400).json({ error: 'leeg' });
    const rec = await codeGet(id);
    if (!rec) return res.status(400).json({ error: 'geen_code' });
    if (hashCode(id, String(code)) !== rec.hash) {
      rec.tries = (rec.tries || 0) + 1;
      await codeSet(id, rec);
      return res.status(401).json({ error: 'fout', resterend: 5 - rec.tries });
    }
    await codeDel(id);
    const token = sign({ mids: demo.members.map(m => m.id), nrs: demo.members.map(m => m.memberNr), iat: Date.now() });
    return res.status(200).json({ ok: true, token, members: demo.members });
  }

  // --- PRODUCTION MODE ---
  if (!code) return res.status(400).json({ error: 'leeg' });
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
