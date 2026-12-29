// HABIT-WIDGET-PAYLOAD
// HABIT-WIDGET-VERSION: 1.0.0
// Daily habit widget for the Scriptable app (iOS). Run through the Habits loader.
// Habit data is stored only on the phone, in a local file separate from this code.

// ======================= CONFIG (edit freely) =======================
// id: stable key used in the saved data. Never change an id, or its history is lost.
//     To rename a habit, change only its label. Removing a habit keeps its old data.
// type: "counter" (tap adds one, minus removes one), "toggle", or "group" (parts).
// color: ring colour while in progress. A finished habit is always green.
const CONFIG = {
  waterGoal: 8, // glasses per day
  habits: [
    { id: "water", label: "WATER", type: "counter", goal: 8, color: "#3FA9F5" },
    { id: "gym", label: "GYM", type: "toggle", color: "#FF9F0A" },
    { id: "study", label: "STUDY", type: "toggle", color: "#BF5AF2" },
    { id: "prayers", label: "PRAYERS", type: "group", color: "#5AC8FA", parts: [
      { id: "fajr", label: "Fajr", short: "F" },
      { id: "dhuhr", label: "Dhuhr", short: "D" },
      { id: "asr", label: "Asr", short: "A" },
      { id: "maghrib", label: "Maghrib", short: "M" },
      { id: "isha", label: "Isha", short: "I" },
    ] },
  ],
  colors: {
    backgroundTop: "#3B4247",
    backgroundBottom: "#23272A",
    track: "#4A5157",
    done: "#3DDC5A",
    text: "#FFFFFF",
    label: "#D5D9DC",
    muted: "#8E969C",
    low: "#FF453A",
    mid: "#FFD60A",
    high: "#3DDC5A",
    flame: "#FF6B35",
    chip: "#2E3438",
  },
  title: "HABITS",
  showVersion: true,
};
// ====================================================================

const VERSION = "1.0.0";
const DATA_FILE = "habit-widget-data.json";

// ---------- storage ----------
function store() {
  const fm = FileManager.local();
  return { fm, path: fm.joinPath(fm.libraryDirectory(), DATA_FILE) };
}

function emptyData() {
  return { schema: 1, days: {} };
}

function loadData() {
  const { fm, path } = store();
  if (!fm.fileExists(path)) return emptyData();
  let raw = "";
  try { raw = fm.readString(path); } catch (e) { return emptyData(); }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || typeof parsed.days !== "object" || parsed.days === null) throw new Error("shape");
    return parsed;
  } catch (e) {
    // Keep the unreadable file aside instead of deleting it, and start clean.
    try { fm.writeString(path + ".corrupt-" + Date.now(), raw); } catch (e2) {}
    return emptyData();
  }
}

function saveData(data) {
  const { fm, path } = store();
  fm.writeString(path, JSON.stringify(data));
}

// ---------- dates (phone's local calendar day) ----------
function pad(n) { return (n < 10 ? "0" : "") + n; }
function dayKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function shiftDay(key, delta) {
  const p = key.split("-").map(Number);
  const d = new Date(p[0], p[1] - 1, p[2] + delta, 12, 0, 0);
  return dayKey(d);
}
function nextMidnight(now) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
}

// ---------- habit logic ----------
function habits() {
  return CONFIG.habits.map(h => {
    if (h.id === "water" && h.type === "counter") return Object.assign({}, h, { goal: Math.max(1, Number(CONFIG.waterGoal) || Number(h.goal) || 8) });
    return h;
  });
}

function dayRecord(data, key) {
  let rec = data.days[key];
  if (!rec || typeof rec !== "object") { rec = { values: {}, complete: false }; data.days[key] = rec; }
  if (!rec.values || typeof rec.values !== "object") rec.values = {};
  return rec;
}

function num(v) { const n = Number(v); return isFinite(n) && n > 0 ? n : 0; }

function habitProgress(h, values) {
  if (h.type === "counter") {
    const goal = Math.max(1, Number(h.goal) || 1);
    const count = num(values[h.id]);
    return { fraction: Math.min(1, count / goal), done: count >= goal, count, goal };
  }
  if (h.type === "group") {
    const parts = h.parts || [];
    const flags = parts.map(p => values[p.id] === true);
    const n = flags.filter(Boolean).length;
    return { fraction: parts.length ? n / parts.length : 0, done: parts.length > 0 && n === parts.length, count: n, goal: parts.length, flags };
  }
  const on = values[h.id] === true;
  return { fraction: on ? 1 : 0, done: on, count: on ? 1 : 0, goal: 1 };
}

