// HABIT-WIDGET-PAYLOAD
// HABIT-WIDGET-VERSION: 1.2.2
// Daily habit widget for the Scriptable app (iOS). Run through the Habits loader.
// Habit data is stored only on the phone, in a local file separate from this code.

// ======================= CONFIG (edit freely) =======================
// id: stable key used in the saved data. Never change an id, or its history is lost.
//     To rename a habit, change only its label. Removing a habit keeps its old data.
// type: "counter" (tap adds one step, minus removes one step), "toggle", or "group" (parts).
// step: how much one tap adds to a counter (water: 1 litre, creatine: 5 g).
// unit: shown after the goal in the ring, e.g. "of 20g".
// icon: small symbol drawn above the number: "drop", "scoop", "dumbbell", "book", "crescent".
// color / doneColor: ring colour while in progress / when finished.
const CONFIG = {
  waterGoal: 3, // litres per day, 1 litre per tap
  creatineGoal: 10, // grams per day
  creatineStep: 5, // grams per tap
  habits: [
    { id: "water", label: "WATER", type: "counter", goal: 3, step: 1, unit: "L", icon: "drop", color: "#8E1B3A", doneColor: "#F23A62" },
    { id: "creatine", label: "CREATINE", type: "counter", goal: 10, step: 5, unit: "g", icon: "scoop", color: "#8E1B3A", doneColor: "#F23A62" },
    { id: "gym", label: "GYM", type: "toggle", icon: "dumbbell", color: "#8E1B3A", doneColor: "#F23A62" },
    { id: "study", label: "STUDY", type: "toggle", icon: "book", color: "#8E1B3A", doneColor: "#F23A62" },
    { id: "prayers", label: "PRAYERS", type: "group", icon: "crescent", color: "#8E1B3A", doneColor: "#F23A62", parts: [
      { id: "fajr", label: "Fajr", short: "F" },
      { id: "dhuhr", label: "Dhuhr", short: "D" },
      { id: "asr", label: "Asr", short: "A" },
      { id: "maghrib", label: "Maghrib", short: "M" },
      { id: "isha", label: "Isha", short: "I" },
    ] },
  ],
  colors: {
    backgroundTop: "#0E0C0D",
    backgroundBottom: "#050505",
    glow: "#5A0F22", // soft burgundy glow fading into the black background
    track: "#2C1A20", // very dark muted burgundy
    progressStart: "#6E1229", // deep burgundy at the start of the arc
    progressEnd: "#A8234A", // brighter towards the end of the arc
    done: "#F23A62", // bright rich crimson-burgundy
    doneStart: "#B0163C",
    doneEnd: "#FF4F78",
    doneGlow: "#E0244F",
    text: "#FFFFFF",
    label: "#FFFFFF",
    muted: "#A89AA0",
    letterOff: "#7A6A70",
    low: "#B8324F",
    mid: "#E0446A",
    high: "#FF6B8E",
    flame: "#D7264E",
    flameBright: "#FF6B8E",
    chip: "#221418",
    chipOn: "#7A1430",
    // all-done state: the whole card turns rich burgundy
    allDoneTop: "#8E1B3A",
    allDoneBottom: "#4A0B1C",
    allDoneTrack: "#A8425C",
    allDoneRing: "#FFFFFF",
  },
  title: "HABITS",
  showVersion: true,
};
// ====================================================================

