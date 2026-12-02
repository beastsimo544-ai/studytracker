(() => {
  const params = new URLSearchParams(window.location.search);
  const domain = params.get("domain") || "Distracting site";
  const subject = params.get("subject") || "Focus Session";
  const timerUrl = params.get("timerUrl") || "https://studyingtracker.com/timer";

  const domainEl = document.getElementById("blocked-domain");
  const subjectEl = document.getElementById("active-subject");
  if (domainEl) domainEl.textContent = domain;
  if (subjectEl) subjectEl.textContent = subject;

  const returnBtn = document.getElementById("return-btn");
  if (returnBtn) {
    returnBtn.addEventListener("click", () => {
      window.location.href = timerUrl;
    });
  }

  const snoozeBtn = document.getElementById("snooze-btn");
  if (snoozeBtn) {
    snoozeBtn.addEventListener("click", () => {
      try {
        chrome.runtime.sendMessage({ type: "SNOOZE_STRICT_BLOCKER" }, () => {
          if (domain && domain !== "Distracting site") {
            window.location.href = `https://${domain}`;
          } else {
            window.history.back();
          }
        });
      } catch {
        window.history.back();
      }
    });
  }
})();
