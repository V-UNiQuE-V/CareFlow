/**
 * Video engine for the CareFlow pitch and demo videos.
 *
 * A storyboard is a list of segments. Each segment has narration (spoken with the Windows voice and shown as a caption) and one visual:
 *   { type: "card", html }                      a designed scene
 *   { type: "slide", page }                     a page of docs/AVISHKAR.pdf (rendered by render-deck.py)
 *   { type: "app", role, start, steps, phone }  a real, recorded run of the app (Playwright) with a visible cursor
 * Needs: FFMPEG (path to ffmpeg, default "ffmpeg"), a running production server (BASE), synthetic data only.
 */
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";

export const FFMPEG = process.env.FFMPEG || "ffmpeg";
export const W = 1920, H = 1080;
export const WIN = { x: 210, y: 96, w: 1500, h: 844 }; // content window inside the 1920x1080 frame
const VOICE = process.env.VOICE || "Microsoft Zira Desktop";
const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 });

// ───────────────────────── frames (HTML → PNG) ─────────────────────────
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const CSS = `
*{box-sizing:border-box;margin:0}
body{width:${W}px;height:${H}px;font-family:"Segoe UI",system-ui,sans-serif;color:#17496e;position:relative;overflow:hidden;
 background:radial-gradient(1200px 700px at 100% 0%,#bfe0ea 0%,rgba(191,224,234,0) 60%),radial-gradient(900px 600px at 0% 100%,#cfe0ee 0%,rgba(207,224,238,0) 60%),#f4efe6}
.chap{position:absolute;left:80px;top:34px;font-size:17px;letter-spacing:.16em;text-transform:uppercase;color:#4d7ea3;font-weight:600}
.chap b{display:inline-block;width:10px;height:10px;border-radius:50%;background:#3a8fb7;margin-right:12px}
.brand{position:absolute;right:80px;top:34px;font-size:17px;letter-spacing:.08em;color:#4d7ea3}
.cap{position:absolute;left:160px;right:160px;bottom:34px;height:84px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:31px;line-height:1.25;color:#17496e;font-weight:500}
.win{position:absolute;left:${WIN.x}px;top:${WIN.y}px;width:${WIN.w}px;height:${WIN.h}px;border-radius:14px;overflow:hidden;background:#fff;box-shadow:0 24px 70px rgba(23,73,110,.28),0 0 0 1px rgba(23,73,110,.14)}
.bar{position:absolute;left:${WIN.x}px;top:${WIN.y - 38}px;width:${WIN.w}px;height:38px;border-radius:14px 14px 0 0;background:#e6e9ee;display:flex;align-items:center;padding:0 16px;gap:8px;box-shadow:0 0 0 1px rgba(23,73,110,.14)}
.bar i{width:12px;height:12px;border-radius:50%;background:#c4c9d2;display:block}
.bar span{margin-left:14px;background:#f6f7f9;border-radius:8px;padding:5px 16px;font-size:14px;color:#5b6b7a}
.card{position:absolute;inset:0;padding:60px 80px;display:flex;flex-direction:column;justify-content:center;zoom:1.22}
.win.card-win{background:rgba(255,255,255,.55);backdrop-filter:blur(2px)}
h1{font-size:112px;line-height:1;font-weight:300;letter-spacing:-.03em}
h1 b{font-weight:700}
h2{font-size:64px;line-height:1.08;font-weight:600;letter-spacing:-.02em;margin-bottom:26px}
p.sub{font-size:34px;line-height:1.3;color:#3d6d92;font-weight:400}
.grid{display:grid;gap:22px}
.tile{background:#5a86a8;color:#fff;border-radius:14px;padding:22px 26px}
.tile.l{background:#bcd4e6;color:#17496e}
.tile h3{font-size:27px;font-weight:600;margin-bottom:6px}
.tile p{font-size:21px;line-height:1.3;opacity:.95}
.pill{display:inline-block;background:#17496e;color:#fff;border-radius:999px;padding:8px 22px;font-size:22px;margin:4px 6px 4px 0}
.pill.o{background:transparent;color:#17496e;box-shadow:inset 0 0 0 2px #17496e}
.warn{border-left:6px solid #b45309;background:rgba(255,255,255,.7);padding:18px 26px;font-size:28px;line-height:1.35;color:#5a3a12}
table{border-collapse:collapse;font-size:25px;width:100%}
td{padding:11px 16px;border-bottom:1px solid rgba(23,73,110,.18)}
td:first-child{font-weight:600;width:300px;color:#2d6791}
.arrow{font-size:34px;color:#3a8fb7;align-self:center}
.flow{display:flex;gap:14px;align-items:stretch}
.flow .tile{flex:1}
.phone{position:absolute;border-radius:36px;overflow:hidden;background:#fff;box-shadow:0 24px 70px rgba(23,73,110,.35),0 0 0 10px #17496e}
`;

