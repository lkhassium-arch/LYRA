/**
 * Lyravibe Companion Extension — App Bridge Content Script
 * Safely relays validated YouTube sync messages into Lyravibe and
 * forwards Play/Pause control events back to the extension service worker.
 */

(() => {
  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== 'LYRAVIBE_YOUTUBE_SYNC') return;
    window.postMessage(message, window.location.origin);
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || typeof data !== 'object' || data.type !== 'LYRAVIBE_YOUTUBE_CONTROL') return;
    try {
      chrome.runtime.sendMessage(data).catch(() => {});
    } catch {
      // Extension context may have reloaded
    }
  });
})();
