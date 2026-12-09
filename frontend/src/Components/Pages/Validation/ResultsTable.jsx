import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, FileSpreadsheet, FileText, FilterX, Loader2, Search, SearchX } from "lucide-react";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import TablePagination from "../../Pagination/TablePagination";
import RowPanel from "./RowPanel";
import { useRows, useValidationCatalog } from "./actions";
import { exportRows } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { SOURCE_ORDER, differs, outcomeChip, plural } from "./validationData";

const PAGE_SIZE = 50;

const VIEWS = [
  { id: "all", label: "All records" },
  { id: "review", label: "Needs review" },
  { id: "auto", label: "No action needed" },
  { id: "Skipped", label: "Skipped" },
  { id: "Error", label: "Errors" },
];

// One row of outcome buttons with counts; selecting one again clears it.
function OutcomeFilter({ label, list, value, onPick }) {
  return (
    <div className="vr-filter-group" role="group" aria-label={`Filter by ${label}`}>
      <span className="vr-filter-label">{label}</span>
      {list.map((o) => (
        <button
          key={o.id}
          type="button"
          className={`vr-filter ${value === o.id ? "is-on" : ""}`}
          aria-pressed={value === o.id}
          onClick={() => onPick(value === o.id ? "" : o.id)}
        >
          <span className={`vr-dot vr-dot--${o.color}`} />
          {o.name}
          <span className="vr-filter-count">{o.count.toLocaleString()}</span>
        </button>
      ))}
    </div>
  );
}

const viewParams = (view) => {
  if (view === "review") return { review: true };
  if (view === "auto") return { review: false };
  if (view === "Skipped" || view === "Error") return { status: view };
  return {};
};

/**
 * Every record of a batch with what the rules decided: outcome filters, search,
 * paging, a side panel per row, and export of the records shown (Excel or CSV).
 * Used by the Review step and the batch Data tab.
 */