/** kind: "browser" (app clip goes in the window) | "slide" (image) | "card" (designed panel) | "full" (no window) | "phone" */
export function frameHtml({ chapter, caption, kind, body = "", img = "", phone }) {
  const chap = `<div class="chap"><b></b>${esc(chapter)}</div><div class="brand">CareFlow · discharge coordination</div>`;
  const cap = caption ? `<div class="cap">${esc(caption)}</div>` : "";
  let mid = "";
  if (kind === "browser") mid = `<div class="bar"><i></i><i></i><i></i><span>CareFlow demo · synthetic data only</span></div><div class="win"></div>`;
  else if (kind === "slide") mid = `<div class="win"><img src="${img}" style="width:100%;height:100%;object-fit:contain;background:#fff"></div>`;
  else if (kind === "card") mid = `<div class="win card-win"><div class="card">${body}</div></div>`;
  else if (kind === "full") mid = `<div style="position:absolute;inset:0;padding:120px 150px 130px;display:flex;flex-direction:column;justify-content:center">${body}</div>`;
  else if (kind === "phone") mid = `<div class="phone" style="left:${(W - phone.w) / 2}px;top:${(H - phone.h) / 2 - 20}px;width:${phone.w}px;height:${phone.h}px"></div>`;
  return `<!doctype html><meta charset="utf-8"><style>${CSS}</style><body>${chap}${mid}${cap}</body>`;
}

// ───────────────────────── narration (Windows speech) ─────────────────────────
const wavSeconds = (file) => {
  const b = readFileSync(file);
  const byteRate = b.readUInt32LE(28);
  let i = 12;
  while (i < b.length - 8) {
    const id = b.toString("ascii", i, i + 4), size = b.readUInt32LE(i + 4);
    if (id === "data") return size / byteRate;
    i += 8 + size;
  }
  throw new Error("no data chunk in " + file);
};

/**
 * VOICE_ENGINE=edge: natural Indian-English voice through the `edge-tts` Python package (pip install --user edge-tts).
 * NOTE: this sends the narration TEXT (the public storyboard script) to Microsoft's online speech service. No audio or app data leaves.
 * EDGE_VOICE defaults to en-IN-NeerjaNeural (female). Needs internet. Default engine stays the offline Windows voice.
 */
function speakEdge(items, work) {
  const voice = process.env.EDGE_VOICE || "en-IN-NeerjaNeural";
  items.forEach((it, i) => {
    const txt = path.join(work, `edge-${i}.txt`);
    const mp3 = path.join(work, `edge-${i}.mp3`);
    writeFileSync(txt, it.text, "utf8");
    sh("python", ["-m", "edge_tts", "--voice", voice, `--rate=${process.env.EDGE_RATE ?? "-4%"}`, "--file", txt, "--write-media", mp3]);
    sh(FFMPEG, ["-loglevel", "error", "-y", "-i", mp3, "-ar", "48000", "-ac", "1", it.out]);
  });
}

