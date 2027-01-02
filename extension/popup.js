let dashboardUrl = "https://studyingtracker.com/dashboard";
let lastState = null;
let selectedMode = "stopwatch";
let tickInterval = null;
let activeTabName = "timer";

const CATEGORY_CYCLE = {
  distracting: "study",
  study: "neutral",
  neutral: "distracting",
};

const CATEGORY_LABELS = {
  distracting: "Distracting",
  study: "Study",
  neutral: "Neutral",
};

const SOURCE_LABELS = {
  spotify: "Spotify",
  youtube_music: "YT Music",
  soundcloud: "SoundCloud",
};

const SOURCE_COLORS = {
  spotify: "#1DB954",
  youtube_music: "#FF0033",
  soundcloud: "#FF5500",
};

function formatDuration(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  if (safe === 0) return "0m";
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs > 0 && rem > 0) return `${hrs}h ${rem}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function sendMsg(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(payload, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(res);
    });
  });
}

function showFeedback(elId, message, isError = false) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = message;
  el.style.color = isError ? "#fb7185" : "#6ee7b7";
  el.classList.remove("hidden");
  window.setTimeout(() => {
    if (el.textContent === message) {
      el.classList.add("hidden");
    }
  }, 4000);
}

function switchTab(tabId) {
  activeTabName = tabId;
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    const active = btn.dataset.tab === tabId;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  ["timer", "friends", "guard", "tools"].forEach((id) => {
    const panel = document.getElementById(`tab-${id}`);
    if (panel) panel.classList.toggle("hidden", id !== tabId);
  });

  if (tabId === "friends") {
    void loadLiveFriends();
  }
  if (tabId === "tools") {
    void populateCurrentTabResource();
  }
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    switchTab(btn.dataset.tab || "timer");
  });
});

function populateSubjectSelect(selectEl, subjects, preferred, includeBlank = false) {
  if (!selectEl) return;
  const previous = preferred || selectEl.value;
  while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);

  if (includeBlank) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "General";
    selectEl.appendChild(opt);
  }

  const names = [];
  if (Array.isArray(subjects)) {
    for (const s of subjects) {
      const name = typeof s?.name === "string" ? s.name.trim() : "";
      if (name && !names.includes(name)) names.push(name);
    }
  }
  if (names.length === 0 && !includeBlank) {
    names.push("Study");
  }

  for (const name of names) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    selectEl.appendChild(opt);
  }

  if (previous && names.includes(previous)) {
    selectEl.value = previous;
  } else if (!includeBlank && names[0]) {
    selectEl.value = names[0];
  }
}

function updateTimerClockDisplay() {
  if (!lastState) return;
  const timerStatus = lastState.timerStatus || {};
  const displayEl = document.getElementById("timer-display");
  const metaEl = document.getElementById("timer-meta");
  const primaryBtn = document.getElementById("timer-primary-btn");
  const finishBtn = document.getElementById("timer-finish-btn");
  const subjectSelect = document.getElementById("timer-subject-select");
  const trackingBanner = document.getElementById("tracking-banner");
  const trackingText = document.getElementById("tracking-text");
  const swBtn = document.getElementById("mode-stopwatch-btn");
  const pomoBtn = document.getElementById("mode-pomodoro-btn");

  const now = Date.now();
  let elapsedSeconds = Number(timerStatus.elapsedSeconds) || 0;
  if (timerStatus.active && typeof timerStatus.startedAt === "number") {
    const baseMs =
      timerStatus.source === "extension" && lastState.extTimer?.status === "running"
        ? Math.max(0, Number(lastState.extTimer.accumulatedMs) || 0)
        : Math.max(0, Number(timerStatus.accumulatedMs) || 0);
    elapsedSeconds = Math.floor((baseMs + Math.max(0, now - timerStatus.startedAt)) / 1000);
  }

  const isPomodoro =
    (timerStatus.active || timerStatus.paused ? timerStatus.timerMode : selectedMode) === "pomodoro";
  const focusSeconds = Math.max(5, Number(timerStatus.focusMinutes) || 25) * 60;
  const shownSeconds =
    isPomodoro && (timerStatus.active || timerStatus.paused)
      ? Math.max(0, focusSeconds - elapsedSeconds)
      : isPomodoro
        ? focusSeconds
        : elapsedSeconds;

  if (displayEl) displayEl.textContent = formatClock(shownSeconds);

  if (swBtn && pomoBtn) {
    swBtn.classList.toggle("active", !isPomodoro);
    pomoBtn.classList.toggle("active", isPomodoro);
    swBtn.disabled = Boolean(timerStatus.active || timerStatus.paused);
    pomoBtn.disabled = Boolean(timerStatus.active || timerStatus.paused);
  }

  if (timerStatus.active) {
    if (trackingBanner) trackingBanner.className = "tracking-banner tracking-active";
    if (trackingText) {
      trackingText.textContent = timerStatus.subject
        ? `Live · Studying ${timerStatus.subject}`
        : "Live · Focus timer running";
    }
    if (metaEl) {
      metaEl.textContent = isPomodoro
        ? `${timerStatus.subject || "Study"} · Pomodoro running`
        : `${timerStatus.subject || "Study"} · Elapsed ${formatDuration(elapsedSeconds)}`;
    }
    if (primaryBtn) primaryBtn.textContent = "Pause";
    if (finishBtn) finishBtn.disabled = false;
    if (subjectSelect) subjectSelect.disabled = true;
  } else if (timerStatus.paused) {
    if (trackingBanner) trackingBanner.className = "tracking-banner tracking-paused";
    if (trackingText) {
      trackingText.textContent = `Paused · ${timerStatus.subject || "Study"}`;
    }
    if (metaEl) metaEl.textContent = `${formatDuration(elapsedSeconds)} logged so far`;
    if (primaryBtn) primaryBtn.textContent = "Resume";
    if (finishBtn) finishBtn.disabled = elapsedSeconds < 1;
    if (subjectSelect) subjectSelect.disabled = true;
  } else {
    if (trackingBanner) trackingBanner.className = "tracking-banner tracking-standby";
    if (trackingText) trackingText.textContent = "Standby · Ready to focus";
    if (metaEl) {
      metaEl.textContent = isPomodoro
        ? "25 min focused block"
        : "Pick a subject & press Start";
    }
    if (primaryBtn) primaryBtn.textContent = "Start";
    if (finishBtn) finishBtn.disabled = true;
    if (subjectSelect) subjectSelect.disabled = false;
  }
}

function renderParkedTabs(parkedTabs) {
  const listEl = document.getElementById("parked-tabs-list");
  if (!listEl) return;
  while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

  const items = Array.isArray(parkedTabs) ? parkedTabs : [];
  const chipPark = document.getElementById("chip-park-tabs");
  if (chipPark) {
    chipPark.textContent = items.length > 0 ? `🧹 Parked (${items.length})` : "🧹 Park Tabs";
    chipPark.classList.toggle("chip-on", items.length > 0);
  }

  if (items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent = "No parked tabs yet.";
    listEl.appendChild(empty);
    return;
  }

  for (const item of items.slice(0, 12)) {
    const row = document.createElement("div");
    row.className = "parked-row";

    const title = document.createElement("span");
    title.className = "parked-title";
    title.textContent = item.title || item.domain || "Tab";
    title.title = item.url || "";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "btn-mini";
    openBtn.textContent = "Open";
    openBtn.addEventListener("click", async () => {
      await sendMsg({ type: "RESTORE_PARKED_TABS", id: item.id });
      await refresh();
    });

    row.appendChild(title);
    row.appendChild(openBtn);
    listEl.appendChild(row);
  }
}

function renderState(res) {
  if (!res || !res.ok) return;
  lastState = res;
  if (res.dashboardUrl) dashboardUrl = res.dashboardUrl;

  const {
    summary,
    auth,
    lastSyncAt,
    lastSyncError,
    timerStatus,
    strictBlockerEnabled,
    deepFocusEnabled,
    isPro,
    nowPlaying,
    shareListening,
    lastNowPlayingError,
    userSubjects,
    userStudyField,
    ytFocusMode,
    idleAutoPauseMinutes,
    studyPromptEnabled,
    cleanDeskEnabled,
    allowMusicInDeepFocus,
    floatingTimerEnabled,
    autoStartStudySites,
    customWhitelist,
    activeDomain,
    parkedTabs,
  } = res;

  // Subjects dropdowns
  populateSubjectSelect(
    document.getElementById("timer-subject-select"),
    userSubjects,
    timerStatus?.subject || res.extTimer?.subject,
    false
  );
  populateSubjectSelect(
    document.getElementById("res-subject-select"),
    userSubjects,
    timerStatus?.subject || "",
    true
  );

  // Study field default for Course Hub saver
  const fieldSelect = document.getElementById("res-field-select");
  if (fieldSelect && userStudyField) {
    const hasOption = Array.from(fieldSelect.options).some(
      (o) => o.value === userStudyField
    );
    if (hasOption) fieldSelect.value = userStudyField;
  }

  // Preferences
  const ytSelect = document.getElementById("pref-yt-mode");
  if (ytSelect) ytSelect.value = ytFocusMode || "timer";
  const idleSelect = document.getElementById("pref-idle-pause");
  if (idleSelect) idleSelect.value = String(typeof idleAutoPauseMinutes === "number" ? idleAutoPauseMinutes : 10);
  const promptToggle = document.getElementById("pref-study-prompt");
  if (promptToggle) promptToggle.checked = studyPromptEnabled !== false;
  const cleanDeskToggle = document.getElementById("pref-clean-desk");
  if (cleanDeskToggle) cleanDeskToggle.checked = Boolean(cleanDeskEnabled);
  const allowMusicToggle = document.getElementById("pref-allow-music");
  if (allowMusicToggle) allowMusicToggle.checked = allowMusicInDeepFocus !== false;
  const floatingToggle = document.getElementById("pref-floating-timer");
  if (floatingToggle) floatingToggle.checked = floatingTimerEnabled !== false;
  const autoStartToggle = document.getElementById("pref-auto-start");
  if (autoStartToggle) autoStartToggle.checked = Boolean(autoStartStudySites);

  // Deep Focus custom whitelist UI
  const wlLabel = document.getElementById("whitelist-domain-label");
  const wlBtn = document.getElementById("whitelist-current-btn");
  const wlChips = document.getElementById("whitelist-chips");
  const safeList = Array.isArray(customWhitelist) ? customWhitelist : [];
  const cleanActive = activeDomain ? String(activeDomain).toLowerCase().replace(/^www\./, "") : "";
  if (wlLabel) wlLabel.textContent = cleanActive || "No site";
  if (wlBtn) {
    const already = cleanActive && safeList.includes(cleanActive);
    wlBtn.dataset.domain = cleanActive;
    wlBtn.dataset.list = JSON.stringify(safeList);
    wlBtn.disabled = !cleanActive || already;
    wlBtn.textContent = !cleanActive
      ? "Open a website to whitelist"
      : already
        ? `✓ ${cleanActive} whitelisted`
        : `+ Whitelist ${cleanActive}`;
  }
  if (wlChips) {
    while (wlChips.firstChild) wlChips.removeChild(wlChips.firstChild);
    if (safeList.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-note";
      empty.textContent = "Sites you add stay open during Deep Focus Mode.";
      wlChips.appendChild(empty);
    } else {
      for (const dom of safeList) {
        const chip = document.createElement("span");
        chip.className = "whitelist-chip";
        const text = document.createElement("span");
        text.textContent = dom;
        const rm = document.createElement("button");
        rm.type = "button";
        rm.textContent = "×";
        rm.title = `Remove ${dom}`;
        rm.addEventListener("click", async () => {
          const next = safeList.filter((d) => d !== dom);
          await sendMsg({ type: "SET_EXTENSION_PREFS", prefs: { customWhitelist: next } });
          await refresh();
        });
        chip.appendChild(text);
        chip.appendChild(rm);
        wlChips.appendChild(chip);
      }
    }
  }

  // Quick chips on Timer tab
  const ytChip = document.getElementById("chip-yt-mode");
  if (ytChip) {
    const labelMap = { timer: "YT: Timer", always: "YT: Always", off: "YT: Off" };
    ytChip.textContent = `🎯 ${labelMap[ytFocusMode] || "YT: Timer"}`;
    ytChip.classList.toggle("chip-on", ytFocusMode !== "off");
  }
  const strictChip = document.getElementById("chip-strict");
  if (strictChip) {
    strictChip.textContent = strictBlockerEnabled && isPro ? "🛡️ Blocker: On" : "🛡️ Blocker: Off";
    strictChip.classList.toggle("chip-on", Boolean(strictBlockerEnabled && isPro));
  }

  const dfBtn = document.getElementById("deep-focus-toggle-btn");
  const dfPill = document.getElementById("deep-focus-pill");
  const dfDesc = document.getElementById("deep-focus-desc");
  const dfIcon = document.getElementById("deep-focus-icon");
  if (dfBtn && dfPill && dfDesc) {
    const on = Boolean(deepFocusEnabled);
    dfBtn.classList.toggle("is-on", on);
    dfPill.textContent = on ? "On" : "Off";
    dfDesc.textContent = on
      ? "Active · Only Study sites & StudyTracker allowed"
      : "Off · Blocks Distracting & Neutral tabs when enabled";
    if (dfIcon) dfIcon.textContent = on ? "🔒" : "🛡️";
  }

  renderParkedTabs(parkedTabs);

  // Now Playing banner
  const npBanner = document.getElementById("now-playing-banner");
  const npText = document.getElementById("now-playing-text");
  const npSource = document.getElementById("now-playing-source");
  if (npBanner && npText && npSource) {
    if (auth && shareListening === false) {
      npBanner.classList.remove("hidden");
      npText.textContent = "🎵 Listening sharing is Off in Settings";
      npSource.textContent = "Off";
      npSource.style.color = "#a1a1aa";
      const dot = npBanner.querySelector(".now-playing-dot");
      if (dot) dot.style.background = "#71717a";
    } else if (nowPlaying && nowPlaying.title) {
      npBanner.classList.remove("hidden");
      const label = nowPlaying.artist
        ? `${nowPlaying.title} - ${nowPlaying.artist}`
        : nowPlaying.title;
      npText.textContent = `🎵 Listening to ${label}`;
      npSource.textContent = SOURCE_LABELS[nowPlaying.source] || "Music";
      const accent = SOURCE_COLORS[nowPlaying.source] || "#10b981";
      npSource.style.color = accent;
      const dot = npBanner.querySelector(".now-playing-dot");
      if (dot) dot.style.background = accent;
    } else if (auth && lastNowPlayingError) {
      npBanner.classList.remove("hidden");
      npText.textContent = `🎵 ${lastNowPlayingError}`;
      npSource.textContent = "Error";
      npSource.style.color = "#fb7185";
      const dot = npBanner.querySelector(".now-playing-dot");
      if (dot) dot.style.background = "#fb7185";
    } else {
      npBanner.classList.add("hidden");
    }
  }

  // Strict Blocker controls
  const strictBtn = document.getElementById("strict-toggle-btn");
  const strictDesc = document.getElementById("strict-desc");
  if (strictBtn && strictDesc) {
    strictBtn.dataset.enabled = strictBlockerEnabled ? "1" : "0";
    strictBtn.dataset.pro = isPro ? "1" : "0";
    if (!auth) {
      strictBtn.textContent = "Sign in";
      strictBtn.className = "btn-secondary";
      strictDesc.textContent = "Sign in with your Pro account to enable.";
    } else if (!isPro) {
      strictBtn.textContent = "Pro Only";
      strictBtn.className = "btn-secondary";
      strictDesc.textContent = "Upgrade to Pro or activate your free trial.";
    } else if (strictBlockerEnabled) {
      strictBtn.textContent = "On ✓";
      strictBtn.className = "btn-secondary btn-strict-on";
      strictDesc.textContent = "Active — distracting sites are blocked during timer.";
    } else {
      strictBtn.textContent = "Off";
      strictBtn.className = "btn-secondary";
      strictDesc.textContent = "Blocks distracting sites while your Focus Timer runs.";
    }
  }

  const proLockBanner = document.getElementById("pro-lock-banner");
  const riskCard = document.getElementById("risk-card");
  const sitesCard = document.getElementById("sites-card");
  if (proLockBanner && riskCard && sitesCard) {
    if (!isPro) {
      proLockBanner.classList.remove("hidden");
      riskCard.classList.add("pro-locked-preview");
      sitesCard.classList.add("pro-locked-preview");
    } else {
      proLockBanner.classList.add("hidden");
      riskCard.classList.remove("pro-locked-preview");
      sitesCard.classList.remove("pro-locked-preview");
    }
  }

  // Risk Gauge
  const badge = document.getElementById("risk-badge");
  const headline = document.getElementById("risk-headline");
  const scoreEl = document.getElementById("risk-score");
  const marker = document.getElementById("gauge-marker");

  badge.textContent = summary.risk.label;
  badge.style.backgroundColor = `${summary.risk.color}26`;
  badge.style.color = summary.risk.color;
  badge.style.borderColor = `${summary.risk.color}66`;

  headline.textContent = summary.risk.headline;
  scoreEl.textContent = String(summary.risk.score);
  scoreEl.style.color = summary.risk.color;
  marker.style.left = `${summary.risk.score}%`;

  document.getElementById("distracting-time").textContent = formatDuration(
    summary.distractingSeconds
  );
  document.getElementById("total-time").textContent = formatDuration(
    summary.totalSeconds
  );
  document.getElementById("study-time").textContent = formatDuration(
    summary.studySecondsToday
  );

  // Sites list
  const listEl = document.getElementById("sites-list");
  while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

  if (!summary.apps || summary.apps.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent =
      timerStatus && timerStatus.active
        ? "Timer running — visited sites will appear here."
        : "Start your Focus Timer to track distractions during study sessions.";
    listEl.appendChild(empty);
  } else {
    for (const app of summary.apps.slice(0, 8)) {
      const row = document.createElement("div");
      row.className = "site-row";

      const domain = document.createElement("span");
      domain.className = "site-domain";
      domain.textContent = app.name;

      const right = document.createElement("div");
      right.className = "site-right";

      const time = document.createElement("span");
      time.className = "site-time";
      time.textContent = formatDuration(app.seconds);

      const catBtn = document.createElement("button");
      catBtn.type = "button";
      catBtn.className = `cat-btn cat-${app.category}`;
      catBtn.textContent = CATEGORY_LABELS[app.category] || "Neutral";
      catBtn.addEventListener("click", async () => {
        const nextCategory = CATEGORY_CYCLE[app.category] || "distracting";
        await sendMsg({
          type: "SET_CATEGORY",
          domain: app.id,
          category: nextCategory,
        });
        await refresh();
      });

      right.appendChild(time);
      right.appendChild(catBtn);
      row.appendChild(domain);
      row.appendChild(right);
      listEl.appendChild(row);
    }
  }

  // Auth cards
  const timerSigninCard = document.getElementById("timer-signin-card");
  const signedInBox = document.getElementById("signed-in-box");
  const toolsSignedOutNote = document.getElementById("tools-signed-out-note");
  const errEl = document.getElementById("auth-error");

  if (auth && auth.email) {
    if (timerSigninCard) timerSigninCard.classList.add("hidden");
    if (signedInBox) signedInBox.classList.remove("hidden");
    if (toolsSignedOutNote) toolsSignedOutNote.classList.add("hidden");
    document.getElementById("account-email").textContent = auth.email;
    const syncText = lastSyncAt
      ? `Last synced ${new Date(lastSyncAt).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}`
      : "Connected";
    document.getElementById("sync-status").textContent = syncText;
  } else {
    if (timerSigninCard) timerSigninCard.classList.remove("hidden");
    if (signedInBox) signedInBox.classList.add("hidden");
    if (toolsSignedOutNote) toolsSignedOutNote.classList.remove("hidden");
  }

  if (errEl) {
    if (lastSyncError && !auth) {
      errEl.textContent = lastSyncError;
      errEl.classList.remove("hidden");
    } else {
      errEl.textContent = "";
      errEl.classList.add("hidden");
    }
  }

  updateTimerClockDisplay();
  if (tickInterval) window.clearInterval(tickInterval);
  if (timerStatus?.active) {
    tickInterval = window.setInterval(updateTimerClockDisplay, 1000);
  }
}

async function loadLiveFriends() {
  const statusEl = document.getElementById("friends-status");
  const listEl = document.getElementById("friends-list");
  const liveBadgeEl = document.getElementById("friends-live-badge");
  if (!statusEl || !listEl) return;

  statusEl.textContent = "Checking live friends...";
  statusEl.classList.remove("hidden");
  if (liveBadgeEl) liveBadgeEl.classList.add("hidden");
  while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

  const res = await sendMsg({ type: "GET_LIVE_FRIENDS" });
  if (!res || !res.ok) {
    statusEl.textContent = res?.error || "Could not load friends.";
    return;
  }

  const friends = Array.isArray(res.friends) ? res.friends : [];
  if (friends.length === 0) {
    statusEl.textContent = "No accepted friends yet — add friends on the web app.";
    return;
  }

  const liveCount = friends.filter((f) => f.isStudying || f.isOnBreak).length;
  if (liveBadgeEl) {
    if (liveCount > 0) {
      liveBadgeEl.textContent = `${liveCount} live`;
      liveBadgeEl.classList.remove("hidden");
    } else {
      liveBadgeEl.classList.add("hidden");
    }
  }

  statusEl.classList.add("hidden");
  const now = Date.now();
  const baseUrl = dashboardUrl.replace(/\/dashboard\/?$/, "");

  for (const friend of friends) {
    const username = typeof friend.username === "string" && friend.username ? friend.username : "Student";
    const statusClass = friend.isStudying
      ? "is-studying"
      : friend.isOnBreak
        ? "is-break"
        : "is-offline";
    const dotClass = friend.isStudying
      ? "dot-studying"
      : friend.isOnBreak
        ? "dot-break"
        : "dot-offline";

    const card = document.createElement("button");
    card.type = "button";
    card.className = `friend-card ${statusClass}`;
    if (friend.nowPlaying?.source) {
      card.classList.add(`src-${friend.nowPlaying.source}`);
    }
    card.title = `Open @${username}'s profile`;
    card.addEventListener("click", () => {
      chrome.tabs.create({
        url: `${baseUrl}/profile?u=${encodeURIComponent(username)}`,
      });
    });

    const top = document.createElement("div");
    top.className = "friend-card-top";

    const avatarWrap = document.createElement("div");
    avatarWrap.className = "friend-avatar-wrap";

    const buildFallbackAvatar = () => {
      const fb = document.createElement("div");
      fb.className = "friend-avatar-fallback";
      fb.textContent = username.charAt(0).toUpperCase() || "?";
      return fb;
    };

    if (friend.avatarUrl && /^https?:\/\//i.test(friend.avatarUrl)) {
      const img = document.createElement("img");
      img.className = "friend-avatar-img";
      img.src = friend.avatarUrl;
      img.alt = username;
      img.onerror = () => {
        if (img.parentNode === avatarWrap) {
          avatarWrap.replaceChild(buildFallbackAvatar(), img);
        }
      };
      avatarWrap.appendChild(img);
    } else {
      avatarWrap.appendChild(buildFallbackAvatar());
    }

    const statusDot = document.createElement("span");
    statusDot.className = `friend-status-dot ${dotClass}`;
    avatarWrap.appendChild(statusDot);

    const meta = document.createElement("div");
    meta.className = "friend-meta";

    const nameRow = document.createElement("div");
    nameRow.className = "friend-name-row";

    const name = document.createElement("span");
    name.className = "friend-name";
    name.textContent = `@${username}`;
    nameRow.appendChild(name);

    if (friend.isStudying && friend.startedAtMs) {
      const time = document.createElement("span");
      time.className = "friend-time";
      time.textContent = formatDuration(Math.floor((now - friend.startedAtMs) / 1000));
      nameRow.appendChild(time);
    } else if (friend.isOnBreak) {
      const time = document.createElement("span");
      time.className = "friend-time is-break";
      time.textContent = "Break";
      nameRow.appendChild(time);
    }

    const sub = document.createElement("div");
    sub.className = "friend-sub";

    const subDot = document.createElement("span");
    subDot.className = `friend-sub-dot ${dotClass}`;
    sub.appendChild(subDot);

    const subText = document.createElement("span");
    subText.className = "friend-sub-text";
    if (friend.isStudying) {
      subText.textContent = friend.subject || "Studying";
    } else if (friend.isOnBreak) {
      subText.textContent = "On break";
    } else {
      subText.textContent = "Offline";
    }
    sub.appendChild(subText);

    meta.appendChild(nameRow);
    meta.appendChild(sub);

    top.appendChild(avatarWrap);
    top.appendChild(meta);
    card.appendChild(top);

    if (friend.nowPlaying?.title) {
      const musicRow = document.createElement("div");
      musicRow.className = "friend-music";
      const track = friend.nowPlaying.artist
        ? `${friend.nowPlaying.title} · ${friend.nowPlaying.artist}`
        : friend.nowPlaying.title;
      const sourceLabel = SOURCE_LABELS[friend.nowPlaying.source] || "Music";
      musicRow.title = `Listening on ${sourceLabel}: ${track}`;

      const note = document.createElement("span");
      note.className = "friend-music-note";
      note.textContent = "♪";
      note.style.color = SOURCE_COLORS[friend.nowPlaying.source] || "#10b981";

      const mText = document.createElement("span");
      mText.className = "friend-music-text";
      mText.textContent = track;

      musicRow.appendChild(note);
      musicRow.appendChild(mText);
      card.appendChild(musicRow);
    }

    listEl.appendChild(card);
  }
}

