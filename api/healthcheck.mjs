import { ggLogin, ggSearch, sendMail, sendTelegram } from './_lib.mjs';

const ALERT_TO = process.env.ALERT_EMAIL || 'elnurgadimov@gmail.com';

export default async function handler(req, res) {
  const problems = [];
  try {
    const cookie = await ggLogin();
    if (!cookie || cookie.length < 5) problems.push('GotGrib-login leverde geen sessie op (wachtwoord gewijzigd of account geblokkeerd?).');

    const list = await ggSearch(cookie, 'a');
    if (!Array.isArray(list)) problems.push('Ledenzoek gaf geen lijst terug, de API-structuur is mogelijk gewijzigd.');
    else if (list.length === 0) problems.push('Ledenzoek gaf 0 resultaten, mogelijk rechten of structuur gewijzigd.');
    else {
      const m = list[0];
      if (!('id' in m)) problems.push('Lid-object mist het veld "id".');
      if (!('memberNr' in m) && !('email' in m)) problems.push('Lid-object mist zowel memberNr als email.');
    }
  } catch (e) {
    problems.push('Onverwachte fout bij de GotGrib-check: ' + String(e && e.message || e));
  }

  if (problems.length) {
    const msg = `LET OP: Mijn Lidmaatschap healthcheck gefaald!\n\n${problems.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n\nControleer de koppeling en los dit zo snel mogelijk op.`;
    await sendMail({ to: ALERT_TO, subject: '⚠️ Mijn Lidmaatschap — Healthcheck gefaald', text: msg }).catch(() => {});
    await sendTelegram(`⚠️ HEALTHCHECK GEFAALD\n${problems.join('\n')}`).catch(() => {});
    return res.status(200).json({ ok: false, problems });
  }

  const msg = `✅ Mijn Lidmaatschap healthcheck geslaagd — alles werkt.`;
  await sendTelegram(msg).catch(() => {});
  return res.status(200).json({ ok: true });
}
