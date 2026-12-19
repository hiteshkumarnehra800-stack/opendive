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
check("prompt text has coords and tap flags", () => {
  const t = P.promptText(clock);
  assert.ok(t.includes("@(540,400)")); assert.ok(t.includes("tap"));
});

console.log(`\nAll ${passed} planner checks passed.`);