async function populateCurrentTabResource() {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs?.[0];
    if (!tab) return;
    const titleInput = document.getElementById("res-title-input");
    const urlInput = document.getElementById("res-url-input");
    const platEl = document.getElementById("course-hub-platform");
    if (titleInput && !titleInput.value && tab.title) {
      titleInput.value = tab.title.slice(0, 120);
    }
    if (urlInput && tab.url && /^https:\/\//i.test(tab.url)) {
      urlInput.value = tab.url.slice(0, 500);
      if (platEl) {
        const lower = tab.url.toLowerCase();
        platEl.textContent = lower.includes("notion")
          ? "Notion"
          : lower.includes("youtube") || lower.includes("youtu.be")
            ? "YouTube"
            : lower.includes("github")
              ? "GitHub"
              : lower.includes("drive.google") || lower.includes("docs.google")
                ? "Google"
                : lower.split("?")[0].endsWith(".pdf")
                  ? "PDF"
                  : "Web link";
      }
    }
  } catch {
    // Ignore tab read errors
  }
}

async function refresh() {
  const res = await sendMsg({ type: "GET_STATE" });
  renderState(res);
}

// Timer buttons
document.getElementById("mode-stopwatch-btn").addEventListener("click", () => {
  selectedMode = "stopwatch";
  updateTimerClockDisplay();
});

