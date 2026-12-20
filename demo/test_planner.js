/* Node tests mirroring the Kotlin CoreTest cases. Run: node demo/test_planner.js */
"use strict";
const assert = require("assert");
const P = require("./planner.js");

const clock = {
  packageName: "com.android.deskclock", screenWidth: 1080, screenHeight: 1920,
  nodes: [
    { text: "Clock", x: 100, y: 100, w: 100, h: 100 },
    { text: "Alarm", x: 200, y: 400, w: 200, h: 80, clickable: true },
    { text: "Timer", x: 540, y: 400, w: 200, h: 80, clickable: true },
    { text: "Stopwatch", x: 880, y: 400, w: 200, h: 80, clickable: true },
    { text: "World Clock", x: 300, y: 700, w: 200, h: 80, clickable: true },
    { text: "00:00", x: 540, y: 900, w: 300, h: 80 },
    { text: "", desc: "Settings", x: 980, y: 100, w: 80, h: 80, clickable: true },
  ],
};
const searchScr = {
  packageName: "com.example.food", screenWidth: 1080, screenHeight: 1920,
  nodes: [
    { text: "Search restaurants", desc: "Search box", className: "android.widget.EditText", editable: true, x: 540, y: 200, w: 900, h: 100 },
    { text: "Ramen-ya · ₹300", x: 400, y: 500, w: 500, h: 90 },
  ],
};

let passed = 0;
function check(name, fn) { fn(); passed++; console.log("ok -", name); }

