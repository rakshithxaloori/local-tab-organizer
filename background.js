const OLLAMA_DEFAULT = "http://127.0.0.1:11434";
const COLORS = ["blue", "green", "purple", "orange", "cyan", "red", "yellow", "pink", "grey"];

if (globalThis.chrome?.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    route(message)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
    return true;
  });
}

async function route(message) {
  switch (message.type) {
    case "GET_MODELS": return getModels(message.endpoint);
    case "SCAN": return scanProfile();
    case "CLASSIFY": return classifyTabs(message);
    case "APPLY": return applyPlan(message.plan, message.destinationWindowId);
    case "UNDO": return undoLastApply();
    case "UNDO_STATUS": {
      const { undoSnapshot } = await chrome.storage.local.get("undoSnapshot");
      return { available: Boolean(undoSnapshot) };
    }
    default: throw new Error("Unknown extension request.");
  }
}

export function cleanEndpoint(value) {
  const endpoint = (value || OLLAMA_DEFAULT).trim().replace(/\/$/, "");
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(endpoint)) {
    throw new Error("For privacy, the Ollama endpoint must use localhost or 127.0.0.1.");
  }
  return endpoint;
}

async function ollamaFetch(endpoint, path, options) {
  let response;
  try {
    response = await fetch(`${cleanEndpoint(endpoint)}${path}`, options);
  } catch (_error) {
    throw new Error("Cannot reach Ollama. Start Ollama, then try again. If it blocks the extension origin, add chrome-extension://* to OLLAMA_ORIGINS and restart Ollama.");
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 403) {
    const origin = `chrome-extension://${chrome.runtime.id}`;
    throw new Error(`Ollama blocked this extension origin. Quit Ollama, allow ${origin} with OLLAMA_ORIGINS, restart Ollama, then try again. See the README for the macOS commands.`);
  }
  if (!response.ok) throw new Error(data.error || `Ollama returned HTTP ${response.status}.`);
  return data;
}

async function getModels(endpoint) {
  const data = await ollamaFetch(endpoint, "/api/tags");
  return (data.models || []).map((item) => item.name || item.model).filter(Boolean);
}

async function scanProfile() {
  const [windows, groups, lastFocused] = await Promise.all([
    chrome.windows.getAll({ populate: true, windowTypes: ["normal"] }),
    chrome.tabGroups.query({}),
    chrome.windows.getLastFocused({ populate: false })
  ]);
  const profileWindows = windows.filter((window) => !window.incognito);
  if (!profileWindows.length) throw new Error("No normal Chrome windows were found in this profile.");
  const groupMap = new Map(groups.map((group) => [group.id, group]));
  const destination = profileWindows.find((window) => window.id === lastFocused.id) || profileWindows.find((window) => window.focused) || profileWindows[0];
  return {
    destinationWindowId: destination.id,
    windowCount: profileWindows.length,
    tabs: profileWindows.flatMap((window) => (window.tabs || []).map((tab) => ({
      id: tab.id,
      windowId: window.id,
      index: tab.index,
      title: tab.title || "Untitled",
      url: tab.url || tab.pendingUrl || "",
      pinned: Boolean(tab.pinned),
      existingGroup: tab.groupId >= 0 ? (groupMap.get(tab.groupId)?.title || "Existing group") : "",
      existingGroupId: tab.groupId
    })))
  };
}