document.getElementById("mode-pomodoro-btn").addEventListener("click", () => {
  selectedMode = "pomodoro";
  updateTimerClockDisplay();
});

document.getElementById("timer-primary-btn").addEventListener("click", async () => {
  const status = lastState?.timerStatus;
  if (status?.active) {
    await sendMsg({ type: "TIMER_PAUSE" });
    showFeedback("timer-feedback", "Timer paused.");
  } else {
    const subject = document.getElementById("timer-subject-select")?.value || "Study";
    await sendMsg({
      type: "TIMER_START",
      subject,
      timerMode: selectedMode,
      focusMinutes: 25,
    });
    showFeedback("timer-feedback", `Started "${subject}".`);
  }
  await refresh();
});

document.getElementById("timer-finish-btn").addEventListener("click", async () => {
  const res = await sendMsg({ type: "TIMER_FINISH" });
  if (res?.forwardedToWeb) {
    showFeedback("timer-feedback", "Session finished & saved on StudyTracker ✓");
  } else if (res?.savedSession) {
    showFeedback("timer-feedback", `Saved ${formatDuration(res.durationSeconds)} to StudyTracker ✓`);
  } else if (res?.error) {
    showFeedback("timer-feedback", res.error, true);
  } else {
    showFeedback("timer-feedback", "Timer finished (under 10s not logged).");
  }
  await refresh();
});

