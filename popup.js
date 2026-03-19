/**
 * Idealista URL Extractor — Popup Script
 *
 * State machine:
 *   IDLE      → user clicks "Extract URLs" → SCRAPING
 *   SCRAPING  → storage results key written → DONE
 *   SCRAPING  → user clicks "Stop"         → IDLE
 *   DONE      → displayed immediately on popup open if results exist
 */

const elStatus   = document.getElementById('status-bar');
const elOutput   = document.getElementById('output');
const elCount    = document.getElementById('url-count');
const btnStart   = document.getElementById('btn-start');
const btnStop    = document.getElementById('btn-stop');
const btnCopy    = document.getElementById('btn-copy');
const btnReset   = document.getElementById('btn-reset');

let storageListener = null;

// --- UI state helpers ---

function showIdle(message = 'Ready — navigate to a search results page') {
  setStatus(message);
  btnStart.hidden = false;
  btnStart.disabled = false;
  btnStop.hidden = true;
  btnCopy.hidden = true;
  btnReset.hidden = true;
}

function showScraping(pageCount = 0, urlCount = 0) {
  elStatus.innerHTML = '';
  const spinner = document.createElement('span');
  spinner.className = 'spinner';
  elStatus.appendChild(spinner);
  elStatus.appendChild(document.createTextNode(
    ` Scraping… page ${pageCount}, ${urlCount} URLs found`
  ));
  elStatus.className = '';
  btnStart.hidden = true;
  btnStop.hidden = false;
  btnCopy.hidden = true;
  btnReset.hidden = true;
}

function showDone(results) {
  setStatus(`Done — ${results.urls.length} URLs across ${results.pageCount} page${results.pageCount !== 1 ? 's' : ''}`, 'success');
  renderURLs(results.urls);
  btnStart.hidden = false;
  btnStart.disabled = false;
  btnStop.hidden = true;
  btnCopy.hidden = false;
  btnReset.hidden = false;
}

function showError(msg) {
  setStatus(msg, 'error');
  btnStart.hidden = false;
  btnStart.disabled = false;
  btnStop.hidden = true;
  btnCopy.hidden = true;
  btnReset.hidden = true;
}

function setStatus(text, type = '') {
  elStatus.textContent = text;
  elStatus.className = type;
}

function renderURLs(urls) {
  elOutput.value = urls.join('\n');
  elCount.textContent = urls.length ? `${urls.length} URL${urls.length !== 1 ? 's' : ''}` : '';
}

// --- Storage helpers ---

function readStorage() {
  return new Promise(resolve => {
    chrome.storage.session.get('scraping', sessionData => {
      chrome.storage.local.get('results', localData => {
        resolve({
          scraping: sessionData.scraping || null,
          results: localData.results || null,
        });
      });
    });
  });
}

// --- Storage change listener (bridges popup close/reopen gap) ---

function listenForCompletion() {
  if (storageListener) return;
  storageListener = (changes, area) => {
    if (area === 'local' && changes.results) {
      const results = changes.results.newValue;
      stopListening();
      if (results.status === 'done') {
        showDone(results);
      } else if (results.status === 'aborted') {
        if (results.urls.length > 0) {
          renderURLs(results.urls);
          btnCopy.hidden = false;
          btnReset.hidden = false;
        }
        showIdle(`Stopped — ${results.urls.length} URLs collected`);
      }
    }
    // Update live URL count from session storage changes
    if (area === 'session' && changes.scraping) {
      const s = changes.scraping.newValue;
      if (s && s.active) {
        showScraping(s.pageCount, s.urls.length);
      }
    }
  };
  chrome.storage.onChanged.addListener(storageListener);
}

function stopListening() {
  if (storageListener) {
    chrome.storage.onChanged.removeListener(storageListener);
    storageListener = null;
  }
}

// --- Start scraping ---

async function startScraping() {
  console.log('Starting scraping process...');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab) {
    showError('No active tab found.');
    return;
  }

  if (!tab.url || !tab.url.includes('idealista.com')) {
    showError('Navigate to an idealista.com page first.');
    return;
  }

  // Clear any previous results
  await new Promise(resolve => chrome.storage.local.remove('results', resolve));

  btnStart.disabled = true;

  try {
    // Inject the content script in case the tab was open before the extension loaded
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    await chrome.tabs.sendMessage(tab.id, { type: 'START_SCRAPING', tabId: tab.id });
    showScraping(0, 0);
    listenForCompletion();
  } catch (error) {
    console.error('Failed to start scraping:', error);
    showError('Could not connect to the page. Try reloading it.');
    btnStart.disabled = false;
  }
}

// --- Stop scraping ---

async function stopScraping() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  stopListening();
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'ABORT_SCRAPING' });
  } catch {
    // Tab may have navigated; clear session manually
    await new Promise(resolve => chrome.storage.session.remove('scraping', resolve));
    showIdle('Stopped.');
  }
}

// --- Copy ---

btnCopy.addEventListener('click', () => {
  if (!elOutput.value) return;
  navigator.clipboard.writeText(elOutput.value).then(() => {
    btnCopy.textContent = 'Copied!';
    setTimeout(() => { btnCopy.textContent = 'Copy all'; }, 1500);
  });
});

// --- Reset ---

async function resetAll() {
  stopListening();
  await Promise.all([
    new Promise(resolve => chrome.storage.session.remove('scraping', resolve)),
    new Promise(resolve => chrome.storage.local.remove('results', resolve)),
  ]);
  elOutput.value = '';
  elCount.textContent = '';
  showIdle();
}

// --- Button wiring ---

btnStart.addEventListener('click', startScraping);
btnStop.addEventListener('click', stopScraping);
btnReset.addEventListener('click', resetAll);

// --- On popup open: restore state from storage ---

(async function onOpen() {
  const { scraping, results } = await readStorage();

  if (results && results.status === 'done') {
    showDone(results);
    return;
  }

  if (results && results.status === 'aborted' && results.urls.length > 0) {
    renderURLs(results.urls);
    btnCopy.hidden = false;
    btnReset.hidden = false;
    showIdle(`Last run stopped — ${results.urls.length} URLs`);
    return;
  }

  if (scraping && scraping.active) {
    showScraping(scraping.pageCount, scraping.urls.length);
    listenForCompletion();
    return;
  }

  showIdle();
})();
