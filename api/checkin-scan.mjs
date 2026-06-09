import { verifyQrToken, ggLogin, ggSearch, memberName, registerCheckin } from './_lib.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { qr } = req.body || {};
  if (!qr) return res.status(400).json({ error: 'missing_qr' });

  const data = verifyQrToken(qr);
  if (!data) return res.status(400).json({ error: 'invalid_qr', message: 'QR-code niet geldig' });

  try {
    const cookie = await ggLogin();
    const list = await ggSearch(cookie, String(data.nr || data.mid));
    const member = list.find(m => String(m.id) === String(data.mid)) || list[0];
    const name = member ? memberName(member) : `Lid ${data.nr}`;

    const result = await registerCheckin(String(data.mid), String(data.nr), name);

    return res.status(200).json({
      ok: true,
      duplicate: result.duplicate,
      member: { id: data.mid, memberNr: data.nr, name },
      time: result.checkin.time,
    });
  } catch (e) {
    return res.status(500).json({ error: 'server', detail: String(e && e.message || e) });
  }
}
