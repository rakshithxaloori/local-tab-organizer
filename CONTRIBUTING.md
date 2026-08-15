# Contributing

Thanks for helping improve Local Tab Organizer.

## Development setup

1. Fork and clone the repository.
2. Install Node.js 20 or newer. The extension itself has no npm dependencies.
3. Run `npm test`.
4. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
5. Select the repository folder. After changing extension files, click **Reload** on the extension card.

See [Architecture](docs/ARCHITECTURE.md) for the major components and safety invariants.

## Pull requests

- Keep changes focused and explain the user-facing behavior.
- Add or update tests for classification normalization and tab movement logic.
- Preserve the privacy boundary: tab information must not be sent beyond a user-configured localhost Ollama endpoint.
- Preserve the no-deletion invariant. Do not add `chrome.tabs.remove()` or `chrome.windows.remove()` to organization flows.
- Test with multiple windows, existing tab groups, pinned tabs, and a single-window profile.

## Reporting bugs

Open a GitHub issue with Chrome, Ollama, operating-system, and model versions; the visible error; and reproduction steps that do not disclose private tab titles or URLs.

For vulnerabilities or privacy issues, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.
