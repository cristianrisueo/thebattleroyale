// UI gates for changed files under src/ui/** and src/app/**:
//  1. No arrows (→ ← &rarr; &larr;) in the text of buttons or links in changed .tsx files.
//  2. EN and ES translation files under src/i18n have the same keys (skipped until src/i18n exists).
//
// Usage: npx tsx scripts/harness/checks/ui.ts <root> [changed files…]

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [rootArg, ...files] = process.argv.slice(2);
const root = resolve(rootArg ?? process.cwd());
const problems: string[] = [];

// 1. Arrows in button or link text.
const ARROW = /→|←|&rarr;|&larr;|\\u2192|\\u2190/;
const TAG = /<(a|button|[A-Za-z][\w.]*(?:Button|Link))\b([^>]*?)(?<!\/)>([\s\S]*?)<\/\1\s*>/g;
for (const f of files.filter((f) => f.endsWith(".tsx"))) {
  const full = join(root, f);
  if (!existsSync(full)) continue;
  const src = readFileSync(full, "utf8");
  for (const m of src.matchAll(TAG)) {
    const [, tag, attrs, inner] = m;
    const label = /\b(?:aria-label|title)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\})/.exec(attrs);
    if (ARROW.test(inner) || (label && ARROW.test(label.slice(1).join("")))) {
      const line = src.slice(0, m.index).split("\n").length;
      problems.push(`${f}:${line}: arrow inside <${tag}> (no → or ← in any button or link)`);
    }
  }
}

// 2. EN/ES key parity.
function walk(d: string): string[] {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
function flatten(v: unknown, prefix = "", out = new Set<string>()): Set<string> {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const [k, x] of Object.entries(v)) flatten(x, prefix ? `${prefix}.${k}` : k, out);
  } else if (prefix) out.add(prefix);
  return out;
}
async function load(p: string): Promise<unknown> {
  if (p.endsWith(".json")) return JSON.parse(readFileSync(p, "utf8"));
  const mod = await import(pathToFileURL(p).href);
  const keys = Object.keys(mod).filter((k) => k !== "__esModule");
  if (mod.default && typeof mod.default === "object") return mod.default;
  if (keys.length === 1) return mod[keys[0]];
  return Object.fromEntries(keys.map((k) => [k, mod[k]]));
}

(async () => {
  const i18n = join(root, "src/i18n");
  if (existsSync(i18n)) {
    const all = walk(i18n).filter((p) => /\.(json|ts)$/.test(p) && !p.endsWith(".d.ts"));
    // Pairs: …/en.ts ↔ …/es.ts, …/en.json ↔ …/es.json, …/en/x.json ↔ …/es/x.json
    const locale = (p: string): { lang: string; key: string } | null => {
      const rel = relative(i18n, p);
      const b = basename(rel).replace(/\.(json|ts)$/, "");
      if (b === "en" || b === "es") return { lang: b, key: join(dirname(rel), "<lang>") };
      const parts = rel.split("/");
      const i = parts.findIndex((x) => x === "en" || x === "es");
      if (i >= 0) return { lang: parts[i], key: [...parts.slice(0, i), "<lang>", ...parts.slice(i + 1)].join("/").replace(/\.(json|ts)$/, "") };
      return null;
    };
    const groups = new Map<string, Record<string, string>>();
    for (const p of all) {
      const l = locale(p);
      if (!l) continue;
      groups.set(l.key, { ...(groups.get(l.key) ?? {}), [l.lang]: p });
    }
    for (const [key, g] of groups) {
      if (!g.en || !g.es) {
        problems.push(`src/i18n/${key}: ${g.en ? "es" : "en"} file missing`);
        continue;
      }
      const [en, es] = [flatten(await load(g.en)), flatten(await load(g.es))];
      const onlyEn = [...en].filter((k) => !es.has(k));
      const onlyEs = [...es].filter((k) => !en.has(k));
      const show = (a: string[]) => a.slice(0, 15).join(", ") + (a.length > 15 ? ` … (+${a.length - 15})` : "");
      if (onlyEn.length) problems.push(`${relative(root, g.es)}: missing ${onlyEn.length} key(s) present in EN: ${show(onlyEn)}`);
      if (onlyEs.length) problems.push(`${relative(root, g.en)}: missing ${onlyEs.length} key(s) present in ES: ${show(onlyEs)}`);
    }
  }
  if (problems.length) {
    console.log(`UI checks failed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    process.exit(1);
  }
})().catch((e) => {
  console.log(`UI check crashed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
