export type LiveTabStatus = "idle" | "studying" | "break" | "paused";

let lastStatus: LiveTabStatus | null = null;

function buildDotIconUrl(dotColor: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#09090b"/><circle cx="32" cy="32" r="21" fill="none" stroke="#27272a" stroke-width="4"/><circle cx="32" cy="32" r="14" fill="${dotColor}"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const STATUS_ICON_HREF: Record<LiveTabStatus, string> = {
  idle: "/icon.svg",
  studying: buildDotIconUrl("#10b981"),
  break: buildDotIconUrl("#2dd4bf"),
  paused: buildDotIconUrl("#f59e0b"),
};

export function setLiveTabFavicon(status: LiveTabStatus): void {
  if (typeof document === "undefined") return;
  if (lastStatus === status) return;
  lastStatus = status;

  let linkEl = document.querySelector<HTMLLinkElement>(
    'link[data-st-live-favicon="1"]'
  );
  if (!linkEl) {
    linkEl = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  }
  if (!linkEl) {
    linkEl = document.createElement("link");
    linkEl.rel = "icon";
    document.head.appendChild(linkEl);
  }
  linkEl.setAttribute("data-st-live-favicon", "1");
  linkEl.type = "image/svg+xml";
  linkEl.href = STATUS_ICON_HREF[status];
}

export function formatTabClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
