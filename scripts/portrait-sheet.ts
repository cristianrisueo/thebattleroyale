// Art-direction contact sheet: renders portraits large and at every in-game
// size, then screenshots the sheet. Usage: npx tsx scripts/portrait-sheet.ts [ids…]
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { PORTRAITS, ROSTER_BY_ID } from "../src/config/roster";
import { INSTRUCTOR_PORTRAIT } from "../src/config/portrait";
import { renderPortrait } from "../src/portrait/render";

const args = process.argv.slice(2);
const ids = args.length ? args : Object.keys(PORTRAITS);
const out = resolve("shots/portraits");
mkdirSync(out, { recursive: true });
const items = ids.map((id) => {
  const spec = id === "SAKAMOCHI" ? INSTRUCTOR_PORTRAIT : PORTRAITS[id]!;
  const girl = id.startsWith("G");
  const svg = renderPortrait(spec, { girl, seed: id });
  writeFileSync(`${out}/${id}.svg`, svg);
  return { id, name: ROSTER_BY_ID[id]?.name ?? "Instructor", uri: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` };
});
const big = ids.length <= 8;
const html = `<!doctype html><html><body style="margin:0;background:#101314;color:#ccc;font:11px monospace;padding:16px">
<div style="display:flex;flex-wrap:wrap;gap:14px">${items
  .map(
    (i) => `<div><img src="${i.uri}" style="width:${big ? 300 : 140}px;display:block"><div>${i.id} ${i.name}</div>${
      big ? `<div style="display:flex;gap:8px;align-items:end;margin-top:6px"><img src="${i.uri}" style="width:112px"><img src="${i.uri}" style="width:64px"><img src="${i.uri}" style="width:34px"><img src="${i.uri}" style="width:30px"></div>` : ""
    }</div>`,
  )
  .join("")}</div></body></html>`;
writeFileSync(`${out}/sheet.html`, html);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: big ? 1960 : 1340, height: 900 }, deviceScaleFactor: 1 });
  await p.goto(`file://${out}/sheet.html`);
  await p.screenshot({ path: `${out}/sheet.png`, fullPage: true });
  await b.close();
  console.log(`${out}/sheet.png`);
})();
