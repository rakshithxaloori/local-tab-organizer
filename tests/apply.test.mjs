import assert from "node:assert/strict";

const calls = { moved: [], grouped: [], ungrouped: [], saved: null };
const windows = [
  { id: 10, focused: true, incognito: false, state: "normal", tabs: [
    { id: 1, windowId: 10, index: 0, title: "Pinned", url: "https://a.test", pinned: true, groupId: -1 },
    { id: 2, windowId: 10, index: 1, title: "Docs", url: "https://docs.test", pinned: false, groupId: -1 }
  ] },
  { id: 20, focused: false, incognito: false, state: "normal", tabs: [
    { id: 3, windowId: 20, index: 0, title: "Research", url: "https://research.test", pinned: false, groupId: -1 }
  ] }
];

globalThis.chrome = {
  runtime: {},
  windows: {
    getAll: async () => structuredClone(windows),
    getLastFocused: async () => ({ id: 10 }),
    update: async () => ({})
  },
  tabGroups: {
    query: async () => [],
    update: async () => ({})
  },
  tabs: {
    move: async (id, target) => { calls.moved.push({ id, ...target }); return {}; },
    ungroup: async (ids) => { calls.ungrouped.push(...ids); },
    group: async ({ tabIds }) => { calls.grouped.push([...tabIds]); return 100 + calls.grouped.length; }
  },
  storage: { local: { set: async (value) => { calls.saved = value; } } }
};

const { applyPlan } = await import("../background.js");
const result = await applyPlan([{ name: "Work", tabIds: [1, 2, 3] }], 10);

assert.equal(result.tabCount, 3);
assert.equal(result.mergedWindowCount, 2);
assert.deepEqual(calls.moved.map((call) => call.id).sort(), [1, 2, 3]);
assert.ok(calls.moved.every((call) => call.windowId === 10));
assert.deepEqual(calls.grouped, [[2, 3]], "Pinned tabs must remain ungrouped");
assert.deepEqual(calls.ungrouped.sort(), [2, 3]);
assert.ok(calls.saved.undoSnapshot, "A snapshot must be saved before moving tabs");
console.log("Merge-and-classify apply test passed.");
