/*
 * JS port of the Kotlin core in android/.../opendive/app
 * (Snapshot.find, RulePlanner, ActionParser/MiniJson) — kept behaviourally
 * identical so the web simulator exercises the same logic the APK runs.
 * Runs in the browser (window.Planner) and under Node for tests.
 */
(function (global) {
  "use strict";

  function labelOf(n) { return (n.text || n.desc || "").trim(); }
  function isSearchBox(n) {
    if (!n.editable) return false;
    const hay = (labelOf(n) + " " + (n.className || "")).toLowerCase();
    return hay.includes("search") || (n.className || "").endsWith("EditText");
  }

  // Port of ScreenSnapshot.find — same scoring as Kotlin.
  function findNode(snap, query) {
    const q = (query || "").trim().toLowerCase();
    if (!q) return null;
    const words = q.split(/\s+/).filter((w) => w.length > 1);
    const screenArea = Math.max(1, snap.screenWidth || 1080) * Math.max(1, snap.screenHeight || 1920);
    let best = null, bestScore = 0;
    for (const n of snap.nodes) {
      if (n.enabled === false) continue;
      const label = labelOf(n).toLowerCase();
      if (!label && !n.clickable && !n.editable) continue;
      let score = 0;
      if (label === q) score = 100;
      else if (label.startsWith(q)) score = 70;
      else if (label.includes(q)) score = 60;
      else if (words.length && words.every((w) => label.includes(w))) score = 45;
      else if (words.length && words.some((w) => label.includes(w))) score = 20;
      if (!score) continue;
      if (n.clickable) score += 8;
      if (n.editable) score += 4;
      const area = Math.max(1, n.w || 0) * Math.max(1, n.h || 0);
      if (area > screenArea / 2) score -= 15;
      if (score > bestScore) { bestScore = score; best = n; }
    }
    return best;
  }

  function promptText(snap, maxNodes) {
    maxNodes = maxNodes || 60;
    // v0.7 text-first: interactive nodes win the budget, indices stay original.
    const rank = (n) => (n.editable ? 4 : 0) + (n.clickable ? 2 : 0) + (labelOf(n) ? 1 : 0);
    const interesting = snap.nodes.map((n, i) => i).filter((i) => rank(snap.nodes[i]) > 0);
    const shown = interesting.slice().sort((a, b) => rank(snap.nodes[b]) - rank(snap.nodes[a]))
      .slice(0, maxNodes).sort((a, b) => a - b);
    let out = "app=" + (snap.packageName || "?") +
      " screen=" + (snap.screenWidth || 1080) + "x" + (snap.screenHeight || 1920) + "\n";
    shown.forEach((i) => {
      const n = snap.nodes[i];
      out += i + ': "' + labelOf(n).slice(0, 60) + '"';
      const cls = (n.className || "").split(".").pop();
      if (cls) out += " [" + cls + "]";
      if (n.clickable) out += " tap";
      if (n.editable) out += " type";
      if (n.scrollable) out += " scroll";
      if (n.focused) out += " *focused";
      out += " @(" + (n.x || 0) + "," + (n.y || 0) + ")\n";
    });
    if (interesting.length > maxNodes) out += "... " + (interesting.length - maxNodes) + " more interactive nodes\n";
    else if (snap.nodes.length > shown.length) out += "(+" + (snap.nodes.length - shown.length) + " decorative nodes omitted)\n";
    return out;
  }

  function cleanTarget(s) {
    let t = (s || "").trim();
    if (t.endsWith(".")) t = t.slice(0, -1);
    if (t.toLowerCase().endsWith(" please")) t = t.slice(0, -7);
    t = t.trim().replace(/^["']+|["']+$/g, "");
    if (t.toLowerCase().startsWith("the ")) t = t.slice(4);
    return t.trim();
  }

  function answerFromScreen(question, snap) {
    const stop = new Set(["what", "where", "when", "who", "why", "how", "which", "is", "are", "the", "a", "an", "in", "on", "of", "to", "do", "does", "can", "i", "me", "my", "please", "find", "show"]);
    const words = question.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !stop.has(w));
    if (!words.length) return "";
    const hits = [...new Set(snap.nodes.map(labelOf).filter((l) => {
      const ll = l.toLowerCase();
      return ll && words.some((w) => ll.includes(w));
    }))].slice(0, 5);
    return hits.join(" · ");
  }

  const PROGRESS = new Set(["OPEN_APP", "TAP", "TAP_XY", "TYPE", "TYPE_AND_SEARCH"]);

  function effectiveSegment(goal, history) {
    const segments = goal.split(/\s+(?:and then|then)\s+|\s+and\s+|,\s+/).map((s) => s.trim()).filter(Boolean);
    if (segments.length <= 1) return goal;
    const progress = history.filter((h) => PROGRESS.has(h.action.kind)).length;
    return segments[Math.min(progress, segments.length - 1)];
  }

  // Port of RulePlanner.decide.
  function ruleDecide(goal, snap, history) {
    history = history || [];
    const raw = (goal || "").trim().replace(/\s+/g, " ");
    if (!raw) return null;
    const g = effectiveSegment(raw, history);
    const lower = g.toLowerCase();
    const alreadyTapped = (label) => history.some((h) => h.action.kind === "TAP" && (h.action.target || "").toLowerCase() === label.toLowerCase());
    const alreadyOpened = (app) => history.some((h) => h.action.kind === "OPEN_APP" && (h.action.target || "").toLowerCase() === app.toLowerCase());
    const A = (kind, extra) => Object.assign({ kind, target: "", text: "", x: 0, y: 0, ms: 700, direction: "down", answer: "", reason: "", index: -1 }, extra || {});

    if (lower === "back" || lower === "go back" || lower === "press back") return A("BACK");
    if (lower === "home" || lower === "go home" || lower === "go to home") return A("HOME");
    if (lower === "scroll up" || lower === "scroll down" || lower === "scroll")
      return A("SCROLL", { direction: lower.includes("up") ? "up" : "down" });
    if (lower === "wait" || lower === "wait a bit") return A("WAIT");

    let m = g.match(/^(open|launch|start|go to|take me to)\s+(.+)$/i);
    if (m) {
      const app = cleanTarget(m[2]);
      if (app && !alreadyOpened(app)) return A("OPEN_APP", { target: app });
    }

    m = g.match(/^(?:search(?: for| and tap)?|find|look for|google)\s+(.+)$/i);
    if (m) {
      const q = cleanTarget(m[1]);
      if (!q) return null;
      if (history.some((h) => h.action.kind === "TYPE_AND_SEARCH" && (h.action.text || "").toLowerCase() === q.toLowerCase())) return null;
      const hit = findNode(snap, q);
      if (hit && !hit.editable && !alreadyTapped(labelOf(hit))) {
        const l = labelOf(hit).toLowerCase();
        if (l === q.toLowerCase() || l.includes(q.toLowerCase())) return A("TAP", { target: labelOf(hit) });
      }
      return A("TYPE_AND_SEARCH", { text: q });
    }

    m = g.match(/^(type|write|enter|input)\s+(.+)$/i);
    if (m) {
      const text = m[2].trim().replace(/^["']+|["']+$/g, "");
      if (text) return A("TYPE", { text });
    }

    m = g.match(/^(tap|click|press|select|hit|choose)\s+(?:on\s+|the\s+)?(.+)$/i);
    if (m) {
      const t = cleanTarget(m[2]);
      if (!t) return null;
      const hit = findNode(snap, t);
      if (hit) {
        if (alreadyTapped(labelOf(hit))) return null;
        return A("TAP", { target: labelOf(hit) });
      }
      if (alreadyTapped(t)) return null;
      return A("TAP", { target: t });
    }

    // --- recipes: take a photo / set a timer / flashlight (mirror of Kotlin) ---
    {
      const tappedL = (label) => history.some((h) => h.action.kind === "TAP" && (h.action.target || "").toLowerCase() === label.toLowerCase());
      const openedL = (app) => history.some((h) => h.action.kind === "OPEN_APP" && (h.action.target || "").toLowerCase() === app.toLowerCase());
      if ((lower.includes("photo") || lower.includes("selfie") || lower.includes("picture")) &&
          (lower.includes("take") || lower.includes("snap") || lower.includes("selfie"))) {
        const shutter = ["Take photo", "Shutter", "Capture"].map((cand) => {
          const c = cand.toLowerCase();
          return snap.nodes.find((n) => {
            const l = labelOf(n).toLowerCase();
            const d = (n.desc || "").toLowerCase();
            return l === c || l.includes(c) || d === c || d.includes(c);
          });
        }).find(Boolean);
        if (shutter) {
          return tappedL(labelOf(shutter))
            ? A("DONE", { answer: "Photo taken 📸" })
            : A("TAP", { target: labelOf(shutter) });
        }
        if (!openedL("Camera")) return A("OPEN_APP", { target: "Camera" });
        return null;
      }
      const tm = lower.match(/(\d+)\s*(minutes?|mins?|seconds?|secs?|hours?|hrs?)\s+(?:timer|alarm)/) ||
                 lower.match(/timer\s+(?:for\s+)?(\d+)\s*(minutes?|mins?|seconds?|secs?|hours?|hrs?)/);
      if (tm) {
        const amount = parseInt(tm[1], 10);
        const unit = tm[2];
        const totalSec = unit.startsWith("h") ? amount * 3600 : unit.startsWith("s") ? amount : amount * 60;
        if (totalSec > 0) {
          const pad2 = (n) => String(n).padStart(2, "0");
          const h = Math.floor(totalSec / 3600), mm = Math.floor((totalSec % 3600) / 60), ss = totalSec % 60;
          const formatted = h > 0 ? h + ":" + pad2(mm) + ":" + pad2(ss) : pad2(mm) + ":" + pad2(ss);
          if (history.some((x) => x.action.kind === "TYPE" && x.action.text === formatted)) {
            const start = findNode(snap, "Start");
            if (!start) return null;
            return tappedL(labelOf(start))
              ? A("DONE", { answer: "Timer started ⏱" })
              : A("TAP", { target: labelOf(start) });
          }
          const chip = snap.nodes.find((n) => {
            const l = labelOf(n).toLowerCase();
            return l === amount + " min" || l === amount + " minute" || l === amount + " minutes" || l === amount + ":00";
          });
          if (chip && !tappedL(labelOf(chip))) return A("TAP", { target: labelOf(chip) });
          const tab = findNode(snap, "Timer");
          if (tab && !tappedL(labelOf(tab))) return A("TAP", { target: labelOf(tab) });
          if (snap.nodes.some((n) => n.editable)) return A("TYPE", { text: formatted });
          if (!openedL("Clock")) return A("OPEN_APP", { target: "Clock" });
          return null;
        }
      }
      if ((lower.includes("flashlight") || lower.includes("torch")) &&
          (lower.includes("turn on") || lower.includes("switch on") || lower.includes("toggle") || lower.includes("open"))) {
        const tile = findNode(snap, "Flashlight") || findNode(snap, "Torch");
        if (tile) {
          return tappedL(labelOf(tile))
            ? A("DONE", { answer: "Flashlight toggled 🔦" })
            : A("TAP", { target: labelOf(tile) });
        }
        return A("EXPAND_QUICK_SETTINGS");
      }
    }

    if (/^(turn on|turn off|toggle)\s+/i.test(g)) {
      const t = cleanTarget(g.replace(/^(turn on|turn off|toggle)\s+/i, "").toLowerCase());
      const hit = findNode(snap, t);
      if (hit && !alreadyTapped(labelOf(hit))) return A("TAP", { target: labelOf(hit) });
      const s = findNode(snap, "settings");
      if (s && !alreadyOpened("Settings")) return A("OPEN_APP", { target: "Settings" });
      return null;
    }

    const isQuestion = /^(what|where|when|who|why|how|which|is|are|do|does|can)\b/i.test(g);
    const bare = cleanTarget(g.replace(/\?$/, "").trim());
    const node = findNode(snap, bare);
    if (node) {
      const l = labelOf(node).toLowerCase();
      const b = bare.toLowerCase();
      const strong = l === b || l.includes(b) || (l.length >= 2 && b.includes(l));
      if (isQuestion && !(strong && (node.clickable || node.editable)))
        return A("DONE", { answer: answerFromScreen(g, snap) || ("I can see: " + labelOf(node)) });
      if (alreadyTapped(labelOf(node)))
        return A("DONE", { answer: answerFromScreen(g, snap) || ('Done: tapped "' + labelOf(node) + '".') });
      return A("TAP", { target: labelOf(node) });
    }
    if (isQuestion) {
      const ans = answerFromScreen(g, snap);
      if (ans) return A("DONE", { answer: ans });
    }
    return null;
  }

  // Port of MiniJson.parseFlatObject (balanced-brace extraction + flat parse).
  function extractObject(src) {
    const start = src.indexOf("{");
    if (start < 0) return null;
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < src.length; i++) {
      const c = src[i];
      if (inStr) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
    }
    return null;
  }

  function parseFlatObject(src) {
    const s = extractObject(src);
    if (!s) return null;
    let i = 0;
    const skipWs = () => { while (i < s.length && /\s/.test(s[i])) i++; };
    function parseString() {
      if (s[i] !== '"') return null;
      i++;
      let out = "";
      while (i < s.length) {
        const c = s[i++];
        if (c === '"') return out;
        if (c === "\\") {
          if (i >= s.length) return null;
          const e = s[i++];
          if (e === "n") out += "\n";
          else if (e === "t") out += "\t";
          else if (e === "r") out += "\r";
          else if (e === "u") { out += String.fromCharCode(parseInt(s.slice(i, i + 4), 16)); i += 4; }
          else out += e;
        } else out += c;
      }
      return null;
    }
    skipWs();
    if (s[i] !== "{") return null;
    i++;
    const out = {};
    while (true) {
      skipWs();
      if (s[i] === "}") { i++; break; }
      const key = parseString();
      if (key === null) return null;
      skipWs();
      if (s[i] !== ":") return null;
      i++; skipWs();
      let value;
      if (s[i] === '"') { value = parseString(); if (value === null) return null; }
      else if (s.startsWith("true", i)) { i += 4; value = true; }
      else if (s.startsWith("false", i)) { i += 5; value = false; }
      else if (s.startsWith("null", i)) { i += 4; value = ""; }
      else {
        const start = i;
        while (i < s.length && /[0-9eE+\-.]/.test(s[i])) i++;
        value = parseFloat(s.slice(start, i));
        if (Number.isNaN(value)) return null;
      }
      out[key] = value;
      skipWs();
      if (s[i] === ",") { i++; continue; }
      if (s[i] === "}") { i++; break; }
      return null;
    }
    return out;
  }

  // Port of ActionParser.parse.
  function parseAction(raw) {
    const m = parseFlatObject(raw || "");
    if (!m) return null;
    const str = (k) => (typeof m[k] === "string" ? m[k] : "");
    const num = (k) => (typeof m[k] === "number" ? Math.trunc(m[k]) : 0);
    const A = (kind, extra) => Object.assign({ kind, target: "", text: "", x: 0, y: 0, ms: 700, direction: "down", answer: "", reason: "", index: -1 }, extra || {});
    switch (str("action").toLowerCase().trim()) {
      case "tap": case "click": case "press": case "select": {
        const t = str("target") || str("text");
        const idx = ("index" in m) ? num("index") : -1;
        if (t) return A("TAP", { target: t, index: idx });
        if (idx >= 0) return A("TAP", { index: idx });
        if (!num("x") && !num("y")) return null;
        return A("TAP_XY", { x: num("x"), y: num("y") });
      }
      case "long_press": case "longpress": case "hold": {
        const t = str("target") || str("text");
        const idx = ("index" in m) ? num("index") : -1;
        if (t || idx >= 0) return A("LONG_PRESS", { target: t, index: idx });
        return A("LONG_PRESS", { x: num("x"), y: num("y") });
      }
      case "wait_for": case "wait_until": case "wait_for_text":
        return A("WAIT_FOR", { target: str("text") || str("target"), ms: Math.min(10000, Math.max(0, num("ms"))) });
      case "tap_xy": case "tap_at": return A("TAP_XY", { x: num("x"), y: num("y") });
      case "type": case "type_text": case "set_text": return A("TYPE", { text: str("text") || str("target") });
      case "type_and_search": case "search": case "search_and_tap": return A("TYPE_AND_SEARCH", { text: str("text") || str("target") });
      case "open_app": case "open": case "launch": return A("OPEN_APP", { target: str("app") || str("target") || str("text") });
      case "scroll": return A("SCROLL", { direction: str("direction") || "down" });
      case "swipe": return A("SWIPE", { direction: str("direction") || "down" });
      case "expand_quick_settings": case "quick_settings": case "open_quick_settings": return A("EXPAND_QUICK_SETTINGS");
      case "back": return A("BACK");
      case "home": return A("HOME");
      case "wait": { const ms = Math.min(5000, Math.max(100, num("ms"))) || 800; return A("WAIT", { ms }); }
      case "done": case "answer": case "finish": return A("DONE", { answer: str("answer") || str("text") || str("target") });
      case "stop": case "give_up": case "cannot": return A("STOP", { reason: str("reason") || str("answer") || "model stopped" });
      default: return null;
    }
  }

  // Port of ActionParser.parsePlan (v0.5): {think, expect, actions:[...]} with single-action fallback.
  function extractStringField(src, field) {
    const key = '"' + field + '"';
    const k = src.indexOf(key);
    if (k < 0) return "";
    const colon = src.indexOf(":", k + key.length);
    if (colon < 0) return "";
    let i = colon + 1;
    while (i < src.length && /\s/.test(src[i])) i++;
    if (src[i] !== '"') return "";
    i++;
    let out = "";
    while (i < src.length) {
      const c = src[i++];
      if (c === '"') return out.trim();
      if (c === "\\") { if (i < src.length) { const e = src[i++]; out += e === "n" ? "\n" : e === "t" ? "\t" : e === "r" ? "\r" : e; } }
      else out += c;
    }
    return "";
  }

  function parsePlan(raw) {
    raw = raw || "";
    const think = extractStringField(raw, "think");
    const expect = extractStringField(raw, "expect");
    const arrStart = raw.indexOf('"actions"');
    if (arrStart >= 0) {
      const bracket = raw.indexOf("[", arrStart);
      if (bracket >= 0) {
        const actions = [];
        let i = bracket + 1;
        while (i < raw.length && actions.length < 6) {
          const objStart = raw.indexOf("{", i);
          if (objStart < 0) break;
          const obj = extractObject(raw.slice(objStart));
          if (!obj) break;
          const a = parseAction(obj);
          if (a) actions.push(a);
          i = objStart + obj.length;
          const close = raw.indexOf("]", i);
          const nextObj = raw.indexOf("{", i);
          if (close >= 0 && (nextObj < 0 || close < nextObj)) break;
        }
        if (actions.length) return { actions, think, expect };
      }
    }
    const single = parseAction(raw);
    return { actions: single ? [single] : [], think, expect };
  }

  // Port of ModelPlanner.resolveIndex: ground an index tap on the snapshot nodes.
  function resolveIndex(a, snap) {
    if (!a || a.index < 0) return a;
    if (a.kind !== "TAP" && a.kind !== "LONG_PRESS") return a;
    const node = (snap.nodes || [])[a.index];
    if (!node) return a;
    const label = labelOf(node);
    if (label && !a.target) return Object.assign({}, a, { target: label, index: -1 });
    return Object.assign({}, a, {
      kind: a.kind === "LONG_PRESS" ? "LONG_PRESS" : "TAP_XY",
      x: node.x || 0, y: node.y || 0, index: -1,
    });
  }

  // Port of RulePlanner.followUpOf (v0.8): "then/also/next ..." -> stripped goal or null.
  function followUpOf(goal) {
    const g = (goal || "").trim();
    const m = g.match(/^(?:and\s+then|then|also|next|after\s+that|followed\s+by)\s+/i);
    if (!m) return null;
    const rest = g.slice(m[0].length).trim();
    return rest.length >= 2 ? rest : null;
  }

  // Port of AgentBus.formatQueueChip (v0.9 pearl queue chip label).
  function queueChipText(goals, expanded) {
    if (!goals.length) return "";
    const trunc = (s, max) => (s.length <= max ? s : s.slice(0, max - 1) + "\u2026");
    if (!expanded) return "+" + goals.length + " queued \u00b7 next: " + trunc(goals[0], 26);
    let out = "+ Queue (" + goals.length + ")";
    goals.slice(0, 6).forEach((g, i) => { out += "\n" + (i + 1) + ". " + trunc(g, 34); });
    if (goals.length > 6) out += "\n+" + (goals.length - 6) + " more";
    return out;
  }

  function isStopCommand(goal) {
    const g = (goal || "").trim().toLowerCase();
    return g === "stop" || g === "cancel" || g === "never mind" || g === "nevermind" || g.startsWith("stop ");
  }

  function describe(a) {
    switch (a.kind) {
      case "TAP": return 'tap "' + a.target + '"';
      case "TAP_XY": return "tap (" + a.x + "," + a.y + ")";
      case "TYPE": return 'type "' + a.text + '"';
      case "TYPE_AND_SEARCH": return 'search "' + a.text + '"';
      case "OPEN_APP": return 'open app "' + a.target + '"';
      case "SCROLL": return "scroll " + a.direction;
      case "SWIPE": return "swipe " + a.direction;
      case "EXPAND_QUICK_SETTINGS": return "open quick settings";
      case "BACK": return "back";
      case "HOME": return "home";
      case "WAIT": return "wait " + a.ms + "ms";
      case "WAIT_FOR": return 'wait for "' + a.target + '"';
      case "LONG_PRESS": return 'long-press "' + a.target + '"';
      case "DONE": return "done: " + a.answer;
      case "STOP": return "stop: " + a.reason;
      default: return "nothing";
    }
  }

  const api = {
    labelOf, isSearchBox, findNode, promptText, cleanTarget,
    answerFromScreen, ruleDecide, parseAction, parsePlan, parseFlatObject, resolveIndex,
    isStopCommand, followUpOf, queueChipText, describe, effectiveSegment,
    SYSTEM_PROMPT:
      "You are the brain of OpenDive, an agent that operates an Android phone. " +
      "You see a text snapshot of the screen: numbered nodes with label, type, and centre coordinates. " +
      "Reply with ONE plan JSON object, no prose, no markdown:\n" +
      "{\"think\":\"<one short sentence>\",\"expect\":\"<label visible AFTER>\",\"actions\":[{...},{...}]}\n" +
      "Actions: {\"action\":\"tap\",\"index\":<node number>} (preferred), " +
      "{\"action\":\"tap\",\"target\":\"<exact label>\"}, {\"action\":\"tap_xy\",\"x\":<int>,\"y\":<int>}, " +
      "{\"action\":\"long_press\",\"index\":<n>}, {\"action\":\"type\",\"text\":\"...\"}, " +
      "{\"action\":\"type_and_search\",\"text\":\"...\"}, {\"action\":\"open_app\",\"app\":\"...\"}, " +
      "{\"action\":\"scroll\",\"direction\":\"up\"|\"down\"}, {\"action\":\"wait_for\",\"text\":\"<label>\"}, " +
      "{\"action\":\"back\"}, {\"action\":\"home\"}, {\"action\":\"expand_quick_settings\"}, " +
      "{\"action\":\"done\",\"answer\":\"...\"}, {\"action\":\"stop\",\"reason\":\"...\"}\n" +
      "Rules: 1-4 predictable actions per plan. Prefer index taps. Do NOT invent labels that are not visible. " +
      "Never tap pay/buy/subscribe/transfer controls. Set expect to a label your actions should reveal — it is verified. " +
      "If MEMORY warns of a failed expectation, choose a different approach. " +
      "If the goal is already achieved, reply done."
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.Planner = api;
})(typeof window !== "undefined" ? window : globalThis);