document.getElementById("timer-reset-btn").addEventListener("click", async () => {
  await sendMsg({ type: "TIMER_RESET" });
  showFeedback("timer-feedback", "Timer reset.");
  await refresh();
});

// Quick chips
document.getElementById("chip-yt-mode").addEventListener("click", async () => {
  const order = { timer: "always", always: "off", off: "timer" };
  const next = order[lastState?.ytFocusMode || "timer"] || "timer";
  await sendMsg({ type: "SET_EXTENSION_PREFS", prefs: { ytFocusMode: next } });
  await refresh();
});

document.getElementById("chip-park-tabs").addEventListener("click", async () => {
  if ((lastState?.parkedTabs || []).length > 0) {
    switchTab("tools");
    return;
  }
  const res = await sendMsg({ type: "PARK_DISTRACTING_TABS" });
  showFeedback(
    "timer-feedback",
    res?.parkedCount > 0
      ? `Parked ${res.parkedCount} distracting tab${res.parkedCount === 1 ? "" : "s"}.`
      : "No distracting tabs to park."
  );
  await refresh();
});

document.getElementById("deep-focus-toggle-btn").addEventListener("click", async () => {
  const nextEnabled = !Boolean(lastState?.deepFocusEnabled);
  const res = await sendMsg({
    type: "SET_DEEP_FOCUS",
    enabled: nextEnabled,
  });
  if (nextEnabled) {
    const count = Number(res?.blockedCount) || 0;
    showFeedback(
      "timer-feedback",
      count > 0
        ? `Deep Focus ON — blocked ${count} open tab${count === 1 ? "" : "s"}.`
        : "Deep Focus ON — Study sites only."
    );
  } else {
    showFeedback("timer-feedback", "Deep Focus Mode turned off.");
  }
  await refresh();
});

