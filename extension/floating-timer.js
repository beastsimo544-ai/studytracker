(() => {
  const host = (window.location.hostname || "").toLowerCase().replace(/^www\./, "");
  if (
    !host ||
    host === "studyingtracker.com" ||
    host.endsWith(".studyingtracker.com") ||
    host === "studytracker-e2vs.vercel.app" ||
    host === "localhost" ||
    host === "127.0.0.1"
  ) {
    return;
  }

  let enabled = true;
  let extTimer = null;
  let localTimer = null;
  let dismissedUntilSessionKey = "";
  let hostEl = null;
  let shadow = null;
  let clockEl = null;
  let subjectEl = null;
  let zoneEl = null;
  let toggleBtn = null;
  let drawerEl = null;
  let drawerOpen = false;
  let tickInterval = 0;

  function formatMmSs(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function getZoneMeta(elapsedSeconds) {
    const mins = elapsedSeconds / 60;
    if (mins >= 60) return { label: "1.25× Deep Flow", color: "#34d399" };
    if (mins >= 20) return { label: "1.0× Active", color: "#38bdf8" };
    return { label: "0.6× Warm-Up", color: "#fbbf24" };
  }

  function getTimerSnapshot() {
    const now = Date.now();
    if (extTimer && extTimer.status === "running") {
      const base = Math.max(0, Number(extTimer.accumulatedMs) || 0);
      const elapsedMs = base + (extTimer.startedAt ? Math.max(0, now - extTimer.startedAt) : 0);
      return {
        visible: true,
        running: true,
        source: "ext",
        subject: extTimer.subject || "Focus",
        elapsedSeconds: Math.floor(elapsedMs / 1000),
        sessionKey: `ext_${extTimer.sessionStartedAt || extTimer.startedAt || 0}`,
      };
    }
    if (extTimer && extTimer.status === "paused" && Number(extTimer.accumulatedMs) > 0) {
      return {
        visible: true,
        running: false,
        source: "ext",
        subject: extTimer.subject || "Paused",
        elapsedSeconds: Math.floor(Number(extTimer.accumulatedMs) / 1000),
        sessionKey: `ext_${extTimer.sessionStartedAt || 0}`,
      };
    }
    if (localTimer && localTimer.active && (!localTimer.endsAt || now < localTimer.endsAt)) {
      const base = Math.max(0, Number(localTimer.accumulatedMs) || 0);
      const elapsedMs = base + (localTimer.startedAt ? Math.max(0, now - localTimer.startedAt) : 0);
      return {
        visible: true,
        running: true,
        source: "local",
        subject: localTimer.subject || "Focus",
        elapsedSeconds: Math.floor(elapsedMs / 1000),
        sessionKey: `local_${localTimer.startedAt || base}`,
      };
    }
    if (localTimer && localTimer.paused && Number(localTimer.accumulatedMs) > 0) {
      return {
        visible: true,
        running: false,
        source: "local",
        subject: localTimer.subject || "Paused",
        elapsedSeconds: Math.floor(Number(localTimer.accumulatedMs) / 1000),
        sessionKey: `local_paused_${localTimer.updatedAt || 0}`,
      };
    }
    return { visible: false, running: false, source: "ext", subject: "", elapsedSeconds: 0, sessionKey: "" };
  }

  function ensureOverlay() {
    if (hostEl) return;
    hostEl = document.createElement("div");
    hostEl.id = "studytracker-floating-timer-host";
    hostEl.style.cssText =
      "position:fixed;right:18px;bottom:18px;z-index:2147483646;pointer-events:auto;";
    shadow = hostEl.attachShadow({ mode: "closed" });

    const style = document.createElement("style");
    style.textContent = `
      .pill {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 7px 10px 7px 12px;
        border-radius: 999px;
        background: rgba(9, 9, 11, 0.9);
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
        color: #f4f4f5;
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
        font-size: 12px;
        backdrop-filter: blur(10px);
        cursor: grab;
        user-select: none;
      }
      .pill:active { cursor: grabbing; }
      .dot {
        width: 7px;
        height: 7px;
        border-radius: 999px;
        background: #10b981;
        flex-shrink: 0;
      }
      .clock {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-weight: 700;
        font-size: 13px;
        font-variant-numeric: tabular-nums;
      }
      .meta {
        display: flex;
        flex-direction: column;
        line-height: 1.1;
        max-width: 110px;
      }
      .subj {
        font-size: 10px;
        font-weight: 600;
        color: rgba(244, 244, 245, 0.85);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .zone {
        font-size: 9px;
        font-weight: 700;
      }
      .btn {
        border: 1px solid rgba(255,255,255,0.16);
        background: rgba(255,255,255,0.08);
        color: #fff;
        border-radius: 999px;
        width: 24px;
        height: 24px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 10px;
        cursor: pointer;
        padding: 0;
      }
      .btn:hover { background: rgba(255,255,255,0.18); }
      .close {
        border: none;
        background: transparent;
        color: rgba(255,255,255,0.45);
        font-size: 14px;
        cursor: pointer;
        padding: 0 2px;
      }
      .close:hover { color: #fff; }
      .wrap {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 6px;
      }
      .drawer {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 5px 8px;
        border-radius: 999px;
        background: rgba(9, 9, 11, 0.94);
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
        backdrop-filter: blur(10px);
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      }
      .action-btn {
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.08);
        color: #f4f4f5;
        border-radius: 999px;
        padding: 4px 10px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
      }
      .action-btn:hover { background: rgba(255, 255, 255, 0.18); }
      .action-btn.finish {
        border-color: rgba(52, 211, 153, 0.4);
        background: rgba(16, 185, 129, 0.16);
        color: #a7f3d0;
      }
      .action-btn.finish:hover { background: rgba(16, 185, 129, 0.28); }
    `;

    const pill = document.createElement("div");
    pill.className = "pill";

    const dot = document.createElement("span");
    dot.className = "dot";
    clockEl = document.createElement("span");
    clockEl.className = "clock";
    clockEl.textContent = "00:00";

    const meta = document.createElement("div");
    meta.className = "meta";
    subjectEl = document.createElement("span");
    subjectEl.className = "subj";
    zoneEl = document.createElement("span");
    zoneEl.className = "zone";
    meta.appendChild(subjectEl);
    meta.appendChild(zoneEl);

    toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "btn";
    toggleBtn.title = "Pause / Resume Timer";
    toggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const snap = getTimerSnapshot();
      try {
        chrome.runtime.sendMessage({
          type: snap.running ? "TIMER_PAUSE" : "TIMER_START",
          subject: snap.subject || "Study",
        });
      } catch {
        // Ignore invalidated context
      }
    });

    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "btn";
    moreBtn.textContent = "⋯";
    moreBtn.title = "Quick actions";
    moreBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      drawerOpen = !drawerOpen;
      if (drawerEl) {
        drawerEl.style.display = drawerOpen ? "flex" : "none";
      }
    });

    drawerEl = document.createElement("div");
    drawerEl.className = "drawer";
    drawerEl.style.display = "none";

    const breakBtn = document.createElement("button");
    breakBtn.type = "button";
    breakBtn.className = "action-btn";
    breakBtn.textContent = "☕ 5m Break";
    breakBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const snap = getTimerSnapshot();
      try {
        if (snap.source === "local") {
          chrome.runtime.sendMessage({ type: "PAUSE_WEB_TIMER" });
        } else {
          chrome.runtime.sendMessage({ type: "TIMER_PAUSE" });
        }
      } catch {
        // Ignore invalidated context
      }
      drawerOpen = false;
      drawerEl.style.display = "none";
    });

    const finishBtn = document.createElement("button");
    finishBtn.type = "button";
    finishBtn.className = "action-btn finish";
    finishBtn.textContent = "✓ Finish";
    finishBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const snap = getTimerSnapshot();
      try {
        if (snap.source === "local") {
          chrome.runtime.sendMessage({ type: "OPEN_TIMER_TAB" });
        } else {
          chrome.runtime.sendMessage({ type: "TIMER_FINISH" });
        }
      } catch {
        // Ignore invalidated context
      }
      drawerOpen = false;
      drawerEl.style.display = "none";
    });

    drawerEl.appendChild(breakBtn);
    drawerEl.appendChild(finishBtn);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "close";
    closeBtn.textContent = "×";
    closeBtn.title = "Hide until next session";
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      drawerOpen = false;
      if (drawerEl) drawerEl.style.display = "none";
      dismissedUntilSessionKey = getTimerSnapshot().sessionKey;
      render();
    });

    pill.appendChild(dot);
    pill.appendChild(clockEl);
    pill.appendChild(meta);
    pill.appendChild(toggleBtn);
    pill.appendChild(moreBtn);
    pill.appendChild(closeBtn);

    // Lightweight dragging
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let origRight = 18;
    let origBottom = 18;
    pill.addEventListener("pointerdown", (e) => {
      if (e.target === toggleBtn || e.target === moreBtn || e.target === closeBtn) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const rect = hostEl.getBoundingClientRect();
      origRight = window.innerWidth - rect.right;
      origBottom = window.innerHeight - rect.bottom;
      pill.setPointerCapture(e.pointerId);
    });
    pill.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const nextRight = Math.max(8, Math.min(window.innerWidth - 180, origRight - (e.clientX - startX)));
      const nextBottom = Math.max(8, Math.min(window.innerHeight - 60, origBottom - (e.clientY - startY)));
      hostEl.style.right = `${nextRight}px`;
      hostEl.style.bottom = `${nextBottom}px`;
    });
    pill.addEventListener("pointerup", () => {
      dragging = false;
    });

    const wrap = document.createElement("div");
    wrap.className = "wrap";
    wrap.appendChild(drawerEl);
    wrap.appendChild(pill);

    shadow.appendChild(style);
    shadow.appendChild(wrap);
    document.documentElement.appendChild(hostEl);
  }

  function render() {
    const snap = getTimerSnapshot();
    const shouldShow =
      enabled && snap.visible && snap.sessionKey !== dismissedUntilSessionKey;
    if (!shouldShow) {
      if (hostEl) {
        hostEl.style.display = "none";
      }
      if (tickInterval) {
        window.clearInterval(tickInterval);
        tickInterval = 0;
      }
      return;
    }

    ensureOverlay();
    hostEl.style.display = "block";
    clockEl.textContent = formatMmSs(snap.elapsedSeconds);
    subjectEl.textContent = snap.subject || "Focus";
    const zone = getZoneMeta(snap.elapsedSeconds);
    zoneEl.textContent = snap.running ? zone.label : "Paused";
    zoneEl.style.color = snap.running ? zone.color : "#a1a1aa";
    toggleBtn.textContent = snap.running ? "⏸" : "▶";

    if (snap.running && document.visibilityState === "visible" && !tickInterval) {
      tickInterval = window.setInterval(render, 1000);
    } else if ((!snap.running || document.visibilityState !== "visible") && tickInterval) {
      window.clearInterval(tickInterval);
      tickInterval = 0;
    }
  }

  document.addEventListener("visibilitychange", render);

  try {
    chrome.storage.local.get(
      ["floatingTimerEnabled", "extTimer", "localTimer"],
      (data) => {
        if (chrome.runtime.lastError) return;
        enabled = data.floatingTimerEnabled !== false;
        extTimer = data.extTimer || null;
        localTimer = data.localTimer || null;
        render();
      }
    );

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.floatingTimerEnabled) {
        enabled = changes.floatingTimerEnabled.newValue !== false;
      }
      if (changes.extTimer) {
        extTimer = changes.extTimer.newValue || null;
      }
      if (changes.localTimer) {
        localTimer = changes.localTimer.newValue || null;
      }
      render();
    });
  } catch {
    // Extension context invalidated
  }
})();
