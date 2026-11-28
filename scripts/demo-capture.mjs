// Demo capture: screenshots + short videos (with a visible cursor and click highlights) of the LIVE app.
//
//   node --env-file=.env.local scripts/demo-capture.mjs shots      # every important screen, dark + a few light
//   node --env-file=.env.local scripts/demo-capture.mjs tour       # clip: a smooth tour of the signed-in app
//   node --env-file=.env.local scripts/demo-capture.mjs theme      # clip: light/dark toggle
//   node --env-file=.env.local scripts/demo-capture.mjs chain      # explorer pages of Meno's real transactions
//   node --env-file=.env.local scripts/demo-capture.mjs watch      # records Activity while the owner clicks "Check fares now"
//
// Sign-in: a short-lived session (1 hour) for the owner is written straight to the database, kept only in
// memory, never printed, and deleted when the script ends. No password is used. Output: docs/demo/ (gitignored).
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, renameSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const req = createRequire(import.meta.url);
const { chromium } = req("playwright");
const { createClient } = req("@libsql/client");

const BASE = "https://meno-sand.vercel.app";
const OUT = path.resolve("docs/demo");
const SHOTS = path.join(OUT, "screenshots");
const CLIPS = path.join(OUT, "clips");
for (const d of [SHOTS, CLIPS]) mkdirSync(d, { recursive: true });
const VIEW = { width: 1920, height: 1080 };
const TX = {
  x402First: "0xe0ba869ef59f468d15cd3f9e192899195c8cb0a9bfa23e972abf364225fa0e1c",
  x402Second: "0x351ead301fac05b5a7da74d732f1af1814005e1a38adf87216b2b3555c55b226",
  erc8004: "0xc35ddd7e07da36a768bb84f70b28bfa8f1d4dbfac9cc9f25bee5cd25ceb0ddbc",
};

/* ---------------- short-lived owner session (never printed) ---------------- */
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
let tokenHash = null;
async function openSession() {
  const owner = (await db.execute({ sql: "SELECT id FROM users WHERE email = ?", args: [String(process.env.OWNER_EMAIL ?? "").toLowerCase()] })).rows[0];
  if (!owner) throw new Error("owner account not found");
  const token = randomBytes(32).toString("base64url");
  tokenHash = createHash("sha256").update(token).digest("hex");
  const now = new Date();
  await db.execute({
    sql: "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)",
    args: [tokenHash, owner.id, now.toISOString(), new Date(now.getTime() + 3600_000).toISOString(), "meno-demo-capture (1h, deleted after)"],
  });
  return token;
}
async function closeSession() {
  if (!tokenHash) return;
  await db.execute({ sql: "DELETE FROM sessions WHERE token_hash = ?", args: [tokenHash] });
  tokenHash = null;
  console.log("capture session deleted");
}
process.on("SIGINT", () => closeSession().finally(() => process.exit(130)));

/* ---------------- cursor overlay + click highlight (for clips) ---------------- */
const CURSOR = `
(() => {
  if (window.__menoCursor) return; window.__menoCursor = true;
  const add = () => {
    const c = document.createElement('div');
    c.id = '__cursor';
    c.style.cssText = 'position:fixed;left:0;top:0;width:28px;height:28px;margin:-4px 0 0 -4px;z-index:2147483647;pointer-events:none;transition:transform .05s linear;';
    c.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M4 2l15 9-7 1.5L8.5 20z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(c);
    addEventListener('mousemove', e => { c.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; }, true);
    addEventListener('mousedown', e => {
      const r = document.createElement('div');
      r.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;left:' + (e.clientX - 22) + 'px;top:' + (e.clientY - 22) + 'px;width:44px;height:44px;border-radius:50%;border:3px solid #FCFF52;background:rgba(252,255,82,.25);transform:scale(.4);opacity:1;transition:transform .45s ease-out,opacity .6s ease-out;';
      document.documentElement.appendChild(r);
      requestAnimationFrame(() => { r.style.transform = 'scale(1.4)'; r.style.opacity = '0'; });
      setTimeout(() => r.remove(), 700);
    }, true);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', add); else add();
})();`;

let mouse = { x: 960, y: 540 };
async function glide(page, x, y, ms = 700) {
  const steps = Math.max(12, Math.round(ms / 16));
  const from = { ...mouse };
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // ease in-out
    await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
    await page.waitForTimeout(16);
  }
  mouse = { x, y };
}
async function glideTo(page, locator, ms) {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  if (!b) throw new Error("element not visible");
  await glide(page, b.x + b.width / 2, b.y + b.height / 2, ms);
}
async function clickOn(page, locator, ms = 700) {
  await glideTo(page, locator, ms);
  await page.waitForTimeout(250);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(400);
}
async function smoothScroll(page, dy, ms = 1200) {
  const steps = Math.round(ms / 16);
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps);
    await page.waitForTimeout(16);
  }
}