const VERSION = "1.2.2";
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
    if (h.type !== "counter") return h;
    const out = Object.assign({}, h);
    if (h.id === "water") out.goal = Math.max(1, Number(CONFIG.waterGoal) || Number(h.goal) || 3);
    if (h.id === "creatine") {
      out.goal = Math.max(1, Number(CONFIG.creatineGoal) || Number(h.goal) || 10);
      out.step = Math.max(1, Number(CONFIG.creatineStep) || Number(h.step) || 5);
    }
    out.step = Math.max(1, Number(out.step) || 1);
    return out;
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
function applyAction(data, today, action, isTap) {
  if (!action || typeof action !== "string") return false;
  const rec = dayRecord(data, today);
  const v = rec.values;
  const [a, b] = action.split(":");
  const h = habits().find(x => x.id === a);
  if (!h) return false;
  if (h.type === "counter") {
    const goal = Math.max(1, Number(h.goal) || 1);
    const cur = num(v[h.id]);
    const step = Math.max(1, Number(h.step) || 1);
    if (b === "minus" || b === "undo") v[h.id] = Math.max(0, cur - step);
    else if (b === "reset") v[h.id] = 0;
    else if (isTap && cur >= goal) v[h.id] = 0; // tapping a full ring starts it again
    else v[h.id] = Math.min(goal, cur + step);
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

function strokeArc(ctx, cx, cy, r, a0, a1, color, width, caps, alpha) {
  if (a1 - a0 <= 0.01) return;
  ctx.addPath(arcPath(cx, cy, r, a0, a1));
  ctx.setStrokeColor(new Color(color, alpha === undefined ? 1 : alpha));
  ctx.setLineWidth(width);
  ctx.strokePath();
  if (caps) {
    ctx.setFillColor(new Color(color, alpha === undefined ? 1 : alpha));
    for (const a of [a0, a1]) {
      const rad = a * Math.PI / 180;
      const x = cx + r * Math.cos(rad), y = cy + r * Math.sin(rad);
      ctx.fillEllipse(new Rect(x - width / 2, y - width / 2, width, width));
    }
  }
}

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return "#" + A.map((v, i) => {
    const x = Math.round(v + (B[i] - v) * t);
    return (x < 16 ? "0" : "") + x.toString(16);
  }).join("");
}

// Arc whose colour shifts from c0 to c1 along its length, with round caps.
function gradientArc(ctx, cx, cy, r, a0, a1, c0, c1, width, caps) {
  const span = a1 - a0;
  if (span <= 0.01) return;
  const pieces = Math.max(1, Math.ceil(span / 10));
  const overlap = pieces > 1 ? 1.2 : 0;
  for (let i = 0; i < pieces; i++) {
    const s0 = a0 + span * (i / pieces);
    const s1 = a0 + span * ((i + 1) / pieces) + (i < pieces - 1 ? overlap : 0);
    const t = pieces > 1 ? (i + 0.5) / pieces : 0.5;
    strokeArc(ctx, cx, cy, r, s0, s1, mixHex(c0, c1, t), width, false);
  }
  if (caps) {
    for (const [a, col] of [[a0, c0], [a1, c1]]) {
      const rad = a * Math.PI / 180;
      const x = cx + r * Math.cos(rad), y = cy + r * Math.sin(rad);
      ctx.setFillColor(new Color(col));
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

// Small habit symbols, drawn inside a box of side u at (x, y).
function drawIcon(ctx, name, x, y, u, color) {
  ctx.setFillColor(new Color(color));
  ctx.setStrokeColor(new Color(color));
  const X = f => x + f * u, Y = f => y + f * u;
  const p = new Path();
  if (name === "drop") {
    p.move(new Point(X(0.5), Y(0.02)));
    p.addCurve(new Point(X(0.9), Y(0.62)), new Point(X(0.5), Y(0.3)), new Point(X(0.9), Y(0.42)));
    p.addCurve(new Point(X(0.5), Y(0.98)), new Point(X(0.9), Y(0.86)), new Point(X(0.72), Y(0.98)));
    p.addCurve(new Point(X(0.1), Y(0.62)), new Point(X(0.28), Y(0.98)), new Point(X(0.1), Y(0.86)));
    p.addCurve(new Point(X(0.5), Y(0.02)), new Point(X(0.1), Y(0.42)), new Point(X(0.5), Y(0.3)));
    p.closeSubpath();
    ctx.addPath(p);
    ctx.fillPath();
  } else if (name === "scoop") {
    // measuring scoop: bowl with a handle to the right
    p.move(new Point(X(0.06), Y(0.42)));
    p.addLine(new Point(X(0.66), Y(0.42)));
    p.addCurve(new Point(X(0.36), Y(0.92)), new Point(X(0.66), Y(0.76)), new Point(X(0.54), Y(0.92)));
    p.addCurve(new Point(X(0.06), Y(0.42)), new Point(X(0.18), Y(0.92)), new Point(X(0.06), Y(0.76)));
    p.closeSubpath();
    ctx.addPath(p);
    ctx.fillPath();
    const h = new Path();
    h.addRoundedRect(new Rect(X(0.62), Y(0.44), u * 0.36, u * 0.12), u * 0.05, u * 0.05);
    ctx.addPath(h);
    ctx.fillPath();
    const top = new Path();
    top.addRoundedRect(new Rect(X(0.02), Y(0.3), u * 0.68, u * 0.1), u * 0.05, u * 0.05);
    ctx.addPath(top);
    ctx.fillPath();
  } else if (name === "dumbbell") {
    const bar = new Path();
    bar.addRoundedRect(new Rect(X(0.2), Y(0.44), u * 0.6, u * 0.12), u * 0.04, u * 0.04);
    ctx.addPath(bar);
    ctx.fillPath();
    for (const r of [[0.1, 0.26, 0.12, 0.48], [0.0, 0.34, 0.1, 0.32], [0.78, 0.26, 0.12, 0.48], [0.9, 0.34, 0.1, 0.32]]) {
      const q = new Path();
      q.addRoundedRect(new Rect(X(r[0]), Y(r[1]), u * r[2], u * r[3]), u * 0.04, u * 0.04);
      ctx.addPath(q);
      ctx.fillPath();
    }
  } else if (name === "book") {
    const l = new Path();
    l.move(new Point(X(0.5), Y(0.2)));
    l.addLine(new Point(X(0.08), Y(0.1)));
    l.addLine(new Point(X(0.08), Y(0.82)));
    l.addLine(new Point(X(0.5), Y(0.92)));
    l.closeSubpath();
    ctx.addPath(l);
    ctx.fillPath();
    const r = new Path();
    r.move(new Point(X(0.5), Y(0.2)));
    r.addLine(new Point(X(0.92), Y(0.1)));
    r.addLine(new Point(X(0.92), Y(0.82)));
    r.addLine(new Point(X(0.5), Y(0.92)));
    r.closeSubpath();
    ctx.addPath(r);
    ctx.fillPath();
    // centre fold, cut out by drawing a thin dark line
    ctx.setStrokeColor(new Color("#000000", 0.45));
    ctx.setLineWidth(Math.max(1, u * 0.06));
    const f = new Path();
    f.move(new Point(X(0.5), Y(0.22)));
    f.addLine(new Point(X(0.5), Y(0.9)));
    ctx.addPath(f);
    ctx.strokePath();
  } else if (name === "crescent") {
    p.move(new Point(X(0.62), Y(0.04)));
    p.addCurve(new Point(X(0.62), Y(0.96)), new Point(X(0.2), Y(0.1)), new Point(X(0.2), Y(0.9)));
    p.addCurve(new Point(X(0.62), Y(0.04)), new Point(X(0.42), Y(0.78)), new Point(X(0.42), Y(0.22)));
    p.closeSubpath();
    ctx.addPath(p);
    ctx.fillPath();
  }
}

// Draws one ring. Returns an image.
function ringImage(item, size, allDone) {
  const c = CONFIG.colors;
  const h = item.habit, p = item.p;
  const ctx = new DrawContext();
  ctx.size = new Size(size, size);
  ctx.opaque = false;
  ctx.respectScreenScale = false; // images are already drawn at 3x, so this keeps taps quick
  const lw = Math.max(4, size * 0.1);
  const r = size / 2 - lw / 2 - size * 0.06;
  const cx = size / 2, cy = size / 2;
  const track = allDone ? c.allDoneTrack : c.track;
  const doneCol = allDone ? c.allDoneRing : (h.doneColor || c.done);

  if (p.done && !allDone) {
    // soft glow behind a completed ring
    strokeArc(ctx, cx, cy, r, 0, 360, c.doneGlow, lw * 2.1, false, 0.16);
    strokeArc(ctx, cx, cy, r, 0, 360, c.doneGlow, lw * 1.55, false, 0.22);
  }

  if (h.type === "group") {
    const parts = h.parts || [];
    const n = Math.max(1, parts.length);
    const span = 360 / n;
    // equal gaps, measured along the ring, including the round caps
    const gapDeg = n > 1 ? 10 : 0;
    for (let i = 0; i < n; i++) {
      const a0 = -90 + i * span + gapDeg / 2;
      const a1 = -90 + (i + 1) * span - gapDeg / 2;
      const on = p.flags && p.flags[i];
      if (on && p.done) gradientArc(ctx, cx, cy, r, a0, a1, allDone ? c.allDoneRing : c.doneStart, doneCol, lw, true);
      else if (on) gradientArc(ctx, cx, cy, r, a0, a1, c.progressStart, c.progressEnd, lw, true);
      else strokeArc(ctx, cx, cy, r, a0, a1, track, lw, true);
    }
  } else {
    strokeArc(ctx, cx, cy, r, 0, 360, track, lw, false);
    if (p.fraction >= 0.999) gradientArc(ctx, cx, cy, r, 0, 360, allDone ? c.allDoneRing : c.doneStart, doneCol, lw, false);
    else if (p.fraction > 0) gradientArc(ctx, cx, cy, r, -90, -90 + 360 * p.fraction, c.progressStart, h.color || c.progressEnd, lw, true);
  }

  const icon = h.icon;
  const iconU = size * 0.17;
  const hasIcon = !!icon;
  if (hasIcon) drawIcon(ctx, icon, cx - iconU / 2, cy - size * 0.31, iconU, p.done ? doneCol : c.muted);

  let main = "";
  if (h.type === "counter") main = String(p.count);
  else if (h.type === "group") main = p.count + "/" + p.goal;
  else main = p.done ? "✓" : "–";
  const mainSize = h.type === "group" ? size * 0.22 : size * 0.27;
  const sub = h.type === "counter" ? "of " + p.goal + (h.unit || "") : "";
  const shift = hasIcon ? size * 0.07 : 0;
  const numColor = p.done ? doneCol : c.text;
  drawCentered(ctx, main, cx, cy + shift - (sub ? size * 0.04 : 0), Font.heavyRoundedSystemFont(mainSize), numColor);
  if (sub) drawCentered(ctx, sub, cx, cy + shift + size * 0.19, Font.semiboldSystemFont(size * 0.115), allDone ? "#F4DDE3" : c.muted);
  return ctx.getImage();
}

function flameImage(size, bright) {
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
  ctx.setFillColor(new Color(bright ? CONFIG.colors.flameBright : CONFIG.colors.flame));
  ctx.fillPath();
  return ctx.getImage();
}

// Soft glow image used as the widget background.
function backgroundImage(wpt, hpt, allDone) {
  const c = CONFIG.colors;
  const scale = 2;
  const W = Math.round(wpt * scale), H = Math.round(hpt * scale);
  const ctx = new DrawContext();
  ctx.size = new Size(W, H);
  ctx.opaque = true;
  const top = hexToRgb(allDone ? c.allDoneTop : c.backgroundTop);
  const bot = hexToRgb(allDone ? c.allDoneBottom : c.backgroundBottom);
  const glow = hexToRgb(c.glow);
  const rows = 48;
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    let rgb = top.map((v, k) => v + (bot[k] - v) * t);
    if (!allDone) {
      // glow strongest at the top middle, fading down
      const g = Math.pow(1 - t, 2.2) * 0.32;
      rgb = rgb.map((v, k) => v + (glow[k] - v) * g);
    }
    const hex = "#" + rgb.map(v => { const x = Math.round(v); return (x < 16 ? "0" : "") + x.toString(16); }).join("");
    ctx.setFillColor(new Color(hex));
    ctx.fillRect(new Rect(0, Math.floor(H * i / rows), W, Math.ceil(H / rows) + 1));
  }
  return ctx.getImage();
}

// ---------- widget ----------
function baseWidget(family, allDone) {
  const w = new ListWidget();
  const dims = { small: [158, 158], medium: [338, 158], large: [338, 354] };
  const d = dims[family] || dims.medium;
  w.backgroundImage = backgroundImage(d[0], d[1], allDone);
  return w;
}

function addHeader(w, data, today, opts, allDone) {
  const c = CONFIG.colors;
  const rec = data.days[today] || { values: {} };
  const s = summary(rec.values || {});
  const row = w.addStack();
  row.centerAlignContent();
  const flame = row.addImage(flameImage(opts.flame, allDone));
  flame.imageSize = new Size(opts.flame, opts.flame * 1.25);
  row.addSpacer(4);
  const st = row.addText(String(streak(data, today)));
  st.font = Font.boldSystemFont(opts.head);
  st.textColor = new Color(c.text);
  row.addSpacer(null);
  const title = row.addText(CONFIG.title);
  title.font = Font.semiboldSystemFont(opts.head * 0.9);
  title.textColor = new Color(c.label);
  row.addSpacer(null);
  const pct = row.addText(s.percent + "%");
  pct.font = Font.boldSystemFont(opts.head);
  pct.textColor = new Color(allDone ? "#FFFFFF" : overallColor(s.percent, s.allDone));
  if (CONFIG.showVersion) {
    row.addSpacer(5);
    const ver = row.addText("v" + VERSION);
    ver.font = Font.regularSystemFont(opts.head * 0.55);
    ver.textColor = new Color(allDone ? "#F4DDE3" : c.muted);
  }
  return s;
}

function label(stack, text, size) {
  const t = stack.addText(text);
  t.font = Font.semiboldSystemFont(size);
  t.textColor = new Color(CONFIG.colors.label);
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.5;
  return t;
}

function setTap(stack, id, title) {
  if (typeof stack.setAction === "function") stack.setAction(title, { id });
}

function prayerLetters(col, item, size, interactive, allDone) {
  const c = CONFIG.colors;
  const parts = item.habit.parts || [];
  const row = col.addStack();
  row.centerAlignContent();
  parts.forEach((part, i) => {
    const cell = row.addStack();
    cell.setPadding(1, 2, 1, 2);
    const on = item.p.flags && item.p.flags[i];
    const t = cell.addText(part.short);
    t.font = Font.boldSystemFont(size);
    t.textColor = new Color(on ? (allDone ? "#FFFFFF" : c.done) : (allDone ? "#E8B9C5" : c.letterOff));
    if (interactive) setTap(cell, item.habit.id + ":" + part.id, part.label);
  });
}

function minusButton(col, item, size) {
  const minus = col.addStack();
  minus.setPadding(0, 8, 0, 8);
  const mt = minus.addText("−");
  mt.font = Font.boldSystemFont(size);
  mt.textColor = new Color("#FFFFFF");
  setTap(minus, item.habit.id + ":minus", "Remove one");
}

// Every column has the same three slots: ring, label, footer.
// The footer holds the minus for counters or the prayer letters, so all rings and labels line up.
function habitColumn(parent, item, ringSize, labelSize, interactive, footer, allDone) {
  const col = parent.addStack();
  col.layoutVertically();
  col.centerAlignContent();
  // The ring and label are their own tap area. It must not contain the minus or prayer letters,
  // because a tap area with other controls inside it can stop responding.
  const main = col.addStack();
  main.layoutVertically();
  main.centerAlignContent();
  const img = main.addImage(ringImage(item, ringSize * 3, allDone));
  img.imageSize = new Size(ringSize, ringSize);
  main.addSpacer(4);
  label(main, item.habit.label, labelSize);
  if (footer) {
    col.addSpacer(2);
    const foot = col.addStack();
    foot.centerAlignContent();
    if (interactive && item.habit.type === "counter") minusButton(foot, item, labelSize * 1.25);
    else if (item.habit.type === "group") prayerLetters(foot, item, labelSize * 0.95, interactive, allDone);
    else {
      foot.addSpacer(Math.round(labelSize * 1.5));
    }
  }
  if (interactive) setTap(main, item.habit.id, item.habit.label);
  return col;
}

function ringSizeFor(family, n) {
  if (family === "small") return n > 4 ? 34 : 42;
  if (family === "medium") return n >= 6 ? 44 : n === 5 ? 50 : 60;
  return n >= 6 ? 46 : n === 5 ? 54 : 64;
}

function buildWidget(data, today, family) {
  const s0 = summary((data.days[today] || {}).values || {});
  const allDone = s0.allDone;
  const w = baseWidget(family, allDone);
  const n = s0.items.length;

  if (family === "small") {
    w.setPadding(10, 8, 8, 8);
    addHeader(w, data, today, { flame: 10, head: 12 }, allDone);
    w.addSpacer(5);
    const items = s0.items;
    const perRow = items.length > 4 ? 3 : 2;
    const ring = ringSizeFor("small", items.length);
    for (let r = 0; r < items.length; r += perRow) {
      const row = w.addStack();
      row.topAlignContent();
      row.addSpacer(null);
      for (let k = r; k < Math.min(items.length, r + perRow); k++) {
        habitColumn(row, items[k], ring, 7, false, false, allDone);
        if (k < Math.min(items.length, r + perRow) - 1) row.addSpacer(6);
      }
      row.addSpacer(null);
      if (r + perRow < items.length) w.addSpacer(3);
    }
    return w;
  }

  if (family === "large" || family === "extraLarge" || family === "extraLargePortrait") {
    w.setPadding(14, 14, 14, 14);
    const s = addHeader(w, data, today, { flame: 15, head: 17 }, allDone);
    w.addSpacer(12);
    const row = w.addStack();
    row.topAlignContent();
    row.addSpacer(null);
    const ring = ringSizeFor("large", n);
    s.items.forEach((it, i) => {
      habitColumn(row, it, ring, n >= 6 ? 8 : 10, true, true, allDone);
      if (i < s.items.length - 1) row.addSpacer(n >= 5 ? 6 : 12);
    });
    row.addSpacer(null);
    w.addSpacer(14);

    for (const counter of s.items.filter(it => it.habit.type === "counter")) {
      const wr = w.addStack();
      wr.centerAlignContent();
      const unit = counter.habit.unit || "";
      label(wr, counter.habit.label + "  " + counter.p.count + " / " + counter.p.goal + unit, 12);
      wr.addSpacer(null);
      const minus = wr.addStack();
      minus.setPadding(4, 14, 4, 14);
      minus.backgroundColor = new Color(CONFIG.colors.chip);
      minus.cornerRadius = 10;
      const mt = minus.addText("−");
      mt.font = Font.boldSystemFont(16);
      mt.textColor = new Color(CONFIG.colors.text);
      setTap(minus, counter.habit.id + ":minus", "Remove");
      wr.addSpacer(8);
      const plus = wr.addStack();
      plus.setPadding(4, 14, 4, 14);
      plus.backgroundColor = new Color(CONFIG.colors.chip);
      plus.cornerRadius = 10;
      const pt = plus.addText("+");
      pt.font = Font.boldSystemFont(16);
      pt.textColor = new Color(CONFIG.colors.text);
      setTap(plus, counter.habit.id, "Add");
      w.addSpacer(8);
    }

    const group = s.items.find(it => it.habit.type === "group");
    if (group) {
      w.addSpacer(4);
      const gr = w.addStack();
      gr.centerAlignContent();
      (group.habit.parts || []).forEach((part, i) => {
        const on = group.p.flags[i];
        const chip = gr.addStack();
        chip.layoutVertically();
        chip.centerAlignContent();
        chip.setPadding(8, 6, 8, 6);
        chip.backgroundColor = new Color(on ? CONFIG.colors.chipOn : CONFIG.colors.chip);
        chip.cornerRadius = 10;
        const t = chip.addText(part.label);
        t.font = Font.semiboldSystemFont(11);
        t.textColor = new Color("#FFFFFF");
        t.lineLimit = 1;
        t.minimumScaleFactor = 0.6;
        setTap(chip, group.habit.id + ":" + part.id, part.label);
        if (i < group.habit.parts.length - 1) gr.addSpacer(6);
      });
    }
    w.addSpacer(null);
    return w;
  }

  // medium (default): all habits in one row
  w.setPadding(11, 12, 8, 12);
  const s = addHeader(w, data, today, { flame: 13, head: 15 }, allDone);
  w.addSpacer(7);
  const row = w.addStack();
  row.topAlignContent();
  const ring = ringSizeFor("medium", n);
  const labelSize = n >= 6 ? 7.5 : n === 5 ? 8.5 : 10;
  s.items.forEach((it, i) => {
    habitColumn(row, it, ring, labelSize, true, true, allDone);
    if (i < s.items.length - 1) row.addSpacer(null);
  });
  return w;
}

function messageWidget(text) {
  const w = baseWidget("medium", false);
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

  if (action) changed = applyAction(data, today, action, !!(args.widgetAction && args.widgetAction.id));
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
