(() => {
  const STYLE_ID = "st-yt-focus-style";
  const BANNER_ID = "st-yt-focus-home-banner";
  const PILL_ID = "st-yt-focus-pill";
  const PIN_ID = "st-yt-pin-btn";
  let pausedForTab = false;
  let lastState = null;

  function isExtensionAlive() {
    try {
      return Boolean(
        typeof chrome !== "undefined" &&
          chrome.runtime &&
          chrome.runtime.id &&
          chrome.storage &&
          chrome.storage.local
      );
    } catch {
      return false;
    }
  }

  function isTimerRunningFromStorage(data, now = Date.now()) {
    const ext = data?.extTimer;
    if (ext && ext.status === "running") {
      if (
        ext.timerMode === "pomodoro" &&
        ext.startedAt &&
        now >= ext.startedAt + Math.max(0, (ext.focusMinutes || 25) * 60_000 - (ext.accumulatedMs || 0))
      ) {
        return false;
      }
      return true;
    }

    const local = data?.localTimer;
    if (local && local.active && (!local.endsAt || now < local.endsAt)) {
      return true;
    }

    const stoppedRecently = now - (Number(data?.timerStoppedLocallyAt) || 0) < 15000;
    const cloud = data?.cloudTimer;
    if (
      cloud &&
      cloud.active &&
      !stoppedRecently &&
      (!cloud.startedAt || now - cloud.startedAt < 12 * 3600 * 1000)
    ) {
      return true;
    }

    return false;
  }

  function isHomePath() {
    const path = window.location.pathname || "/";
    return path === "/" || path === "/feed/explore" || path === "/feed/trending";
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const root = document.documentElement || document.head;
    if (!root) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      /* Hide distracting feeds, Shorts, recommendations & comments when Study Mode is active */
      html[data-st-yt-focus="1"] ytd-browse[page-subtype="home"] ytd-rich-grid-renderer,
      html[data-st-yt-focus="1"] ytd-browse[page-subtype="home"] #primary,
      html[data-st-yt-focus="1"] ytd-reel-shelf-renderer,
      html[data-st-yt-focus="1"] ytd-rich-section-renderer,
      html[data-st-yt-focus="1"] ytd-guide-entry-renderer a[title="Shorts"],
      html[data-st-yt-focus="1"] ytd-mini-guide-entry-renderer a[title="Shorts"],
      html[data-st-yt-focus="1"] ytd-shorts,
      html[data-st-yt-focus="1"] #secondary #related,
      html[data-st-yt-focus="1"] ytd-watch-next-secondary-results-renderer,
      html[data-st-yt-focus="1"] #comments,
      html[data-st-yt-focus="1"] ytd-comments,
      html[data-st-yt-focus="1"] .ytp-ce-element,
      html[data-st-yt-focus="1"] .ytp-endscreen-content,
      html[data-st-yt-focus="1"] .ytp-suggestion-set,
      html[data-st-yt-focus="1"] ytm-reel-shelf-renderer,
      html[data-st-yt-focus="1"] ytm-single-column-watch-next-results-renderer #related,
      html[data-st-yt-focus="1"] ytm-item-section-renderer[section-identifier="comments-entry-point"],
      html[data-st-yt-focus="1"] ytm-browse[tab-identifier="FEwhat_to_watch"] ytm-rich-grid-renderer,
      html[data-st-yt-focus="1"] ytm-pivot-bar-item-renderer:has(a[href*="/shorts"]) {
        display: none !important;
      }

      /* Give the video player comfortable breathing room without the distracting sidebar */
      html[data-st-yt-focus="1"] ytd-watch-flexy:not([fullscreen]) #columns {
        justify-content: center !important;
      }
      html[data-st-yt-focus="1"] ytd-watch-flexy:not([fullscreen]) #secondary {
        display: none !important;
      }

      #${BANNER_ID} {
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        z-index: 2147483000;
        max-width: 420px;
        width: calc(100% - 32px);
        padding: 24px 22px;
        border-radius: 18px;
        background: rgba(17, 17, 19, 0.96);
        border: 1px solid rgba(16, 185, 129, 0.35);
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
        color: #f4f4f5;
        font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
        text-align: center;
        backdrop-filter: blur(12px);
      }

      #${BANNER_ID} h2 {
        margin: 0 0 6px;
        font-size: 16px;
        font-weight: 700;
      }

      #${BANNER_ID} p {
        margin: 0;
        font-size: 12px;
        line-height: 1.5;
        color: #a1a1aa;
      }

      #${PILL_ID} {
        position: fixed;
        right: 16px;
        bottom: 16px;
        z-index: 2147483001;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 7px 12px;
        border-radius: 999px;
        background: rgba(17, 17, 19, 0.94);
        border: 1px solid rgba(16, 185, 129, 0.4);
        color: #ecfdf5;
        font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
        font-size: 11px;
        font-weight: 600;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
        backdrop-filter: blur(10px);
        cursor: pointer;
        user-select: none;
        transition: border-color 0.15s ease, transform 0.15s ease;
      }

      #${PILL_ID}:hover {
        border-color: rgba(52, 211, 153, 0.8);
        transform: translateY(-1px);
      }

      #${PILL_ID} .st-yt-dot {
        width: 7px;
        height: 7px;
        border-radius: 999px;
        background: #10b981;
        box-shadow: 0 0 8px rgba(16, 185, 129, 0.85);
      }

      #${PILL_ID}[data-paused="1"] {
        border-color: rgba(255, 255, 255, 0.2);
        color: #d4d4d8;
      }

      #${PILL_ID}[data-paused="1"] .st-yt-dot {
        background: #71717a;
        box-shadow: none;
      }

      #${PIN_ID} {
        position: fixed;
        right: 16px;
        bottom: 52px;
        z-index: 2147483001;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 11px;
        border-radius: 999px;
        background: rgba(17, 17, 19, 0.94);
        border: 1px solid rgba(56, 189, 248, 0.45);
        color: #e0f2fe;
        font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
        font-size: 11px;
        font-weight: 600;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
        backdrop-filter: blur(10px);
        cursor: pointer;
        user-select: none;
        transition: border-color 0.15s ease, transform 0.15s ease;
      }

      #${PIN_ID}:hover {
        border-color: rgba(125, 211, 252, 0.9);
        transform: translateY(-1px);
      }

      #${PIN_ID}[data-saved="1"] {
        border-color: rgba(52, 211, 153, 0.7);
        color: #a7f3d0;
      }
    `;
    root.appendChild(style);
  }

  function syncHomeBanner(active) {
    const existing = document.getElementById(BANNER_ID);
    const shouldShow = active && isHomePath() && document.body;
    if (!shouldShow) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    const banner = document.createElement("div");
    banner.id = BANNER_ID;

    const title = document.createElement("h2");
    title.textContent = "🎯 StudyTracker Focus Mode";

    const desc = document.createElement("p");
    desc.textContent =
      "Home feed, Shorts, recommendations & comments are hidden so you stay locked in. Use the search bar above to find your lecture.";

    banner.appendChild(title);
    banner.appendChild(desc);
    document.body.appendChild(banner);
  }

  function syncPill(shouldShowPill, active) {
    const existing = document.getElementById(PILL_ID);
    if (!shouldShowPill || !document.body) {
      if (existing) existing.remove();
      return;
    }

    let pill = existing;
    if (!pill) {
      pill = document.createElement("button");
      pill.id = PILL_ID;
      pill.type = "button";

      const dot = document.createElement("span");
      dot.className = "st-yt-dot";
      const label = document.createElement("span");
      label.className = "st-yt-label";

      pill.appendChild(dot);
      pill.appendChild(label);
      pill.addEventListener("click", () => {
        pausedForTab = !pausedForTab;
        if (lastState) applyState(lastState);
      });
      document.body.appendChild(pill);
    }

    pill.dataset.paused = pausedForTab ? "1" : "0";
    const labelEl = pill.querySelector(".st-yt-label");
    if (labelEl) {
      labelEl.textContent = active
        ? "YT Study Mode · Pause"
        : "YT Study Mode Paused · Resume";
    }
    pill.title = active
      ? "Click to temporarily show recommendations on this tab"
      : "Click to re-enable StudyTracker YouTube Focus Mode on this tab";
  }

  function isWatchPath() {
    return window.location.pathname === "/watch";
  }

  function formatTimestamp(sec) {
    const safe = Math.max(0, Math.floor(sec));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function buildTimestampedYoutubeUrl(rawHref, seconds) {
    try {
      const parsed = new URL(rawHref);
      const safeSec = Math.max(0, Math.floor(seconds));
      parsed.searchParams.set("t", `${safeSec}s`);
      return parsed.toString();
    } catch {
      return rawHref;
    }
  }

  function syncPinButton(shouldShow) {
    const existing = document.getElementById(PIN_ID);
    if (!shouldShow || !isWatchPath() || !document.body) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    const btn = document.createElement("button");
    btn.id = PIN_ID;
    btn.type = "button";
    btn.textContent = "📌 Pin Timestamp";
    btn.title = "Save current video timestamp to StudyTracker Course Hub";

    btn.addEventListener("click", () => {
      if (!isExtensionAlive()) return;
      const video = document.querySelector("video");
      const currentSec = video && Number.isFinite(video.currentTime) ? Math.floor(video.currentTime) : 0;
      const pinnedUrl = buildTimestampedYoutubeUrl(window.location.href, currentSec);
      const rawTitle = document.title.replace(/\s*-\s*YouTube\s*$/i, "").trim();
      const timeLabel = formatTimestamp(currentSec);
      const title = `${rawTitle || "YouTube Lecture"} (@ ${timeLabel})`.slice(0, 120);

      btn.disabled = true;
      btn.textContent = "Saving…";
      try {
        chrome.runtime.sendMessage(
          {
            type: "PIN_YOUTUBE_TIMESTAMP",
            title,
            url: pinnedUrl,
            timestampLabel: timeLabel,
          },
          (res) => {
            btn.disabled = false;
            if (chrome.runtime.lastError || !res?.ok) {
              btn.textContent = res?.error ? "Sign in first" : "Failed · Retry";
              window.setTimeout(() => {
                btn.textContent = "📌 Pin Timestamp";
              }, 2200);
              return;
            }
            btn.dataset.saved = "1";
            btn.textContent = `✓ Pinned ${timeLabel}`;
            window.setTimeout(() => {
              delete btn.dataset.saved;
              btn.textContent = "📌 Pin Timestamp";
            }, 2200);
          }
        );
      } catch {
        btn.disabled = false;
        btn.textContent = "📌 Pin Timestamp";
      }
    });

    document.body.appendChild(btn);
  }

  function applyState(data) {
    lastState = data;
    ensureStyles();

    const mode = data?.ytFocusMode || "timer";
    const shouldEngage =
      mode === "always" ||
      (mode === "timer" && isTimerRunningFromStorage(data));
    const active = shouldEngage && !pausedForTab;

    if (document.documentElement) {
      if (active) {
        document.documentElement.dataset.stYtFocus = "1";
      } else {
        delete document.documentElement.dataset.stYtFocus;
      }
    }

    syncHomeBanner(active);
    syncPill(shouldEngage, active);
    syncPinButton(shouldEngage);
  }

  function refreshFromStorage() {
    if (!isExtensionAlive()) return;
    try {
      chrome.storage.local.get(
        [
          "ytFocusMode",
          "extTimer",
          "localTimer",
          "cloudTimer",
          "timerStoppedLocallyAt",
        ],
        (data) => {
          if (chrome.runtime.lastError) return;
          applyState(data || {});
        }
      );
    } catch {
      // Ignore invalidated extension context
    }
  }

  ensureStyles();
  refreshFromStorage();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", refreshFromStorage, {
      once: true,
    });
  }

  // Handle YouTube SPA navigation between Home, Search, and Watch pages
  window.addEventListener("yt-navigate-finish", () => {
    if (lastState) applyState(lastState);
    else refreshFromStorage();
  });
  window.addEventListener("popstate", () => {
    if (lastState) applyState(lastState);
  });

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !isExtensionAlive()) return;
      if (
        changes.ytFocusMode ||
        changes.extTimer ||
        changes.localTimer ||
        changes.cloudTimer ||
        changes.timerStoppedLocallyAt
      ) {
        refreshFromStorage();
      }
    });
  }
})();
