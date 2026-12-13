// Pure helpers for the optional analytics (no import.meta, so vite.config.ts and tests can import them).

export type AnalyticsEvent =
  | "example-opened"
  | "deal-created"
  | "listing-pasted"
  | "optimizer-run"
  | "compare-used"
  | "loi-generated"
  | "loan-package-generated"
  | "investor-onepager-opened"
  | "excel-export"
  | "lender-package-export"
  | "share-link-copied"
  | "landing-example-cta"
  | "landing-own-listing-cta";

export const ANALYTICS_EVENTS: readonly AnalyticsEvent[] = [
  "example-opened",
  "deal-created",
  "listing-pasted",
  "optimizer-run",
  "compare-used",
  "loi-generated",
  "loan-package-generated",
  "investor-onepager-opened",
  "excel-export",
  "lender-package-export",
  "share-link-copied",
  "landing-example-cta",
  "landing-own-listing-cta",
];

const CODE_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

/** The GoatCounter site code, or '' when analytics is off (or the value is not a plausible code). */
export function cleanCode(raw: unknown): string {
  const c = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return CODE_RE.test(c) ? c : "";
}

/** Origin + path of the referrer when it is a different site; never its query or hash. */
export function cleanReferrer(referrer: string, ownOrigin: string): string {
  try {
    const u = new URL(referrer);
    if (
      u.origin === ownOrigin ||
      (u.protocol !== "https:" && u.protocol !== "http:")
    )
      return "";
    return u.origin + u.pathname;
  } catch {
    return "";
  }
}

/** The one request that counts a page view or an event. Pure, so a test can check exactly what leaves the browser. */
export function countUrl(
  code: string,
  hit: { path: string; referrer?: string; event?: AnalyticsEvent },
): string {
  const q = new URLSearchParams();
  if (hit.event) {
    q.set("p", hit.event);
    q.set("e", "true");
    q.set("t", hit.event);
  } else {
    q.set("p", hit.path);
  }
  if (hit.referrer) q.set("r", hit.referrer);
  return "https://" + code + ".goatcounter.com/count?" + q.toString();
}

/** The privacy sentence shown on the landing page, in the app footer and in README/PRIVACY (kept in one place). */
export function privacySentence(on: boolean): string {
  return on
    ? 'Your deal never leaves your browser: it is not uploaded, stored on a server or sent to any analytics tool. The site counts anonymous page views and a few button clicks (for example, "example opened") with GoatCounter, which sets no cookies, and it skips visitors who send Do Not Track.'
    : "Your deal never leaves your browser, and this site uses no analytics and no cookies.";
}