async function classifyTabs({ endpoint, model, maxGroups = 10, guidance = "" }) {
  if (!model) throw new Error("Select an installed Ollama model first.");
  const scan = await scanProfile();
  const groupableTabs = scan.tabs.filter((tab) => !tab.pinned);
  if (!groupableTabs.length) return { ...scan, plan: [], model, pinnedCount: scan.tabs.length };
  const limit = Math.max(3, Math.min(Number(maxGroups) || 10, 20));
  const fingerprints = groupableTabs.map((tab) => ({
    title: tab.title.slice(0, 160),
    site: compactUrl(tab.url),
    existingGroup: tab.existingGroup || undefined
  }));
  const taxonomySchema = {
    type: "object",
    properties: {
      categories: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            description: { type: "string" }
          },
          required: ["name", "description"]
        }
      }
    },
    required: ["categories"]
  };
  const taxonomyPrompt = [
    "Design a useful taxonomy for these open browser tabs before classifying them.",
    `Create ${Math.min(4, limit)} to ${limit} distinct categories that reflect the actual recurring topics and workstreams in the tabs.`,
    "Names must be specific, concise noun phrases of 1-3 words, such as Venture Research, Climate Tech, Historical Writing, Developer Tools, or Media.",
    "Do not use vague names such as General, Miscellaneous, Other, Uncategorized, Stuff, Links, or Tabs.",
    "Preserve meaningful existing group names when they describe a real workstream. Avoid one category per website.",
    guidance ? `User guidance: ${guidance}` : "",
    `Return JSON matching this schema: ${JSON.stringify(taxonomySchema)}`,
    `Tab inventory: ${JSON.stringify(fingerprints)}`
  ].filter(Boolean).join("\n\n");
  const taxonomyResult = await callOllamaJson(endpoint, model, taxonomySchema, taxonomyPrompt);
  const categories = normalizeCategories(taxonomyResult.categories, limit);
  const assignmentSchema = {
    type: "object",
    properties: {
      assignments: {
        type: "array",
        items: {
          type: "object",
          properties: {
            tabId: { type: "integer" },
            category: { type: "string", enum: categories.map((category) => category.name) }
          },
          required: ["tabId", "category"]
        }
      }
    },
    required: ["assignments"]
  };
  const assignments = new Map();
  for (let start = 0; start < groupableTabs.length; start += 18) {
    const batch = groupableTabs.slice(start, start + 18).map((tab) => ({
      tabId: tab.id,
      title: tab.title.slice(0, 180),
      site: compactUrl(tab.url),
      existingGroup: tab.existingGroup || undefined
    }));
    const assignmentPrompt = [
      "Assign every tab to exactly one category from the supplied taxonomy.",
      "Choose by the tab's underlying topic or workstream, not merely by website. Preserve a matching existing group.",
      "Return every supplied tabId exactly once and use category names exactly as written.",
      `Taxonomy: ${JSON.stringify(categories)}`,
      `Tabs: ${JSON.stringify(batch)}`,
      `Return JSON matching this schema: ${JSON.stringify(assignmentSchema)}`
    ].join("\n\n");
    const batchResult = await callOllamaJson(endpoint, model, assignmentSchema, assignmentPrompt);
    for (const item of Array.isArray(batchResult.assignments) ? batchResult.assignments : []) {
      const tabId = Number(item?.tabId);
      const category = matchCategory(item?.category, categories);
      if (batch.some((tab) => tab.tabId === tabId) && category) assignments.set(tabId, category.name);
    }
  }
  const buckets = new Map(categories.map((category) => [category.name, []]));
  for (const tab of groupableTabs) {
    const selected = assignments.get(tab.id) || chooseCategory(tab, categories);
    buckets.get(selected).push(tab.id);
  }
  const plan = [...buckets].filter(([, tabIds]) => tabIds.length).map(([name, tabIds]) => ({ name, tabIds }));
  return { ...scan, plan, model, pinnedCount: scan.tabs.length - groupableTabs.length };
}

async function callOllamaJson(endpoint, model, schema, prompt) {
  const result = await ollamaFetch(endpoint, "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      think: false,
      format: schema,
      options: { temperature: 0 },
      messages: [
        { role: "system", content: "You are an expert information architect. Produce specific, useful categories and output only the requested structured JSON." },
        { role: "user", content: prompt }
      ]
    })
  });
  try {
    return JSON.parse(result.message?.content || "");
  } catch (_error) {
    throw new Error("Ollama returned invalid JSON. Try another model or run classification again.");
  }
}

