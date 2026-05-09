# Tab Sleeper

Tab Sleeper is a Chrome Extension built with Manifest V3 that lets you put tabs to sleep manually or automatically after inactivity. Sleeping a tab uses Chrome's native `chrome.tabs.discard()` API, which unloads the tab's page content while keeping the tab visible in the tab strip. When you open the sleeping tab again, Chrome reloads it.

## Features

- Sleep individual tabs from the popup.
- Sleep all non-active tabs in the current window.
- Automatically sleep inactive tabs after a configurable timeout.
- Wake sleeping tabs from the popup.
- Keyboard shortcuts:
  - `Alt+S` sleeps the active tab after moving focus to another tab.
  - `Alt+W` wakes the active tab.
- Skip pinned tabs and audible tabs.
- Whitelist URL glob patterns to prevent sleep.
- Blacklist URL glob patterns to force sleep when possible.
- Badge count showing how many currently open tabs are discarded.
- Light and dark popup/options UI.

## Important Browser Behavior

Tab Sleeper uses Chrome's official tab discard API. A discarded tab may still show some memory usage in Chrome UI because Chrome keeps metadata such as the title, URL, favicon, session history, cached preview data, and shared browser process memory. Sleeping a tab means its page content is unloaded and will reload when activated; it does not mean every memory counter becomes `0 MB`.

Chrome's built-in Memory Saver may show a dotted-circle indicator around a tab favicon. Extensions cannot force or customize that native tab-strip indicator. Tab Sleeper shows sleeping status in its own popup and extension badge instead.

## Installation for Development

1. Clone or download this repository.
2. Open Chrome and go to `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked**.
5. Select the project folder:

   ```text
   tab-sleeper/
   ```

6. Pin the extension if you want quick access to the popup.

After changing extension files, return to `chrome://extensions` and click the reload button on the Tab Sleeper extension card.

## Usage

Open the extension popup to see your current tabs. Each row shows the favicon, title, sleep status, and a Sleep or Wake button.

- Click **Sleep** to discard a tab.
- Click **Wake** to reload a sleeping tab.
- Click **Sleep all** to sleep every non-active tab in the current window.
- Click **Options** to configure automatic sleeping and URL rules.

Chrome does not allow extensions to discard the currently active tab directly. When you sleep the active tab through Tab Sleeper, the extension first moves focus to another tab, then discards the original tab.

## Options

The options page includes:

- **Enable auto-sleep**: turns inactivity-based sleeping on or off.
- **Inactivity timeout**: number of minutes before an inactive tab is slept.
- **Skip audible tabs**: keeps tabs playing audio awake.
- **Skip pinned tabs**: keeps pinned tabs awake.
- **Whitelist patterns**: one URL glob per line. Matching tabs are protected from sleep.
- **Blacklist patterns**: one URL glob per line. Matching tabs are forced to sleep when Chrome allows it.

Example glob patterns:

```text
*://mail.google.com/*
*://github.com/*
https://example.com/path/*
```

## Project Structure

```text
tab-sleeper/
|-- manifest.json
|-- background.js
|-- content.js
|-- popup.html
|-- popup.js
|-- popup.css
|-- options.html
|-- options.js
|-- options.css
`-- icons/
    |-- icon16.png
    |-- icon32.png
    |-- icon48.png
    `-- icon128.png
```

## How It Works

- `background.js` is the Manifest V3 service worker.
- `content.js` reports user activity from web pages, throttled to once every five seconds.
- `chrome.alarms` schedules inactivity timers because MV3 service workers can be stopped between events.
- Per-tab state is stored in `chrome.storage.local` using keys like `tab-123`.
- User preferences are stored in `chrome.storage.sync`.
- Sleeping is performed only with `chrome.tabs.discard()`.
- The popup reconciles sleeping status with Chrome's real `tab.discarded` property.

## Permissions

The extension requests:

- `tabs`: query tabs, discard tabs, reload tabs, and read tab metadata.
- `storage`: save preferences and per-tab state.
- `alarms`: schedule auto-sleep timers reliably in MV3.
- `scripting`: reserved for extension scripting capability.
- `notifications`: reserved for future user-facing notifications.
- `windows`: sleep all tabs in the current window.
- `<all_urls>` host permissions: allow content script activity detection across regular web pages and access tab URL/title metadata.

The extension does not make network requests and does not use external dependencies.

## Limitations

- Chrome will not discard active tabs directly.
- Chrome will not discard internal pages such as `chrome://`, `chrome-extension://`, `about:`, or `data:` URLs.
- Some pages may resist discard if Chrome decides they are not currently discardable.
- Discarded tabs reload when selected.
- The native Chrome Memory Saver dotted-circle tab indicator is not exposed to extensions.

## Testing Checklist

1. Load unpacked at `chrome://extensions` with Developer Mode on.
2. Open five or more regular web tabs.
3. Use **Sleep all** and confirm non-active tabs show as sleeping.
4. Click a sleeping tab and confirm it reloads.
5. Confirm the extension badge count matches the popup's sleeping rows.
6. Confirm pinned and audible tabs are skipped when those options are enabled.
7. Add a whitelist pattern and confirm matching tabs do not auto-sleep.
8. Add a blacklist pattern and confirm matching tabs sleep when Chrome allows it.
9. Test `Alt+S` and verify focus moves before the original tab sleeps.
10. Test `Alt+W` on a sleeping tab.
11. Close sleeping tabs and confirm the badge count updates.

## Development Notes

This project is intentionally dependency-free. There is no build step.

Useful syntax checks:

```powershell
node --check background.js
node --check content.js
node --check popup.js
node --check options.js
```

Manifest check in PowerShell:

```powershell
Get-Content manifest.json -Raw | ConvertFrom-Json | Out-Null
```


