# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A Chrome extension that, when activated on a paginated idealista.com search results page, captures all unique property URLs, automatically navigates through each page, and presents a copyable list of all collected URLs.

## Architecture

This is a Manifest V3 Chrome extension with the following components:

- **`manifest.json`** — Extension manifest declaring permissions (`activeTab`, `scripting`), action popup, and content script configuration.
- **`popup/`** — The browser action UI (HTML/CSS/JS) that the user triggers. Communicates with the content script via `chrome.tabs.sendMessage`.
- **`content/`** — Content script injected into idealista.com pages. Responsible for:
  1. Scraping property URLs from the current search results page
  2. Navigating to the next page (clicking the pagination "next" button)
  3. Repeating until no next page exists
  4. Sending collected URLs back to the popup
- **`background/`** — (if needed) Service worker for coordinating state across page navigations.

## Key Implementation Details

**URL extraction**: Property listing links on idealista.com follow a pattern (e.g., `/inmueble/XXXXXXX/`). The content script queries the DOM for these anchors and deduplicates them.

**Pagination flow**: The content script detects the "next page" button, clicks it, waits for the DOM to settle, then repeats extraction. This loop runs until no next-page element is found.

**Cross-page coordination**: Since each page navigation reloads the content script context, state (accumulated URLs) must be persisted via `chrome.storage.session` or coordinated through the background service worker.

**Permissions**: `activeTab` and `scripting` are required. The `host_permissions` should be scoped to `*://*.idealista.com/*`.

## Loading the Extension for Development

1. Open Chrome and navigate to `chrome://extensions`
2. Enable "Developer mode"
3. Click "Load unpacked" and select this repository directory
4. Navigate to an idealista.com search results page and click the extension icon
