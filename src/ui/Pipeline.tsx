import { useEffect, useId, useRef, useState } from "react";
import { EmptyState } from "./states";
import {
  dueStatus,
  keyboardMove,
  localToday,
  moveCard,
  screenResult,
  shiftStage,
  STAGES,
  stageCounts,
  type PipelineCard,
  type StageId,
} from "../model/pipeline";
import { newId, type SavedDeal } from "../model/storage";
import { irrText, mult, usd } from "./format";
import { Term } from "./learn";

const DUE_LABEL = {
  overdue: "Overdue",
  today: "Due today",
  soon: "This week",
  later: "",
} as const;

export function Pipeline(props: {
  cards: PipelineCard[];
  setCards: (c: PipelineCard[]) => void;
  saved: SavedDeal[];
  currentName: string;
  onAddCurrent: () => void;
  onOpen: (c: PipelineCard) => void;
  onOwn: (c: PipelineCard) => void;
  onExport: () => void;
  onImport: (f: File) => void;
  onBack: () => void;
}) {
  const { cards, setCards } = props;
  const [editing, setEditing] = useState<PipelineCard | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<StageId | null>(null);
  const [showDead, setShowDead] = useState(true);
  const [announce, setAnnounce] = useState("");
  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    pendingFocus.current = null;
    document.querySelector<HTMLElement>('[data-card-id="' + id + '"]')?.focus();
  });
  const step = (id: string, dir: -1 | 1) => {
    const r = keyboardMove(cards, id, dir);
    setCards(r.cards);
    setAnnounce(r.message);
    // The card re-renders in its new column; keep keyboard focus on it (picked up after the next render).
    pendingFocus.current = id;
  };
  const examples = cards.filter((c) => c.example).length;
  const fileRef = useRef<HTMLInputElement>(null);
  const today = localToday();
  const counts = stageCounts(cards);
  const active = cards.filter(
    (c) => c.stage !== "dead" && c.stage !== "closed",
  );
  const due = active.filter((c) => {
    const d = dueStatus(c.nextDate, today);
    return d === "overdue" || d === "today";
  }).length;

  const move = (id: string, stage: StageId) =>
    setCards(moveCard(cards, id, stage));
  const stages = STAGES.filter((s) => showDead || s.id !== "dead");

  return (
    <div className="page page--wide">
      <div className="page__head">
        <div>
          <h1>
            Deal pipeline <Term k="pipeline" inline />
          </h1>
          <p className="muted">
            {cards.length === 0
              ? "Track every business you look at, from first listing to close. Stored in this browser only."
              : active.length +
                " active · " +
                counts.loi +
                " at LOI · " +
                counts.closed +
                " closed" +
                (due
                  ? " · " + due + " next step" + (due > 1 ? "s" : "") + " due"
                  : "")}
          </p>
        </div>
        <div className="page__actions">
          <button
            type="button"
            className="btn btn--light"
            onClick={props.onBack}
          >
            ← Model
          </button>
          <button
            type="button"
            className="btn btn--light"
            onClick={props.onExport}
            disabled={cards.length === 0 && props.saved.length === 0}
          >
            Export JSON
          </button>
          <button
            type="button"
            className="btn btn--light"
            onClick={() => fileRef.current?.click()}
          >
            Import JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) props.onImport(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="btn btn--light"
            onClick={() =>
              setEditing({
                id: newId(),
                name: "",
                stage: "sourced",
                notes: "",
                nextStep: "",
                nextDate: "",
                broker: "",
                passReason: "",
                createdAt: Date.now(),
                updatedAt: Date.now(),
              })
            }
          >
            + Blank card
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={props.onAddCurrent}
          >
            + Add “
            {props.currentName.length > 28
              ? props.currentName.slice(0, 26) + "…"
              : props.currentName}
            ”
          </button>
        </div>
      </div>

      {cards.length === 0 ? (
        <EmptyState
          big
          icon="deal"
          title="No deals in your pipeline yet"
          actions={
            <button
              type="button"
              className="btn btn--primary"
              onClick={props.onAddCurrent}
            >
              Add the current deal
            </button>
          }
        >
          Add the deal you're modeling, or a blank card for a listing you just
          found. Each card keeps notes, a next step with a date, and a link back
          to its model.
        </EmptyState>
      ) : (
        <>
          <div className="pipe-controls">
            <label className="chk chk--inline">
              <input
                type="checkbox"
                checked={showDead}
                onChange={(e) => setShowDead(e.target.checked)}
              />{" "}
              Show passed deals
            </label>
            {examples > 0 && (
              <button
                type="button"
                className="link-btn small"
                onClick={() => setCards(cards.filter((c) => !c.example))}
              >
                Remove the {examples} example card{examples === 1 ? "" : "s"}
              </button>
            )}
          </div>
          <p className="sr-only" aria-live="polite" data-testid="pipe-live">
            {announce}
          </p>
          <div className="board" role="list" aria-label="Pipeline stages">
            {stages.map((s) => {
              const list = cards
                .filter((c) => c.stage === s.id)
                .sort((a, b) =>
                  (a.nextDate || "9999").localeCompare(b.nextDate || "9999"),
                );
              return (
                <section
                  key={s.id}
                  role="listitem"
                  aria-label={
                    s.label +
                    ", " +
                    list.length +
                    " deal" +
                    (list.length === 1 ? "" : "s")
                  }
                  className={
                    "col col--" + s.id + (over === s.id ? " is-over" : "")
                  }
                  onDragOver={(e) => {
                    if (!dragId) return;
                    e.preventDefault();
                    setOver(s.id);
                  }}
                  onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragId) move(dragId, s.id);
                    setDragId(null);
                    setOver(null);
                  }}
                >
                  <header className="col__head" title={s.hint}>
                    <h2>{s.label}</h2>
                    <span className="col__count">{list.length}</span>
                  </header>
                  <ul className="col__list">
                    {list.length === 0 && (
                      <li className="col__empty">{s.hint}</li>
                    )}
                    {list.map((c) => {
                      const d = dueStatus(c.nextDate, today);
                      return (
                        <li
                          key={c.id}
                          className={
                            "pcard" + (dragId === c.id ? " is-drag" : "")
                          }
                          draggable
                          tabIndex={0}
                          data-card-id={c.id}
                          aria-label={
                            c.name +
                            ", " +
                            s.label +
                            ". Left and right arrow keys move it between stages."
                          }
                          onDragStart={() => setDragId(c.id)}
                          onDragEnd={() => {
                            setDragId(null);
                            setOver(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            if (
                              e.key === "ArrowRight" ||
                              e.key === "ArrowLeft"
                            ) {
                              e.preventDefault();
                              step(c.id, e.key === "ArrowRight" ? 1 : -1);
                            } else if (e.key === "Enter") {
                              // Without this the same keypress would submit the dialog's form as soon as it opens.
                              e.preventDefault();
                              setEditing(c);
                            }
                          }}
                        >
                          <div className="pcard__top">
                            <div className="pcard__name">{c.name}</div>
                            {c.example && (
                              <span className="pcard__ex">Example</span>
                            )}
                          </div>
                          {c.snapshot?.industry && (
                            <div className="pcard__meta">
                              {c.snapshot.industry}
                            </div>
                          )}
                          {c.snapshot && (
                            <div className="pcard__nums">
                              Asking{" "}
                              {usd(c.snapshot.asking ?? c.snapshot.price, {
                                compact: true,
                              })}
                              {c.snapshot.multiple != null && (
                                <> · {mult(c.snapshot.multiple, 1)} EBITDA</>
                              )}
                            </div>
                          )}
                          {screenResult(c.snapshot) && (
                            <div
                              className={
                                "pcard__screen pcard__screen--" +
                                screenResult(c.snapshot)
                              }
                              data-testid="pcard-screen"
                            >
                              {screenResult(c.snapshot) === "pass"
                                ? "Passes"
                                : "Fails"}{" "}
                              1.25x DSCR at asking ·{" "}
                              {mult(c.snapshot!.screenDscr ?? null)}
                            </div>
                          )}
                          {c.snapshot && (
                            <div className="pcard__meta">
                              As modeled:{" "}
                              {usd(c.snapshot.price, { compact: true })} · IRR{" "}
                              {irrText(c.snapshot.irr)}
                            </div>
                          )}
                          {c.stage === "dead" && c.passReason && (
                            <div className="pcard__pass">
                              Passed: {c.passReason}
                            </div>
                          )}
                          {c.broker && (
                            <div className="pcard__meta">{c.broker}</div>
                          )}
                          {(c.nextStep || c.nextDate) && (
                            <div
                              className={
                                "pcard__next" + (d ? " pcard__next--" + d : "")
                              }
                            >
                              <span>{c.nextStep || "Next step"}</span>
                              {c.nextDate && (
                                <time dateTime={c.nextDate}>
                                  {d && DUE_LABEL[d]
                                    ? DUE_LABEL[d] + " · "
                                    : ""}
                                  {new Date(
                                    c.nextDate + "T12:00:00",
                                  ).toLocaleDateString("en-US", {
                                    month: "short",
                                    day: "numeric",
                                  })}
                                </time>
                              )}
                            </div>
                          )}
                          {c.notes && (
                            <p className="pcard__notes">
                              {c.notes.length > 120
                                ? c.notes.slice(0, 118) + "…"
                                : c.notes}
                            </p>
                          )}
                          <div className="pcard__actions">
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={"Move " + c.name + " back a stage"}
                              disabled={c.stage === STAGES[0].id}
                              onClick={() =>
                                move(c.id, shiftStage(c.stage, -1))
                              }
                            >
                              ←
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={"Move " + c.name + " forward a stage"}
                              disabled={
                                c.stage === STAGES[STAGES.length - 1].id
                              }
                              onClick={() => move(c.id, shiftStage(c.stage, 1))}
                            >
                              →
                            </button>
                            <button
                              type="button"
                              className="link-btn small"
                              onClick={() => setEditing(c)}
                            >
                              Edit
                            </button>
                            {(c.savedId || c.code) && (
                              <button
                                type="button"
                                className="link-btn small"
                                onClick={() => props.onOpen(c)}
                              >
                                Open model
                              </button>
                            )}
                            {c.stage === "closed" && (c.savedId || c.code) && (
                              <button
                                type="button"
                                className="link-btn small"
                                onClick={() => props.onOwn(c)}
                                data-testid="track-actuals"
                              >
                                Track actuals
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
          <p className="muted small">
            Drag cards between stages, use the arrow buttons, or focus a card
            and press the left or right arrow key (Enter edits it). Everything
            is saved in this browser. Use Export JSON to back up or move to
            another computer.
          </p>
        </>
      )}

      {editing && (
        <CardDialog
          card={editing}
          saved={props.saved}
          isNew={!cards.some((c) => c.id === editing.id)}
          onClose={() => setEditing(null)}
          onSave={(c) => {
            const exists = cards.some((x) => x.id === c.id);
            setCards(
              exists
                ? cards.map((x) =>
                    x.id === c.id ? { ...c, updatedAt: Date.now() } : x,
                  )
                : [...cards, c],
            );
            setEditing(null);
          }}
          onDelete={() => {
            setCards(cards.filter((x) => x.id !== editing.id));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function CardDialog({
  card,
  saved,
  isNew,
  onClose,
  onSave,
  onDelete,
}: {
  card: PipelineCard;
  saved: SavedDeal[];
  isNew: boolean;
  onClose: () => void;
  onSave: (c: PipelineCard) => void;
  onDelete: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [c, setC] = useState(card);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const set = <K extends keyof PipelineCard>(k: K, v: PipelineCard[K]) =>
    setC((p) => ({ ...p, [k]: v }));
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={id + "t"}
      onClose={onClose}
      onCancel={onClose}
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!c.name.trim()) return;
          onSave({ ...c, name: c.name.trim().slice(0, 120) });
        }}
      >
        <h2 id={id + "t"}>
          {isNew ? "New pipeline card" : "Edit " + card.name}
        </h2>
        <div className="form-grid">
          <div className="field field--full">
            <label htmlFor={id + "n"}>Business name</label>
            <div className="field__box">
              <input
                id={id + "n"}
                required
                value={c.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder="e.g. Sunrise HVAC (Tucson)"
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor={id + "s"}>Stage</label>
            <div className="field__box">
              <select
                id={id + "s"}
                value={c.stage}
                onChange={(e) => set("stage", e.target.value as StageId)}
              >
                {STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor={id + "b"}>Broker</label>
            <div className="field__box">
              <input
                id={id + "b"}
                value={c.broker}
                onChange={(e) => set("broker", e.target.value.slice(0, 200))}
                placeholder="Broker name, BizBuySell, referral…"
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor={id + "x"}>Next step</label>
            <div className="field__box">
              <input
                id={id + "x"}
                value={c.nextStep}
                onChange={(e) => set("nextStep", e.target.value.slice(0, 300))}
                placeholder="e.g. Call broker about addbacks"
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor={id + "d"}>Next step date</label>
            <div className="field__box">
              <input
                id={id + "d"}
                type="date"
                value={c.nextDate}
                onChange={(e) => set("nextDate", e.target.value)}
              />
            </div>
          </div>
          {c.stage === "dead" && (
            <div className="field field--full">
              <label htmlFor={id + "p"}>Pass reason</label>
              <div className="field__box">
                <input
                  id={id + "p"}
                  value={c.passReason}
                  onChange={(e) =>
                    set("passReason", e.target.value.slice(0, 300))
                  }
                  placeholder="e.g. Fails 1.25x DSCR at asking; seller would not carry a note"
                />
              </div>
            </div>
          )}
          <div className="field field--full">
            <label htmlFor={id + "l"}>Linked model</label>
            <div className="field__box">
              <select
                id={id + "l"}
                value={c.savedId ?? ""}
                onChange={(e) => set("savedId", e.target.value || undefined)}
              >
                <option value="">
                  {c.code ? "Snapshot taken when the card was added" : "None"}
                </option>
                {saved.map((d) => (
                  <option key={d.id} value={d.id}>
                    Saved deal: {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field field--full">
            <label htmlFor={id + "o"}>Notes</label>
            <textarea
              id={id + "o"}
              rows={5}
              value={c.notes}
              onChange={(e) => set("notes", e.target.value.slice(0, 5000))}
              placeholder="What you learned, red flags, people involved…"
            />
          </div>
        </div>
        <div className="dialog__actions">
          {!isNew && (
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                if (
                  window.confirm(
                    'Delete "' + card.name + '" from the pipeline?',
                  )
                )
                  onDelete();
              }}
            >
              Delete
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn--light" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={!c.name.trim()}
          >
            {isNew ? "Add card" : "Save"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
