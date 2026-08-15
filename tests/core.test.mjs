import assert from "node:assert/strict";
import { cleanEndpoint, compactUrl, normalizeCategories, normalizePlan } from "../background.js";

assert.equal(cleanEndpoint("http://localhost:11434/"), "http://localhost:11434");
assert.equal(cleanEndpoint("http://127.0.0.1:11434"), "http://127.0.0.1:11434");
assert.throws(() => cleanEndpoint("https://example.com"), /localhost/);

assert.equal(compactUrl("https://example.com/path?q=private#section"), "https://example.com/path");
assert.equal(compactUrl("chrome://settings/privacy"), "chrome://settings/privacy");

const tabs = [{ id: 1 }, { id: 2 }, { id: 3 }];
assert.deepEqual(normalizePlan([
  { name: "Research", tabIds: [1, 2, 999] },
  { name: "Duplicate", tabIds: [2] }
], tabs), [
  { name: "Research", tabIds: [1, 2] },
  { name: "Review Queue", tabIds: [3] }
]);

assert.deepEqual(normalizePlan([], tabs), [{ name: "Review Queue", tabIds: [1, 2, 3] }]);

assert.deepEqual(normalizeCategories([
  { name: "General", description: "Everything" },
  { name: "General Research", description: "Still vague" },
  { name: "Climate Tech", description: "Climate companies and investors" },
  { name: "Venture Research", description: "Funds and investors" },
  { name: "Historical Writing", description: "Rockefeller and industrial history" }
], 10).map((category) => category.name), ["Climate Tech", "Venture Research", "Historical Writing"]);
console.log("Core safety tests passed.");
