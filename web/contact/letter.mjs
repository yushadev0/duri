// How a message looks in the inbox. In Turkish: only Duri's developer reads it.
// Tables and inline styles, because Gmail drops most of the rest.

const TOPICS = {
  problem: { name: "Sorun", ink: "#9c2a1f", fill: "#fbe6e2" },
  question: { name: "Soru", ink: "#24558a", fill: "#e3eefa" },
  idea: { name: "Fikir", ink: "#46700b", fill: "#e8f2d5" },
  other: { name: "Diğer", ink: "#5d6353", fill: "#eceee6" },
};
const FONT = "font-family:'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Arial,sans-serif";

/** Everything a visitor wrote goes through here before it's in the HTML. */
const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const size = (bytes) => (bytes < 100_000 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toLocaleString("tr", { maximumFractionDigits: 1 })} MB`);

const row = (label, value) =>
  `<tr><td style="padding:9px 16px 9px 0;color:#5d6353;font-size:14px;white-space:nowrap;vertical-align:top;width:1%">${label}</td><td style="padding:9px 0;color:#171a11;font-size:15px;word-break:break-word">${value}</td></tr>`;

export function letter({ name, email, topic, lang, message, attachments }, now = new Date()) {
  const t = TOPICS[topic] ?? TOPICS.other;
  const start = message.replace(/\s+/g, " ");
  const language = lang === "tr" ? "Türkçe" : "İngilizce";
  const date = now.toLocaleString("tr", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Istanbul" });
  const files = attachments.map((file) => [file.filename, size(file.content.length)]);
  const who = name || "İsim yazmamış";

  const rows = [
    row("İsim", name ? `<strong>${escape(name)}</strong>` : `<span style="color:#5d6353">${who}</span>`),
    row("E-posta", `<a href="mailto:${escape(encodeURIComponent(email).replace("%40", "@"))}" style="color:#46700b">${escape(email)}</a>`),
    row("Konu", `<span style="display:inline-block;padding:2px 12px;border-radius:99px;background:${t.fill};color:${t.ink};font-size:14px;font-weight:600">${t.name}</span>`),
    row("Dil", language),
    row("Tarih", date),
  ];
  if (files.length) rows.push(row("Ekler", files.map(([file, bytes]) => `${escape(file)} <span style="color:#5d6353">(${bytes})</span>`).join("<br>")));

  return {
    subject: `[Duri] ${t.name}: ${start.length > 60 ? `${start.slice(0, 60)}…` : start}`,
    text: [`İsim: ${who}`, `E-posta: ${email}`, `Konu: ${t.name}`, `Dil: ${language}`, `Tarih: ${date}`, ...(files.length ? [`Ekler: ${files.map(([file, bytes]) => `${file} (${bytes})`).join(", ")}`] : []), "", message].join("\n"),
    html: `<!doctype html><html lang="tr"><body style="margin:0;padding:0;background:#f1f4ea">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f4ea;${FONT}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;text-align:left">
<tr><td style="padding:24px 28px 0;color:#46700b;font-size:18px;font-weight:700">Duri Destek</td></tr>
<tr><td style="padding:10px 28px 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.join("")}</table></td></tr>
<tr><td style="padding:0 28px"><div style="border-top:1px solid #dfe4d4;font-size:0;line-height:0">&nbsp;</div></td></tr>
<tr><td style="padding:16px 28px 28px;color:#171a11;font-size:16px;line-height:1.6;word-break:break-word">${escape(message).replace(/\r?\n/g, "<br>")}</td></tr>
</table>
<p style="margin:14px 0 0;color:#5d6353;font-size:13px">Yanıtla dersen cevabın doğrudan ${escape(name || email)} kişisine gider.</p>
</td></tr></table></body></html>`,
  };
}
