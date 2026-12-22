/**
 * Lyravibe Companion Extension — Background Service Worker
 * Routes live YouTube playback metadata from the active YouTube tab
 * to any open Lyravibe tab, and relays Play/Pause commands back.
 */

let lastYouTubeTabId = null;

const LYRAVIBE_URL_PATTERNS = [
  'https://*.vercel.app/*',
  'https://*.run.app/*',
  'http://localhost:3000/*',
];

chrome.runtime.onMessage.addListener((message, sender) => {
  if (!message || typeof message !== 'object') return;

  if (message.type === 'LYRAVIBE_YOUTUBE_SYNC' && sender.tab && typeof sender.tab.id === 'number') {
    lastYouTubeTabId = sender.tab.id;
    chrome.tabs.query({ url: LYRAVIBE_URL_PATTERNS }, (tabs) => {
      for (const tab of tabs) {
        if (typeof tab.id === 'number' && tab.id !== sender.tab.id) {
          chrome.tabs.sendMessage(tab.id, message).catch(() => {
            // Tab may not be running the Lyravibe app
          });
        }
      }
    });
    return;
  }

  if (message.type === 'LYRAVIBE_YOUTUBE_CONTROL' && lastYouTubeTabId !== null) {
    chrome.tabs.sendMessage(lastYouTubeTabId, message).catch(() => {
      lastYouTubeTabId = null;
    });
  }
});
