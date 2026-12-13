import { useEffect, useRef, useState } from "react";

export type TourView =
  "model" | "optimize" | "compare" | "package" | "pipeline";

export const FIRST_RUN_STEPS: {
  view: TourView;
  title: string;
  body: string;
}[] = [
  {
    view: "model",
    title: "The model",
    body: "Every number here is live: the SBA 7(a) loan, cash to close, the lender's 1.25x DSCR test and your IRR. Change any input on the left and the whole model reruns.",
  },
  {
    view: "optimize",
    title: "A structure the lender will approve",
    body: "The optimizer tests 1,332 mixes of cash, seller note and standby against the SBA's equity, loan-cap and DSCR rules, explains every failure, and applies the best one in a click.",
  },
  {
    view: "compare",
    title: "Compare deals side by side",
    body: "Pick up to four deals for SBA pass or fail, payback, the industry's charge-off rate and a verdict computed only from the numbers.",
  },
  {
    view: "package",
    title: "Hand the lender a package",
    body: "Sources and uses, DSCR by year, global cash flow and a personal guaranty summary, ready to print. Personal figures stay in this browser and never go into a share link.",
  },
  {
    view: "pipeline",
    title: "Track every deal you look at",
    body: "Move deals from Sourced to Closed by dragging or with the arrow keys. The example cards are labeled; remove them once you add your own.",
  },
];

/** A short, skippable first-run tour across the main views. Non-modal: the page stays usable behind it. */
export function FirstRunTour({
  go,
  onDone,
}: {
  go: (v: TourView) => void;
  onDone: () => void;
}) {
  const [k, setK] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const step = FIRST_RUN_STEPS[k];
  const last = k === FIRST_RUN_STEPS.length - 1;
  useEffect(() => {
    go(step.view);
    panel.current?.focus();
  }, [step.view, go]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onDone]);
  return (
    <div
      className="frt"
      role="dialog"
      aria-modal="false"
      aria-labelledby="frt-title"
      aria-describedby="frt-body"
      tabIndex={-1}
      ref={panel}
      data-testid="first-run-tour"
    >
      <div className="frt__count">
        Quick tour · {k + 1} of {FIRST_RUN_STEPS.length}
      </div>
      <h2 id="frt-title">{step.title}</h2>
      <p id="frt-body">{step.body}</p>
      <div className="frt__nav">
        <button type="button" className="link-btn" onClick={onDone}>
          Skip tour
        </button>
        <span className="spacer" />
        {k > 0 && (
          <button
            type="button"
            className="btn btn--light btn--sm"
            onClick={() => setK(k - 1)}
          >
            Back
          </button>
        )}
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={() => {
            if (!last) return setK(k + 1);
            go("model");
            onDone();
          }}
        >
          {last ? "Done" : "Next"}
        </button>
      </div>
    </div>
  );
}
