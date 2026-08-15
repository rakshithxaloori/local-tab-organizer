# Architecture

Local Tab Organizer is a dependency-free Manifest V3 Chrome extension.

## Components

- `manifest.json` declares the extension, service worker, popup, and narrowly scoped permissions.
- `popup.html`, `popup.css`, and `popup.js` provide model selection, editable previews, apply, and undo controls.
- `background.js` owns Chrome API access, Ollama requests, classification validation, window consolidation, grouping, and restoration.
- `tests/` contains dependency-free Node.js checks for normalization and the guarded merge/apply workflow.

## Classification pipeline

1. Read all tabs from non-incognito normal windows in the current Chrome profile.
2. Exclude pinned tabs from grouping; they are still moved and remain pinned.
3. Ask Ollama to derive a specific taxonomy from the full tab inventory.
4. Reject vague category names and fall back to a curated taxonomy if needed.
5. Ask Ollama to assign tabs to that taxonomy in small batches.
6. Validate IDs, category names, duplicates, and omissions before showing the preview.
7. Let the user rename groups or reassign tabs before applying.

## Apply and undo

The most recently focused normal window becomes the destination. A snapshot is saved before mutation, every tab is moved with `chrome.tabs.move()`, and unpinned tabs are grouped with `chrome.tabs.group()`. Chrome automatically removes empty source windows.

Undo recreates missing windows by moving an existing tab into a new window, then restores tab order, pinned state, groups, colors, collapsed state, and window bounds when possible.

## Safety invariants

- Never move tabs between Chrome profiles. Chrome extension instances are profile-scoped.
- Never classify through a non-localhost endpoint.
- Never close user tabs or windows through deletion APIs.
- Never group pinned tabs because Chrome does not support pinned tabs inside tab groups.
- Always preview before applying and save an undo snapshot first.
