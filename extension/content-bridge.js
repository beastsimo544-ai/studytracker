(() => {
  function isExtensionAlive() {
    try {
      return Boolean(typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  function readLocalTimerStatus() {
    const now = Date.now();
    const fallback = {
      active: false,
      paused: false,
      subject: null,
      timerMode: "stopwatch",
      accumulatedMs: 0,
      startedAt: null,
      endsAt: null,
      updatedAt: now,
    };
    try {
      const raw = window.localStorage.getItem("studyTimer");
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      const timerMode = parsed?.timerMode === "pomodoro" ? "pomodoro" : "stopwatch";
      const isFocusPhase = timerMode === "stopwatch" || parsed?.pomodoroPhase !== "break";
      const startedAt = typeof parsed?.startedAt === "number" ? parsed.startedAt : null;
      const accumulatedMs =
        typeof parsed?.accumulatedMs === "number" ? Math.max(0, parsed.accumulatedMs) : 0;
      const focusMinutes =
        typeof parsed?.focusMinutes === "number" && parsed.focusMinutes > 0
          ? parsed.focusMinutes
          : 25;
      const endsAt =
        timerMode === "pomodoro" && isFocusPhase && parsed?.isRunning && startedAt !== null
          ? startedAt + Math.max(0, focusMinutes * 60 * 1000 - accumulatedMs)
          : null;
      const active = Boolean(
        parsed?.isRunning &&
          startedAt !== null &&
          isFocusPhase &&
          (endsAt === null || now < endsAt)
      );
      return {
        active,
        paused: Boolean(!active && isFocusPhase && accumulatedMs > 0),
        subject:
          typeof parsed?.selectedSubject === "string" && parsed.selectedSubject
            ? parsed.selectedSubject
            : null,
        timerMode,
        accumulatedMs,
        startedAt: active ? startedAt : null,
        endsAt: active ? endsAt : null,
        updatedAt: now,
      };
    } catch {
      return fallback;
    }
  }

  function nowPlayingSig(val) {
    if (!val || !val.title) return "";
    return `${val.source || ""}|${val.title}|${val.artist || ""}`;
  }

  function postNowPlaying(nowPlaying, shareListening) {
    try {
      window.postMessage(
        {
          type: "STUDYTRACKER_EXT_NOW_PLAYING",
          payload: {
            nowPlaying: nowPlaying || null,
            shareListening: shareListening !== false,
          },
        },
        window.location.origin
      );
    } catch {
      // Ignore cross-origin post errors
    }
  }

  function forwardState(triggerSync) {
    if (!isExtensionAlive()) return;
    try {
      chrome.runtime.sendMessage(
        { type: "GET_STATE", triggerSync: Boolean(triggerSync) },
        (res) => {
          if (chrome.runtime.lastError || !res || !res.ok) return;
          window.postMessage(
            { type: "STUDYTRACKER_EXT_STATE", payload: res },
            window.location.origin
          );
          postNowPlaying(res.nowPlaying, res.shareListening);
        }
      );
    } catch {
      // Ignore invalidated extension context
    }
  }

  function pushTimerStatus(timerStatus, afterPush) {
    if (!isExtensionAlive()) return;
    try {
      chrome.runtime.sendMessage(
        { type: "SET_TIMER_STATUS", timerStatus },
        () => {
          if (chrome.runtime.lastError) return;
          if (afterPush) afterPush();
        }
      );
    } catch {
      // Ignore invalidated extension context
    }
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || typeof data.type !== "string" || !isExtensionAlive()) return;

    if (data.type === "STUDYTRACKER_EXT_PING") {
      pushTimerStatus(readLocalTimerStatus(), () => forwardState(true));
      return;
    }

    if (data.type === "STUDYTRACKER_TIMER_STATUS") {
      pushTimerStatus(data.payload || readLocalTimerStatus(), () => forwardState(false));
      return;
    }

    if (data.type === "STUDYTRACKER_EXT_SET_CATEGORY" && data.domain && data.category) {
      try {
        chrome.runtime.sendMessage(
          {
            type: "SET_CATEGORY",
            domain: data.domain,
            category: data.category,
          },
          () => {
            if (chrome.runtime.lastError) return;
            forwardState(false);
          }
        );
      } catch {
        // Ignore invalidated extension context
      }
      return;
    }

    if (data.type === "STUDYTRACKER_EXT_SET_OVERRIDES") {
      try {
        chrome.runtime.sendMessage(
          {
            type: "SET_OVERRIDES",
            overrides:
              data.overrides && typeof data.overrides === "object"
                ? data.overrides
                : {},
          },
          () => {
            if (chrome.runtime.lastError) return;
            forwardState(false);
          }
        );
      } catch {
        // Ignore invalidated extension context
      }
      return;
    }

    if (data.type === "STUDYTRACKER_EXT_SET_STRICT_BLOCKER") {
      try {
        chrome.runtime.sendMessage(
          {
            type: "SET_STRICT_BLOCKER",
            enabled: Boolean(data.enabled),
          },
          () => {
            if (chrome.runtime.lastError) return;
            forwardState(false);
          }
        );
      } catch {
        // Ignore invalidated extension context
      }
      return;
    }

    if (data.type === "STUDYTRACKER_EXT_SET_DEEP_FOCUS") {
      try {
        chrome.runtime.sendMessage(
          {
            type: "SET_DEEP_FOCUS",
            enabled: Boolean(data.enabled),
          },
          () => {
            if (chrome.runtime.lastError) return;
            forwardState(false);
          }
        );
      } catch {
        // Ignore invalidated extension context
      }
    }
  });

  window.addEventListener("storage", (event) => {
    if (event.key === "studyTimer") {
      pushTimerStatus(readLocalTimerStatus(), () => forwardState(false));
    }
  });

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !isExtensionAlive()) return;
      const trackChanged =
        Boolean(changes.currentNowPlaying) &&
        nowPlayingSig(changes.currentNowPlaying.newValue) !==
          nowPlayingSig(changes.currentNowPlaying.oldValue);
      const shareChanged =
        Boolean(changes.shareListening) &&
        changes.shareListening.newValue !== changes.shareListening.oldValue;
      const deepFocusChanged =
        Boolean(changes.deepFocusEnabled) &&
        changes.deepFocusEnabled.newValue !== changes.deepFocusEnabled.oldValue;
      const switchChanged =
        Boolean(changes.distractionSwitchCount) &&
        changes.distractionSwitchCount.newValue !==
          changes.distractionSwitchCount.oldValue;

      if (deepFocusChanged) {
        try {
          window.postMessage(
            {
              type: "STUDYTRACKER_EXT_DEEP_FOCUS",
              payload: { enabled: Boolean(changes.deepFocusEnabled.newValue) },
            },
            window.location.origin
          );
        } catch {
          // Ignore cross-origin post errors
        }
      }

      if (deepFocusChanged || switchChanged) {
        forwardState(false);
      }

      if (!trackChanged && !shareChanged) return;

      try {
        chrome.storage.local.get(
          ["currentNowPlaying", "shareListening"],
          (items) => {
            if (chrome.runtime.lastError) return;
            postNowPlaying(
              items?.currentNowPlaying || null,
              items?.shareListening !== false
            );
          }
        );
      } catch {
        // Ignore invalidated extension context
      }
    });
  }

  // Sync timer status & initial browser usage when StudyTracker opens
  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    const EXT_TO_WEB_TIMER_MAP = {
      ST_PAUSE_WEB_TIMER: "STUDYTRACKER_EXT_PAUSE_WEB_TIMER",
      ST_RESUME_WEB_TIMER: "STUDYTRACKER_EXT_RESUME_WEB_TIMER",
      ST_FINISH_WEB_TIMER: "STUDYTRACKER_EXT_FINISH_WEB_TIMER",
      ST_RESET_WEB_TIMER: "STUDYTRACKER_EXT_RESET_WEB_TIMER",
    };
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      const targetEvent = msg?.type ? EXT_TO_WEB_TIMER_MAP[msg.type] : null;
      if (targetEvent) {
        try {
          window.postMessage(
            { type: targetEvent },
            window.location.origin
          );
          sendResponse({ ok: true });
        } catch {
          sendResponse({ ok: false });
        }
        return false;
      }
      return undefined;
    });
  }

  pushTimerStatus(readLocalTimerStatus(), () => forwardState(true));
})();
