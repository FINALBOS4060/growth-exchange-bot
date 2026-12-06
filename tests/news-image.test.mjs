// Yangiliklar boti: rasm generatsiyasi — SDXL (asosiy) va DeepAI (zaxira).
//
// Tekshiriladi:
//  A. Post SDXL rasm bilan chiqadi (Telegram sendPhoto, generatsiya qilingan URL).
//  B. Qoida: musbat promptda ayol/odam so'zlari YO'Q, salbiy promptda BOR.
//  C. «Sinov» (dry) rejimi rasm generatsiyasini chaqirmaydi.
//  D. Rasm o'chirilganda zaxira (odamsiz, mavzu bo'yicha) rasm ishlatiladi.
//  E. SDXL yiqilganda DeepAI zaxirasi rasm beradi (o'sha qoida bilan).
//  F. Ikkalasi ham yiqilsa post baribir ketadi va sabab panelga yoziladi.
//
// Tashqi tarmoqqa chiqmaydi: Gemini, RSS, Hugging Face va DeepAI — lokal mock.
import fs from "node:fs";
import http from "node:http";
import { spawn } from "node:child_process";

const PORT = 3993;
const UP = 3994;
const MOCK = 3998;
const BASE = `http://127.0.0.1:${PORT}`;
const DB = "data/news-img-db.json";
const STATE = "data/news-img-state.json";
const INBOX = "data/news-img-inbox.json";
const OUT = "data/news-img-out.log";
const CALLS = "data/news-img-calls.log";
const HF_LOG = "data/news-img-hf.jsonl";
const DEEPAI_LOG = "data/news-img-deepai.jsonl";
const CHANNEL = "@Dunyo_Yangiliklari_Texno";

const results = [];
function check(name, cond, extra = "") {
  results.push({ name, ok: !!cond });
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && extra ? "  — " + extra : ""}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.writeFileSync(DB, JSON.stringify({}));
fs.writeFileSync(STATE, JSON.stringify({ chats: {}, members: {} }));
fs.writeFileSync(INBOX, "[]");
fs.writeFileSync(OUT, "");
fs.writeFileSync(CALLS, "");
fs.writeFileSync(HF_LOG, "");
fs.writeFileSync(DEEPAI_LOG, "");

const ARTICLE = [
  "SARLAVHA: 🚀 Yangi AI chiplar bozorga chiqdi",
  "",
  "MATN:",
  "Katta kompaniya yangi sun'iy intellekt chipini tanishtirdi.",
  "",
  "Chip oldingi avlodga qaraganda ikki barobar tez ishlaydi.",
  "",
  "Narxi hozircha ma'lum emas.",
  "",
  "TEGLAR: #AI #Chip #Texnologiya",
  "MANBA: 1"
].join("\n");
const RSS = `<?xml version="1.0" encoding="UTF-8"?><rss><channel><item><title>New AI chip announced</title><link>https://example.com/a</link></item></channel></rss>`;
const SDXL_URL = "https://cdn.example/sdxl-news.jpg";
// DeepAI ko'pincha sxemasiz havola qaytaradi — ilova https:// qo'shishi kerak.
const DEEPAI_URL = "api.deepai.org/job-view-file/abc123/output.jpg";

let hfCalls = 0;
let deepaiCalls = 0;
let sdxlFail = false;
let deepaiFail = false;