function speakAll(items, work) {
  if (process.env.VOICE_ENGINE === "edge") return speakEdge(items, work);
  // items: [{ out, text }]; one PowerShell run for all of them
  const manifest = path.join(work, "tts.json");
  writeFileSync(manifest, JSON.stringify(items));
  const ps = path.join(work, "tts.ps1");
  writeFileSync(
    ps,
    `Add-Type -AssemblyName System.Speech
$items = Get-Content -Raw -Encoding UTF8 '${manifest}' | ConvertFrom-Json
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('${VOICE}')
$s.Rate = ${process.env.RATE ?? 0}
foreach ($it in $items) { $s.SetOutputToWaveFile($it.out); $s.Speak($it.text) }
$s.Dispose()
`,
  );
  sh("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps]);
}

// ───────────────────────── in-page helpers (cursor, typing) ─────────────────────────
const CURSOR_JS = `
(() => {
  const mk = () => {
    if (document.getElementById("cf-cursor")) return;
    const c = document.createElement("div"); c.id = "cf-cursor";
    c.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;width:26px;height:26px;left:-50px;top:-50px;transition:transform .08s";
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M3 2l7 18 2.6-7.4L20 10z" fill="#17496e" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(c);
    const r = document.createElement("div"); r.id = "cf-ripple";
    r.style.cssText = "position:fixed;z-index:2147483646;pointer-events:none;width:44px;height:44px;border-radius:50%;border:3px solid #3a8fb7;opacity:0;left:-50px;top:-50px;transform:translate(-50%,-50%) scale(.4)";
    document.documentElement.appendChild(r);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX - 3 + "px"; c.style.top = e.clientY - 2 + "px"; }, true);
    addEventListener("mousedown", (e) => { r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px"; r.animate([{opacity:.9,transform:"translate(-50%,-50%) scale(.4)"},{opacity:0,transform:"translate(-50%,-50%) scale(1.5)"}],{duration:520}); }, true);
  };
  mk(); document.addEventListener("DOMContentLoaded", mk);
})();`;

function helpers(page) {
  const sleep = (ms) => page.waitForTimeout(ms);
  let last = { x: 760, y: 420 };
  const moveTo = async (loc) => {
    await loc.first().scrollIntoViewIfNeeded();
    const b = await loc.first().boundingBox();
    if (!b) return;
    const x = b.x + Math.min(b.width / 2, 120), y = b.y + b.height / 2;
    await page.mouse.move(x, y, { steps: 28 });
    last = { x, y };
  };
  return {
    page,
    sleep,
    pause: sleep,
    async go(url) { await page.goto(url, { waitUntil: "domcontentloaded" }); await page.getByRole("heading").first().waitFor(); await sleep(350); },
    async hover(loc) { await moveTo(loc); await sleep(250); },
    async click(loc, after = 700) { await moveTo(loc); await sleep(220); await loc.first().click(); await sleep(after); },
    async type(loc, text, delay = 28) { await moveTo(loc); await loc.first().click(); await loc.first().fill(""); await loc.first().pressSequentially(text, { delay }); await sleep(400); },
    async scroll(px, ms = 900) { await page.mouse.wheel(0, px); await sleep(ms); },
    async expectText(t, timeout = 15000) { await page.getByText(t).first().waitFor({ timeout }); },
  };
}

// ───────────────────────── build ─────────────────────────
export async function build({ name, segments, base, out, work }) {
  mkdirSync(work, { recursive: true });
  const segDir = path.join(work, "seg");
  if (!process.env.REUSE) rmSync(segDir, { recursive: true, force: true }); // REUSE=1 keeps recorded app clips and only re-renders frames, audio and the join
  mkdirSync(segDir, { recursive: true });

  // 1. narration
  const say = (s) => (s.say ?? s.text).replace(/CareFlow/g, "Care Flow").replace(/\bAI\b/g, "A I");
  const items = segments.map((s, i) => ({ out: path.join(segDir, `s${String(i).padStart(2, "0")}.wav`), text: say(s) }));
  console.log(`narration for ${segments.length} segments…`);
  speakAll(items, work);
  const narr = items.map((it) => wavSeconds(it.out));
  console.log("narration total", narr.reduce((a, b) => a + b, 0).toFixed(1), "s");

  const browser = await chromium.launch({ channel: "chromium" });
  const shotPage = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
  const pieces = [];

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i], id = String(i).padStart(2, "0");
    const v = s.visual;
    const bgPng = path.join(segDir, `bg${id}.png`);
    const kind = v.type === "app" ? (v.phone ? "phone" : "browser") : v.type === "slide" ? "slide" : v.full ? "full" : "card";
    const phone = v.phone ? { w: v.phone.w, h: v.phone.h } : undefined;
    const img = v.type === "slide" ? "data:image/png;base64," + readFileSync(path.resolve(v.img)).toString("base64") : "";
    await shotPage.setContent(frameHtml({ chapter: s.chapter, caption: s.caption ?? s.text, kind, body: v.html ?? "", img, phone }));
    await shotPage.waitForTimeout(150);
    await shotPage.screenshot({ path: bgPng });

    let D = narr[i] + 1.0; // 0.4s lead-in + narration + 0.6s tail
    let clip = null, clipStart = 0;
    const meta = path.join(segDir, `clip${id}.json`);
    if (v.type === "app" && process.env.REUSE && existsSync(meta)) {
      ({ clip, clipStart, D } = JSON.parse(readFileSync(meta, "utf8")));
    } else if (v.type === "app") {
      const vp = v.phone ? { width: v.phone.w, height: v.phone.h } : { width: WIN.w, height: WIN.h };
      const ctx = await browser.newContext({ viewport: vp, recordVideo: { dir: path.join(segDir, `vid${id}`), size: vp }, colorScheme: "light", deviceScaleFactor: 1 });
      if (v.role) await ctx.addCookies([{ name: "cf_uid", value: v.role, url: base }]);
      await ctx.addInitScript(CURSOR_JS);
      const page = await ctx.newPage();
      const tCreate = Date.now();
      const h = helpers(page);
      await h.go(base + v.start);
      const tReady = Date.now();
      await h.sleep(300);
      if (v.steps) {
        try {
          await v.steps(h);
        } catch (e) {
          console.warn(`  !! segment ${id} step failed: ${String(e.message).split("\n")[0]}`);
        }
      }
      const elapsed = (Date.now() - tReady) / 1000;
      if (elapsed < D - 0.2) await h.sleep((D - 0.2 - elapsed) * 1000);
      const clipLen = (Date.now() - tReady) / 1000;
      await ctx.close();
      clip = await page.video().path();
      clipStart = (tReady - tCreate) / 1000 + 0.1;
      D = Math.max(D, clipLen + 0.1);
      writeFileSync(meta, JSON.stringify({ clip, clipStart, D }));
    }

    const piece = path.join(segDir, `p${id}.mp4`);
    const wav = items[i].out;
    const enc = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-crf", "20", "-r", "30", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "160k"];
    const fade = `fade=t=in:st=0:d=0.3,fade=t=out:st=${(D - 0.3).toFixed(2)}:d=0.3`;
    const aud = `[AUD]adelay=400|400,apad=whole_dur=${D.toFixed(2)},atrim=0:${D.toFixed(2)},aformat=sample_rates=48000:channel_layouts=stereo[a]`;
    const args = ["-y", "-loop", "1", "-framerate", "30", "-t", D.toFixed(2), "-i", bgPng];
    let filter;
    if (clip) {
      args.push("-ss", clipStart.toFixed(2), "-i", clip, "-i", wav);
      const pos = v.phone ? `(W-w)/2:(H-h)/2-20` : `${WIN.x}:${WIN.y}`;
      filter = `[1:v]fps=30,setpts=PTS-STARTPTS[c];[0:v][c]overlay=${pos}:eof_action=repeat,${fade}[v];${aud.replace("AUD", "2:a")}`;
    } else {
      args.push("-i", wav);
      filter = `[0:v]${fade}[v];${aud.replace("AUD", "1:a")}`;
    }
    args.push("-filter_complex", filter, "-map", "[v]", "-map", "[a]", "-t", D.toFixed(2), ...enc, piece);
    sh(FFMPEG, args);
    pieces.push(piece);
    console.log(`  ${id} ${s.chapter} · ${D.toFixed(1)}s`);
  }
  await browser.close();

  const list = path.join(work, `${name}-list.txt`);
  writeFileSync(list, pieces.map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n"));
  mkdirSync(path.dirname(out), { recursive: true });
  sh(FFMPEG, ["-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", out]);
  console.log("wrote", out);
}

export const exists = existsSync;
