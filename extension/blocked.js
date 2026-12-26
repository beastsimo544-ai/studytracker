(() => {
  const params = new URLSearchParams(window.location.search);
  const domain = params.get("domain") || "Blocked site";
  const category = (params.get("category") || "distracting").toLowerCase();
  const mode = (params.get("mode") || "strict").toLowerCase();
  const subject = params.get("subject") || "Focus Session";
  const timerUrl = params.get("timerUrl") || "https://studyingtracker.com/timer";
  const startedAtParam = Number(params.get("startedAt") || 0);
  const endsAtParam = Number(params.get("endsAt") || 0);
  const blockTargetMin = Math.max(15, Number(params.get("blockTargetMin") || 90));

  const isDeepFocus = mode === "deep_focus";
  const categoryLabel =
    category === "neutral"
      ? "Neutral"
      : category === "study"
        ? "Study"
        : "Distracting";

  if (isDeepFocus) {
    document.body.classList.add("mode-deep-focus");
  }

  const modePill = document.getElementById("mode-pill");
  const headline = document.getElementById("headline");
  const domainEl = document.getElementById("blocked-domain");
  const categoryEl = document.getElementById("blocked-category");
  const reasonCopy = document.getElementById("reason-copy");
  const subjectEl = document.getElementById("active-subject");
  const timerLabelEl = document.getElementById("timer-label");
  const timerClockEl = document.getElementById("timer-clock");
  const returnBtn = document.getElementById("return-btn");
  const passBtn = document.getElementById("pass-btn");
  const secondaryBtn = document.getElementById("secondary-btn");

  if (passBtn) {
    try {
      chrome.runtime.sendMessage({ type: "GET_UNBLOCK_PASS_STATUS" }, (res) => {
        if (chrome.runtime.lastError || !res) return;
        const left = Math.max(0, Number(res.remainingToday) || 0);
        passBtn.textContent =
          left > 0
            ? `⏱️ 5-Min Unblock Pass (${left} left today)`
            : "⏱️ Unblock Pass Used Up (0/2 today)";
        if (left === 0) {
          passBtn.disabled = true;
          passBtn.style.opacity = "0.45";
          passBtn.style.cursor = "not-allowed";
        }
      });
    } catch {
      // Ignore messaging error
    }

    passBtn.addEventListener("click", () => {
      const fallbackUrl = domain && domain !== "Blocked site" ? `https://${domain}` : null;
      passBtn.disabled = true;
      try {
        chrome.runtime.sendMessage({ type: "USE_UNBLOCK_PASS", domain }, (res) => {
          if (res && res.ok && fallbackUrl) {
            window.location.href = fallbackUrl;
          } else {
            passBtn.textContent = "⏱️ Unblock Pass Used Up (0/2 today)";
            passBtn.style.opacity = "0.45";
          }
        });
      } catch {
        window.history.back();
      }
    });
  }

  if (domainEl) domainEl.textContent = domain;
  if (categoryEl) categoryEl.textContent = categoryLabel;
  if (subjectEl) subjectEl.textContent = subject;

  if (isDeepFocus) {
    if (modePill) modePill.textContent = "🔒 Deep Focus Mode Active";
    if (headline) headline.textContent = "Deep Focus Locked";
    if (reasonCopy && domainEl && categoryEl) {
      reasonCopy.innerHTML = "";
      reasonCopy.appendChild(domainEl);
      reasonCopy.appendChild(document.createTextNode(" ("));
      reasonCopy.appendChild(categoryEl);
      reasonCopy.appendChild(
        document.createTextNode(
          ") is strictly blocked during Deep Focus Mode. Only Study-categorized sites and StudyTracker stay open."
        )
      );
    }
    if (secondaryBtn) {
      secondaryBtn.textContent = "Disable Deep Focus Mode";
    }
  }

  function formatCountdown(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    if (h > 0) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function updateClock() {
    if (!timerClockEl) return;
    const now = Date.now();
    if (endsAtParam > 0 && endsAtParam > now) {
      if (timerLabelEl) timerLabelEl.textContent = "Remaining in Focus Timer";
      timerClockEl.textContent = formatCountdown((endsAtParam - now) / 1000);
      return;
    }
    if (startedAtParam > 0) {
      const targetEnd = startedAtParam + blockTargetMin * 60 * 1000;
      if (now < targetEnd) {
        if (timerLabelEl) {
          timerLabelEl.textContent = `Remaining in ${blockTargetMin}m Focus Block`;
        }
        timerClockEl.textContent = formatCountdown((targetEnd - now) / 1000);
      } else {
        if (timerLabelEl) timerLabelEl.textContent = "Deep Flow Elapsed (1.25x Zone)";
        timerClockEl.textContent = formatCountdown((now - startedAtParam) / 1000);
      }
      return;
    }
    if (timerLabelEl) timerLabelEl.textContent = "Deep Focus Target Block";
    timerClockEl.textContent = formatCountdown(blockTargetMin * 60);
  }

  updateClock();
  window.setInterval(updateClock, 1000);

  if (returnBtn) {
    returnBtn.addEventListener("click", () => {
      try {
        chrome.tabs.query({}, (tabs) => {
          const studyTab = (tabs || []).find((t) => {
            const url = String(t.url || "").toLowerCase();
            return (
              url.includes("studyingtracker.com") ||
              url.includes("studytracker-e2vs.vercel.app")
            );
          });
          if (studyTab && typeof studyTab.id === "number") {
            chrome.tabs.update(studyTab.id, { active: true });
            if (typeof studyTab.windowId === "number") {
              chrome.windows.update(studyTab.windowId, { focused: true });
            }
          } else {
            window.location.href = timerUrl;
          }
        });
      } catch {
        window.location.href = timerUrl;
      }
    });
  }

  if (secondaryBtn) {
    secondaryBtn.addEventListener("click", () => {
      const fallbackUrl = domain && domain !== "Blocked site" ? `https://${domain}` : null;
      try {
        if (isDeepFocus) {
          chrome.runtime.sendMessage({ type: "SET_DEEP_FOCUS", enabled: false }, () => {
            if (fallbackUrl) {
              window.location.href = fallbackUrl;
            } else {
              window.history.back();
            }
          });
        } else {
          chrome.runtime.sendMessage({ type: "SNOOZE_STRICT_BLOCKER" }, () => {
            if (fallbackUrl) {
              window.location.href = fallbackUrl;
            } else {
              window.history.back();
            }
          });
        }
      } catch {
        window.history.back();
      }
    });
  }
})();