const upstream = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.url.startsWith("/__sdxl-fail")) {
      sdxlFail = true;
      res.writeHead(200, { "content-type": "text/plain" });
      return res.end("ok");
    }
    if (req.url.startsWith("/__deepai-fail")) {
      deepaiFail = true;
      res.writeHead(200, { "content-type": "text/plain" });
      return res.end("ok");
    }
    if (req.url.startsWith("/rss/search")) {
      res.writeHead(200, { "content-type": "application/xml" });
      return res.end(RSS);
    }
    if (req.url.includes(":generateContent")) {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: ARTICLE }] } }] }));
    }
    if (req.url.startsWith("/fal-ai/fast-sdxl")) {
      hfCalls++;
      fs.appendFileSync(HF_LOG, JSON.stringify({ at: Date.now(), body: JSON.parse(body || "{}") }) + "\n");
      if (sdxlFail) {
        res.writeHead(402, { "content-type": "application/json" });
        return res.end(JSON.stringify({ error: "Purchase pre-paid credits to continue using Inference Providers." }));
      }
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ images: [{ url: SDXL_URL, width: 1024, height: 1024 }] }));
    }
    if (req.url.startsWith("/api/text2img")) {
      deepaiCalls++;
      const form = Object.fromEntries(new URLSearchParams(body));
      fs.appendFileSync(DEEPAI_LOG, JSON.stringify({
        at: Date.now(),
        key: req.headers["api-key"] || "",
        contentType: req.headers["content-type"] || "",
        form
      }) + "\n");
      if (deepaiFail) {
        res.writeHead(401, { "content-type": "application/json" });
        return res.end(JSON.stringify({ status: "Please pass a valid Api-Key in a HTTP header called \"Api-Key\"" }));
      }
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ id: "59a0e8a9-deepai", output_url: DEEPAI_URL }));
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  });
});

const mockTg = spawn("node", ["tests/support/mock-telegram.mjs"], {
  env: { ...process.env, MOCK_PORT: String(MOCK), MOCK_STATE: STATE, MOCK_INBOX: INBOX, MOCK_OUT: OUT, MOCK_CALLS: CALLS },
  stdio: "inherit"
});

let srv;
srv = spawn("node", ["server.js"], {
  env: {
    ...process.env,
    APP_ENV: "test",
    PORT: String(PORT),
    TELEGRAM_API_BASE: `http://127.0.0.1:${MOCK}`,
    TELEGRAM_BOT_TOKEN: "TESTTOKEN",
    NEWS_BOT_TOKEN: "TESTTOKEN",
    ADMIN_PASSWORD: "testpass",
    DATA_FILE: DB,
    KEEP_ALIVE: "0",
    ADMIN_LOCK_CONFIRM_SEC: "0",
    GEMINI_API_KEY: "test-gemini-key",
    GEMINI_BASE: `http://127.0.0.1:${UP}`,
    NEWS_RSS_BASE: `http://127.0.0.1:${UP}`,
    HF_API_KEY: "test-hf-key",
    HF_IMAGE_URL: `http://127.0.0.1:${UP}/fal-ai/fast-sdxl`,
    DEEPAI_API_KEY: "test-deepai-key",
    DEEPAI_IMAGE_URL: `http://127.0.0.1:${UP}/api/text2img`
  },
  stdio: [process.env.SHOW_LOGS ? "inherit" : "ignore", "pipe", "pipe"]
});
srv.stdout.on("data", (d) => process.env.SHOW_LOGS && process.stdout.write("[srv] " + d));
srv.stderr.on("data", (d) => process.env.SHOW_LOGS && process.stdout.write("[srv:err] " + d));

const outLines = () => {
  try {
    return fs.readFileSync(OUT, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};
const channelRows = (method) => outLines().filter((r) => r.chat === CHANNEL && (!method || r.method === method));
const readLog = (file) => {
  try {
    return fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};
const hfRequests = () => readLog(HF_LOG);
const deepaiRequests = () => readLog(DEEPAI_LOG);

let cookie = "";
async function api(path, opts = {}) {
  const r = await fetch(BASE + path, {
    ...opts,
    headers: { ...(opts.headers || {}), cookie, origin: BASE, "content-type": "application/json" }
  });
  const set = r.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  const text = await r.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, json, text };
}
async function waitHttp() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(BASE + "/healthz");
      if (r.ok) return true;
    } catch {}
    await sleep(200);
  }
  throw new Error("server ko'tarilmadi");
}
async function toggle(path) {
  await fetch(`http://127.0.0.1:${UP}${path}`);
}

