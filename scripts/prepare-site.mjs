import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, "dist");
const catalog = JSON.parse(await readFile(join(root, "catalog.json"), "utf8"));
if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.games)) throw new Error("Invalid catalog schema");
const latest = new Map();
const gamePath = /^(?:(?:games|p)\/[a-z0-9-]+\/v[1-9][0-9]*\/(?:index\.html)?|game-[a-z0-9-]+\.html)$/;
for (const game of catalog.games) {
  if (typeof game.id !== "string" || !game.id.trim()) throw new Error("Every game needs a stable id");
  if (typeof game.title !== "string" || !game.title.trim() ||
      typeof game.description !== "string" || !Array.isArray(game.tags) ||
      !game.tags.every(tag => typeof tag === "string")) throw new Error(`Invalid display fields: ${game.id}`);
  if (!Number.isSafeInteger(game.week) || game.week < 0) throw new Error(`Assign a nonnegative integer week to ${game.id}`);
  if (!Number.isSafeInteger(game.version) || game.version < 1) throw new Error(`Assign a positive integer version to ${game.id}`);
  if (typeof game.path !== "string" || !gamePath.test(game.path)) throw new Error(`Invalid local game path: ${game.id}`);
  const previous = latest.get(game.id);
  if (!previous || game.version >= previous.version) latest.set(game.id, { ...game });
}
for (const game of latest.values()) {
  const file = game.path.endsWith("/") ? game.path + "index.html" : game.path;
  const contents = await readFile(join(root, file));
  game.sha256 = createHash("sha256").update(contents).digest("hex");
}

// Publish a complete snapshot so changed files replace their previous deployment.
// Never include repository metadata, automation, or local build output in the site.
if (dirname(output) !== root) throw new Error("Unexpected build output directory");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const excluded = new Set(["dist", "scripts", "tests", "node_modules", "package.json", "package-lock.json"]);
for (const entry of await readdir(root, { withFileTypes: true })) {
  if (entry.name.startsWith(".") || entry.name.endsWith(".md") || excluded.has(entry.name)) continue;
  await cp(join(root, entry.name), join(output, entry.name), { recursive: true });
}
await writeFile(join(output, "catalog.json"), JSON.stringify({ ...catalog, games: [...latest.values()] }, null, 2) + "\n");
console.log(`Prepared ${latest.size} games across ${new Set([...latest.values()].filter(g => g.week > 0).map(g => g.week)).size} published weeks.`);

// Week 4's approved game releases are all standalone HTML. Walk first-parent
// production history, using the version declared in the catalog at each commit.
// Keep every distinct build addressable; show the latest patch of each version.
const baseline = "560f55e7dc884c910e367419f4662617330ed050";
const git = (...args) => execFileSync("git", args, { cwd: root, maxBuffer: 32 * 1024 * 1024 });
if (git("rev-parse", "--is-shallow-repository").toString().trim() === "true") {
  git("fetch", "--unshallow", "origin");
}
const ancestry = git("rev-list", "--first-parent", "HEAD").toString().trim().split("\n");
if (!ancestry.includes(baseline)) throw new Error("Week 4 archive requires the full production history");
const revisions = git("log", "--first-parent", "--reverse", "--format=%H", baseline + "^..HEAD", "--",
  "catalog.json", "game-final-*.html").toString().trim().split("\n");
