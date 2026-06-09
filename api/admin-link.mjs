import { verifyActionToken, handleApproval } from './_lib.mjs';

const page = (icon, title, msg, color) => `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
   <body style="font-family:'Montserrat',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#0a0a0a;margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh">
   <div style="background:#111;border:1px solid #222;border-radius:16px;padding:34px 28px;max-width:380px;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.3)">
     <div style="font-size:46px;line-height:1;color:${color}">${icon}</div>
     <h2 style="margin:14px 0 6px;font-size:20px;color:#fafafa">${title}</h2>
     <p style="color:#999;font-size:14px;line-height:1.5;margin:0">${msg}</p>
   </div></body></html>`;

export default async function handler(req, res) {
  const { id, act, t: tok } = req.query;
  const p = verifyActionToken(tok);
  if (!p || p.rid !== id || p.act !== act || !['approve', 'reject'].includes(act)) {
    return res.setHeader('Content-Type', 'text/html; charset=utf-8').status(200).send(
      page('✕', 'Ongeldige link', 'Deze link is niet geldig of verlopen. Open de admin-pagina om de aanvraag te behandelen.', '#EB2332'));
  }
  const result = await handleApproval(id, act, '');
  if (result.error) return res.setHeader('Content-Type', 'text/html; charset=utf-8').status(200).send(
    page('✕', 'Niet gevonden', 'Deze aanvraag bestaat niet meer.', '#EB2332'));
  if (result.already) return res.setHeader('Content-Type', 'text/html; charset=utf-8').status(200).send(
    page('•', 'Al behandeld', 'Deze aanvraag was al verwerkt.', '#f59e0b'));
  if (act === 'approve') {
    const gg = result.rec?.gotgrib;
    const extra = gg ? (gg.ok ? ' Verwerkt in GotGrib.' : ' Let op: dit nog handmatig in GotGrib zetten.') : '';
    return res.setHeader('Content-Type', 'text/html; charset=utf-8').status(200).send(
      page('✓', 'Goedgekeurd', 'Het lid krijgt automatisch een bevestiging per e-mail.' + extra, '#22c55e'));
  }
  return res.setHeader('Content-Type', 'text/html; charset=utf-8').status(200).send(
    page('✕', 'Afgekeurd', 'Het lid is geïnformeerd.', '#EB2332'));
}
