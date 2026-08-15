# Security policy

## Supported versions

The latest commit on `main` is supported while the project is in early development.

## Reporting a vulnerability

Please use GitHub's **Report a vulnerability** flow under the repository's Security tab. Do not include private browsing data in a public issue.

Useful reports include the affected version, reproduction steps, impact, and a suggested mitigation when available.

## Security boundaries

- The extension accepts Ollama endpoints only on `localhost` or `127.0.0.1`.
- Tab titles and compacted URLs are sent only to that local endpoint for classification.
- The extension requests only `tabs`, `tabGroups`, and `storage`, plus localhost host access.
- Organization code does not call Chrome's tab or window deletion APIs.

Allowing `chrome-extension://*` through `OLLAMA_ORIGINS` lets every installed Chrome extension contact Ollama. Prefer allowing only Local Tab Organizer's exact extension ID.