function summary(values) {
  const list = habits();
  const items = list.map(h => ({ habit: h, p: habitProgress(h, values) }));
  const avg = items.length ? items.reduce((s, it) => s + it.p.fraction, 0) / items.length : 0;
  const percent = Math.round(avg * 100);
  const allDone = items.length > 0 && items.every(it => it.p.done);
  return { items, percent, allDone };
}

function overallColor(percent, allDone) {
  const c = CONFIG.colors;
  if (allDone || percent >= 100) return c.high;
  if (percent >= 50) return c.mid;
  return c.low;
}

// Marks today complete or not under the current habit list. Past days keep the
// result they had, so adding or removing a habit never rewrites old streaks.
function refreshTodayFlag(data, today) {
  const rec = dayRecord(data, today);
  rec.complete = summary(rec.values).allDone;
  return rec;
}

function streak(data, today) {
  let count = 0;
  let key = today;
  const t = data.days[today];
  if (t && t.complete) count++;
  key = shiftDay(today, -1);
  for (let i = 0; i < 3660; i++) {
    const rec = data.days[key];
    if (!rec || !rec.complete) break;
    count++;
    key = shiftDay(key, -1);
  }
  return count;
}

// action: "<habitId>", "<habitId>:minus", or "<groupId>:<partId>"
function applyAction(data, today, action) {
  if (!action || typeof action !== "string") return false;
  const rec = dayRecord(data, today);
  const v = rec.values;
  const [a, b] = action.split(":");
  const h = habits().find(x => x.id === a);
  if (!h) return false;
  if (h.type === "counter") {
    const goal = Math.max(1, Number(h.goal) || 1);
    const cur = num(v[h.id]);
    if (b === "minus" || b === "undo") v[h.id] = Math.max(0, cur - 1);
    else if (b === "reset") v[h.id] = 0;
    else v[h.id] = Math.min(goal, cur + 1);
  } else if (h.type === "group") {
    const parts = h.parts || [];
    if (b) {
      const part = parts.find(p => p.id === b || p.short.toLowerCase() === b.toLowerCase());
      if (!part) return false;
      v[part.id] = !(v[part.id] === true);
    } else {
      // No part named: tick the next unfinished prayer; if all are done, clear them.
      const next = parts.find(p => v[p.id] !== true);
      if (next) v[next.id] = true;
      else parts.forEach(p => { v[p.id] = false; });
    }
  } else {
    if (b === "on") v[h.id] = true;
    else if (b === "off") v[h.id] = false;
    else v[h.id] = !(v[h.id] === true);
  }
  rec.complete = summary(v).allDone;
  return true;
}

// Turns Siri/Shortcuts text such as "water", "water minus", "gym", "fajr" into an action.
function actionFromText(text) {
  if (text === null || text === undefined) return null;
  let t = String(text).trim().toLowerCase();
  if (!t) return null;
  let minus = false;
  if (/^[\-−]/.test(t)) { minus = true; t = t.slice(1).trim(); }
  const words = t.split(/[\s:_\-]+/).filter(Boolean);
  if (words.includes("minus") || words.includes("undo") || words.includes("remove")) { minus = true; }
  const clean = words.filter(w => !["minus", "undo", "remove", "add", "done"].includes(w));
  if (!clean.length) return null;
  const name = clean[0];
  for (const h of habits()) {
    if (h.id === name || h.label.toLowerCase() === name) {
      if (h.type === "group" && clean[1]) return h.id + ":" + clean[1];
      return minus ? h.id + ":minus" : h.id;
    }
    if (h.type === "group") {
      const part = (h.parts || []).find(p => p.id === name || p.label.toLowerCase() === name);
      if (part) return h.id + ":" + part.id;
    }
  }
  return null;
}

// ---------- drawing ----------
function arcPath(cx, cy, r, a0, a1) {
  const p = new Path();
  const steps = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 4));
  for (let i = 0; i <= steps; i++) {
    const a = (a0 + (a1 - a0) * (i / steps)) * Math.PI / 180;
    const pt = new Point(cx + r * Math.cos(a), cy + r * Math.sin(a));
    if (i === 0) p.move(pt); else p.addLine(pt);
  }
  return p;
}