const FALLBACK_CATEGORIES = [
  { name: "Work & Projects", description: "Active professional projects and operational work" },
  { name: "Research & Reading", description: "Articles, papers, books, and reference material" },
  { name: "Documents & Writing", description: "Documents, drafts, notes, and writing" },
  { name: "People & Networking", description: "People, profiles, social networks, and outreach" },
  { name: "Tools & Development", description: "Software, technical documentation, AI, and developer tools" },
  { name: "Media & Leisure", description: "Video, music, entertainment, and casual browsing" }
];

export function normalizeCategories(rawCategories, limit = 10) {
  const vague = /\b(general|misc(?:ellaneous)?|other|uncategorized|stuff|links|tabs)\b/i;
  const seen = new Set();
  const categories = [];
  for (const raw of Array.isArray(rawCategories) ? rawCategories : []) {
    const name = String(raw?.name || "").trim().replace(/\s+/g, " ").slice(0, 32);
    const key = name.toLowerCase();
    if (!name || vague.test(name) || seen.has(key)) continue;
    seen.add(key);
    categories.push({ name, description: String(raw?.description || name).trim().slice(0, 140) });
    if (categories.length >= limit) break;
  }
  return categories.length >= 3 ? categories : FALLBACK_CATEGORIES.slice(0, limit);
}

function matchCategory(value, categories) {
  const wanted = String(value || "").trim().toLowerCase();
  return categories.find((category) => category.name.toLowerCase() === wanted);
}

function chooseCategory(tab, categories) {
  if (tab.existingGroup) {
    const existing = matchCategory(tab.existingGroup, categories);
    if (existing) return existing.name;
  }
  const words = new Set(`${tab.title} ${compactUrl(tab.url)}`.toLowerCase().match(/[a-z0-9]{3,}/g) || []);
  let best = categories[0];
  let bestScore = -1;
  for (const category of categories) {
    const categoryWords = `${category.name} ${category.description}`.toLowerCase().match(/[a-z0-9]{3,}/g) || [];
    const score = categoryWords.reduce((total, word) => total + (words.has(word) ? 1 : 0), 0);
    if (score > bestScore) { best = category; bestScore = score; }
  }
  return best.name;
}

export function compactUrl(value) {
  try {
    const url = new URL(value);
    const base = url.origin === "null" ? `${url.protocol}//${url.host}` : url.origin;
    return `${base}${url.pathname}`.slice(0, 260);
  } catch (_error) {
    return String(value || "").slice(0, 260);
  }
}

export function normalizePlan(rawGroups, tabs) {
  const validIds = new Set(tabs.map((tab) => tab.id));
  const used = new Set();
  const groups = [];
  for (const raw of Array.isArray(rawGroups) ? rawGroups : []) {
    const name = String(raw?.name || "Review Queue").trim().slice(0, 40) || "Review Queue";
    const tabIds = (Array.isArray(raw?.tabIds) ? raw.tabIds : [])
      .map(Number)
      .filter((id) => validIds.has(id) && !used.has(id) && used.add(id));
    if (tabIds.length) groups.push({ name, tabIds });
  }
  const missing = tabs.map((tab) => tab.id).filter((id) => !used.has(id));
  if (missing.length) groups.push({ name: "Review Queue", tabIds: missing });
  return groups;
}

async function captureSnapshot() {
  const [windows, groups] = await Promise.all([
    chrome.windows.getAll({ populate: true, windowTypes: ["normal"] }),
    chrome.tabGroups.query({})
  ]);
  return {
    createdAt: new Date().toISOString(),
    windows: windows.filter((window) => !window.incognito).map((window) => ({
      id: window.id,
      focused: window.focused,
      state: window.state,
      left: window.left,
      top: window.top,
      width: window.width,
      height: window.height,
      tabs: (window.tabs || []).map((tab) => ({ id: tab.id, index: tab.index, pinned: tab.pinned, groupId: tab.groupId }))
    })),
    groups: groups.map((group) => ({ id: group.id, title: group.title || "", color: group.color, collapsed: group.collapsed }))
  };
}

