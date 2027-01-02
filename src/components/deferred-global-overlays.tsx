"use client";

import dynamic from "next/dynamic";

const AmbientBackground = dynamic(
  () => import("@/components/ambient-background"),
  { ssr: false }
);
const IosInstallBanner = dynamic(
  () => import("@/components/ios-install-banner"),
  { ssr: false }
);
const PwaUpdateBanner = dynamic(
  () => import("@/components/pwa-update-banner"),
  { ssr: false }
);
const FreeTrialPopupModal = dynamic(
  () => import("@/components/free-trial-popup-modal"),
  { ssr: false }
);
const AndroidBetaTesterModal = dynamic(
  () => import("@/components/android-beta-tester-modal"),
  { ssr: false }
);
const CloudTimerSyncBridge = dynamic(
  () => import("@/components/cloud-timer-sync-bridge"),
  { ssr: false }
);

export function DeferredAmbientBackground() {
  return <AmbientBackground />;
}

export function DeferredGlobalOverlays() {
  return (
    <>
      <IosInstallBanner />
      <PwaUpdateBanner />
      <FreeTrialPopupModal />
      <AndroidBetaTesterModal />
      <CloudTimerSyncBridge />
    </>
  );
}
