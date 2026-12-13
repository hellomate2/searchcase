// Optional, privacy-friendly usage counts (GoatCounter, https://www.goatcounter.com).
//
// Off unless the build sets VITE_GOATCOUNTER_CODE (the site code, the part before .goatcounter.com).
// What is sent: the page path (never the #hash, which is where a deal lives), the referring site's origin and path,
// and the name of one of the events in analyticsCore.ts. No cookies, no storage, no identifiers, no deal data, no free text.
// Nothing is sent for visitors who set Do Not Track or Global Privacy Control, on localhost, or in automated browsers.
import {
  cleanCode,
  cleanReferrer,
  countUrl,
  type AnalyticsEvent,
} from "./analyticsCore";

export const ANALYTICS_CODE = cleanCode(import.meta.env.VITE_GOATCOUNTER_CODE);
export const ANALYTICS_ON = ANALYTICS_CODE !== "";
export { privacySentence, type AnalyticsEvent } from "./analyticsCore";

function allowed(): boolean {
  if (!ANALYTICS_ON || typeof window === "undefined") return false;
  const n = navigator as Navigator & {
    globalPrivacyControl?: boolean;
    msDoNotTrack?: string;
  };
  if (n.webdriver) return false;
  if (
    n.doNotTrack === "1" ||
    (window as unknown as { doNotTrack?: string }).doNotTrack === "1" ||
    n.msDoNotTrack === "1" ||
    n.globalPrivacyControl
  )
    return false;
  const h = location.hostname;
  return (
    h !== "localhost" &&
    h !== "127.0.0.1" &&
    h !== "[::1]" &&
    !h.endsWith(".local") &&
    location.protocol !== "file:"
  );
}

function send(url: string) {
  try {
    const img = new Image(1, 1);
    img.referrerPolicy = "no-referrer";
    img.src = url;
  } catch {
    /* analytics must never break the app */
  }
}

/** Counts this page load (path only; the deal in the #hash is never read). */
export function trackPageview() {
  if (!allowed()) return;
  send(
    countUrl(ANALYTICS_CODE, {
      path: location.pathname,
      referrer: cleanReferrer(document.referrer, location.origin),
    }),
  );
}

/** Counts a named event. No arguments on purpose: an event cannot carry deal data. */
export function track(event: AnalyticsEvent) {
  if (!allowed()) return;
  send(countUrl(ANALYTICS_CODE, { path: location.pathname, event }));
}
