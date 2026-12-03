// README assets: pitch poster, hero banner, and four animated previews cut from the demo video.
// Usage: FFMPEG=<path> node tools/video/make-readme-assets.mjs   (needs docs/demo/careflow-demo.mp4 and docs/pitch/careflow-pitch.mp4)
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
const FF = process.env.FFMPEG || "ffmpeg";
const run = (args) => execFileSync(FF, ["-loglevel", "error", "-y", ...args]);
mkdirSync("docs/assets", { recursive: true });
const demo = "docs/demo/careflow-demo.mp4";

// 1. real frame of the app (discharge desk, "Ready for checkout") for the banner
run(["-ss", "163.4", "-i", demo, "-frames:v", "1", "-vf", "crop=1500:844:210:96", "docs/assets/_app-frame.png"]);
const frame = "data:image/png;base64," + readFileSync("docs/assets/_app-frame.png").toString("base64");

const base = `*{box-sizing:border-box;margin:0}body{font-family:"Segoe UI",system-ui,sans-serif;color:#17496e;position:relative;overflow:hidden;
background:radial-gradient(900px 600px at 100% 0%,#bfe0ea 0%,rgba(191,224,234,0) 60%),radial-gradient(800px 500px at 0% 100%,#cfe0ee 0%,rgba(207,224,238,0) 60%),#f4efe6}`;
const browser = await chromium.launch({ channel: "chromium" });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();

// 2. pitch poster, with a play button
await page.setContent(`<!doctype html><meta charset="utf-8"><style>${base}body{width:1280px;height:720px}
.w{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
h1{font-size:150px;font-weight:300;letter-spacing:-.035em;line-height:1}h1 b{font-weight:700}
p{font-size:34px;color:#3d6d92;margin-top:18px}small{display:block;margin-top:14px;font-size:20px;letter-spacing:.14em;text-transform:uppercase;color:#6b8ba6}
.btn{margin-top:46px;background:#17496e;color:#fff;border-radius:999px;padding:18px 46px;font-size:30px;font-weight:600;box-shadow:0 14px 34px rgba(23,73,110,.35)}
.btn i{font-style:normal;margin-right:14px}</style><div class="w"><h1>Care<b>Flow</b></h1><p>Smarter coordination. Smoother discharge.</p><small>AI-assisted hospital discharge · prototype · synthetic data</small><div class="btn"><i>▶</i>Watch the pitch · 3:23</div></div>`);
await page.screenshot({ path: "docs/pitch/pitch-poster.jpg", type: "jpeg", quality: 90 });

// 3. hero banner: the real app window on the brand background
await page.setViewportSize({ width: 1600, height: 900 });
await page.setContent(`<!doctype html><meta charset="utf-8"><style>${base}body{width:1600px;height:900px}
.bar{position:absolute;left:150px;top:70px;width:1300px;height:40px;border-radius:14px 14px 0 0;background:#e6e9ee;display:flex;align-items:center;padding:0 16px;gap:8px}
.bar i{width:12px;height:12px;border-radius:50%;background:#c4c9d2;display:block}.bar span{margin-left:14px;background:#f6f7f9;border-radius:8px;padding:5px 18px;font-size:15px;color:#5b6b7a}
img{position:absolute;left:150px;top:110px;width:1300px;border-radius:0 0 14px 14px;box-shadow:0 30px 80px rgba(23,73,110,.3),0 0 0 1px rgba(23,73,110,.14)}
.bar{box-shadow:0 0 0 1px rgba(23,73,110,.14)}</style><div class="bar"><i></i><i></i><i></i><span>CareFlow · discharge coordination · synthetic data only</span></div><img src="${frame}">`);
await page.screenshot({ path: "docs/assets/banner.png", clip: { x: 0, y: 0, width: 1600, height: 880 } });
await browser.close();

// 4. animated previews cut from the demo video: [file, start seconds, length, crop]
const win = "crop=1500:844:210:96", phone = "crop=430:780:745:130";
const gifs = [
  ["demo-ai-draft", 43.0, 8, win],
  ["demo-billing", 121.0, 8, win],
  ["demo-patient", 138.0, 8, phone],
  ["demo-checkout", 176.0, 8, win],
];
for (const [name, ss, len, crop] of gifs) {
  const w = crop === phone ? 300 : 760;
  run(["-ss", String(ss), "-t", String(len), "-i", demo, "-vf", `${crop},fps=10,scale=${w}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, `docs/assets/${name}.gif`]);
}
console.log("assets written");
