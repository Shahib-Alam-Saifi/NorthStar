import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const geminiService = fs.readFileSync(
  path.join(projectRoot, "server/services/geminiService.ts"),
  "utf8"
);
const envExample = fs.readFileSync(path.join(projectRoot, ".env.example"), "utf8");

test("Gemini defaults use the current NORTHSTAR model configuration", () => {
  assert.match(geminiService, /\|\| "gemini-3\.8-flash"/);
  assert.match(geminiService, /\|\| "gemini-3\.5-flash-lite"/);
  assert.match(envExample, /^GEMINI_PRIMARY_MODEL=gemini-3\.8-flash$/m);
  assert.match(envExample, /^GEMINI_FALLBACK_MODEL=gemini-3\.5-flash-lite$/m);
  assert.doesNotMatch(geminiService, /gemini-4-hydrogen|gemini-3\.1-flash-lite/);
});

test("fallback retry policy follows the configured fallback model", () => {
  assert.ok((geminiService.match(/modelName === FALLBACK_MODEL/g) || []).length >= 2);
});
