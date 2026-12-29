// Habits loader for Scriptable. Paste this once and point the widget at this script.
// It downloads the latest widget code, checks it, and keeps the last good copy
// so the widget still works offline or if an update is broken.
// Habit data is never uploaded; it stays in a local file on the phone.

const SOURCE_URL = "https://raw.githubusercontent.com/razzaqabdulmohsen-hue/habit-widget/main/habit-widget.js";
const MARKER = "HABIT-WIDGET-PAYLOAD";
const VERSION_TAG = /HABIT-WIDGET-VERSION:\s*([0-9][0-9A-Za-z.\-]*)/;
const MAX_BYTES = 400000;
const CHECK_EVERY_MS = 15 * 60 * 1000; // look for updates at most every 15 minutes
const TIMEOUT_S = 8;

const fm = FileManager.local();
const dir = fm.libraryDirectory();
const CACHE = fm.joinPath(dir, "habit-widget-cache.js");
const PREV = fm.joinPath(dir, "habit-widget-cache.prev.js");
const META = fm.joinPath(dir, "habit-widget-loader-meta.json");

function readIfExists(path) {
  try { return fm.fileExists(path) ? fm.readString(path) : null; } catch (e) { return null; }
}

function readMeta() {
  try { return JSON.parse(readIfExists(META) || "{}") || {}; } catch (e) { return {}; }
}

function validate(code) {
  if (typeof code !== "string") return "empty";
  if (code.length < 200 || code.length > MAX_BYTES) return "unexpected size";
  if (code.indexOf(MARKER) === -1) return "missing marker";
  if (!VERSION_TAG.test(code)) return "missing version";
  if (/<\s*(!doctype|html)/i.test(code)) return "not a script";
  if (code.indexOf("module.exports") === -1) return "missing export";
  try {
    new Function("module", "exports", "__HABIT_FROM_LOADER__", "return (async () => {\n" + code + "\n})();");
  } catch (e) {
    return "syntax error";
  }
  return null;
}

async function download() {
  const sep = SOURCE_URL.indexOf("?") === -1 ? "?" : "&";
  const req = new Request(SOURCE_URL + sep + "t=" + Date.now());
  req.timeoutInterval = TIMEOUT_S;
  req.headers = { "Cache-Control": "no-cache", "Pragma": "no-cache" };
  const text = await req.loadString();
  const status = req.response ? req.response.statusCode : 0;
  if (status !== 200) throw new Error("HTTP " + status);
  return text;
}

async function execute(code) {
  const module = { exports: {} };
  const fn = new Function("module", "exports", "__HABIT_FROM_LOADER__", "return (async () => {\n" + code + "\n})();");
  await fn(module, module.exports, true);
  const api = module.exports;
  if (!api || typeof api.run !== "function") throw new Error("no run function");
  await api.run({});
}

function showMessage(text) {
  const w = new ListWidget();
  w.backgroundColor = new Color("#23272A");
  const t = w.addText(text);
  t.font = Font.mediumSystemFont(12);
  t.textColor = Color.white();
  Script.setWidget(w);
  if (!config.runsInWidget) return w.presentMedium();
}

async function main() {
  const meta = readMeta();
  let cached = readIfExists(CACHE);
  if (cached && validate(cached)) cached = null;
  const isTap = !!(args.widgetAction && args.widgetAction.id);
  const due = !meta.lastCheck || Date.now() - meta.lastCheck > CHECK_EVERY_MS;
  const force = !config.runsInWidget && !isTap; // running it in the app checks right away

  if (!cached || ((due || force) && !isTap)) {
    try {
      const fresh = await download();
      const problem = validate(fresh);
      meta.lastCheck = Date.now();
      if (problem) {
        meta.lastError = "Update rejected: " + problem;
      } else {
        if (fresh !== cached) {
          if (cached) fm.writeString(PREV, cached);
          fm.writeString(CACHE, fresh);
          cached = fresh;
        }
        meta.lastError = null;
      }
    } catch (e) {
      meta.lastCheck = Date.now();
      meta.lastError = "Offline or unreachable";
    }
    try { fm.writeString(META, JSON.stringify(meta)); } catch (e) {}
  }

  if (!cached) {
    const prev = readIfExists(PREV);
    if (prev && !validate(prev)) cached = prev;
  }
  if (!cached) {
    await showMessage("Habits: connect to the internet once to download the widget.");
    Script.complete();
    return;
  }

  try {
    await execute(cached);
  } catch (e) {
    const prev = readIfExists(PREV);
    if (prev && prev !== cached && !validate(prev)) {
      fm.writeString(CACHE, prev);
      try { await execute(prev); return; } catch (e2) {}
    }
    await showMessage("Habits: the widget code failed to run. " + (e && e.message ? e.message : ""));
    Script.complete();
  }
}

await main();