check("open app rule", () => {
  const a = P.ruleDecide("open Clock", clock, []);
  assert.strictEqual(a.kind, "OPEN_APP"); assert.strictEqual(a.target, "Clock");
});
check("tap finds Timer not World Clock", () => {
  const a = P.ruleDecide("tap Timer", clock, []);
  assert.strictEqual(a.kind, "TAP"); assert.strictEqual(a.target, "Timer");
});
check("search types query", () => {
  const a = P.ruleDecide("search for ramen near me", searchScr, []);
  assert.strictEqual(a.kind, "TYPE_AND_SEARCH"); assert.strictEqual(a.text, "ramen near me");
});
check("type rule", () => {
  const a = P.ruleDecide("type hello world", searchScr, []);
  assert.strictEqual(a.kind, "TYPE"); assert.strictEqual(a.text, "hello world");
});
check("back/home", () => {
  assert.strictEqual(P.ruleDecide("go back", clock, []).kind, "BACK");
  assert.strictEqual(P.ruleDecide("go home", clock, []).kind, "HOME");
});
check("answerFromScreen", () => {
  assert.ok(P.answerFromScreen("where is the timer?", clock).includes("Timer"));
});
check("stop words", () => {
  assert.ok(P.isStopCommand("stop")); assert.ok(!P.isStopCommand("open Stopwatch"));
});
check("compound open then tap", () => {
  const h = [{ action: { kind: "OPEN_APP", target: "Clock" } }];
  const a = P.ruleDecide("open Clock and tap Timer", clock, h);
  assert.strictEqual(a.kind, "TAP"); assert.strictEqual(a.target, "Timer");
});
check("repeated tap falls through", () => {
  const h = [{ action: { kind: "TAP", target: "Timer" } }];
  assert.strictEqual(P.ruleDecide("tap Timer", clock, h), null);
});
check("find by content-desc + exact beats contains", () => {
  assert.strictEqual(P.labelOf(P.findNode(clock, "settings")), "Settings");
  assert.strictEqual(P.labelOf(P.findNode(clock, "Timer")), "Timer");
});
check("find ignores disabled", () => {
  const s = { nodes: [{ text: "Timer", clickable: true, enabled: false }] };
  assert.strictEqual(P.findNode(s, "Timer"), null);
});
check("parse tap / fenced json / done / garbage", () => {
  assert.strictEqual(P.parseAction('{"action":"tap","target":"Timer"}').target, "Timer");
  assert.strictEqual(P.parseAction('Sure!\n```json\n{"action":"open_app","app":"Clock"}\n```').kind, "OPEN_APP");
  assert.ok(P.parseAction('{"action":"done","answer":"Cheapest ramen is Ramen-ya at ₹300"}').answer.includes("₹"));
  assert.strictEqual(P.parseAction("I think you should tap it"), null);
  assert.strictEqual(P.parseAction('{"action":"type","text":"say \\"hi\\""}').text, 'say "hi"');
});
check("question answered, not tapped, on weak word match", () => {
  const menu = { packageName: "com.example.food", screenWidth: 1080, screenHeight: 1920, nodes: [
    { text: "Ramen-ya", x: 100, y: 100, w: 300, h: 80 },
    { text: "Ramen · ₹300 · 4.6★", x: 300, y: 300, w: 500, h: 80 },
    { text: "Cheapest ramen on this menu: ₹300", x: 500, y: 500, w: 800, h: 90 },
    { text: "Choose ramen", x: 700, y: 700, w: 300, h: 90, clickable: true },
  ]};
  const a = P.ruleDecide("what is the cheapest ramen on this menu?", menu, []);
  assert.strictEqual(a.kind, "DONE");
  assert.ok(a.answer.includes("₹300"));
});
check("recipe: take a selfie opens Camera first", () => {
  const a = P.ruleDecide("take a selfie", clock, []);
  assert.strictEqual(a.kind, "OPEN_APP"); assert.strictEqual(a.target, "Camera");
});
check("recipe: selfie on home screen must not tap the Photos app", () => {
  const home = { packageName: "com.android.launcher", screenWidth: 1080, screenHeight: 1920, nodes: [
    { text: "Photos", desc: "Photos app", x: 880, y: 420, w: 240, h: 240, clickable: true },
    { text: "Clock", desc: "Clock app", x: 200, y: 420, w: 240, h: 240, clickable: true },
  ]};
  const a = P.ruleDecide("take a selfie", home, []);
  assert.strictEqual(a.kind, "OPEN_APP"); assert.strictEqual(a.target, "Camera");
});
check("recipe: selfie taps shutter on camera screen, then done", () => {
  const cam = { packageName: "com.android.camera", screenWidth: 1080, screenHeight: 1920, nodes: [
    { text: "Take photo", desc: "Shutter", x: 540, y: 1400, w: 300, h: 110, clickable: true },
  ]};
  const a = P.ruleDecide("take a selfie", cam, [{ action: { kind: "OPEN_APP", target: "Camera" } }]);
  assert.strictEqual(a.kind, "TAP"); assert.strictEqual(a.target, "Take photo");
  const b = P.ruleDecide("take a selfie", cam, [
    { action: { kind: "OPEN_APP", target: "Camera" } },
    { action: { kind: "TAP", target: "Take photo" } },
  ]);
  assert.strictEqual(b.kind, "DONE");
});
check("recipe: timer stages open clock -> tab -> type -> start", () => {
  const home = { packageName: "com.android.launcher", screenWidth: 1080, screenHeight: 1920, nodes: [{ text: "Home", x: 1, y: 1 }] };
  const a = P.ruleDecide("set a timer for 5 minutes", home, []);
  assert.strictEqual(a.kind, "OPEN_APP"); assert.strictEqual(a.target, "Clock");
  const b = P.ruleDecide("set a timer for 5 minutes", clock, [{ action: { kind: "OPEN_APP", target: "Clock" } }]);
  assert.strictEqual(b.kind, "TAP"); assert.strictEqual(b.target, "Timer");
  const timerScr = { packageName: "com.android.deskclock", screenWidth: 1080, screenHeight: 1920, nodes: [
    { text: "Timer", x: 430, y: 430, w: 220, h: 90, clickable: true },
    { text: "Duration", className: "android.widget.EditText", editable: true, x: 540, y: 700, w: 500, h: 100 },
    { text: "Start", x: 540, y: 1150, w: 300, h: 110, clickable: true },
  ]};
  const hist = [
    { action: { kind: "OPEN_APP", target: "Clock" } },
    { action: { kind: "TAP", target: "Timer" } },
  ];
  const c = P.ruleDecide("set a timer for 5 minutes", timerScr, hist);
  assert.strictEqual(c.kind, "TYPE"); assert.strictEqual(c.text, "05:00");
  const d = P.ruleDecide("set a timer for 5 minutes", timerScr, hist.concat([{ action: { kind: "TYPE", text: "05:00" } }]));
  assert.strictEqual(d.kind, "TAP"); assert.strictEqual(d.target, "Start");
});
check("recipe: flashlight expands quick settings then taps tile", () => {
  const a = P.ruleDecide("turn on the flashlight", clock, []);
  assert.strictEqual(a.kind, "EXPAND_QUICK_SETTINGS");
  const qs = { packageName: "com.android.systemui", screenWidth: 1080, screenHeight: 1920, nodes: [
    { text: "Flashlight", x: 300, y: 500, w: 300, h: 120, clickable: true },
  ]};
  const b = P.ruleDecide("turn on the flashlight", qs, [{ action: { kind: "EXPAND_QUICK_SETTINGS" } }]);
  assert.strictEqual(b.kind, "TAP"); assert.strictEqual(b.target, "Flashlight");
  assert.strictEqual(P.parseAction('{"action":"expand_quick_settings"}').kind, "EXPAND_QUICK_SETTINGS");
});
check("prompt text has coords and tap flags", () => {
  const t = P.promptText(clock);
  assert.ok(t.includes("@(540,400)")); assert.ok(t.includes("tap"));
});


