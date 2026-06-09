import { verifyQrToken, ggLogin, ggSearch, memberName, registerCheckin } from './_lib.mjs';

// Demo member lookup (no GotGrib needed)
const DEMO_MEMBERS = {
  '99901': { name: 'Ali Demir', memberNr: 'TC-0001' },
  '99902': { name: 'Fatima El Amrani', memberNr: 'TC-0042' },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { qr } = req.body || {};
  if (!qr) return res.status(400).json({ error: 'missing_qr' });

  const data = verifyQrToken(qr);
  if (!data) return res.status(400).json({ error: 'invalid_qr', message: 'QR-code niet geldig' });

  const memberId = String(data.mid);
  const memberNr = String(data.nr);

  try {
    let name;

    // Check if it's a demo member first
    const demoMember = DEMO_MEMBERS[memberId];
    if (demoMember) {
      name = demoMember.name;
    } else {
      // Production: look up via GotGrib
      const cookie = await ggLogin();
      const list = await ggSearch(cookie, memberNr);
      const member = list.find(m => String(m.id) === memberId) || list[0];
      name = member ? memberName(member) : `Lid ${memberNr}`;
    }

    const result = await registerCheckin(memberId, memberNr, name);

    return res.status(200).json({
      ok: true,
      duplicate: result.duplicate,
      member: { id: memberId, memberNr, name },
      time: result.checkin.time,
    });
  } catch (e) {
    return res.status(500).json({ error: 'server', detail: String(e && e.message || e) });
  }
}
