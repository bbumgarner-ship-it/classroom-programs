"use strict";
const list = document.querySelector("#games");
const status = document.querySelector("#status");
const player = document.querySelector("#player");
const slot = document.querySelector("#frame-slot");
let games = [];
let active = null;
let returnFocus = null;
const requestedWeek = /^#week-([1-9][0-9]*)$/.exec(window.location.hash);
let selectedWeek = requestedWeek ? Number(requestedWeek[1]) : 1;
const weekTabs = document.querySelector(".week-tabs");
for (const [index, button] of [...weekTabs.querySelectorAll("button")].entries()) {
  button.dataset.week = String(index + 1);
}
function weekLabel(week, heading = false) {
  return week === 1 ? `Week one ${heading ? "·" : "—"} Clicker games` : week === 2 ? `Week 2 ${heading ? "·" : "—"} Tower defense` : week === 3 ? `Week 3 ${heading ? "·" : "—"} Tycoon games` : week === 4 ? `Week 4 ${heading ? "·" : "—"} Final games` : `Week ${week}`;
}
function renderWeeks() {
  const available = new Set(games.filter(g => g.week > 0).map(g => g.week));
  if (!available.has(selectedWeek) && available.size) selectedWeek = Math.min(...available);
  // Link-only releases can be opened by week URL without changing the navigation.
  const visibleWeeks = new Set(games.filter(g => g.week > 0 && g.linkOnly !== true).map(g => g.week));
  for (const week of [...visibleWeeks].sort((a, b) => a - b)) {
    if (!weekTabs.querySelector(`[data-week="${week}"]`)) {
      const button = text("button", weekLabel(week), "week-tab");
      button.type = "button";
      button.dataset.week = String(week);
      weekTabs.append(button);
    }
  }
  for (const button of weekTabs.querySelectorAll("button")) {
    const week = Number(button.dataset.week);
    button.disabled = !visibleWeeks.has(week);
    button.textContent = weekLabel(week);
    button.classList.toggle("active", week === selectedWeek && !button.disabled);
    if (week === selectedWeek && !button.disabled) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  document.querySelector("#games-title").textContent = weekLabel(selectedWeek, true);
}
function text(tag, value, className) {
  const el = document.createElement(tag);
  el.textContent = value;
  if (className) el.className = className;
  return el;
}
function launch(game, button) {
  active = game;
  if (button) returnFocus = button;
  const frame = document.createElement("iframe");
  frame.title = game.title + " — game";
  frame.setAttribute("allowfullscreen", "");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("allow", "camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; usb 'none'; clipboard-read 'none'; clipboard-write 'none'");
  const source = new URL(game.path, document.baseURI);
  source.searchParams.set("build", game.sha256 || String(game.version || 1));
  frame.src = source.href;
  slot.replaceChildren(frame);
  document.querySelector("#player-title").textContent = game.title;
  player.hidden = false;
  player.scrollIntoView({behavior:"smooth",block:"start"});
  document.querySelector("#close").focus({preventScroll:true});
}
function render() {
  const query = document.querySelector("#search").value.toLowerCase().trim();
  renderWeeks();
  const weekGames = games.filter(g => g.week === selectedWeek);
  if (selectedWeek === 4) {
    const copperdown = weekGames.findIndex(g => g.id === "week4-deepworks");
    weekGames.splice(copperdown < 0 ? weekGames.length : copperdown + 1, 0, {
      id: "bellspire-multiplayer-test", title: "Bellspire Multiplayer Test",
      description: "Host a room or join by code. Play Campus or Courtyard with bots filling empty seats.",
      tags: ["multiplayer", "peer-to-peer", "playtest"], generator: "TEACHER PROJECT",
      version: 1, week: 4, standalone: true, externalTest: "https://bellspire-multiplayer-test.bbumgarner-635.workers.dev/"
    });
  }
  const shown = weekGames.filter(g => [g.title, ...g.tags].join(" ").toLowerCase().includes(query));
  document.querySelector("#week4-history").hidden = selectedWeek !== 4;
  list.replaceChildren();
  for (const game of shown) {
    const card = text("article", "", "card");
    const art = text("div", "◌•", "art");
    art.setAttribute("aria-hidden", "true");
    const body = text("div", "", "card-body");
    body.append(text("div", `${game.generator || "CLASS CREATION"} / V${game.version || 1}`, "meta"), text("h3", game.title), text("p", game.description));
    const tags = text("div", "", "tags");
    for (const tag of game.tags) tags.append(text("span", tag, "tag"));
    const button = text("button", "", "play");
    button.type = "button";
    button.append(text("span", "Play game"), text("span", "↗"));
    button.addEventListener("click", () => launch(game, button));
    const standalone = text("a", "Open in new tab", "standalone-link");
    const standaloneURL = new URL(game.externalTest || game.path, document.baseURI);
    if (!game.externalTest) standaloneURL.searchParams.set("build", game.sha256 || String(game.version || 1));
    standalone.href = standaloneURL.href;
    standalone.target = "_blank";
    standalone.title = "Standalone play supports browser saves and dialogs when the game provides them.";
    standalone.rel = "noopener noreferrer";
    standalone.style.cssText = "display:block;margin-top:12px;font-size:.82rem;color:inherit;text-decoration:underline;text-underline-offset:3px";
    // Recent builds use full pages so browser saves and dialogs work.
    if (game.standalone === true || (game.week === 3 && game.version >= 2) || game.week === 4) {
      const direct = text("a", "", "play");
      direct.href = standaloneURL.href;
      direct.target = "_blank";
      direct.rel = "noopener noreferrer";
      direct.title = "Opens a new tab to support saves and dialogs.";
      direct.style.cssText = "border-radius:8px;padding:12px 18px;background:var(--lime);color:var(--bg);font-size:13px;font-weight:750;text-decoration:none";
      const hasGdsComparison = game.id === "week4-gather-defend-survie" && game.version >= 7;
      direct.append(text("span",game.externalTest ? "Open multiplayer test" : hasGdsComparison && game.version === 7 ? "Play V7 A" : "Play game"),text("span","↗"));
      body.append(tags, direct);
      if (hasGdsComparison) {
        if (game.version > 7) {
          const prior = text("a", "Play V7 A", "standalone-link");
          prior.href = "history-week4-gather-defend-survie-v7-a140026b8321.html";
          prior.target = "_blank";
          prior.rel = "noopener noreferrer";
          body.append(prior);
        }
        const comparison = text("a", "", "play");
        comparison.href = "game-final-gather-defend-survie-v7b.html?build=a7d654f1bd94c2a37ab8b7b155dcf022951c593016f8f4102728d8cc731b69e5";
        comparison.target = "_blank";
        comparison.rel = "noopener noreferrer";
        comparison.style.cssText = direct.style.cssText + ";display:flex;margin-top:8px";
        comparison.append(text("span", "Play V7 B"), text("span", "↗"));
        body.append(comparison);
      }
      if (game.week === 4 && /^week4-[a-z0-9-]+$/.test(game.id)) {
        const historyLink = text("a", "Version history", "standalone-link");
        historyLink.href = "week-4-history.html#" + game.id;
        historyLink.style.cssText = standalone.style.cssText;
        body.append(historyLink);
      }
    } else {
      body.append(tags, button, standalone);
    }
    card.append(art, body);
    list.append(card);
  }
  status.textContent = shown.length ? `${shown.length} game${shown.length === 1 ? "" : "s"} · new releases appear automatically` : weekGames.length ? "No matching games. Try another title or tag." : "The new collection is being prepared. Games will appear here as they are published.";
}
document.querySelector("#search").addEventListener("input", render);
weekTabs.addEventListener("click", event => {
  const button = event.target.closest("button[data-week]");
  if (!button || button.disabled || !weekTabs.contains(button)) return;
  selectedWeek = Number(button.dataset.week);
  history.replaceState(null, "", "#week-" + selectedWeek);
  document.querySelector("#search").value = "";
  closePlayer(false);
  render();
});
document.querySelector("#restart").addEventListener("click", () => {if (active) launch(active);});
document.querySelector("#fullscreen").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await player.requestFullscreen();
  } catch (_) { player.classList.toggle("expanded-player"); }
});
document.addEventListener("fullscreenchange", () => { document.querySelector("#fullscreen").textContent = document.fullscreenElement ? "Exit fullscreen" : "Fullscreen"; });
function closePlayer(restoreFocus = true) {
  if (document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  player.classList.remove("expanded-player");
  slot.replaceChildren();
  active = null;
  player.hidden = true;
  if (restoreFocus && returnFocus && returnFocus.isConnected) returnFocus.focus();
}
document.querySelector("#close").addEventListener("click", () => closePlayer());
async function refreshCatalog() {
  try {
    const response = await fetch("catalog.json?t=" + Date.now(), {credentials:"omit",cache:"no-store"});
    if (!response.ok) throw new Error("Catalog unavailable");
    const catalog = await response.json();
    if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.games)) throw new Error("Invalid catalog");
    const latest = new Map();
    for (const game of catalog.games) {
      if (typeof game.id !== "string" || !game.id.trim() || typeof game.title !== "string" ||
          !Array.isArray(game.tags) || !game.tags.every(tag => typeof tag === "string") ||
          !Number.isSafeInteger(game.week) || game.week < 0 ||
          !Number.isSafeInteger(game.version) || game.version < 1 ||
          !/^(?:(?:games|p)\/[a-z0-9-]+\/v[1-9][0-9]*\/(?:index\.html)?|game-[a-z0-9-]+\.html)$/.test(game.path)) continue;
      const previous = latest.get(game.id);
      if (!previous || game.version >= previous.version) latest.set(game.id, game);
    }
    games = [...latest.values()];
    render();
  } catch (_) { if (!games.length) status.textContent = "The collection is updating. Please check back shortly."; }
}
refreshCatalog();
setInterval(refreshCatalog, 30000);