check("v0.5 parsePlan batch with think/expect", () => {
  const plan = P.parsePlan('{"think":"timer tab visible","expect":"00:05:00","actions":[{"action":"tap","target":"Timer"},{"action":"wait_for","text":"00:05:00"},{"action":"done","answer":"open"}]}');
  assert.strictEqual(plan.think, "timer tab visible");
  assert.strictEqual(plan.expect, "00:05:00");
  assert.strictEqual(plan.actions.length, 3);
  assert.strictEqual(plan.actions[0].kind, "TAP");
  assert.strictEqual(plan.actions[1].kind, "WAIT_FOR");
  assert.strictEqual(plan.actions[2].kind, "DONE");
  const single = P.parsePlan('{"action":"tap","target":"Timer"}');
  assert.strictEqual(single.actions.length, 1);
  assert.strictEqual(P.parsePlan("garbage").actions.length, 0);
});
check("v0.5 index tap resolves to node label", () => {
  const a = P.parseAction('{"action":"tap","index":2}');
  assert.strictEqual(a.kind, "TAP"); assert.strictEqual(a.index, 2);
  const snap = { nodes: [{ text: "Clock" }, { text: "Alarm" }, { text: "Timer", x: 540, y: 400 }] };
  const r = P.resolveIndex(a, snap);
  assert.strictEqual(r.target, "Timer"); assert.strictEqual(r.index, -1);
  const lp = P.parseAction('{"action":"long_press","index":0}');
  assert.strictEqual(lp.kind, "LONG_PRESS");
});


check("v0.7 promptText prioritises interactive nodes, keeps indices", () => {
  const nodes = [];
  for (let i = 0; i < 90; i++) nodes.push({ text: "Filler" + i, x: i, y: 0 });
  nodes.push({ text: "StartButton", x: 540, y: 900, clickable: true });
  nodes.push({ text: "", x: 100, y: 200, editable: true, focused: true });
  const t = P.promptText({ packageName: "com.example", screenWidth: 1080, screenHeight: 1920, nodes });
  assert.ok(t.includes("90:"), "clickable 90 kept: " + t.slice(0, 200));
  assert.ok(t.includes("StartButton"));
  assert.ok(t.includes("*focused"));
  assert.ok(t.includes("more interactive nodes"));
});


check("v0.8 followUpOf prefixes", () => {
  assert.strictEqual(P.followUpOf("then open Settings"), "open Settings");
  assert.strictEqual(P.followUpOf("and then tap Wi-Fi"), "tap Wi-Fi");
  assert.strictEqual(P.followUpOf("Also take a photo"), "take a photo");
  assert.strictEqual(P.followUpOf("open Clock"), null);
  assert.strictEqual(P.followUpOf("then"), null);
  assert.strictEqual(P.followUpOf("theater mode"), null);
});


check("v0.9 queueChipText formatting", () => {
  assert.strictEqual(P.queueChipText([]), "");
  assert.strictEqual(P.queueChipText(["open Settings"]), "+1 queued \u00b7 next: open Settings");
  assert.strictEqual(P.queueChipText(["a", "b", "c"]), "+3 queued \u00b7 next: a");
  const exp = P.queueChipText(["g1","g2","g3","g4","g5","g6","g7","g8"], true);
  assert.ok(exp.startsWith("+ Queue (8)"));
  assert.ok(exp.includes("6. g6") && exp.includes("+2 more"));
  assert.ok(!exp.includes("g7"));
  const long = P.queueChipText(["x".repeat(50)]);
  assert.ok(long.length <= 45 && long.endsWith("\u2026"));
});

console.log(`\nAll ${passed} planner checks passed.`);