function strokeArc(ctx, cx, cy, r, a0, a1, color, width, caps) {
  if (a1 - a0 <= 0.01) return;
  ctx.addPath(arcPath(cx, cy, r, a0, a1));
  ctx.setStrokeColor(new Color(color));
  ctx.setLineWidth(width);
  ctx.strokePath();
  if (caps) {
    ctx.setFillColor(new Color(color));
    for (const a of [a0, a1]) {
      const rad = a * Math.PI / 180;
      const x = cx + r * Math.cos(rad), y = cy + r * Math.sin(rad);
      ctx.fillEllipse(new Rect(x - width / 2, y - width / 2, width, width));
    }
  }
}

function drawCentered(ctx, text, cx, cy, font, color) {
  ctx.setFont(font);
  ctx.setTextColor(new Color(color));
  ctx.setTextAlignedCenter();
  const h = font.size * 1.25;
  ctx.drawTextInRect(text, new Rect(cx - 200, cy - h / 2, 400, h));
}

// Draws one ring. Returns an image.
function ringImage(item, size, opts) {
  opts = opts || {};
  const c = CONFIG.colors;
  const h = item.habit, p = item.p;
  const ctx = new DrawContext();
  ctx.size = new Size(size, size);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  const lw = Math.max(5, size * 0.105);
  const r = size / 2 - lw / 2 - 1;
  const cx = size / 2, cy = size / 2;
  const active = p.done ? c.done : h.color;

  if (h.type === "group") {
    const parts = h.parts || [];
    const n = Math.max(1, parts.length);
    const gap = n > 1 ? 9 : 0;
    const span = 360 / n;
    for (let i = 0; i < n; i++) {
      const a0 = -90 + i * span + gap / 2;
      const a1 = -90 + (i + 1) * span - gap / 2;
      strokeArc(ctx, cx, cy, r, a0, a1, c.track, lw, false);
      if (p.flags && p.flags[i]) strokeArc(ctx, cx, cy, r, a0, a1, c.done, lw, false);
    }
  } else {
    strokeArc(ctx, cx, cy, r, 0, 360, c.track, lw, false);
    if (p.fraction >= 0.999) strokeArc(ctx, cx, cy, r, 0, 360, c.done, lw, false);
    else if (p.fraction > 0) strokeArc(ctx, cx, cy, r, -90, -90 + 360 * p.fraction, active, lw, true);
  }

  let main = "";
  if (h.type === "counter") main = String(p.count);
  else if (h.type === "group") main = p.count + "/" + p.goal;
  else main = p.done ? "✓" : "–";
  const mainSize = h.type === "group" ? size * 0.25 : size * 0.32;
  const sub = h.type === "counter" ? "of " + p.goal : "";
  drawCentered(ctx, main, cx, cy - (sub ? size * 0.05 : 0), Font.boldRoundedSystemFont(mainSize), p.done ? c.done : c.text);
  if (sub) drawCentered(ctx, sub, cx, cy + size * 0.2, Font.mediumSystemFont(size * 0.12), c.muted);
  return ctx.getImage();
}

function flameImage(size) {
  const ctx = new DrawContext();
  ctx.size = new Size(size, size * 1.25);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  const w = size, hh = size * 1.25;
  const p = new Path();
  p.move(new Point(w * 0.52, 0));
  p.addCurve(new Point(w * 0.95, hh * 0.55), new Point(w * 0.62, hh * 0.22), new Point(w * 0.98, hh * 0.36));
  p.addCurve(new Point(w * 0.5, hh), new Point(w * 0.93, hh * 0.86), new Point(w * 0.75, hh));
  p.addCurve(new Point(w * 0.05, hh * 0.58), new Point(w * 0.25, hh), new Point(w * 0.05, hh * 0.84));
  p.addCurve(new Point(w * 0.36, hh * 0.2), new Point(w * 0.05, hh * 0.36), new Point(w * 0.3, hh * 0.3));
  p.addCurve(new Point(w * 0.52, 0), new Point(w * 0.4, hh * 0.12), new Point(w * 0.5, hh * 0.06));
  p.closeSubpath();
  ctx.addPath(p);
  ctx.setFillColor(new Color(CONFIG.colors.flame));
  ctx.fillPath();
  return ctx.getImage();
}

// ---------- widget ----------
function baseWidget() {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [new Color(CONFIG.colors.backgroundTop), new Color(CONFIG.colors.backgroundBottom)];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  return w;
}

