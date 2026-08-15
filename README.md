# Local Tab Organizer

Organize crowded Chrome sessions without sending browsing data to a cloud AI service.

Local Tab Organizer merges every normal Chrome window in the current profile into one window, asks a local [Ollama](https://ollama.com/) model to create meaningful topic/workstream categories, and presents an editable preview before applying Chrome tab groups.

## Features

- **One window per profile:** moves tabs from every normal window into the most recently focused window.
- **Local AI classification:** uses an Ollama model running on your computer.
- **Better group names:** creates a taxonomy first, then classifies tabs in small batches; vague names such as “General” are rejected.
- **Review before applying:** rename groups and move individual tabs between groups in the preview.
- **Undo:** restores the previous windows, tab order, pinned state, and tab groups when possible.
- **Profile isolation:** install and run it separately in each Chrome profile; tabs never cross profiles.
- **Pinned-tab safety:** pinned tabs move into the destination window but remain pinned and ungrouped.
- **No deletion:** the organization workflow never calls Chrome's tab or window deletion APIs.
- **No build step or dependencies:** load the repository directly as an unpacked extension.

## Requirements

- Google Chrome with Manifest V3 extension support.
- [Ollama](https://ollama.com/download) running locally.
- A locally installed chat model. `qwen3:1.7b` is a lightweight tested choice.

## Download

Choose either method:

### Download a ZIP

1. On GitHub, select **Code → Download ZIP**.
2. Extract the downloaded archive to a permanent folder. Chrome needs continued access to this folder.

### Clone with Git

```sh
git clone git@github.com:rakshithxaloori/local-tab-organizer.git
cd local-tab-organizer
```

## Install Ollama and a model

1. [Download and install Ollama](https://ollama.com/download).
2. Install a model:

   ```sh
   ollama pull qwen3:1.7b
   ```

3. Make sure Ollama is running. If you use the command-line server:

   ```sh
   ollama serve
   ```

## Install the Chrome extension

1. Open `chrome://extensions` in the Chrome profile you want to organize.
2. Enable **Developer mode** in the top-right corner.
3. Select **Load unpacked**.
4. Choose the extracted or cloned `local-tab-organizer` folder—the folder containing `manifest.json`.
5. Pin **Local Tab Organizer** from Chrome's Extensions menu.

Repeat these steps in each Chrome profile you want to organize. Chrome keeps extension instances and their accessible windows profile-scoped.

## Allow the extension to contact Ollama

Ollama requires browser-extension origins to be explicitly allowed. Copy Local Tab Organizer's extension ID from `chrome://extensions`, then configure Ollama using the narrow, exact origin.

### macOS Ollama app

Quit Ollama completely, then run:

```sh
launchctl setenv OLLAMA_ORIGINS "chrome-extension://YOUR_EXTENSION_ID"
```

Launch the Ollama app again.

For a terminal-managed server:

```sh
OLLAMA_ORIGINS=chrome-extension://YOUR_EXTENSION_ID ollama serve
```

### Linux

Add the following to the Ollama systemd service override:

```ini
[Service]
Environment="OLLAMA_ORIGINS=chrome-extension://YOUR_EXTENSION_ID"
```

Then reload systemd and restart Ollama:

```sh
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

### Development fallback

Ollama also documents `chrome-extension://*`, but this allows every installed Chrome extension to contact Ollama. Prefer the exact extension ID:

```sh
OLLAMA_ORIGINS=chrome-extension://* ollama serve
```

See the [Ollama FAQ](https://docs.ollama.com/faq#how-can-i-allow-additional-web-origins-to-access-ollama) for platform-specific environment-variable instructions.

## Use

1. Click **Local Tab Organizer** in the Chrome toolbar.
2. Confirm that Ollama is connected and select an installed model.
3. Optionally enter guidance such as “Keep fundraising and climate research separate.”
4. Choose the maximum number of categories.
5. Select **Analyze with Ollama**.
6. Review the proposed groups. Rename groups or reassign individual tabs as needed.
7. Select **Merge & apply groups**.
8. Use **Undo last apply** if you want to restore the previous layout.

Analysis can take a little while on compact local models because the extension first derives a taxonomy and then classifies tabs in small batches.

## Privacy and permissions

Tab classification stays on your computer. The extension sends tab titles, URL origins and paths, and existing group names to the configured localhost Ollama server. Query parameters and URL fragments are removed before classification.

The extension requests:

- `tabs` to inspect and move tabs.
- `tabGroups` to create and name groups.
- `storage` to save settings and one undo snapshot.
- Host access only to `localhost:11434` and `127.0.0.1:11434`.

There is no analytics, advertising, account system, or cloud telemetry. Read the full [privacy documentation](PRIVACY.md) and [security policy](SECURITY.md).

## Troubleshooting

### Ollama returned HTTP 403

Ollama is rejecting the extension origin. Follow [Allow the extension to contact Ollama](#allow-the-extension-to-contact-ollama), quit Ollama completely, and restart it after setting `OLLAMA_ORIGINS`.

### No models found

Install a model and reopen the extension:

```sh
ollama pull qwen3:1.7b
```

### Changes do not appear after updating

Open `chrome://extensions` and select **Reload** on Local Tab Organizer's card. Reopen the extension popup afterward.

### Too many tabs land in one category

- Run analysis again; local-model output can vary.
- Add explicit guidance before analysis.
- Increase the maximum category count.
- Try a larger Ollama model for stronger classification.

## Development

The extension is dependency-free. Node.js is needed only for checks and tests:

```sh
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [architecture overview](docs/ARCHITECTURE.md).

## License

[MIT](LICENSE)
