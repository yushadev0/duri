// The support form's other half: takes the form, mails it through Gmail, keeps nothing.
// GMAIL_USER and GMAIL_APP_PASSWORD come from the environment (see README.md), never from the repo.
import { createServer } from "node:http";
import nodemailer from "nodemailer";

const { GMAIL_USER, GMAIL_APP_PASSWORD, MAIL_TO = GMAIL_USER, ORIGIN = "https://yusa.app", PORT = "8055", SMTP_TEST_PORT } = process.env;
if (!GMAIL_USER || !GMAIL_APP_PASSWORD) throw new Error("GMAIL_USER and GMAIL_APP_PASSWORD are needed");

const MB = 1024 * 1024;
// Gmail takes 25 MB, and attachments grow by a third on the way. Same numbers in web/src/lib/contact.ts.
const MAX_FILES = 5;
const MAX_FILE_BYTES = 15 * MB;
const MAX_BODY = MAX_FILE_BYTES + MB;
const TYPES = /\.(png|jpe?g|gif|webp|heic|heif|mp4|mov|webm|pdf|txt|log|json|zip)$/i;
const TOPICS = { problem: "Problem", question: "Question", idea: "Idea", other: "Other" };
const HOUR = 3_600_000;
const PER_PERSON = 5;
const PER_HOUR = 40;
const AT_ONCE = 4;

const mail = nodemailer.createTransport({
  // SMTP_TEST_PORT: a stand-in on this machine, for trying it without Gmail.
  ...(SMTP_TEST_PORT ? { host: "127.0.0.1", port: Number(SMTP_TEST_PORT), ignoreTLS: true } : { service: "gmail", auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD } }),
  connectionTimeout: 15_000,
  socketTimeout: 60_000,
});

class Refused extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

/** When each address wrote, in memory only. */
const sent = new Map();
function countIn(ip) {
  const since = Date.now() - HOUR;
  let all = 0;
  for (const [key, times] of sent) {
    const recent = times.filter((time) => time > since);
    if (recent.length) sent.set(key, recent);
    else sent.delete(key);
    all += recent.length;
  }
  const mine = sent.get(ip) ?? [];
  if (mine.length >= PER_PERSON || all >= PER_HOUR) throw new Refused(429, "busy");
  sent.set(ip, [...mine, Date.now()]);
}

async function readBody(req) {
  if (Number(req.headers["content-length"]) > MAX_BODY) throw new Refused(413, "size");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Refused(413, "size");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const oneLine = (text) => text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ").trim();

async function read(req) {
  const type = req.headers["content-type"] ?? "";
  if (!type.startsWith("multipart/form-data")) throw new Refused(415, "form");
  const body = await readBody(req);
  const form = await new Response(body, { headers: { "content-type": type } }).formData().catch(() => {
    throw new Refused(400, "form");
  });
  const text = (key, max) => {
    const value = form.get(key);
    return typeof value === "string" ? value.trim().slice(0, max) : "";
  };
  const email = text("email", 254);
  const message = text("message", 5000);
  if (!/^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/.test(email)) throw new Refused(400, "email");
  if (!message) throw new Refused(400, "message");
  const files = form.getAll("files").filter((file) => typeof file !== "string" && file.size > 0);
  if (files.length > MAX_FILES) throw new Refused(400, "count");
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_FILE_BYTES) throw new Refused(413, "size");
  if (files.some((file) => !TYPES.test(file.name))) throw new Refused(400, "type");
  return {
    // People don't see this field; programs that fill in every form do.
    trap: text("website", 100) !== "",
    name: oneLine(text("name", 80)),
    topic: TOPICS[text("topic", 20)] ?? TOPICS.other,
    lang: text("lang", 2) === "tr" ? "Turkish" : "English",
    email,
    message,
    attachments: await Promise.all(files.map(async (file) => ({ filename: oneLine(file.name).replace(/[\\/]/g, "_").slice(-120), content: Buffer.from(await file.arrayBuffer()) }))),
  };
}

let working = 0;
async function contact(req) {
  if (req.headers.origin !== ORIGIN) throw new Refused(403, "origin");
  if (working >= AT_ONCE) throw new Refused(503, "busy");
  working++;
  try {
    const { trap, name, topic, lang, email, message, attachments } = await read(req);
    // Said here only: a program shouldn't learn it was caught, but a person caught by mistake should be findable.
    if (trap) return console.log("dropped: the hidden field was filled in");
    // nginx sets it; what the visitor sends under this name is replaced there.
    countIn(req.headers["x-real-ip"] ?? req.socket.remoteAddress);
    const start = oneLine(message);
    const { response, accepted, rejected } = await mail.sendMail({
      from: { name: "Duri support", address: GMAIL_USER },
      to: MAIL_TO,
      replyTo: { name, address: email },
      subject: `[Duri] ${topic}: ${start.length > 60 ? `${start.slice(0, 60)}…` : start}`,
      text: `${message}\n\n--\n${name || "(no name)"} <${email}>\n${topic}, written in ${lang}. Reply to this mail to answer them.`,
      attachments,
    });
    console.log(`sent: ${accepted.length} accepted, ${rejected.length} rejected, ${attachments.length} files, ${response}`);
  } finally {
    working--;
  }
}

const server = createServer(async (req, res) => {
  const answer = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  if (req.method !== "POST" || req.url !== "/duri/api/contact") return answer(404, { error: "path" });
  try {
    await contact(req);
    answer(200, { ok: true });
  } catch (e) {
    if (!(e instanceof Refused)) console.error("not sent:", e.code ?? e.name, e.responseCode ?? "");
    // The rest of a refused upload isn't read.
    if (!req.complete) res.setHeader("connection", "close");
    answer(e instanceof Refused ? e.status : 502, { error: e instanceof Refused ? e.message : "mail" });
  }
});
server.requestTimeout = 180_000;
server.listen(Number(PORT), "127.0.0.1", () => console.log(`contact on 127.0.0.1:${PORT}`));
