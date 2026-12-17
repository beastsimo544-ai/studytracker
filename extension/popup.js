let dashboardUrl = "https://studyingtracker.com/dashboard";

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

function sendMsg(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(payload, (res) => resolve(res));
  });
}

function renderState(res) {
  if (!res || !res.ok) return;
  if (res.dashboardUrl) dashboardUrl = res.dashboardUrl;

  const {
    summary,
    auth,
    lastSyncAt,
    lastSyncError,
    timerStatus,
    strictBlockerEnabled,
    isPro,
    nowPlaying,
    shareListening,
    lastNowPlayingError,
  } = res;

  const npBanner = document.getElementById("now-playing-banner");
  const npText = document.getElementById("now-playing-text");
  const npSource = document.getElementById("now-playing-source");
  if (npBanner && npText && npSource) {
    const sourceLabels = {
      spotify: "Spotify",
      youtube_music: "YT Music",
      soundcloud: "SoundCloud",
    };
    const sourceColors = {
      spotify: "#1DB954",
      youtube_music: "#FF0033",
      soundcloud: "#FF5500",
    };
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
      npSource.textContent = sourceLabels[nowPlaying.source] || "Music";
      const accent = sourceColors[nowPlaying.source] || "#10b981";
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
  const trackingBanner = document.getElementById("tracking-banner");
  const trackingText = document.getElementById("tracking-text");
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

  if (trackingBanner && trackingText) {
    if (!isPro) {
      trackingBanner.className = "tracking-banner tracking-standby";
      trackingText.textContent = "Pro Feature · Upgrade to enable Screen Time Guard";
    } else if (timerStatus && timerStatus.active) {
      trackingBanner.className = "tracking-banner tracking-active";
      trackingText.textContent = timerStatus.subject
        ? `Tracking live · Studying ${timerStatus.subject}`
        : "Tracking live · Focus timer running";
    } else {
      trackingBanner.className = "tracking-banner tracking-standby";
      trackingText.textContent = "Standby · Start Focus Timer to track";
    }
  }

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

  const listEl = document.getElementById("sites-list");
  listEl.innerHTML = "";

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

  const signedOutBox = document.getElementById("signed-out-box");
  const signedInBox = document.getElementById("signed-in-box");
  const errEl = document.getElementById("auth-error");

  if (auth && auth.email) {
    signedOutBox.classList.add("hidden");
    signedInBox.classList.remove("hidden");
    document.getElementById("account-email").textContent = auth.email;
    const syncText = lastSyncAt
      ? `Last synced ${new Date(lastSyncAt).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}`
      : "Connected";
    document.getElementById("sync-status").textContent = syncText;
  } else {
    signedInBox.classList.add("hidden");
    signedOutBox.classList.remove("hidden");
  }

  if (lastSyncError) {
    errEl.textContent = lastSyncError;
    errEl.classList.remove("hidden");
  } else {
    errEl.textContent = "";
    errEl.classList.add("hidden");
  }
}

async function refresh() {
  const res = await sendMsg({ type: "GET_STATE" });
  renderState(res);
}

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
    const pricingUrl = dashboardUrl.replace(/\/dashboard\/?$/, "/pricing");
    chrome.tabs.create({ url: pricingUrl });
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
  const pricingUrl = dashboardUrl.replace(/\/dashboard\/?$/, "/pricing");
  chrome.tabs.create({ url: pricingUrl });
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
  if (trackChanged || shareChanged) {
    void refresh();
  }
});

refresh();
