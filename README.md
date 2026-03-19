# Idealista URL Extractor

A Chrome extension that collects all property listing URLs from an idealista.com paginated search results page. It automatically advances through every page and presents the full deduplicated list ready to copy.

## How to install

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** and select this folder
4. The extension icon will appear in your toolbar

## How to use

1. Navigate to any idealista.com search results page (e.g. a property search with filters applied)
2. Click the extension icon
3. Click **Extract URLs** — the extension will automatically page through all results
4. Once complete, click **Copy all** to copy the URL list to your clipboard

You can close the popup while it runs and reopen it to check progress. Scraping continues in the background as long as the tab stays on idealista.com.

## How it works

Each "next page" click causes a full page reload, which would normally destroy any in-progress state. The extension works around this by persisting accumulated URLs in `chrome.storage.session` across reloads. When the content script wakes up on each new page it checks for an active session, extracts URLs, merges them, and either navigates to the next page or writes the final results to `chrome.storage.local` for the popup to display.

## Permissions used

| Permission | Reason |
|---|---|
| `storage` | Persist scraping state across page reloads and pass results to the popup |
| `tabs` | Read the active tab's URL and ID to target the correct tab |
| `activeTab` | Send messages to the content script running in the active tab |
| `host_permissions: *.idealista.com` | Run the content script on idealista.com pages |
