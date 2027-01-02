(() => {
  const host = (window.location.hostname || "").toLowerCase();

  function detectSource() {
    if (host.includes("open.spotify.com")) return "spotify";
    if (host.includes("music.youtube.com")) return "youtube_music";
    if (host.includes("soundcloud.com")) return "soundcloud";
    return null;
  }

  const SOURCE = detectSource();
  if (!SOURCE) return;

  function isExtensionAlive() {
    try {
      return Boolean(
        typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id
      );
    } catch {
      return false;
    }
  }

  function cleanText(raw, maxLen = 160) {
    if (typeof raw !== "string") return "";
    return raw.replace(/\s+/g, " ").trim().slice(0, maxLen);
  }

  function readSpotify() {
    let playing = false;
    const playPauseBtn = document.querySelector(
      '[data-testid="control-button-playpause"]'
    );
    if (playPauseBtn) {
      const label = (playPauseBtn.getAttribute("aria-label") || "").toLowerCase();
      if (
        label.includes("pause") ||
        label.includes("pausa") ||
        label.includes("pausar") ||
        label.includes("anhalten") ||
        Boolean(playPauseBtn.querySelector('svg path[d^="M2.7 1a"]'))
      ) {
        playing = true;
      }
    }
    if (!playing && navigator.mediaSession?.playbackState === "playing") {
      playing = true;
    }

    const mediaMeta = navigator.mediaSession?.metadata;
    let title = cleanText(mediaMeta?.title || "");
    let artist = cleanText(mediaMeta?.artist || "");

    if (!title) {
      const titleEl =
        document.querySelector('[data-testid="context-item-info-title"]') ||
        document.querySelector('[data-testid="context-item-link"]');
      title = cleanText(titleEl?.textContent || "");
    }
    if (!artist) {
      const artistEls = document.querySelectorAll(
        '[data-testid="context-item-info-subtitles"] a, [data-testid="context-item-info-artist"]'
      );
      const artists = Array.from(artistEls)
        .map((el) => cleanText(el.textContent || ""))
        .filter(Boolean);
      if (artists.length > 0) {
        artist = cleanText(Array.from(new Set(artists)).join(", "));
      }
    }

    if (playing && !title) {
      const doc = cleanText(document.title || "");
      if (doc && !/^Spotify(?:\s*[–—-]\s*Web Player.*)?$/i.test(doc)) {
        const m = doc.match(/^(.+?)\s*[•·]\s*(.+)$/);
        if (m) {
          title = cleanText(m[1]);
          if (!artist) artist = cleanText(m[2]);
        } else {
          title = doc;
        }
      }
    }

    return {
      playing: Boolean(playing && title),
      title,
      artist,
      source: "spotify",
    };
  }

  function readYouTubeMusic() {
    let playing = false;
    const mediaEls = Array.from(document.querySelectorAll("video, audio"));
    const hasPlayingMedia = mediaEls.some(
      (el) => !el.paused && !el.ended && el.readyState >= 2
    );
    if (hasPlayingMedia) {
      playing = true;
    } else {
      const playPauseBtn = document.querySelector("#play-pause-button");
      const label = (
        playPauseBtn?.getAttribute("title") ||
        playPauseBtn?.getAttribute("aria-label") ||
        ""
      ).toLowerCase();
      playing =
        label.includes("pause") ||
        label.includes("mettre en pause") ||
        label.includes("pausa") ||
        label.includes("pausar") ||
        navigator.mediaSession?.playbackState === "playing";
    }

    const mediaMeta = navigator.mediaSession?.metadata;
    let title = cleanText(mediaMeta?.title || "");
    let artist = cleanText(mediaMeta?.artist || "");

    if (!title) {
      const titleEl = document.querySelector(
        "ytmusic-player-bar .content-info-wrapper .title, ytmusic-player-bar .title.ytmusic-player-bar, ytmusic-player-bar yt-formatted-string.title"
      );
      title = cleanText(titleEl?.textContent || "");
    }
    if (!artist) {
      const bylineEl = document.querySelector(
        "ytmusic-player-bar .byline-wrapper a, ytmusic-player-bar .byline.ytmusic-player-bar a, ytmusic-player-bar .subtitle a, ytmusic-player-bar .byline, ytmusic-player-bar .subtitle"
      );
      const rawByline = cleanText(bylineEl?.textContent || "");
      artist = cleanText(rawByline.split(/[•·]/)[0] || "");
    }
    if (playing && !title) {
      const docTitle = cleanText(document.title || "")
        .replace(/\s*[-–—|]\s*YouTube Music$/i, "")
        .trim();
      if (docTitle && !/^YouTube Music$/i.test(docTitle)) {
        title = docTitle;
      }
    }

    return {
      playing: Boolean(playing && title),
      title,
      artist,
      source: "youtube_music",
    };
  }

  function readSoundCloud() {
    const playBtn = document.querySelector(".playControl");
    const playing =
      Boolean(playBtn && playBtn.classList.contains("playing")) ||
      navigator.mediaSession?.playbackState === "playing";

    const mediaMeta = navigator.mediaSession?.metadata;
    let title = cleanText(mediaMeta?.title || "");
    let artist = cleanText(mediaMeta?.artist || "");

    if (!title) {
      const titleEl =
        document.querySelector(
          ".playbackSoundBadge__titleLink span[aria-hidden='true']"
        ) || document.querySelector(".playbackSoundBadge__titleLink");
      title = cleanText(
        titleEl?.getAttribute("title") || titleEl?.textContent || ""
      ).replace(/^Current track:\s*/i, "");
    }
    if (!artist) {
      const artistEl = document.querySelector(
        ".playbackSoundBadge__lightLink"
      );
      artist = cleanText(
        artistEl?.getAttribute("title") || artistEl?.textContent || ""
      );
    }
    if (playing && !title) {
      const docTitle = cleanText(document.title || "")
        .replace(/^[▶►]\s*/, "")
        .replace(/\s*[|]\s*Listen online.*$/i, "")
        .replace(/\s*[-–—|]\s*SoundCloud$/i, "")
        .trim();
      if (docTitle && !/^SoundCloud$/i.test(docTitle)) {
        const m = docTitle.match(/^(.+?)\s+by\s+(.+)$/i);
        if (m) {
          title = cleanText(m[1]);
          if (!artist) artist = cleanText(m[2]);
        } else {
          title = docTitle;
        }
      }
    }

    return {
      playing: Boolean(playing && title),
      title,
      artist,
      source: "soundcloud",
    };
  }

  function readSnapshot() {
    if (SOURCE === "spotify") return readSpotify();
    if (SOURCE === "youtube_music") return readYouTubeMusic();
    return readSoundCloud();
  }

  let lastSig = "";
  let lastHeartbeatAt = 0;
  let debounceTimer = 0;

  function emitSnapshot(force = false) {
    if (!isExtensionAlive()) return;
    const snap = readSnapshot();
    const now = Date.now();
    const sig = snap.playing
      ? `1|${snap.source}|${snap.title}|${snap.artist}`
      : `0|${snap.source}`;

    const needsHeartbeat = snap.playing && now - lastHeartbeatAt >= 45_000;
    if (!force && sig === lastSig && !needsHeartbeat) return;

    lastSig = sig;
    if (snap.playing) {
      lastHeartbeatAt = now;
    }

    try {
      chrome.runtime.sendMessage(
        {
          type: "NOW_PLAYING_UPDATE",
          playing: snap.playing,
          title: snap.title,
          artist: snap.artist,
          source: snap.source,
        },
        () => {
          void chrome.runtime.lastError;
        }
      );
    } catch {
      // Ignore invalidated extension context
    }
  }

  function scheduleEmit(delay = 350) {
    if (debounceTimer) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(() => {
      debounceTimer = 0;
      emitSnapshot(false);
    }, delay);
  }

  const PLAYER_SELECTORS = [
    '[data-testid="now-playing-widget"]',
    'footer[data-testid="now-playing-bar"]',
    "ytmusic-player-bar",
    ".playControls",
  ];

  const observedElements = new WeakSet();
  let lastKnownPlaying = false;
  let pollTimer = 0;

  const observer = new MutationObserver(() => {
    scheduleEmit(400);
  });

  function attachNarrowObservers() {
    const titleEl = document.querySelector("title");
    if (titleEl && !observedElements.has(titleEl)) {
      observedElements.add(titleEl);
      observer.observe(titleEl, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
    for (const selector of PLAYER_SELECTORS) {
      const el = document.querySelector(selector);
      if (el && !observedElements.has(el)) {
        observedElements.add(el);
        observer.observe(el, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ["aria-label", "title"],
        });
      }
    }
  }

  function scheduleNextPoll() {
    if (pollTimer) {
      window.clearTimeout(pollTimer);
    }
    const isNowPlaying =
      navigator.mediaSession?.playbackState === "playing" || lastKnownPlaying;
    const delayMs = isNowPlaying ? 4000 : 15000;
    pollTimer = window.setTimeout(() => {
      pollTimer = 0;
      attachNarrowObservers();
      if (document.visibilityState !== "hidden" || isNowPlaying) {
        emitSnapshot(false);
      }
      lastKnownPlaying = navigator.mediaSession?.playbackState === "playing";
      scheduleNextPoll();
    }, delayMs);
  }

  const handleMediaEvent = () => {
    attachNarrowObservers();
    scheduleEmit(200);
  };

  document.addEventListener("play", handleMediaEvent, true);
  document.addEventListener("pause", handleMediaEvent, true);
  document.addEventListener("ended", handleMediaEvent, true);

  attachNarrowObservers();
  scheduleNextPoll();

  const handleUnload = () => {
    if (pollTimer) {
      window.clearTimeout(pollTimer);
      pollTimer = 0;
    }
    document.removeEventListener("play", handleMediaEvent, true);
    document.removeEventListener("pause", handleMediaEvent, true);
    document.removeEventListener("ended", handleMediaEvent, true);
    observer.disconnect();
    if (!isExtensionAlive()) return;
    try {
      chrome.runtime.sendMessage(
        {
          type: "NOW_PLAYING_UPDATE",
          playing: false,
          title: "",
          artist: "",
          source: SOURCE,
        },
        () => {
          void chrome.runtime.lastError;
        }
      );
    } catch {
      // Ignore invalidated extension context
    }
  };

  window.addEventListener("pagehide", handleUnload);
  window.addEventListener("beforeunload", handleUnload);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      attachNarrowObservers();
      emitSnapshot(false);
    }
  });

  window.setTimeout(() => {
    attachNarrowObservers();
    emitSnapshot(true);
  }, 900);
})();
