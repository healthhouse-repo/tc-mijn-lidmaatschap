import crypto from 'node:crypto';
import { ggLogin, ggSearch, buildMember, verifyToken, reqSet, sendMail, actionToken, norm } from './_lib.mjs';

const ADMIN_TO = process.env.ADMIN_EMAIL || 'administratie@teamchamp.nl';
const BASE_URL = process.env.NEXT_PUBLIC_URL || 'https://tc-mijn-lidmaatschap.vercel.app';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { token, memberId, type, payload } = req.body || {};
  const t = verifyToken(token);
  if (!t || !Array.isArray(t.mids)) return res.status(401).json({ error: 'auth' });
  if (!t.mids.includes(String(memberId))) return res.status(403).json({ error: 'forbidden' });
  const memberNr = t.nrs?.[t.mids.indexOf(String(memberId))];

  try {
    const cookie = await ggLogin();
    let member = null;
    if (memberNr) {
      const list = await ggSearch(cookie, String(memberNr));
      const raw = list.find((m) => String(m.id) === String(memberId)) || list[0];
      if (raw) member = await buildMember(cookie, raw);
    }
    if (!member) return res.status(404).json({ error: 'member_not_found' });

    const id = crypto.randomUUID();
    const rec = {
      id, createdAt: new Date().toISOString(), status: 'pending', type: type || 'aanvraag',
      member: {
        id: member.id, memberNr: member.memberNr, subscriptionId: member.subscriptionId,
        name: member.name, email: member.email,
        abo: member.aboFull || member.abo, contractKind: member.contractKind, contractStart: member.contractStart,
      },
      payload: payload || {},
    };
    await reqSet(id, rec);

    const approveUrl = `${BASE_URL}/api/admin-link?id=${id}&act=approve&t=${actionToken(id, 'approve')}`;
    const rejectUrl = `${BASE_URL}/api/admin-link?id=${id}&act=reject&t=${actionToken(id, 'reject')}`;
    const p = payload || {};
    let details = `Type: ${rec.type}\nLid: ${member.name} (nr ${member.memberNr})\nE-mail: ${member.email}\nAbo: ${member.aboFull || member.abo}`;
    if (rec.type === 'opzegging') details += `\nReden: ${p.reden || '-'}\nEinddatum: ${p.einddatum || '-'}`;
    if (rec.type === 'pauze') details += `\nReden: ${p.reden || '-'}\nTot: ${p.pauzeTot || '-'}`;
    if (rec.type === 'wijziging' || rec.type === 'omwissel') details += `\nNaar: ${p.nieuwAbo || p.naar || '-'}`;
    if (rec.type === 'gegevens') { for (const [k, v] of Object.entries(p)) details += `\n${k}: ${v}`; }

    await sendMail({
      to: ADMIN_TO,
      subject: `Zelfservice: ${rec.type} - ${member.name} (lid ${member.memberNr})`,
      text: `Er is een nieuwe aanvraag via Mijn Lidmaatschap.\n\n${details}\n\n` +
        `Goedkeuren:\n${approveUrl}\n\nAfkeuren:\n${rejectUrl}\n\n` +
        `Of ga naar het admin-panel:\n${BASE_URL}/admin.html`,
    });

    return res.status(200).json({ ok: true, id });
  } catch (e) {
    return res.status(500).json({ error: 'server', detail: String(e && e.message || e) });
  }
}