async function main() {
  await new Promise((r) => upstream.listen(UP, "127.0.0.1", r));
  await waitHttp();
  const login = await api("/login", { method: "POST", body: JSON.stringify({ username: "admin", password: "testpass" }) });
  check("panelga kirish ishlaydi", login.status === 200 && login.json.ok === true, JSON.stringify(login.json));
  const page = await fetch(BASE + "/news", { headers: { cookie } });
  const pageHtml = await page.text();
  check("/news sahifasida SDXL sozlamasi bor",
    page.status === 200 && /imageEnabled/.test(pageHtml) && /Hugging Face kaliti/.test(pageHtml), `HTTP ${page.status}`);
  check("/news sahifasida DeepAI zaxira kaliti bor",
    page.status === 200 && /deepaiKey/.test(pageHtml) && /DeepAI kaliti/.test(pageHtml), `HTTP ${page.status}`);

  /* ---------- A + B. SDXL rasm bilan post ---------- */
  const post = await api("/api/news/post", { method: "POST" });
  check("post yuborildi", post.status === 200 && post.json.ok === true, post.text.slice(0, 300));
  const photos = channelRows("sendPhoto");
  check("kanalga sendPhoto ketdi", photos.length === 1, JSON.stringify(channelRows()));
  check("rasm — SDXL generatsiyasi (URL)", photos.length === 1 && photos[0].photo === SDXL_URL,
    photos.length ? String(photos[0].photo) : "yo'q");
  check("SDXL faqat bir marta chaqirildi", hfCalls === 1, String(hfCalls));
  check("SDXL ishlaganda DeepAI chaqirilmadi", deepaiCalls === 0, String(deepaiCalls));

  const hf = hfRequests()[0] || { body: {} };
  const prompt = String(hf.body.prompt || "");
  const negative = String(hf.body.negative_prompt || "");
  check("SDXL model manzili ishlatilgan", hfCalls === 1);
  check("qoida: musbat promptda ayol/odam so'zi yo'q",
    prompt.length > 0 && !/\b(woman|women|girl|girls|lady|female|actress|person|people|human|man|men|ayol|qiz)\b/i.test(prompt),
    prompt);
  check("qoida: salbiy promptda ayol kishi taqiqlangan",
    /\bwoman\b/i.test(negative) && /\bfemale\b/i.test(negative) && /\bportrait\b/i.test(negative), negative);
  check("qoida: prompt odamsiz sahna so'raydi", /empty scene/i.test(prompt) && /unpopulated/i.test(prompt), prompt);

  const st = await api("/api/news");
  check("panel SDXL holatini ko'rsatadi", st.json.imageModel === "stabilityai/stable-diffusion-xl-base-1.0" && st.json.lastImageStatus === "sdxl",
    JSON.stringify({ imageModel: st.json.imageModel, lastImageStatus: st.json.lastImageStatus }));
  check("panelda DeepAI zaxirasi ko'rsatilgan",
    st.json.imageFallbackProvider === "deepai/text2img" && st.json.hasDeepaiKey === true,
    JSON.stringify({ imageFallbackProvider: st.json.imageFallbackProvider, hasDeepaiKey: st.json.hasDeepaiKey }));

  /* ---------- C. Sinov rejimi rasm yaratmaydi ---------- */
  const dry = await api("/api/news/post?dry=1", { method: "POST" });
  check("sinov rejimi matn qaytardi", dry.status === 200 && dry.json.dry === true, dry.text.slice(0, 200));
  check("sinov rejimida SDXL chaqirilmadi", hfCalls === 1, String(hfCalls));
  check("sinov rejimida DeepAI chaqirilmadi", deepaiCalls === 0, String(deepaiCalls));

  /* ---------- D. Rasm o'chirilsa — zaxira rasm ---------- */
  const saved = await api("/api/news", { method: "POST", body: JSON.stringify({ imageEnabled: false }) });
  check("rasm generatsiyasi o'chirildi", saved.status === 200 && saved.json.ok === true, saved.text.slice(0, 200));
  const post2 = await api("/api/news/post", { method: "POST" });
  check("o'chirilganda ham post ketadi", post2.status === 200 && post2.json.ok === true, post2.text.slice(0, 300));
  const photos2 = channelRows("sendPhoto");
  check("zaxira rasm ishlatildi", photos2.length === 2 && /images\.unsplash\.com/.test(String(photos2[1].photo)),
    photos2.length > 1 ? String(photos2[1].photo) : "yo'q");
  check("o'chirilganda SDXL chaqirilmadi", hfCalls === 1, String(hfCalls));

  /* ---------- E. SDXL yiqildi — DeepAI zaxirasi ---------- */
  await api("/api/news", { method: "POST", body: JSON.stringify({ imageEnabled: true }) });
  await toggle("/__sdxl-fail");
  const post3 = await api("/api/news/post", { method: "POST" });
  check("SDXL yiqilganda ham post ketadi", post3.status === 200 && post3.json.ok === true, post3.text.slice(0, 300));
  const photos3 = channelRows("sendPhoto");
  check("DeepAI rasm yuborildi", photos3.length === 3 && photos3[2].photo === "https://" + DEEPAI_URL,
    photos3.length > 2 ? String(photos3[2].photo) : "yo'q");
  check("DeepAI faqat bir marta chaqirildi", deepaiCalls === 1, String(deepaiCalls));
  const st3 = await api("/api/news");
  check("panel DeepAI zaxirasini qayd etdi", st3.json.lastImageStatus === "deepai", JSON.stringify({ lastImageStatus: st3.json.lastImageStatus }));

  const dp = deepaiRequests()[0] || { form: {} };
  const dpText = String(dp.form.text || "");
  const dpNegative = String(dp.form.negative_prompt || "");
  check("DeepAI kaliti 'api-key' sarlavhasida", dp.key === "test-deepai-key", String(dp.key));
  check("DeepAI so'rovi form ko'rinishida", /application\/x-www-form-urlencoded/i.test(dp.contentType || ""), String(dp.contentType));
  check("DeepAI: bitta rasm so'ralgan (grid_size=1)", String(dp.form.grid_size) === "1", String(dp.form.grid_size));
  check("DeepAI qoida: promptda ayol/odam so'zi yo'q",
    dpText.length > 0 && !/\b(woman|women|girl|girls|lady|female|actress|person|people|human|man|men|ayol|qiz)\b/i.test(dpText),
    dpText);
  check("DeepAI qoida: salbiy prompt ayol kishini taqiqlaydi",
    /\bwoman\b/i.test(dpNegative) && /\bfemale\b/i.test(dpNegative) && /\bportrait\b/i.test(dpNegative), dpNegative);
  check("DeepAI qoida: prompt odamsiz sahna so'raydi", /empty scene/i.test(dpText) && /unpopulated/i.test(dpText), dpText);

  /* ---------- F. Ikkalasi ham yiqildi — post baribir ketadi ---------- */
  await toggle("/__deepai-fail");
  const post4 = await api("/api/news/post", { method: "POST" });
  check("ikkala provayder yiqilganda ham post ketadi", post4.status === 200 && post4.json.ok === true, post4.text.slice(0, 300));
  const photos4 = channelRows("sendPhoto");
  check("oxirgi zaxira rasm ishlatildi", photos4.length === 4 && /images\.unsplash\.com/.test(String(photos4[3].photo)),
    photos4.length > 3 ? String(photos4[3].photo) : "yo'q");
  const st4 = await api("/api/news");
  check("panel xatoni ikkala provayder bilan ko'rsatadi",
    st4.json.lastImageStatus === "xato" && /SDXL/.test(st4.json.lastImageError) && /DeepAI/.test(st4.json.lastImageError),
    JSON.stringify({ lastImageStatus: st4.json.lastImageStatus, lastImageError: st4.json.lastImageError }));

  await finish();
}

async function finish() {
  try {
    srv && srv.kill();
  } catch {}
  try {
    mockTg.kill();
  } catch {}
  try {
    upstream.close();
  } catch {}
  await sleep(400);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n=== ${results.length - failed}/${results.length} PASS ===`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error("Test halokati:", e);
  results.push({ name: "test jarayoni", ok: false });
  await finish();
});
