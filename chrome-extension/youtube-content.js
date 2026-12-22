/**
 * Lyravibe Companion Extension — YouTube Content Script
 * Reads the live <video> timestamp, duration, play/pause state, and
 * navigator.mediaSession metadata (falling back to document.title)
 * and sends updates to the Lyravibe floating glass overlay.
 */

(() => {
  let lastSentKey = '';
  let lastSentTime = 0;

  function extractVideoId(urlStr) {
    try {
      const u = new URL(urlStr);
      if (u.pathname.startsWith('/shorts/')) {
        return u.pathname.split('/')[2] || '';
      }
      return u.searchParams.get('v') || '';
    } catch {
      return '';
    }
  }

  function cleanDocTitle(raw) {
    return (raw || '')
      .replace(/^\(\d+\)\s*/, '')
      .replace(/\s*-\s*YouTube(?:\s+Music)?\s*$/i, '')
      .trim();
  }

  function readState() {
    const video = document.querySelector('video');
    if (!video) return null;

    const url = location.href;
    const videoId = extractVideoId(url);
    if (!videoId && !location.hostname.includes('music.youtube.com')) return null;

    const meta = navigator.mediaSession && navigator.mediaSession.metadata;
    const title = (meta && meta.title ? String(meta.title).trim() : '') || cleanDocTitle(document.title);
    const artist = meta && meta.artist ? String(meta.artist).trim() : '';

    return {
      type: 'LYRAVIBE_YOUTUBE_SYNC',
      videoId,
      url,
      title,
      artist,
      currentTimeSec: Number.isFinite(video.currentTime) ? video.currentTime : 0,
      durationSec: Number.isFinite(video.duration) ? video.duration : 0,
      isPlaying: !video.paused && !video.ended,
    };
  }

  function emitIfNeeded(force = false) {
    const state = readState();
    if (!state || (!state.title && !state.videoId)) return;

    const key = `${state.videoId}|${state.title}|${state.isPlaying}`;
    const now = Date.now();
    if (!force && key === lastSentKey && now - lastSentTime < 450) return;

    lastSentKey = key;
    lastSentTime = now;
    try {
      chrome.runtime.sendMessage(state).catch(() => {});
    } catch {
      // Extension context may have reloaded
    }
  }

  function bindVideoListeners() {
    const video = document.querySelector('video');
    if (!video || video.dataset.lyravibeBound === '1') return;
    video.dataset.lyravibeBound = '1';
    ['play', 'pause', 'seeked', 'loadedmetadata', 'ended'].forEach((ev) => {
      video.addEventListener(ev, () => emitIfNeeded(true));
    });
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== 'LYRAVIBE_YOUTUBE_CONTROL') return;
    const video = document.querySelector('video');
    if (!video) return;

    if (message.action === 'toggle_play') {
      if (video.paused) {
        video.play().catch(() => {});
      } else {
        video.pause();
      }
      setTimeout(() => emitIfNeeded(true), 80);
    } else if (message.action === 'seek' && typeof message.seekSec === 'number') {
      video.currentTime = Math.max(0, message.seekSec);
      emitIfNeeded(true);
    }
  });

  setInterval(() => {
    bindVideoListeners();
    emitIfNeeded(false);
  }, 500);
})();