export default function ResultsTable({ run, counts }) {
  const [view, setView] = useState("all");
  const [match, setMatch] = useState("");
  const [cot, setCot] = useState("");
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [openRow, setOpenRow] = useState(null);
  const [exporting, setExporting] = useState("");
  const { data: catalog } = useValidationCatalog();

  useEffect(() => {
    const next = query.trim();
    if (next === q) return undefined;
    const t = setTimeout(() => {
      setQ(next);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [query, q]);

  const filters = useMemo(
    () => ({ ...viewParams(view), ...(match && { match }), ...(cot && { cot }), ...(q && { q }) }),
    [view, match, cot, q],
  );
  const params = useMemo(() => ({ page, size: PAGE_SIZE, ...filters }), [page, filters]);
  const { data, isLoading, isError, isFetching, refetch } = useRows(run.run_id, params);
  const rows = data?.rows || [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const outcomes = useMemo(
    () => ({
      match: Object.fromEntries(counts.match.map((o) => [o.id, o])),
      cot: Object.fromEntries(counts.cot.map((o) => [o.id, o])),
    }),
    [counts],
  );
  const sourceShort = Object.fromEntries(
    (catalog?.sources || []).map((s) => [s.key, s.name.split(" ·")[0].split(" (")[0]]),
  );

  const hasFilters = view !== "all" || !!match || !!cot || !!q;
  const clearFilters = () => {
    setView("all");
    setMatch("");
    setCot("");
    setQuery("");
    setQ("");
    setPage(1);
  };
  const pick = (setter, value) => {
    setter(value);
    setPage(1);
  };

  const download = async (format) => {
    setExporting(format);
    try {
      const name = await exportRows(run.run_id, format, filters);
      notify.success("Export downloaded", `${name} · ${plural(data?.total, "record")}${hasFilters ? " (filtered)" : ""}.`);
    } catch (err) {
      notify.error("Couldn't export the records", errorText(err, "Try again."));
    } finally {
      setExporting("");
    }
  };
  const nothingToExport = !data || data.total === 0;

  const openIndex = rows.findIndex((r) => r.row_no === openRow);

  const renderTable = () => {
    if (isLoading) return <LoadingSkeleton rows={8} />;
    if (isError) {
      return (
        <EmptyState
          icon={AlertTriangle}
          title="Couldn't load the results"
          text="Check your connection and try again."
          action={
            <button type="button" className="mc-btn mc-btn-secondary" onClick={() => refetch()}>
              Try again
            </button>
          }
        />
      );
    }
    if (rows.length === 0) {
      return (
        <EmptyState
          icon={SearchX}
          title="No records match"
          text="Check the spelling or clear the filters."
          action={
            <button type="button" className="mc-btn mc-btn-secondary" onClick={clearFilters}>
              <FilterX size={18} />
              Clear filters
            </button>
          }
        />
      );
    }
    return (
      <div className="mc-table-wrap">
        <table className="mc-table vr-results">
          <caption className="mc-sr-only">Records in batch {run.run_id} and what the rules decided. Select a row for details.</caption>
          <thead>
            <tr>
              <th scope="col" className="vr-col-no">Row</th>
              <th scope="col" className="vr-col-name">Customer</th>
              <th scope="col" className="vr-col-id">HIN</th>
              <th scope="col" className="vr-col-id">DEA</th>
              <th scope="col" className="vr-col-id">340B ID</th>
              <th scope="col" className="vr-col-found">Found in</th>
              <th scope="col" className="vr-col-out">Match result</th>
              <th scope="col" className="vr-col-cot">Class of Trade</th>
              <th scope="col" className="vr-col-go">
                <span className="mc-sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const found = SOURCE_ORDER.filter((k) => r.matched[k]);
              const needsPerson = r.status === "Done" && (r.match?.kind !== "auto" || (r.cot.outcome && r.cot.outcome.kind !== "auto"));
              return (
                <tr
                  key={r.row_no}
                  className={`is-clickable ${openRow === r.row_no ? "is-open" : ""} ${needsPerson ? "is-flagged" : ""}`}
                  tabIndex={0}
                  aria-label={`Row ${r.row_no}, ${r.input.name || "unnamed"}. Open details.`}
                  onClick={() => setOpenRow(r.row_no)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setOpenRow(r.row_no);
                    }
                  }}
                >
                  <td className="vr-col-no">{r.row_no}</td>
                  <td className="is-wrapping vr-col-name">
                    <b className="vr-name">{r.input.name || "—"}</b>
                    <span className="mc-caption">{[r.input.city, r.input.state, r.input.zip].filter(Boolean).join(", ")}</span>
                  </td>
                  <td className="is-wrapping vr-col-id">{r.input.hin || "—"}</td>
                  <td className="is-wrapping vr-col-id">{r.input.dea || "—"}</td>
                  <td className="is-wrapping vr-col-id">{r.input.b340 || "—"}</td>
                  <td className="is-wrapping vr-col-found">
                    {found.length ? (
                      <span className="vr-found">
                        {found.map((k) => (
                          <span key={k} className="vr-src" title={r.matched[k].name}>
                            {sourceShort[k] || k} <b>{r.matched[k].id}</b>
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span className="mc-caption">{r.status === "Done" ? "Not found" : "—"}</span>
                    )}
                  </td>
                  <td className="is-wrapping vr-col-out">
                    {r.status === "Skipped" ? (
                      <>
                        <span className="mc-chip mc-chip--neutral">Skipped</span>
                        <span className="mc-caption vr-cell-note">{r.skip_reason}</span>
                      </>
                    ) : r.status === "Error" ? (
                      <span className="mc-chip mc-chip--err">Error</span>
                    ) : r.status === "Pending" ? (
                      <span className="mc-caption">Not checked yet</span>
                    ) : (
                      <span className={`mc-chip ${outcomeChip(r.match)}`}>{r.match?.name}</span>
                    )}
                  </td>
                  <td className="is-wrapping vr-col-cot">
                    {r.cot.outcome ? (
                      <>
                        <span className={`mc-chip ${outcomeChip(r.cot.outcome)}`}>{r.cot.outcome.name}</span>
                        {r.cot.value && <b className="vr-cot-value">{r.cot.value}</b>}
                        {differs(r.input.cot, r.cot.value) && <span className="mc-caption vr-cell-note">File: {r.input.cot}</span>}
                      </>
                    ) : (
                      <span className="mc-caption">{r.status === "Done" ? "Not checked" : "—"}</span>
                    )}
                  </td>
                  <td className="vr-col-go">
                    <ChevronRight size={16} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <>
      <div className="vr-filters">
        <OutcomeFilter label="Decision tree" list={counts.match} value={match} onPick={(v) => pick(setMatch, v)} />
        {counts.cot.length > 0 && (
          <OutcomeFilter label="Class of Trade" list={counts.cot} value={cot} onPick={(v) => pick(setCot, v)} />
        )}
      </div>

      <form className="vr-toolbar" role="search" aria-label="Find records" onSubmit={(e) => e.preventDefault()}>
        <div className="mc-field vr-search-field">
          <label className="mc-field-label" htmlFor="vr-search">
            Search
          </label>
          <div className="vr-search">
            <Search size={16} />
            <input
              id="vr-search"
              className="mc-input"
              type="search"
              placeholder="Name, ID, city…"
              value={query}
              maxLength={100}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
        <div className="mc-field">
          <label className="mc-field-label" htmlFor="vr-view">
            Show
          </label>
          <select
            id="vr-view"
            className="mc-input"
            value={view}
            onChange={(e) => pick(setView, e.target.value)}
          >
            {VIEWS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
        {hasFilters && (
          <button type="button" className="mc-btn mc-btn-ghost vr-clear" onClick={clearFilters}>
            <FilterX size={16} />
            Clear filters
          </button>
        )}
        <div className="vr-export" role="group" aria-label="Export the records shown">
          <button
            type="button"
            className="mc-btn mc-btn-secondary"
            disabled={nothingToExport || !!exporting}
            onClick={() => download("xlsx")}
          >
            {exporting === "xlsx" ? <Loader2 size={18} className="vr-spin" /> : <FileSpreadsheet size={18} />}
            {exporting === "xlsx" ? "Preparing…" : "Export to Excel"}
          </button>
          <button
            type="button"
            className="mc-btn mc-btn-ghost"
            disabled={nothingToExport || !!exporting}
            onClick={() => download("csv")}
          >
            {exporting === "csv" ? <Loader2 size={18} className="vr-spin" /> : <FileText size={18} />}
            {exporting === "csv" ? "Preparing…" : "Export CSV"}
          </button>
        </div>
      </form>

      <p className="mc-caption vr-shown" aria-live="polite">
        {data &&
          `Showing ${rows.length ? (page - 1) * PAGE_SIZE + 1 : 0}–${(page - 1) * PAGE_SIZE + rows.length} of ${plural(data.total, "record")}${hasFilters ? " (filtered)" : ""}. Highlighted rows need review. Export includes every ${hasFilters ? "filtered " : ""}record, not just this page.`}
        {isFetching && !isLoading && <Loader2 size={14} className="vr-spin" aria-label="Updating" />}
      </p>

      {renderTable()}
      <TablePagination page={page} totalPages={totalPages} onPageChange={setPage} />

      {openRow && (
        <RowPanel
          runId={run.run_id}
          rowNo={openRow}
          outcomes={outcomes}
          position={openIndex >= 0 ? `${(page - 1) * PAGE_SIZE + openIndex + 1} of ${data?.total ?? ""} shown` : ""}
          onPrev={openIndex > 0 ? () => setOpenRow(rows[openIndex - 1].row_no) : null}
          onNext={openIndex >= 0 && openIndex < rows.length - 1 ? () => setOpenRow(rows[openIndex + 1].row_no) : null}
          onClose={() => setOpenRow(null)}
        />
      )}
    </>
  );
}
