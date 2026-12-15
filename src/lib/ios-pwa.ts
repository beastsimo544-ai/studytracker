export const OPEN_IOS_INSTALL_PROMPT_EVENT =
  "studytracker:open-ios-install-prompt";

export function openIosInstallPrompt(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_IOS_INSTALL_PROMPT_EVENT));
}

export function isIosDevice(
  userAgent: string,
  platform?: string,
  maxTouchPoints?: number
): boolean {
  const ua = userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  if (
    platform === "MacIntel" &&
    typeof maxTouchPoints === "number" &&
    maxTouchPoints > 1
  ) {
    return true;
  }
  if (/Macintosh/i.test(ua) && typeof maxTouchPoints === "number" && maxTouchPoints > 1) {
    return true;
  }
  return false;
}

export function isStandalonePwaMode(env?: {
  standalone?: boolean;
  displayModeStandalone?: boolean;
}): boolean {
  if (env) {
    return Boolean(env.standalone || env.displayModeStandalone);
  }
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const iosStandalone = nav.standalone === true;
  const mediaStandalone =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  return iosStandalone || mediaStandalone;
}

export function detectIosInAppBrowser(userAgent: string): {
  isInApp: boolean;
  appName: string | null;
} {
  const ua = userAgent || "";
  if (/Instagram/i.test(ua)) return { isInApp: true, appName: "Instagram" };
  if (/WhatsApp/i.test(ua)) return { isInApp: true, appName: "WhatsApp" };
  if (/FBAN\/Messenger|Messenger/i.test(ua)) {
    return { isInApp: true, appName: "Messenger" };
  }
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) {
    return { isInApp: true, appName: "Facebook" };
  }
  if (/BytedanceWebview|musical_ly|TikTok/i.test(ua)) {
    return { isInApp: true, appName: "TikTok" };
  }
  if (/Snapchat/i.test(ua)) return { isInApp: true, appName: "Snapchat" };
  if (/Twitter|TwitterAndroid/i.test(ua)) {
    return { isInApp: true, appName: "X (Twitter)" };
  }
  if (/LinkedInApp/i.test(ua)) return { isInApp: true, appName: "LinkedIn" };
  if (/Line\//i.test(ua)) return { isInApp: true, appName: "LINE" };
  if (/MicroMessenger/i.test(ua)) return { isInApp: true, appName: "WeChat" };
  if (/Telegram/i.test(ua)) return { isInApp: true, appName: "Telegram" };
  return { isInApp: false, appName: null };
}

export function evaluateIosInstallPrompt(params: {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  isNativeCapacitor: boolean;
  isStandalone: boolean;
}): {
  mode: "hidden" | "in_app_browser" | "safari_install";
  appName: string | null;
} {
  if (params.isNativeCapacitor || params.isStandalone) {
    return { mode: "hidden", appName: null };
  }
  if (!isIosDevice(params.userAgent, params.platform, params.maxTouchPoints)) {
    return { mode: "hidden", appName: null };
  }
  const inApp = detectIosInAppBrowser(params.userAgent);
  if (inApp.isInApp) {
    return { mode: "in_app_browser", appName: inApp.appName };
  }
  return { mode: "safari_install", appName: null };
}

export function getIosWebPushState(params: {
  isIos: boolean;
  isStandalone: boolean;
  hasNotificationApi: boolean;
}): "supported" | "requires_standalone" | "unsupported" {
  if (params.isIos && !params.isStandalone) {
    return "requires_standalone";
  }
  if (!params.hasNotificationApi) {
    return "unsupported";
  }
  return "supported";
}