document.getElementById("chip-strict").addEventListener("click", async () => {
  if (!lastState?.isPro) {
    chrome.tabs.create({ url: dashboardUrl.replace(/\/dashboard\/?$/, "/pricing") });
    return;
  }
  await sendMsg({
    type: "SET_STRICT_BLOCKER",
    enabled: !lastState.strictBlockerEnabled,
  });
  await refresh();
});

// Friends
document.getElementById("refresh-friends-btn").addEventListener("click", () => {
  void loadLiveFriends();
});
document.getElementById("open-friends-page-btn").addEventListener("click", () => {
  chrome.tabs.create({ url: dashboardUrl.replace(/\/dashboard\/?$/, "/friends") });
});

// Course Hub Saver
document.getElementById("save-resource-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("save-resource-btn");
  btn.disabled = true;
  btn.textContent = "Saving...";
  const res = await sendMsg({
    type: "SAVE_COURSE_RESOURCE",
    resource: {
      title: document.getElementById("res-title-input").value.trim(),
      url: document.getElementById("res-url-input").value.trim(),
      studyField: document.getElementById("res-field-select").value,
      subject: document.getElementById("res-subject-select").value,
      description: "",
    },
  });
  btn.disabled = false;
  btn.textContent = "Save Current Page";
  if (res?.ok) {
    showFeedback("save-resource-status", "Saved to Course Hub ✓");
  } else {
    showFeedback("save-resource-status", res?.error || "Could not save link.", true);
  }
});