function addHeader(w, data, today, opts) {
  const c = CONFIG.colors;
  const rec = data.days[today] || { values: {} };
  const s = summary(rec.values || {});
  const row = w.addStack();
  row.centerAlignContent();
  const flame = row.addImage(flameImage(opts.flame));
  flame.imageSize = new Size(opts.flame, opts.flame * 1.25);
  row.addSpacer(4);
  const st = row.addText(String(streak(data, today)));
  st.font = Font.boldSystemFont(opts.head);
  st.textColor = new Color(c.text);
  row.addSpacer(null);
  const title = row.addText(CONFIG.title);
  title.font = Font.mediumSystemFont(opts.head * 0.9);
  title.textColor = new Color(c.label);
  row.addSpacer(null);
  const pct = row.addText(s.percent + "%");
  pct.font = Font.boldSystemFont(opts.head);
  pct.textColor = new Color(overallColor(s.percent, s.allDone));
  if (CONFIG.showVersion) {
    row.addSpacer(5);
    const ver = row.addText("v" + VERSION);
    ver.font = Font.regularSystemFont(opts.head * 0.55);
    ver.textColor = new Color(c.muted);
  }
  return s;
}

function label(stack, text, size) {
  const t = stack.addText(text);
  t.font = Font.semiboldSystemFont(size);
  t.textColor = new Color(CONFIG.colors.label);
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  return t;
}

function setTap(stack, id, title) {
  if (typeof stack.setAction === "function") stack.setAction(title, { id });
}

function prayerLetters(col, item, size, interactive) {
  const c = CONFIG.colors;
  const parts = item.habit.parts || [];
  const row = col.addStack();
  row.centerAlignContent();
  parts.forEach((part, i) => {
    const cell = row.addStack();
    cell.setPadding(2, 3, 2, 3);
    const on = item.p.flags && item.p.flags[i];
    const t = cell.addText(part.short);
    t.font = Font.boldSystemFont(size);
    t.textColor = new Color(on ? c.done : c.muted);
    if (interactive) setTap(cell, item.habit.id + ":" + part.id, part.label);
    if (i < parts.length - 1) row.addSpacer(1);
  });
}

function habitColumn(parent, item, ringSize, labelSize, interactive, showLetters) {
  const col = parent.addStack();
  col.layoutVertically();
  col.centerAlignContent();
  const img = col.addImage(ringImage(item, ringSize * 3));
  img.imageSize = new Size(ringSize, ringSize);
  col.addSpacer(4);
  label(col, item.habit.label, labelSize);
  if (showLetters && item.habit.type === "group") {
    col.addSpacer(2);
    prayerLetters(col, item, labelSize * 0.9, interactive);
  }
  if (interactive) setTap(col, item.habit.id, item.habit.label);
  return col;
}

