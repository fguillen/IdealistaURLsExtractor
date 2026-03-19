/**
 * Idealista URL Extractor — Content Script
 *
 * Runs at document_idle on every idealista.com page load.
 * If a scraping session is active (stored in chrome.storage.session),
 * it extracts URLs from the current page and navigates to the next page.
 * When no next page exists, it writes final results to chrome.storage.local.
 *
 * The entire script is wrapped in an IIFE with a guard flag so that
 * re-injection via executeScript does not re-declare top-level constants.
 */

(function () {
  if (window.__idealistaExtractorLoaded) return;
  window.__idealistaExtractorLoaded = true;

  const STALE_SESSION_MS = 30 * 60 * 1000; // 30 minutes
  const NEXT_PAGE_DELAY_MS = 800;

  // --- DOM helpers ---

  function extractPropertyURLs() {
    console.log('Extracting property URLs from current page...');
    const pattern = /\/inmueble\/\d+\//;
    const urls = new Set();
    console.log(`Scanning ${document.links.length} links for pattern ${pattern}`);
    for (const a of document.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (pattern.test(href)) {
        urls.add(new URL(href, location.origin).href);
      }
    }
    console.log(`Found ${urls.size} property URLs on this page.`);
    return urls;
  }

  function findNextPageLink() {
    // Primary selector used by idealista
    const byLi = document.querySelector('li.next a');
    if (byLi) return byLi;
    // Fallback: icon-based arrow link
    const byIcon = document.querySelector('a.icon-arrow-right-after');
    if (byIcon) return byIcon;
    return null;
  }

  // --- Storage helpers ---

  function readSession() {
    return new Promise(resolve => {
      chrome.storage.local.get('scraping', data => resolve(data.scraping || null));
    });
  }

  function writeSession(scraping) {
    console.log('Saving session state:', scraping);
    return new Promise(resolve => {
      chrome.storage.local.set({ scraping }, resolve);
    });
  }

  function clearSession() {
    console.log('Clearing session state');
    return new Promise(resolve => {
      chrome.storage.local.remove('scraping', resolve);
    });
  }

  function writeResults(results) {
    console.log('Saving final results:', results);
    return new Promise(resolve => {
      chrome.storage.local.set({ results }, () => {
        console.log('Final results saved.');
        resolve();
      });
    });
  }

  // --- Core scraping step ---

  async function runScrapingStep(state) {
    console.log(`Scraping page ${state.pageCount + 1}...`);
    const newURLs = extractPropertyURLs();

    // Merge with previously accumulated URLs (deduplicate via Set)
    const merged = Array.from(new Set([...state.urls, ...newURLs]));
    const pageCount = state.pageCount + 1;

    const nextLink = findNextPageLink();

    if (nextLink) {
      // Save progress and navigate to the next page
      console.log('Writing session...')
      await writeSession({ ...state, urls: merged, pageCount });
      console.log('Navigating to next page:', nextLink.href);
      setTimeout(() => nextLink.click(), NEXT_PAGE_DELAY_MS);
    } else {
      // No more pages — persist final results and clean up
      await writeResults({
        urls: merged,
        pageCount,
        status: 'done',
        completedAt: Date.now(),
      });
      await clearSession();
    }
  }

  // --- Message listener ---

  function registerMessageListener() {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg.type === 'START_SCRAPING') {
        const initialState = {
          active: true,
          tabId: msg.tabId,
          urls: [],
          pageCount: 0,
          startedAt: Date.now(),
        };
        writeSession(initialState).then(() => runScrapingStep(initialState));
        sendResponse({ ok: true });
      }

      if (msg.type === 'ABORT_SCRAPING') {
        readSession().then(async state => {
          const partial = state ? state.urls : [];
          await writeResults({
            urls: partial,
            pageCount: state ? state.pageCount : 0,
            status: 'aborted',
            completedAt: Date.now(),
          });
          await clearSession();
          sendResponse({ ok: true });
        });
        return true; // keep message channel open for async response
      }
    });
  }

  // --- Entry point ---

  // Register synchronously so the listener is ready before any async work,
  // ensuring messages sent immediately after executeScript are not missed.
  registerMessageListener();

  (async function main() {
    const state = await readSession();
    if (!state || !state.active) return;

    // Guard: stale session
    if (Date.now() - state.startedAt > STALE_SESSION_MS) {
      await clearSession();
      return;
    }

    // Active session — continue scraping
    await runScrapingStep(state);
  })();
})();