// Clean Desk buttons
document.getElementById("park-now-btn").addEventListener("click", async () => {
  const res = await sendMsg({ type: "PARK_DISTRACTING_TABS" });
  renderParkedTabs(res?.parkedTabs || []);
  await refresh();
});
document.getElementById("restore-all-btn").addEventListener("click", async () => {
  await sendMsg({ type: "RESTORE_PARKED_TABS" });
  await refresh();
});
document.getElementById("clear-parked-btn").addEventListener("click", async () => {
  await sendMsg({ type: "CLEAR_PARKED_TABS" });
  await refresh();
});

// Automation preference controls
document.getElementById("pref-clean-desk").addEventListener("change", async (e) => {
  await sendMsg({
    type: "SET_EXTENSION_PREFS",
    prefs: { cleanDeskEnabled: Boolean(e.target.checked) },
  });
});
document.getElementById("pref-yt-mode").addEventListener("change", async (e) => {
  await sendMsg({
    type: "SET_EXTENSION_PREFS",
    prefs: { ytFocusMode: e.target.value },
  });
  await refresh();
});
document.getElementById("pref-idle-pause").addEventListener("change", async (e) => {
  await sendMsg({
    type: "SET_EXTENSION_PREFS",
    prefs: { idleAutoPauseMinutes: Number(e.target.value) },
  });
});
document.getElementById("pref-study-prompt").addEventListener("change", async (e) => {
  await sendMsg({
    type: "SET_EXTENSION_PREFS",
    prefs: { studyPromptEnabled: Boolean(e.target.checked) },
  });
});
document.getElementById("pref-allow-music").addEventListener("change", async (e) => {
  await sendMsg({
    type: "SET_EXTENSION_PREFS",
    prefs: { allowMusicInDeepFocus: Boolean(e.target.checked) },
  });
});
document.getElementById("pref-floating-timer").addEventListener("change", async (e) => {
  await sendMsg({
    type: "SET_EXTENSION_PREFS",
    prefs: { floatingTimerEnabled: Boolean(e.target.checked) },
  });
});
document.getElementById("pref-auto-start").addEventListener("change", async (e) => {
  await sendMsg({
    type: "SET_EXTENSION_PREFS",
    prefs: { autoStartStudySites: Boolean(e.target.checked) },
  });
});
document.getElementById("whitelist-current-btn").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  const domain = btn.dataset.domain;
  if (!domain) return;
  let current = [];
  try {
    current = JSON.parse(btn.dataset.list || "[]");
  } catch {
    current = [];
  }
  if (!current.includes(domain)) {
    const next = [...current, domain].slice(0, 40);
    await sendMsg({ type: "SET_EXTENSION_PREFS", prefs: { customWhitelist: next } });
    await refresh();
  }
});