const archive = new Map();
function versionRows(games) {
  const rows = new Map();
  for (const game of games.filter(g => g.week === 4)) {
    const prev = rows.get(game.id);
    if (!prev || game.version >= prev.version) rows.set(game.id, game);
  }
  return rows.values();
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
async function archiveRound(games, read) {
  for (const game of versionRows(games)) {
    if (!/^week4-[a-z0-9-]+$/.test(game.id) || !/^game-final-[a-z0-9-]+\.html$/.test(game.path) ||
        !Number.isSafeInteger(game.version) || game.version < 1) {
      throw new Error("Week 4 archive requires a stable ID and a standalone game file: " + game.id);
    }
    const source = (await read(game.path)).toString("utf8");
    const hash = createHash("sha256").update(source).digest("hex").slice(0, 12);
    const path = `history-${game.id}-v${game.version}-${hash}.html`;
    let versions = archive.get(game.id);
    if (!versions) archive.set(game.id, versions = new Map());
    // A historical build cannot read, mutate, or overwrite another build's saves.
    // Prefix calls used by standalone Week 4 games, without changing their gameplay.
    const key = JSON.stringify(`ActisHistory:${game.id}:v${game.version}:${hash}:`);
    const isolated = source.replace(/\b(localStorage|sessionStorage)\.(getItem|setItem|removeItem)\s*\(/g,
      (_, store, method) => `${store}.${method}(${key} + `);
    if (/\b(?:localStorage|sessionStorage)\s*(?:\[|\.\s*(?!(?:getItem|setItem|removeItem)\b))/u.test(isolated)) {
      throw new Error("Unsupported save access in archived game: " + game.id);
    }
    await writeFile(join(output, path), isolated);
    versions.set(game.version, { path });
  }
}
for (const commit of revisions) {
  const historical = JSON.parse(git("show", commit + ":catalog.json"));
  await archiveRound(historical.games, file => git("show", commit + ":" + file));
}
// Include the working copy for pre-publish validation and local preview.
await archiveRound(catalog.games, file => readFile(join(root, file)));
const cards = [...latest.values()].filter(g => g.week === 4).sort((a,b) => a.title.localeCompare(b.title)).map(game => {
  const versions = [...archive.get(game.id)].sort(([a],[b]) => a - b);
  if (versions[0]?.[0] !== 1 || versions.some(([number], index) => number !== index + 1)) {
    throw new Error("Missing declared version in history for " + game.id);
  }
  const buttons = versions.map(([version, {path}], i) => {
    const label = versions.length === 1 ? "V1 · only release so far" : i === 0 ? "V1 · First build" :
      i === versions.length - 1 ? `V${version} · Latest build` : `V${version}`;
    return `<a class="launch${i === versions.length - 1 ? " latest" : ""}" href="${path}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHTML(game.title)}, ${label} (opens in new tab)">${label} <span aria-hidden="true">↗</span></a>`;
  }).join("");
  return `<article id="${game.id}"><h2>${escapeHTML(game.title)}</h2><div class="versions">${buttons}</div></article>`;
}).join("\n");
await writeFile(join(output, "week-4-history.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Week 4 Version History · Actis Arcade</title>
<style>
:root{color-scheme:dark;--ink:#f3f8ec;--mute:#b7c3cb;--bg:#101919;--card:#172424;--line:#405251;--accent:#ccf780}
*{box-sizing:border-box}body{margin:0;color:var(--ink);background:var(--bg);font:1rem/1.55 system-ui,sans-serif}
main{width:min(69rem,calc(100% - 2rem));margin:auto;padding:2rem 0 4rem}.back{color:var(--accent);text-underline-offset:.2em}
.kicker{margin:2.4rem 0 0;color:var(--accent);font-size:.76rem;letter-spacing:.14em;font-weight:800}
h1{font-size:clamp(2rem,6vw,3.8rem);letter-spacing:-.055em;line-height:1.05;margin:.45rem 0 .65rem}
.lede{color:var(--mute);max-width:54ch;margin:0 0 1.7rem}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,20rem),1fr));gap:1rem}
article{border:1px solid var(--line);border-radius:14px;background:var(--card);padding:1.05rem 1.1rem;scroll-margin:1rem}
article:target{outline:2px solid var(--accent)}h2{font-size:1.16rem;line-height:1.3;margin:0 0 .8rem}.versions{display:flex;flex-wrap:wrap;gap:.5rem}
.launch{display:inline-flex;align-items:center;gap:.4em;min-height:2.65rem;padding:.4rem .65rem;border:1px solid var(--line);border-radius:8px;color:var(--ink);text-decoration:none;font-size:.84rem;font-weight:700}
.launch.latest{background:var(--accent);color:var(--bg);border-color:var(--accent)}a:hover{text-decoration:underline}a:focus-visible{outline:2px solid #fff;outline-offset:3px}footer{color:var(--mute);margin-top:1.5rem;font-size:.85rem}
</style></head><body><main><a class="back" href="./#week-4">← Back to Actis Arcade</a>
<p class="kicker">ACTIS ARCADE / WEEK 4</p><h1>Final game version history</h1>
<p class="lede">Open your first and latest builds in separate tabs. Try the same move or challenge in both and see what changed.</p>
<div class="grid">${cards}</div><footer>Archived builds have separate saves from the main arcade.</footer></main></body></html>`);
console.log(`Archived ${archive.size} Week 4 games, ${[...archive.values()].reduce((sum, v) => sum + v.size, 0)} release versions.`);
