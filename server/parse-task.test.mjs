// Run: npm test   (no API key needed: the Claude client is replaced by a stub)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readTask, handleParseTask, cleanResult, MODEL, TASK_SCHEMA } from "./parse-task.mjs";

const reply = (obj, extra = {}) => ({
  model: MODEL, stop_reason: "end_turn",
  content: [{ type: "text", text: typeof obj === "string" ? obj : JSON.stringify(obj) }], ...extra
});
const stub = (response) => {
  const calls = [];
  return { calls, beta: { messages: { create: async (params) => { calls.push(params); return typeof response === "function" ? response(params) : response; } } } };
};
const GOOD = { isRobotTask: true, task: "tend", partKg: 6, reachMm: 0, people: "yes", precision: "standard", budgetEur: 0,
  variedItems: false, summary: "Load and unload a CNC lathe with 6 kg parts next to operators.", assumptions: ["Gripper weight not stated"], questions: [] };

test("sends a structured-output request to Claude and returns the cleaned fields", async () => {
  const client = stub(reply(GOOD));
  const out = await readTask("Load a CNC lathe, 6 kg parts, next to operators", client);
  const p = client.calls[0];
  assert.equal(p.model, "claude-opus-5-5");
  assert.equal(p.fallbacks, "default");
  assert.deepEqual(p.betas, ["server-side-fallback-2026-07-01"]);
  assert.equal(p.output_config.format.type, "json_schema");
  assert.equal(p.output_config.format.schema, TASK_SCHEMA);
  assert.equal(p.output_config.effort, "low");
  assert.equal(p.thinking, undefined);
  assert.match(p.messages[0].content, /<task_description>\nLoad a CNC lathe/);
  assert.equal(out.task, "tend"); assert.equal(out.partKg, 6); assert.equal(out.people, "yes");
  assert.equal(out.model, "claude-opus-5-5");
});

test("every schema property is required and extra properties are blocked", () => {
  assert.equal(TASK_SCHEMA.additionalProperties, false);
  assert.deepEqual([...TASK_SCHEMA.required].sort(), Object.keys(TASK_SCHEMA.properties).sort());
});

test("refusal, cut-off and unreadable answers become clear errors", async () => {
  await assert.rejects(readTask("x", stub(reply("", { stop_reason: "refusal", content: [] }))), { status: 422 });
  await assert.rejects(readTask("x", stub(reply("{", { stop_reason: "max_tokens" }))), { status: 502 });
  await assert.rejects(readTask("x", stub(reply("not json"))), { status: 502 });
});

test("rejects empty and over-long input without calling Claude", async () => {
  const client = stub(reply(GOOD));
  await assert.rejects(readTask("   ", client), { status: 400 });
  await assert.rejects(readTask("a".repeat(1501), client), { status: 400 });
  assert.equal(client.calls.length, 0);
});

test("cleanResult clamps bad values from the model", () => {
  const r = cleanResult({ task: "fly", partKg: -3, reachMm: "far", people: "maybe", precision: "x", budgetEur: NaN,
    variedItems: "yes", summary: 5, assumptions: ["a", "", 7, "b", "c", "d", "e", "f"], questions: ["q1", "q2", "q3"] });
  assert.deepEqual(r, { isRobotTask: true, task: "pick", partKg: 0, reachMm: 0, people: "unsure", precision: "standard",
    budgetEur: 0, variedItems: false, summary: "", assumptions: ["a", "b", "c", "d", "e"], questions: ["q1", "q2"] });
});

test("HTTP handler: method, body and success paths", async () => {
  const client = stub(reply(GOOD));
  const get = await handleParseTask(new Request("http://x/api/parse-task"), { client, ip: "t1" });
  assert.equal(get.status, 405);
  const bad = await handleParseTask(new Request("http://x/api/parse-task", { method: "POST", body: "nope" }), { client, ip: "t1" });
  assert.equal(bad.status, 400);
  const ok = await handleParseTask(new Request("http://x/api/parse-task", { method: "POST", body: JSON.stringify({ text: "weld brackets" }) }), { client, ip: "t1" });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).task, "tend");
});

test("HTTP handler: rate limit per IP", async () => {
  const client = stub(reply(GOOD));
  let last;
  for (let i = 0; i < 21; i++) last = await handleParseTask(new Request("http://x/api/parse-task", { method: "POST", body: JSON.stringify({ text: "pick boxes" }) }), { client, ip: "flood" });
  assert.equal(last.status, 429);
});