// Auth & existing Guard buttons
document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("email-input").value.trim();
  const password = document.getElementById("password-input").value;
  const btn = document.getElementById("login-btn");
  const errEl = document.getElementById("auth-error");

  btn.disabled = true;
  btn.textContent = "Connecting...";
  errEl.classList.add("hidden");

  const res = await sendMsg({ type: "SIGN_IN", email, password });
  btn.disabled = false;
  btn.textContent = "Connect & Sync";

  if (!res || !res.ok) {
    errEl.textContent = res?.error || "Sign in failed.";
    errEl.classList.remove("hidden");
    return;
  }

  await refresh();
});

document.getElementById("sync-btn").addEventListener("click", async () => {
  const btn = document.getElementById("sync-btn");
  btn.disabled = true;
  btn.textContent = "...";
  await sendMsg({ type: "SYNC_NOW" });
  btn.disabled = false;
  btn.textContent = "Sync";
  await refresh();
});

document.getElementById("logout-btn").addEventListener("click", async () => {
  await sendMsg({ type: "SIGN_OUT" });
  await refresh();
});

document.getElementById("strict-toggle-btn").addEventListener("click", async () => {
  const btn = document.getElementById("strict-toggle-btn");
  if (btn.dataset.pro !== "1") {
    chrome.tabs.create({ url: dashboardUrl.replace(/\/dashboard\/?$/, "/pricing") });
    return;
  }
  const nextEnabled = btn.dataset.enabled !== "1";
  await sendMsg({ type: "SET_STRICT_BLOCKER", enabled: nextEnabled });
  await refresh();
});

document.getElementById("open-dashboard-btn").addEventListener("click", () => {
  chrome.tabs.create({ url: dashboardUrl });
});

document.getElementById("upgrade-pro-btn").addEventListener("click", () => {
  chrome.tabs.create({ url: dashboardUrl.replace(/\/dashboard\/?$/, "/pricing") });
});

function nowPlayingSig(val) {
  if (!val || !val.title) return "";
  return `${val.source || ""}|${val.title}|${val.artist || ""}`;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  const trackChanged =
    Boolean(changes.currentNowPlaying) &&
    nowPlayingSig(changes.currentNowPlaying.newValue) !==
      nowPlayingSig(changes.currentNowPlaying.oldValue);
  const shareChanged =
    Boolean(changes.shareListening) &&
    changes.shareListening.newValue !== changes.shareListening.oldValue;
  if (trackChanged || shareChanged || changes.extTimer || changes.parkedTabs) {
    void refresh();
  }
});

refresh();