function buildWidget(data, today, family) {
  const w = baseWidget();
  const s0 = summary((data.days[today] || {}).values || {});
  if (family === "small") {
    w.setPadding(10, 10, 10, 10);
    addHeader(w, data, today, { flame: 11, head: 13 });
    w.addSpacer(6);
    const items = s0.items;
    for (let r = 0; r < items.length; r += 2) {
      const row = w.addStack();
      row.addSpacer(null);
      for (let k = r; k < Math.min(items.length, r + 2); k++) {
        habitColumn(row, items[k], 44, 8, false, false);
        if (k === r && k + 1 < items.length) row.addSpacer(10);
      }
      row.addSpacer(null);
      if (r + 2 < items.length) w.addSpacer(4);
    }
    return w;
  }

  if (family === "large" || family === "extraLarge" || family === "extraLargePortrait") {
    w.setPadding(14, 16, 14, 16);
    const s = addHeader(w, data, today, { flame: 15, head: 17 });
    w.addSpacer(12);
    const row = w.addStack();
    row.addSpacer(null);
    s.items.forEach((it, i) => {
      habitColumn(row, it, 66, 11, true, false);
      if (i < s.items.length - 1) row.addSpacer(12);
    });
    row.addSpacer(null);
    w.addSpacer(14);

    // Water controls
    const water = s.items.find(it => it.habit.type === "counter");
    if (water) {
      const wr = w.addStack();
      wr.centerAlignContent();
      label(wr, water.habit.label + "  " + water.p.count + " / " + water.p.goal, 12);
      wr.addSpacer(null);
      const minus = wr.addStack();
      minus.setPadding(4, 14, 4, 14);
      minus.backgroundColor = new Color(CONFIG.colors.chip);
      minus.cornerRadius = 10;
      const mt = minus.addText("−");
      mt.font = Font.boldSystemFont(16);
      mt.textColor = new Color(CONFIG.colors.text);
      setTap(minus, water.habit.id + ":minus", "Remove one");
      wr.addSpacer(8);
      const plus = wr.addStack();
      plus.setPadding(4, 14, 4, 14);
      plus.backgroundColor = new Color(CONFIG.colors.chip);
      plus.cornerRadius = 10;
      const pt = plus.addText("+");
      pt.font = Font.boldSystemFont(16);
      pt.textColor = new Color(CONFIG.colors.text);
      setTap(plus, water.habit.id, "Add one");
      w.addSpacer(12);
    }

    // Each prayer as its own tappable chip
    const group = s.items.find(it => it.habit.type === "group");
    if (group) {
      const gr = w.addStack();
      gr.centerAlignContent();
      (group.habit.parts || []).forEach((part, i) => {
        const on = group.p.flags[i];
        const chip = gr.addStack();
        chip.layoutVertically();
        chip.centerAlignContent();
        chip.setPadding(8, 6, 8, 6);
        chip.backgroundColor = new Color(on ? "#1F4D2B" : CONFIG.colors.chip);
        chip.cornerRadius = 10;
        const t = chip.addText(part.label);
        t.font = Font.semiboldSystemFont(11);
        t.textColor = new Color(on ? CONFIG.colors.done : CONFIG.colors.label);
        t.lineLimit = 1;
        t.minimumScaleFactor = 0.6;
        setTap(chip, group.habit.id + ":" + part.id, part.label);
        if (i < group.habit.parts.length - 1) gr.addSpacer(6);
      });
    }
    w.addSpacer(null);
    return w;
  }

  // medium (default)
  w.setPadding(12, 14, 10, 14);
  const s = addHeader(w, data, today, { flame: 13, head: 15 });
  w.addSpacer(8);
  const row = w.addStack();
  row.topAlignContent();
  s.items.forEach((it, i) => {
    const col = habitColumn(row, it, 62, 10, true, true);
    if (it.habit.type === "counter") {
      col.addSpacer(2);
      const minus = col.addStack();
      minus.setPadding(0, 8, 0, 8);
      const mt = minus.addText("−");
      mt.font = Font.boldSystemFont(12);
      mt.textColor = new Color(CONFIG.colors.muted);
      setTap(minus, it.habit.id + ":minus", "Remove one glass");
    }
    if (i < s.items.length - 1) row.addSpacer(null);
  });
  return w;
}

function messageWidget(text) {
  const w = baseWidget();
  w.setPadding(12, 12, 12, 12);
  const t = w.addText(text);
  t.font = Font.mediumSystemFont(12);
  t.textColor = new Color(CONFIG.colors.text);
  return w;
}

// ---------- entry ----------
async function run(info) {
  info = info || {};
  const now = new Date();
  const today = dayKey(now);
  const data = loadData();
  let changed = false;

  let action = null;
  if (args.widgetAction && args.widgetAction.id) action = String(args.widgetAction.id);
  else if (args.queryParameters && args.queryParameters.do) action = actionFromText(args.queryParameters.do) || String(args.queryParameters.do);
  else if (args.shortcutParameter) action = actionFromText(typeof args.shortcutParameter === "string" ? args.shortcutParameter : JSON.stringify(args.shortcutParameter));
  else if (args.widgetParameter && !config.runsInWidget) action = null;

  if (action) changed = applyAction(data, today, action);
  const before = JSON.stringify((data.days[today] || {}).complete);
  refreshTodayFlag(data, today);
  if (changed || before !== JSON.stringify(data.days[today].complete) || !FileManager.local().fileExists(store().path)) saveData(data);

  const family = config.widgetFamily || (args.widgetParameter ? String(args.widgetParameter) : "medium");
  let widget;
  try {
    widget = buildWidget(data, today, family);
  } catch (e) {
    widget = messageWidget("Widget error: " + (e && e.message ? e.message : e));
  }
  widget.refreshAfterDate = nextMidnight(now);
  Script.setWidget(widget);

  if (!config.runsInWidget) {
    if (family === "small") await widget.presentSmall();
    else if (family === "large") await widget.presentLarge();
    else await widget.presentMedium();
  }
  if (action && config.runsInShortcut) Script.setShortcutOutput("Saved");
  Script.complete();
  return { data, today, action, changed };
}

module.exports = { run, VERSION, CONFIG, _test: { summary, streak, applyAction, actionFromText, dayKey, loadData, buildWidget, habits } };

if (typeof __HABIT_FROM_LOADER__ === "undefined") {
  await run({});
}