/* ---------------- browser contexts ---------------- */
const pageTheme = new WeakMap();
/** the app applies the ACCOUNT theme on load; for captures we show the requested theme without changing the account */
async function applyTheme(page) {
  const t = pageTheme.get(page.context());
  if (!t) return;
  await page.evaluate((th) => {
    const h = document.documentElement;
    h.classList.remove("light", "dark");
    h.classList.add(th);
    h.style.colorScheme = th;
  }, t);
  await page.waitForTimeout(150);
}
async function context(browser, { theme = "dark", token, video } = {}) {
  const ctx = await browser.newContext({
    viewport: VIEW,
    deviceScaleFactor: 1,
    colorScheme: theme,
    ...(video ? { recordVideo: { dir: CLIPS, size: VIEW } } : {}),
  });
  await ctx.addInitScript((t) => {
    try { localStorage.setItem("meno-theme", t); } catch {}
  }, theme);
  if (video) await ctx.addInitScript(CURSOR);
  pageTheme.set(ctx, theme);
  if (token) await ctx.addCookies([{ name: "meno_session", value: token, url: BASE, httpOnly: true, secure: true, sameSite: "Lax" }]);
  return ctx;
}
async function go(page, route) {
  await page.goto(BASE + route, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  if (new URL(page.url()).pathname.startsWith("/sign-in") && route !== "/sign-in") throw new Error(`not signed in at ${route}`);
  await applyTheme(page);
}
async function shot(page, name, opts = {}) {
  await page.screenshot({ path: path.join(SHOTS, name), ...opts });
  console.log("screenshot", name);
}
async function saveClip(ctx, page, name) {
  const v = page.video();
  await ctx.close();
  if (v) {
    const p = await v.path();
    renameSync(p, path.join(CLIPS, name));
    console.log("clip", name);
  }
}
/** a soft ring around one element, for screenshots that point at something */
async function ring(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  await locator.evaluate((el) => {
    el.style.outline = "3px solid #FCFF52";
    el.style.outlineOffset = "4px";
    el.style.borderRadius = "10px";
  });
  await page.waitForTimeout(200);
}

/* ---------------- jobs ---------------- */
async function shots(browser, token) {
  {
    const ctx = await context(browser, { theme: "dark" });
    const page = await ctx.newPage();
    await go(page, "/sign-in");
    await shot(page, "01-sign-in.png");
    await ctx.close();
  }
  const ctx = await context(browser, { theme: "dark", token });
  const page = await ctx.newPage();
  await go(page, "/");
  await shot(page, "02-overview.png");
  await go(page, "/get-started");
  await shot(page, "03-get-started.png");
  await go(page, "/trips");
  await shot(page, "04-trips-home-for-christmas.png");
  await go(page, "/fare-watch");
  await shot(page, "05-fare-watch.png");
  const pick = page.locator("tr", { hasText: "QR 1407" }).first();
  if (await pick.count()) {
    await ring(page, pick);
    await shot(page, "06-fare-watch-QR1407-959.png");
  }
  await go(page, "/activity");
  await shot(page, "07-activity.png");
  const pay = page.getByText("first real x402 payment").first();
  if (await pay.count()) {
    await ring(page, pay.locator("xpath=ancestor::li[1]"));
    await shot(page, "08-activity-x402-payments.png");
  }
  await go(page, "/wallet");
  await shot(page, "09-wallet.png");
  await go(page, "/spending-rules");
  await shot(page, "10-spending-rules.png");
  await go(page, "/approvals");
  await shot(page, "11-approvals.png");
  await go(page, "/my-id");
  await shot(page, "12-my-id-self.png");
  await go(page, "/settings");
  await shot(page, "13-settings.png");
  const erc = page.getByText("ERC-8004 identity (Celo)").first();
  if (await erc.count()) {
    await ring(page, erc.locator("xpath=ancestor::dl[1]"));
    await shot(page, "14-settings-erc8004-10176.png");
  }
  await ctx.close();

  const light = await context(browser, { theme: "light", token });
  const lp = await light.newPage();
  await go(lp, "/");
  await shot(lp, "15-overview-light.png");
  await go(lp, "/fare-watch");
  await shot(lp, "16-fare-watch-light.png");
  await light.close();
}

async function tour(browser, token) {
  const ctx = await context(browser, { theme: "dark", token, video: true });
  const page = await ctx.newPage();
  await go(page, "/");
  await glide(page, 960, 400, 600);
  await page.waitForTimeout(1500);
  for (const [label, route] of [["Trips", "/trips"], ["Fare watch", "/fare-watch"], ["Activity", "/activity"], ["Wallet", "/wallet"], ["Spending rules", "/spending-rules"], ["My ID", "/my-id"], ["Settings", "/settings"]]) {
    const link = page.locator(`nav a[href="${route}"]`).first();
    if (await link.count()) await clickOn(page, link, 800);
    else await go(page, route);
    await page.waitForLoadState("networkidle");
    await applyTheme(page);
    await page.waitForTimeout(1600);
    if (route === "/fare-watch") {
      const pick = page.locator("tr", { hasText: "QR 1407" }).first();
      if (await pick.count()) { await glideTo(page, pick, 900); await page.waitForTimeout(1800); }
    }
    if (route === "/activity" || route === "/settings") { await smoothScroll(page, 500); await page.waitForTimeout(1200); }
  }
  await saveClip(ctx, page, "01-tour.webm");
}

async function theme(browser, token) {
  const ctx = await context(browser, { theme: "dark", token, video: true });
  const page = await ctx.newPage();
  await go(page, "/");
  await page.waitForTimeout(1200);
  const toggle = page.locator('[aria-label="Switch to light theme"], [aria-label="Switch to dark theme"]').first();
  await clickOn(page, toggle, 900);
  await page.waitForTimeout(1800);
  await shot(page, "17-theme-toggled-light.png");
  await clickOn(page, page.locator('[aria-label="Switch to light theme"], [aria-label="Switch to dark theme"]').first(), 500);
  await page.waitForTimeout(1500);
  await saveClip(ctx, page, "02-theme-toggle.webm");
}

async function chain(browser) {
  const ctx = await context(browser, { theme: "dark" });
  const page = await ctx.newPage();
  const pages = [
    ["20-x402-first-payment", TX.x402First],
    ["21-x402-second-payment", TX.x402Second],
    ["22-erc8004-register", TX.erc8004],
  ];
  for (const [name, tx] of pages) {
    // Celoscan first; if it shows a bot check, use Celo's Blockscout explorer (never try to get past a check)
    await page.goto(`https://celoscan.io/tx/${tx}`, { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForTimeout(4000);
    const text = (await page.textContent("body").catch(() => "")) ?? "";
    if (/Transaction Hash/i.test(text) && !/verify you are human|Just a moment|captcha/i.test(text)) await shot(page, `${name}-celoscan.png`);
    else {
      console.log(`celoscan showed a check for ${name}; using Blockscout`);
      await page.goto(`https://celo.blockscout.com/tx/${tx}`, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(3500);
      await shot(page, `${name}-blockscout.png`);
    }
  }
  await ctx.close();
}

async function watch(browser, token) {
  // records Activity (it refreshes itself) until a new real x402 payment shows up, or 15 minutes
  const since = new Date().toISOString();
  const ctx = await context(browser, { theme: "dark", token, video: true });
  const page = await ctx.newPage();
  await go(page, "/activity");
  console.log("watching Activity (recording)…");
  const until = Date.now() + 15 * 60_000;
  let seen = false;
  while (Date.now() < until) {
    const r = await db.execute({ sql: "SELECT id FROM activity WHERE kind = 'cheapest_found' AND at > ? LIMIT 1", args: [since] });
    const f = await db.execute({ sql: "SELECT id FROM activity WHERE title LIKE 'Fare check%' AND at > ? LIMIT 1", args: [since] });
    if (r.rows.length || f.rows.length) { seen = true; break; }
    await page.waitForTimeout(3000);
  }
  await page.waitForTimeout(6000); // let the page refresh and settle
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  await applyTheme(page);
  await page.waitForTimeout(1300);
  await shot(page, "30-live-check-activity.png");
  await saveClip(ctx, page, "03-live-check-activity.webm");
  if (seen) {
    const c2 = await context(browser, { theme: "dark", token });
    const p2 = await c2.newPage();
    await go(p2, "/fare-watch");
    await shot(p2, "31-live-check-fare-watch.png");
    const pick = p2.locator("tr", { hasText: "QR 1407" }).first();
    if (await pick.count()) { await ring(p2, pick); await shot(p2, "32-live-check-cheapest.png"); }
    await go(p2, "/wallet");
    await shot(p2, "33-live-check-wallet.png");
    await c2.close();
  } else console.log("no new fare check within 15 minutes");
}

const jobs = { shots, tour, theme, chain, watch };
const which = process.argv.slice(2);
if (!which.length || which.some((j) => !jobs[j])) {
  console.log("usage: demo-capture.mjs <" + Object.keys(jobs).join("|") + ">…");
  process.exit(1);
}
const browser = await chromium.launch();
try {
  const token = which.some((j) => j !== "chain") ? await openSession() : null;
  for (const j of which) await jobs[j](browser, token);
} finally {
  await browser.close().catch(() => {});
  await closeSession();
  // leftover unnamed videos from a failed run
  for (const f of readdirSync(CLIPS)) if (/^[0-9a-f]{32}\.webm$/.test(f)) rmSync(path.join(CLIPS, f));
}
