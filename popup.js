const $ = (selector) => document.querySelector(selector);
const state = { scan: null, plan: null };

document.addEventListener("DOMContentLoaded", init);
$("#classify").addEventListener("click", classify);
$("#apply").addEventListener("click", apply);
$("#undo").addEventListener("click", undo);
$("#endpoint").addEventListener("change", loadModels);

async function init() {
  const saved = await chrome.storage.local.get(["endpoint", "model", "maxGroups", "guidance"]);
  if (saved.endpoint) $("#endpoint").value = saved.endpoint;
  if (saved.maxGroups) $("#maxGroups").value = saved.maxGroups;
  if (saved.guidance) $("#guidance").value = saved.guidance;
  await loadModels(saved.model);
  const undoStatus = await request({ type: "UNDO_STATUS" }).catch(() => ({ available: false }));
  $("#undo").classList.toggle("hidden", !undoStatus.available);
}

async function request(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "The extension could not complete the request.");
  return response.data;
}

async function loadModels(preferred) {
  setError();
  const endpoint = $("#endpoint").value.trim();
  try {
    const models = await request({ type: "GET_MODELS", endpoint });
    $("#model").innerHTML = "";
    if (!models.length) throw new Error("Ollama is running, but no local models are installed. Run: ollama pull qwen3:1.7b");
    for (const model of models) {
      const option = document.createElement("option");
      option.value = option.textContent = model;
      option.selected = model === preferred;
      $("#model").append(option);
    }
    $("#connection").textContent = `${models.length} model${models.length === 1 ? "" : "s"} ready`;
    $("#connection").classList.add("ok");
  } catch (error) {
    $("#model").innerHTML = "<option value=''>No models found</option>";
    $("#connection").textContent = "Ollama offline";
    $("#connection").classList.remove("ok");
    setError(error.message);
  }
}

async function classify() {
  setBusy(true, "Analyzing tabs…");
  setError();
  try {
    const settings = {
      endpoint: $("#endpoint").value.trim(), model: $("#model").value,
      maxGroups: Number($("#maxGroups").value), guidance: $("#guidance").value.trim()
    };
    await chrome.storage.local.set(settings);
    const result = await request({ type: "CLASSIFY", ...settings });
    state.scan = result;
    state.plan = result.plan;
    renderPlan();
  } catch (error) { setError(error.message); }
  finally { setBusy(false); }
}

function renderPlan() {
  $("#empty").classList.add("hidden");
  $("#summary").classList.remove("hidden");
  $("#groups").classList.remove("hidden");
  $("#apply").classList.remove("hidden");
  $("#classify").textContent = "Analyze again";
  $("#summary").innerHTML = `<span><strong>${state.scan.tabs.length}</strong> tabs in <strong>${state.scan.windowCount}</strong> windows</span><span><strong>${state.plan.length}</strong> proposed groups${state.scan.pinnedCount ? ` · ${state.scan.pinnedCount} pinned kept ungrouped` : ""} · ${escapeHtml(state.scan.model)}</span>`;
  const tabMap = new Map(state.scan.tabs.map((tab) => [tab.id, tab]));
  $("#groups").innerHTML = state.plan.map((group, groupIndex) => `
    <article class="group">
      <div class="group-head"><input class="group-name" data-group="${groupIndex}" value="${escapeAttr(group.name)}" aria-label="Group name"><span class="count">${group.tabIds.length}</span></div>
      <div class="tabs">${group.tabIds.map((id) => renderTab(tabMap.get(id), groupIndex)).join("")}</div>
    </article>`).join("");
  document.querySelectorAll(".group-name").forEach((input) => input.addEventListener("input", renameGroup));
  document.querySelectorAll(".tab-group-select").forEach((select) => select.addEventListener("change", movePreviewTab));
}

function renderTab(tab, currentGroup) {
  const host = safeHost(tab.url);
  const options = state.plan.map((group, index) => `<option value="${index}" ${index === currentGroup ? "selected" : ""}>${escapeHtml(group.name)}</option>`).join("");
  return `<div class="tab"><div class="tab-copy"><div class="tab-title" title="${escapeAttr(tab.title)}">${tab.pinned ? "📌 " : ""}${escapeHtml(tab.title)}</div><div class="tab-host">${escapeHtml(host)}</div></div><select class="tab-group-select" data-tab="${tab.id}" aria-label="Move tab">${options}</select></div>`;
}

function renameGroup(event) {
  state.plan[Number(event.target.dataset.group)].name = event.target.value.trim() || "General";
  document.querySelectorAll(".tab-group-select").forEach((select) => {
    [...select.options].forEach((option, index) => { option.textContent = state.plan[index].name; });
  });
}

function movePreviewTab(event) {
  const tabId = Number(event.target.dataset.tab);
  const target = Number(event.target.value);
  for (const group of state.plan) group.tabIds = group.tabIds.filter((id) => id !== tabId);
  state.plan[target].tabIds.push(tabId);
  state.plan = state.plan.filter((group) => group.tabIds.length);
  renderPlan();
}

async function apply() {
  if (!state.plan) return;
  setBusy(true, "Applying plan…"); setError();
  try {
    const result = await request({ type: "APPLY", plan: state.plan, destinationWindowId: state.scan.destinationWindowId });
    $("#summary").innerHTML = `<span><strong>Done.</strong> ${result.tabCount} tabs organized.</span><span>${result.mergedWindowCount} windows → 1 · ${result.groupCount} groups</span>`;
    $("#groups").classList.add("hidden"); $("#apply").classList.add("hidden"); $("#undo").classList.remove("hidden");
  } catch (error) { setError(error.message); }
  finally { setBusy(false); }
}

async function undo() {
  setBusy(true, "Restoring windows…"); setError();
  try {
    const result = await request({ type: "UNDO" });
    $("#summary").classList.remove("hidden");
    $("#summary").innerHTML = `<span><strong>Restored.</strong> Original layout recreated.</span><span>${result.restoredWindows} windows</span>`;
    $("#undo").classList.add("hidden");
  } catch (error) { setError(error.message); }
  finally { setBusy(false); }
}

function setBusy(busy, label) {
  for (const button of document.querySelectorAll("button")) button.disabled = busy;
  if (busy) $("#classify").textContent = label;
  else if (state.plan) $("#classify").textContent = "Analyze again";
  else $("#classify").textContent = "Analyze with Ollama";
}
function setError(message = "") { $("#error").textContent = message; $("#error").classList.toggle("hidden", !message); }
function safeHost(url) { try { return new URL(url).hostname || new URL(url).protocol.replace(":", ""); } catch { return "local page"; } }
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]); }
function escapeAttr(value) { return escapeHtml(value).replace(/`/g, "&#96;"); }
