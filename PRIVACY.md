# Privacy

Local Tab Organizer is designed for local processing.

## Data used

To propose categories, the extension reads open tabs in the current Chrome profile and sends the following to the configured local Ollama server:

- Tab title.
- URL origin and path, with query parameters and fragments removed.
- Existing tab-group name, when present.

Tab IDs are included only as temporary identifiers for matching model results to open tabs.

## Data storage

- Ollama endpoint, selected model, and interface preferences are stored using Chrome extension storage.
- Before applying a plan, the extension stores one local snapshot of window, tab, and group identifiers for undo.
- No analytics, advertising, remote telemetry, accounts, or cloud synchronization are included.

## Network access

The manifest permits requests only to `http://localhost:11434/*` and `http://127.0.0.1:11434/*`. The extension rejects non-localhost Ollama endpoints in code.

Ollama and installed models have their own data-handling behavior. This project is intended for local Ollama models, not Ollama Cloud models.
