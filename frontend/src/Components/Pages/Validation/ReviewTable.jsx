import { useEffect, useMemo, useRef, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import {
  CellApiModule,
  CellStyleModule,
  ClientSideRowModelModule,
  ExternalFilterModule,
  LargeTextEditorModule,
  ModuleRegistry,
  PaginationModule,
  QuickFilterModule,
  RowApiModule,
  RowAutoHeightModule,
  RowSelectionModule,
  RowStyleModule,
  ScrollApiModule,
  TextEditorModule,
  ValidationModule,
} from "ag-grid-community";
import { Check, Maximize2, Minimize2, PartyPopper, Search, SearchX, Undo2 } from "lucide-react";
import ConfirmModal from "../../common/ConfirmModal";
import Dropdown from "../../common/Dropdown";
import { notify } from "../../../utils/notify";
import { GRID_THEME, PAGE_SIZES } from "./recordsGrid";
import { BULK_CHOICES, COMMENT_MIN, STATUS_CHIP, bulkOption, disagrees, itemStatus, needsComment, optionOf, snapshot } from "./reviewItems";
import { plural } from "./validationData";
import "./AllRecords.css";
import "./BatchData.css";
import "./ReviewTable.css";

ModuleRegistry.registerModules([
  ClientSideRowModelModule,
  RowSelectionModule,
  QuickFilterModule,
  ExternalFilterModule,
  LargeTextEditorModule,
  TextEditorModule,
  RowAutoHeightModule,
  PaginationModule,
  CellStyleModule,
  RowStyleModule,
  RowApiModule,
  CellApiModule,
  ScrollApiModule,
  ...(import.meta.env.DEV ? [ValidationModule] : []),
]);

const BANDS = [
  { value: "", label: "Any match score" },
  { value: "97", label: "Score 97% or more" },
  { value: "90", label: "Score 90% to 97%" },
  { value: "0", label: "Score below 90%" },
];
const SHOW = [
  ["open", "To decide"],
  ["done", "Decided"],
  ["", "All"],
];
const BULK_DEFAULT = { choice: "accept", cot: "", comment: "" };

function RecordCell({ data }) {
  return (
    <div className="vr-rt-rec">
      <b>{data.it.record}</b>
      <span className="mc-caption">
        {data.it.row_no ? `Row ${data.it.row_no.toLocaleString()} · ` : ""}
        {data.it.check_name}
      </span>
    </div>
  );
}

function FileCell({ data }) {
  return (
    <div className="vr-rt-fs">
      <span>
        <span className="mc-caption">File</span> {data.it.file}
      </span>
      <span>
        <span className="mc-caption">Suggested</span> <b>{data.it.suggest}</b>
      </span>
    </div>
  );
}

function EvidenceCell({ data }) {
  const { it } = data;
  if (it.score !== null && it.score !== undefined) {
    return (
      <div className="vr-rt-ev">
        <b>{it.score}%</b>
        <span className="mc-caption">{it.lead !== null && it.lead !== undefined ? `lead ${it.lead} pts${it.lead < 2 ? " · close" : ""}` : "one match"}</span>
      </div>
    );
  }
  if (it.agree) {
    return it.agree.of ? (
      <div className="vr-rt-ev">
        <b>
          {it.agree.n} of {it.agree.of}
        </b>
        <span className="mc-caption">sources agree</span>
      </div>
    ) : (
      <div className="vr-rt-ev">
        <b>No values</b>
        <span className="mc-caption">No source has one</span>
      </div>
    );
  }
  return <span className="mc-caption">See details</span>;
}

function DecisionCell({ data, context }) {
  const { it } = data;
  const ctx = context.get();
  return (
    <div className="vr-rt-dec">
      <Dropdown
        size="sm"
        value={data.pendingV || it.decision?.v || ""}
        placeholder="Choose a decision…"
        ariaLabel={`Decision for ${it.record}, ${it.check_name}`}
        disabled={!ctx.canDecide}
        options={it.options.map((o) => ({ value: o.v, label: o.label }))}
        onChange={(v) => context.get().choose(it, v)}
      />
    </div>
  );
}

function CommentCell({ data, context }) {
  if (data.comment) return <span className="vr-rt-comment">{data.comment}</span>;
  if (data.pendingV) return <span className="vr-rt-need">Required for this decision</span>;
  return <span className="mc-caption">{context.get().canDecide ? "Add a comment…" : "—"}</span>;
}

function StatusCell({ value }) {
  return <span className={`mc-chip ${STATUS_CHIP[value]}`}>{value}</span>;
}

function DetailsCell({ data, context }) {
  return (
    <button
      type="button"
      className="mc-btn mc-btn-ghost mc-btn-sm"
      aria-label={`Details for ${data.it.record}, ${data.it.check_name}`}
      onClick={(e) => {
        e.stopPropagation();
        context.get().details(data.it);
      }}
    >
      Details
    </button>
  );
}

export default function ReviewTable({ run, review, canDecide, busy, undo, onDecide, onUndo, onDetails }) {
  const items = review.items;
  const [filters, setFilters] = useState({ show: "open", check: "", band: "", disagree: false, q: "" });
  const [pending, setPending] = useState({});
  const [notes, setNotes] = useState({});
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulk, setBulk] = useState(BULK_DEFAULT);
  const [bulkError, setBulkError] = useState("");
  const [confirmBulk, setConfirmBulk] = useState(null);
  const [shown, setShown] = useState(null);
  const [full, setFull] = useState(false);
  const apiRef = useRef(null);
  const filterRef = useRef(filters);
  const fullButton = useRef(null);
  const ctxRef = useRef(null);
  const context = useMemo(() => ({ get: () => ctxRef.current }), []);
  filterRef.current = filters;

  const rows = useMemo(
    () =>
      items.map((it) => ({
        id: it.id,
        it,
        record: `${it.record} row ${it.row_no || ""} ${it.check_name} ${it.file} ${it.suggest}`,
        why: it.why,
        decision: it.decision?.label || (pending[it.id] ? optionOf(it, pending[it.id])?.label : "") || "",
        comment: it.decision ? it.decision.comment : notes[it.id] ?? it.comment ?? "",
        pendingV: pending[it.id] || "",
        status: itemStatus(it, pending[it.id]),
      })),
    [items, pending, notes],
  );
  const byId = useMemo(() => Object.fromEntries(items.map((it) => [it.id, it])), [items]);
  const selected = selectedIds.map((id) => byId[id]).filter(Boolean);

  const done = items.filter((it) => it.decision).length;
  const left = items.length - done;
  const checks = review.checks;
  const inShow = (it) => (filters.show === "open" ? !it.decision : filters.show === "done" ? !!it.decision : true);

  const passes = (it) => {
    const f = filterRef.current;
    if (f.show === "open" && it.decision) return false;
    if (f.show === "done" && !it.decision) return false;
    if (f.check && it.check !== f.check) return false;
    if (f.band) {
      if (it.score === null || it.score === undefined) return false;
      if (f.band === "97" && it.score < 97) return false;
      if (f.band === "90" && (it.score < 90 || it.score >= 97)) return false;
      if (f.band === "0" && it.score >= 90) return false;
    }
    if (f.disagree && !disagrees(it)) return false;
    return true;
  };

  useEffect(() => {
    apiRef.current?.onFilterChanged();
  }, [filters.show, filters.check, filters.band, filters.disagree]);

  useEffect(() => {
    if (!full) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector(".ag-popup, .mc-dd-portal, .modal.show")) setFull(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.classList.add("vr-no-scroll");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("vr-no-scroll");
    };
  }, [full]);

  const decideOne = async (it, v, comment) => {
    const before = snapshot(it);
    const res = await onDecide([{ id: it.id, v, comment }], null, { items: [before], desc: `${it.record}: ${optionOf(it, v)?.label || "cleared"}` });
    if (res) {
      setPending((p) => ({ ...p, [it.id]: undefined }));
      notify.success("Decision saved", `${it.record} · ${optionOf(it, v)?.label}`);
    }
  };

  const [editId, setEditId] = useState(null);
  useEffect(() => {
    if (!editId) return undefined;
    const frame = requestAnimationFrame(() => {
      setEditId(null);
      const api = apiRef.current;
      const node = api?.getRowNode(editId);
      if (!api || !node?.displayed) return;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      api.ensureNodeVisible(node);
      api.ensureColumnVisible("comment");
      api.setFocusedCell(node.rowIndex, "comment");
      api.startEditingCell({ rowIndex: node.rowIndex, colKey: "comment" });
    });
    return () => cancelAnimationFrame(frame);
  }, [editId, rows]);
  const startComment = (it) => setEditId(it.id);

  ctxRef.current = {
    canDecide,
    busy,
    details: onDetails,
    choose: (it, v) => {
      const comment = (notes[it.id] ?? it.decision?.comment ?? "").trim();
      if (needsComment(it, v) && comment.length < COMMENT_MIN) {
        setPending((p) => ({ ...p, [it.id]: v }));
        notify.info("This decision needs a comment", `Write at least ${COMMENT_MIN} characters in the Comment cell. The decision is saved when the comment is long enough.`);
        startComment(it);
        return;
      }
      decideOne(it, v, comment);
    },
  };

  const setComment = (p) => {
    const it = p.data.it;
    const text = String(p.newValue ?? "").trim().slice(0, 300);
    if (text === (p.oldValue ?? "")) return false;
    if (it.decision && needsComment(it, it.decision.v) && text.length < COMMENT_MIN) {
      notify.warning(`Keep at least ${COMMENT_MIN} characters`, "This decision needs a comment, so the old one is kept.");
      return false;
    }
    p.data.comment = text;
    return true;
  };

  const columnDefs = useMemo(
    () => [
      {
        field: "record",
        headerName: "Record",
        pinned: "left",
        minWidth: 180,
        width: 200,
        autoHeight: true,
        wrapText: true,
        cellRenderer: RecordCell,
        comparator: (a, b, na, nb) => na.data.it.record.localeCompare(nb.data.it.record),
      },
      { field: "why", headerName: "What needs you", minWidth: 150, flex: 1, wrapText: true, autoHeight: true, cellClass: "vr-rt-wrap" },
      {
        colId: "fs",
        headerName: "File → suggested",
        minWidth: 170,
        flex: 1.1,
        autoHeight: true,
        cellRenderer: FileCell,
        valueGetter: (p) => `${p.data.it.file} → ${p.data.it.suggest}`,
      },
      {
        colId: "ev",
        headerName: "Evidence",
        minWidth: 110,
        width: 120,
        cellRenderer: EvidenceCell,
        valueGetter: (p) => p.data.it.score ?? p.data.it.agree?.n ?? -1,
      },
      {
        field: "decision",
        headerName: "Decision",
        minWidth: 240,
        flex: 1.5,
        sortable: false,
        cellRenderer: DecisionCell,
        cellClass: "vr-rt-cell-dec",
        suppressKeyboardEvent: (p) => !!p.event.target?.closest?.(".mc-dd"),
      },
      {
        field: "comment",
        headerName: "Comment",
        minWidth: 160,
        flex: 1,
        editable: (p) => !!p.data && ctxRef.current.canDecide && !ctxRef.current.busy,
        cellEditor: "agLargeTextCellEditor",
        cellEditorPopup: true,
        cellEditorParams: { maxLength: 300, rows: 4, cols: 40 },
        valueSetter: setComment,
        cellRenderer: CommentCell,
        wrapText: true,
        autoHeight: true,
        cellClass: canDecide ? "vr-rt-editable vr-rt-wrap" : "vr-rt-wrap",
      },
      { field: "status", headerName: "Status", minWidth: 120, width: 130, cellRenderer: StatusCell },
      {
        colId: "det",
        headerName: "Details",
        pinned: "right",
        width: 96,
        minWidth: 96,
        sortable: false,
        resizable: false,
        cellRenderer: DetailsCell,
      },
    ],
    [canDecide],
  );

  const onCommentChanged = (e) => {
    if (e.colDef.field !== "comment") return;
    const it = byId[e.data.id] || e.data.it;
    const text = e.data.comment;
    const v = pending[it.id];
    setNotes((n) => ({ ...n, [it.id]: text }));
    if (v) {
      if (text.length >= COMMENT_MIN) decideOne(it, v, text);
      else notify.warning(`Add at least ${COMMENT_MIN} characters`, "The decision is saved when the comment is long enough.");
    } else if (it.decision) {
      onDecide([{ id: it.id, v: it.decision.v, comment: text }], null, { items: [snapshot(it)], desc: `comment on ${it.record}` });
    }
  };

  const allCot = selected.length > 0 && selected.every((it) => it.kind === "cot");
  const choice = bulk.choice === "setcot" && !allCot ? "accept" : bulk.choice;
  const fits = selected.filter((it) => bulkOption(it, choice, bulk.cot));
  const bulkNeedsComment = fits.some((it) => needsComment(it, bulkOption(it, choice, bulk.cot)));
  const choiceLabel = choice === "setcot" ? `Set Class of Trade to ${bulk.cot}` : BULK_CHOICES[choice];

  const applyBulk = async () => {
    const list = fits;
    const comment = bulk.comment.trim();
    const res = await onDecide(
      list.map((it) => ({ id: it.id, v: bulkOption(it, choice, bulk.cot), comment })),
      choiceLabel,
      { items: list.map(snapshot), desc: `${choiceLabel} on ${plural(list.length, "row")}` },
    );
    if (res) {
      apiRef.current?.deselectAll();
      setBulk((b) => ({ ...b, comment: "" }));
      notify.success(`${plural(list.length, "item")} decided`, `${choiceLabel}. Undo is above the table.`);
    }
  };

  const tryBulk = () => {
    setBulkError("");
    if (!fits.length) return setBulkError("None of the ticked rows can take this decision. Pick another decision.");
    if (choice === "setcot" && !bulk.cot) return setBulkError("Choose a Class of Trade.");
    if (bulkNeedsComment && bulk.comment.trim().length < COMMENT_MIN)
      return setBulkError(`Add a comment of at least ${COMMENT_MIN} characters. It is saved on every row.`);
    if (fits.length >= 25) return setConfirmBulk(fits.length);
    return applyBulk();
  };

  const recount = (e) => {
    setTimeout(() => {
      if (!e.api.isDestroyed()) setShown(e.api.getDisplayedRowCount());
    }, 0);
  };

  const total = items.length;
  const neededPeople = review.review.records;
  const pct = total ? Math.round((done / total) * 100) : 100;
  const emptyAll = shown === 0;

  return (
    <div className={`vr-rt ${full ? "is-full" : ""}`} role={full ? "dialog" : undefined} aria-modal={full || undefined} aria-label={full ? "Review table, full screen" : undefined}>
      <div className="vr-rt-prog" aria-live="polite">
        <div className="vr-rt-pt">
          <b>
            {done.toLocaleString()} of {total.toLocaleString()} decided
          </b>
          <span className="mc-caption">
            {left ? `${left.toLocaleString()} left` : "Everything is decided"}
            {run.total_rows ? ` · ${neededPeople.toLocaleString()} of ${plural(run.total_rows, "record")} needed a person` : ""}
          </span>
        </div>
        <div className="vr-progress vr-rt-bar" role="progressbar" aria-label="Review progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
          <span style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="vr-rt-tools">
        <div className="mc-field vr-rt-search">
          <label htmlFor="vr-rt-q" className="mc-sr-only">
            Search the review table
          </label>
          <div className="vr-search">
            <Search size={16} />
            <input
              id="vr-rt-q"
              type="search"
              className="mc-input"
              placeholder="Search record, row, check or value"
              value={filters.q}
              onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
            />
          </div>
        </div>
        <div className="vr-dt-seg" role="group" aria-label="Show items">
          {SHOW.map(([v, label]) => (
            <button key={label} type="button" aria-pressed={filters.show === v} onClick={() => setFilters((f) => ({ ...f, show: v }))}>
              {label}
            </button>
          ))}
        </div>
        <div className="vr-rt-band">
          <label htmlFor="vr-rt-band" className="mc-sr-only">
            Match score
          </label>
          <Dropdown id="vr-rt-band" size="sm" value={filters.band} options={BANDS} onChange={(v) => setFilters((f) => ({ ...f, band: v }))} />
        </div>
        <label className={`vr-tog ${filters.disagree ? "is-on" : ""}`}>
          <input type="checkbox" checked={filters.disagree} onChange={(e) => setFilters((f) => ({ ...f, disagree: e.target.checked }))} />
          Sources disagree
        </label>
      </div>

      <div className="vr-qf" role="group" aria-label="Filter by check">
        <button type="button" aria-pressed={!filters.check} onClick={() => setFilters((f) => ({ ...f, check: "" }))}>
          All checks <span className="vr-qf-count">{items.filter(inShow).length.toLocaleString()}</span>
        </button>
        {checks.map((c) => (
          <button key={c.key} type="button" aria-pressed={filters.check === c.key} onClick={() => setFilters((f) => ({ ...f, check: c.key }))}>
            {c.name} <span className="vr-qf-count">{items.filter((it) => it.check === c.key && inShow(it)).length.toLocaleString()}</span>
          </button>
        ))}
      </div>

      {canDecide && selected.length > 0 && (
        <div className="vr-rt-bulk" role="region" aria-label="Decide the ticked rows">
          <span className="vr-rt-bn">
            <b>{selected.length.toLocaleString()} ticked</b>
            {fits.length < selected.length && (
              <span className="mc-caption">
                {plural(selected.length - fits.length, "row")} can&rsquo;t take this decision and{" "}
                {selected.length - fits.length === 1 ? "is" : "are"} skipped
              </span>
            )}
          </span>
          <div className="mc-field">
            <label className="mc-field-label" htmlFor="vr-bk-choice">
              Decision for the ticked rows
            </label>
            <Dropdown
              id="vr-bk-choice"
              size="sm"
              value={choice}
              options={[
                { value: "accept", label: BULK_CHOICES.accept },
                { value: "keep", label: BULK_CHOICES.keep },
                ...(allCot ? [{ value: "setcot", label: BULK_CHOICES.setcot }] : []),
              ]}
              onChange={(v) => {
                setBulk((b) => ({ ...b, choice: v }));
                setBulkError("");
              }}
            />
          </div>
          {choice === "setcot" && (
            <div className="mc-field">
              <label className="mc-field-label" htmlFor="vr-bk-cot">
                Class of Trade
              </label>
              <Dropdown
                id="vr-bk-cot"
                size="sm"
                value={bulk.cot}
                placeholder="Choose…"
                options={review.cot_classes}
                onChange={(v) => {
                  setBulk((b) => ({ ...b, cot: v }));
                  setBulkError("");
                }}
              />
            </div>
          )}
          <div className="mc-field vr-rt-grow">
            <label className="mc-field-label" htmlFor="vr-bk-comment">
              Comment {bulkNeedsComment ? <span className="mc-req">*</span> : "(optional)"}
            </label>
            <input
              id="vr-bk-comment"
              className="mc-input vr-input-sm"
              maxLength={300}
              value={bulk.comment}
              placeholder={bulkNeedsComment ? `Required, ${COMMENT_MIN}+ characters` : "Saved on every row"}
              onChange={(e) => {
                setBulk((b) => ({ ...b, comment: e.target.value }));
                setBulkError("");
              }}
            />
          </div>
          <div className="vr-rt-ba">
            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" onClick={() => apiRef.current?.deselectAll()}>
              Clear ticks
            </button>
            <button type="button" className="mc-btn mc-btn-primary mc-btn-sm" disabled={busy} aria-disabled={!fits.length || undefined} onClick={tryBulk}>
              <Check size={16} />
              Apply to {fits.length.toLocaleString()}
            </button>
          </div>
          {bulkError && (
            <p className="mc-err-msg vr-rt-err" role="alert">
              {bulkError}
            </p>
          )}
        </div>
      )}

      <div className="vr-rt-tools2">
        <p className="mc-caption" aria-live="polite">
          Showing {(shown ?? rows.length).toLocaleString()} of {plural(rows.length, "item")}
        </p>
        <button
          type="button"
          className="mc-btn mc-btn-ghost mc-btn-sm"
          disabled={!undo || busy}
          title={undo ? `Undo: ${undo.desc}` : "Nothing to undo"}
          onClick={onUndo}
        >
          <Undo2 size={16} />
          Undo
        </button>
        <button ref={fullButton} type="button" className="mc-btn mc-btn-secondary mc-btn-sm" aria-pressed={full} onClick={() => setFull((f) => !f)}>
          {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          {full ? "Exit full screen" : "Full screen"}
        </button>
      </div>

      <div className="vr-rt-grid">
        <AgGridReact
          theme={GRID_THEME}
          rowData={rows}
          columnDefs={columnDefs}
          context={context}
          getRowId={(p) => p.data.id}
          defaultColDef={{ sortable: true, resizable: true, minWidth: 100, wrapHeaderText: true, autoHeaderHeight: true }}
          rowSelection={
            canDecide ? { mode: "multiRow", checkboxes: true, headerCheckbox: true, enableClickSelection: false, selectAll: "filtered" } : undefined
          }
          selectionColumnDef={{ pinned: "left", width: 52, minWidth: 52, maxWidth: 52 }}
          pagination
          paginationPageSize={50}
          paginationPageSizeSelector={PAGE_SIZES}
          quickFilterText={filters.q}
          isExternalFilterPresent={() => true}
          doesExternalFilterPass={(n) => passes(n.data.it)}
          singleClickEdit
          stopEditingWhenCellsLoseFocus
          enableCellTextSelection
          ensureDomOrder
          headerHeight={40}
          rowClassRules={{ "vr-rt-done": (p) => p.data?.status === "Decided", "vr-rt-needrow": (p) => p.data?.status === "Needs comment" }}
          onGridReady={(e) => {
            apiRef.current = e.api;
            setShown(e.api.getDisplayedRowCount());
          }}
          onModelUpdated={recount}
          onFilterChanged={recount}
          onRowDataUpdated={recount}
          onSelectionChanged={(e) => setSelectedIds(e.api.getSelectedRows().map((r) => r.id))}
          onCellValueChanged={onCommentChanged}
          suppressNoRowsOverlay
        />
        {emptyAll && (
          <div className="vr-grid-none" role="status">
            {filters.show === "open" && !filters.q && !filters.check && !filters.band && !filters.disagree ? (
              <>
                <PartyPopper size={22} aria-hidden="true" />
                <b>Everything is decided</b>
                <span>Continue to staging when you are ready.</span>
              </>
            ) : (
              <>
                <SearchX size={22} aria-hidden="true" />
                <b>Nothing matches</b>
                <span>Change or clear the filters.</span>
              </>
            )}
          </div>
        )}
      </div>

      <p className="mc-caption vr-rt-how">
        <b>How to use:</b> pick a decision in the <b>Decision</b> column; overrides need a comment of {COMMENT_MIN}+ characters. Tick rows (or
        the header box for every row shown) to decide many at once. <b>Details</b> opens the full source comparison.
      </p>

      {confirmBulk && (
        <ConfirmModal
          title={`Decide ${confirmBulk.toLocaleString()} items at once?`}
          message={
            <>
              Every ticked row that can take it gets <b>{choiceLabel}</b>. Each row is logged in the audit log with your name and comment, and
              you can undo it.
            </>
          }
          confirmLabel={`Decide ${confirmBulk.toLocaleString()} items`}
          busyLabel="Deciding…"
          onClose={() => setConfirmBulk(null)}
          onConfirm={async () => {
            await applyBulk();
            setConfirmBulk(null);
          }}
        />
      )}
    </div>
  );
}