export async function applyPlan(rawPlan, destinationWindowId) {
  const scan = await scanProfile();
  const groupableTabs = scan.tabs.filter((tab) => !tab.pinned);
  const plan = normalizePlan(rawPlan, groupableTabs);
  const destination = scan.tabs.some((tab) => tab.windowId === destinationWindowId)
    ? destinationWindowId
    : scan.destinationWindowId;
  const snapshot = await captureSnapshot();
  await chrome.storage.local.set({ undoSnapshot: snapshot });

  const ordered = [...scan.tabs].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.windowId - b.windowId || a.index - b.index);
  for (const tab of ordered) {
    await chrome.tabs.move(tab.id, { windowId: destination, index: -1 });
  }
  const ids = groupableTabs.map((tab) => tab.id);
  if (ids.length) await chrome.tabs.ungroup(ids).catch(() => {});

  for (let index = 0; index < plan.length; index += 1) {
    const group = plan[index];
    const groupId = await chrome.tabs.group({ tabIds: group.tabIds, createProperties: { windowId: destination } });
    await chrome.tabGroups.update(groupId, {
      title: group.name,
      color: COLORS[index % COLORS.length],
      collapsed: false
    });
  }
  await chrome.windows.update(destination, { focused: true });
  return { tabCount: scan.tabs.length, groupCount: plan.length, mergedWindowCount: scan.windowCount };
}

async function undoLastApply() {
  const { undoSnapshot } = await chrome.storage.local.get("undoSnapshot");
  if (!undoSnapshot) throw new Error("There is no saved organization to undo.");
  const liveTabs = await chrome.tabs.query({});
  const liveIds = new Set(liveTabs.map((tab) => tab.id));
  const existingWindowIds = new Set((await chrome.windows.getAll({ windowTypes: ["normal"] })).map((window) => window.id));
  const groupMeta = new Map(undoSnapshot.groups.map((group) => [group.id, group]));
  const recreated = new Map();

  const allSnapshotIds = undoSnapshot.windows.flatMap((window) => window.tabs.map((tab) => tab.id)).filter((id) => liveIds.has(id));
  if (allSnapshotIds.length) await chrome.tabs.ungroup(allSnapshotIds).catch(() => {});

  for (const original of undoSnapshot.windows) {
    const tabs = original.tabs.filter((tab) => liveIds.has(tab.id)).sort((a, b) => a.index - b.index);
    if (!tabs.length) continue;
    let targetWindowId = existingWindowIds.has(original.id) ? original.id : null;
    if (!targetWindowId) {
      const created = await chrome.windows.create({ tabId: tabs[0].id, focused: false });
      targetWindowId = created.id;
      recreated.set(original.id, targetWindowId);
    }
    for (const tab of tabs) {
      await chrome.tabs.move(tab.id, { windowId: targetWindowId, index: -1 });
      await chrome.tabs.update(tab.id, { pinned: Boolean(tab.pinned) });
    }
    const byGroup = new Map();
    for (const tab of tabs) {
      if (tab.groupId < 0) continue;
      if (!byGroup.has(tab.groupId)) byGroup.set(tab.groupId, []);
      byGroup.get(tab.groupId).push(tab.id);
    }
    for (const [oldGroupId, tabIds] of byGroup) {
      const newGroupId = await chrome.tabs.group({ tabIds, createProperties: { windowId: targetWindowId } });
      const meta = groupMeta.get(oldGroupId);
      if (meta) await chrome.tabGroups.update(newGroupId, { title: meta.title, color: meta.color, collapsed: meta.collapsed });
    }
    const bounds = { focused: Boolean(original.focused) };
    if (original.state === "normal") {
      Object.assign(bounds, { state: "normal", left: original.left, top: original.top, width: original.width, height: original.height });
    } else if (["minimized", "maximized", "fullscreen"].includes(original.state)) {
      bounds.state = original.state;
    }
    await chrome.windows.update(targetWindowId, bounds).catch(() => {});
  }
  await chrome.storage.local.remove("undoSnapshot");
  return { restoredWindows: undoSnapshot.windows.length, recreatedWindows: recreated.size };
}
