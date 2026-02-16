/**
 * Voice Out Loud — Background Service Worker
 *
 * Routes messages between popup and content scripts.
 * Manages badge state for series mode.
 */

// ── Message Router ───────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { action, data } = message;

  switch (action) {

    // Popup asks content script to do something
    case 'speakPost':
    case 'stopSpeaking':
    case 'startSeries':
    case 'stopSeries':
      chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
        if (tabs[0]) {
          chrome.tabs.sendMessage(tabs[0].id, message, sendResponse);
        }
      });
      return true; // async response

    // Content script reports status to popup
    case 'statusUpdate':
      // Forward to popup if open
      chrome.runtime.sendMessage(message).catch(() => {
        // Popup not open, ignore
      });
      break;

    // Get user data (shared between popup and content)
    case 'getUser':
      chrome.storage.local.get('volUser', result => {
        sendResponse(result.volUser || null);
      });
      return true;

    // Update badge when series mode is active
    case 'seriesActive':
      chrome.action.setBadgeText({ text: data ? '▶' : '' });
      chrome.action.setBadgeBackgroundColor({ color: '#6C5CE7' });
      break;
  }
});

// ── Listen for storage changes to sync badge ─────────────────────────

chrome.storage.onChanged.addListener((changes) => {
  if (changes.volUser) {
    const user = changes.volUser.newValue;
    if (user?.hashtagSeries) {
      chrome.action.setBadgeText({ text: '#' });
      chrome.action.setBadgeBackgroundColor({ color: '#00B894' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  }
});
