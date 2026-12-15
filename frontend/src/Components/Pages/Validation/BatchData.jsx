import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FilterX,
  LayoutGrid,
  Loader2,
  PanelRight,
  Search,
  SearchX,
  TableProperties,
} from "lucide-react";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import TablePagination from "../../Pagination/TablePagination";
import RecordDetail, { ResultTags, RuleText } from "./RecordDetail";
import { Outcome } from "./TraceView";
import { useRow, useRows } from "./actions";
import { exportRecords } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { RESULT_FILTERS, differs, outcomeChip, plural } from "./validationData";

const AllRecords = lazy(() => import("./AllRecords"));

const PAGE_SIZE = 25;
const VIEWS = [
  { id: "all", label: "All records", icon: LayoutGrid },
  { id: "table", label: "Table", icon: TableProperties },
  { id: "one", label: "One record", icon: PanelRight },
];

const recordUrl = (runId, rowNo) => `/batches/${runId}/rows/${rowNo}`;

function WhyCell({ row }) {
  if (row.why.length) {
    return (
      <ul className="vr-why">
        {row.why.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    );
  }
  if (row.status === "Skipped") return <span className="mc-caption">{row.skip_reason}</span>;
  if (row.status === "Error") return <span className="mc-caption">{row.error}</span>;
  return <span className="mc-caption">—</span>;
}

/**
 * Batch Data tab, view only. All records (default): every record in one wide grid with the GPO file, each data
 * source and the outcome side by side, filters under each heading. Table: one line per record with its result,
 * why it needs review, Class of Trade, outcome and the business rule. One record: step through the same filtered
 * records with every detail. The view is kept in the URL (?view=). Export (Excel or CSV) takes the filters shown.
 */
export default function BatchData({ run, counts }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const view = VIEWS.some((v) => v.id === searchParams.get("view")) ? searchParams.get("view") : "all";
  const gridQuery = useRef({});
  const [gridTotal, setGridTotal] = useState(null);
  const [columnFilters, setColumnFilters] = useState(0);
  const [gridReset, setGridReset] = useState(0);
  const [result, setResult] = useState("all");
  const [outcome, setOutcome] = useState("");
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [cur, setCur] = useState(0);
  const [exporting, setExporting] = useState("");

  useEffect(() => {
    const next = query.trim();
    if (next === q) return undefined;
    const t = setTimeout(() => {
      setQ(next);
      setPage(1);
      setCur(0);
    }, 300);
    return () => clearTimeout(t);
  }, [query, q]);

  const outcomes = useMemo(
    () => ({
      match: Object.fromEntries(counts.match.map((o) => [o.id, o])),
      cot: Object.fromEntries(counts.cot.map((o) => [o.id, o])),
    }),
    [counts],
  );
  const results = RESULT_FILTERS.filter((f) => f.id === "all" || f.count(counts) > 0);

  const filters = useMemo(() => {
    const [kind, id] = outcome.split(":");
    return {
      ...RESULT_FILTERS.find((f) => f.id === result).params,
      ...(kind === "match" && { match: id }),
      ...(kind === "cot" && { cot: id }),
      ...(q && { q }),
    };
  }, [result, outcome, q]);
  const grid = view === "all";
  const listPage = view === "one" ? Math.floor(cur / PAGE_SIZE) + 1 : page;
  const params = useMemo(() => ({ page: listPage, size: PAGE_SIZE, ...filters }), [listPage, filters]);
  const { data, isLoading, isError, isFetching, refetch } = useRows(run.run_id, params, !grid);
  const rows = data?.rows || [];
  const total = grid ? gridTotal ?? 0 : data?.total ?? 0;
  const totalPages = data ? Math.max(1, Math.ceil(total / PAGE_SIZE)) : 1;
  const all = RESULT_FILTERS[0].count(counts);
  const hasFilters = result !== "all" || q !== "" || (grid ? columnFilters > 0 : !!outcome);

  const current = view === "one" && data?.page === listPage ? rows[cur % PAGE_SIZE] : null;
  const rowQ = useRow(run.run_id, view === "one" ? current?.row_no : null);

  const reset = () => {
    setPage(1);
    setCur(0);
  };
  const pickResult = (id) => {
    setResult(id);
    reset();
  };
  const clearFilters = () => {
    setResult("all");
    setOutcome("");
    setQuery("");
    setQ("");
    if (grid) setGridReset((n) => n + 1);
    reset();
  };
  const switchView = (id) => {
    if (id === view) return;
    if (id === "one") setCur(view === "table" ? (page - 1) * PAGE_SIZE : 0);
    if (id === "table") setPage(view === "one" ? Math.floor(cur / PAGE_SIZE) + 1 : 1);
    setColumnFilters(0);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id === "all") next.delete("view");
        else next.set("view", id);
        return next;
      },
      { replace: true },
    );
  };
  const onGridTotal = useCallback((n) => setGridTotal(n), []);

  const exportQuery = () => {
    if (grid) return gridQuery.current;
    const [kind, id] = outcome.split(":");
    return { result, q, filters: kind ? { [kind]: id } : {} };
  };

  const download = async (format) => {
    setExporting(format);
    try {
      const name = await exportRecords(run.run_id, format, exportQuery());
      notify.success("Export downloaded", `${name} · ${plural(total, "record")}${hasFilters ? " (filtered)" : ""}.`);
    } catch (err) {
      notify.error("Couldn't export the records", errorText(err, "Try again."));
    } finally {
      setExporting("");
    }
  };

  const renderState = () => {
    if (isLoading) return <LoadingSkeleton rows={8} />;
    if (isError) {
      return (
        <EmptyState
          icon={AlertTriangle}
          title="Couldn't load the records"
          text="Check your connection and try again."
          action={
            <button type="button" className="mc-btn mc-btn-secondary" onClick={() => refetch()}>
              Try again
            </button>
          }
        />
      );
    }
    if (!rows.length) {
      return (
        <EmptyState
          icon={SearchX}
          title="No records match"
          text="Clear the search or choose another result."
          action={
            <button type="button" className="mc-btn mc-btn-secondary" onClick={clearFilters}>
              <FilterX size={18} />
              Clear filters
            </button>
          }
        />
      );
    }
    return null;
  };

  const renderTable = () =>
    renderState() || (
      <>
        <div className="mc-table-wrap">
          <table className="mc-table vr-data">
            <caption className="mc-sr-only">
              Records in batch {run.run_id}. Select a customer name or result to open the record in a new tab.
            </caption>
            <thead>
              <tr>
                <th scope="col" className="vr-col-no">Row</th>
                <th scope="col" className="vr-col-name">GPO customer name</th>
                <th scope="col" className="vr-col-tag">Result</th>
                <th scope="col" className="vr-col-why">Why it needs review</th>
                <th scope="col" className="vr-col-cot">Class of Trade</th>
                <th scope="col" className="vr-col-out">Outcome</th>
                <th scope="col" className="vr-col-rule">Business rule</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.row_no} className={r.tag === "Needs review" ? "is-review" : ""}>
                  <td className="vr-col-no">{r.row_no}</td>
                  <th scope="row" className="is-wrapping vr-col-name">
                    <Link className="vr-reclink" to={recordUrl(run.run_id, r.row_no)} target="_blank" rel="noopener">
                      {r.input.name || "Unnamed record"}
                      <ExternalLink size={14} aria-hidden="true" />
                      <span className="mc-sr-only"> (opens in a new tab)</span>
                    </Link>
                    <span className="mc-caption">{[r.input.city, r.input.state].filter(Boolean).join(", ")}</span>
                  </th>
                  <td className="is-wrapping vr-col-tag">
                    <Link
                      className="vr-taglink"
                      to={recordUrl(run.run_id, r.row_no)}
                      target="_blank"
                      rel="noopener"
                      aria-label={`Result ${r.tag}${r.changed ? ", changed by the rules" : ""}. Open the record in a new tab.`}
                    >
                      <ResultTags row={r} />
                    </Link>
                  </td>
                  <td className="is-wrapping vr-col-why">
                    <WhyCell row={r} />
                  </td>
                  <td className="is-wrapping vr-col-cot">
                    {r.status === "Done" ? (
                      <>
                        {r.cot.value ? <b className="vr-cot-value">{r.cot.value}</b> : <span className="mc-caption">Not set</span>}
                        {r.cot.outcome && <span className={`mc-chip ${outcomeChip(r.cot.outcome)} vr-chip-sm`}>{r.cot.outcome.name}</span>}
                        {differs(r.input.cot, r.cot.value) && <span className="mc-caption vr-cell-note">File: {r.input.cot}</span>}
                      </>
                    ) : (
                      <span className="mc-caption">—</span>
                    )}
                  </td>
                  <td className="is-wrapping vr-col-out">{r.status === "Done" ? <Outcome outcome={r.match} /> : <span className="mc-caption">—</span>}</td>
                  <td className="is-wrapping vr-col-rule">
                    <RuleText rule={r.rule} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={page}
          totalPages={totalPages}
          onPageChange={(p) => {
            setPage(p);
          }}
        />
      </>
    );

  const renderOne = () => {
    const state = renderState();
    if (state) return state;
    const offset = (listPage - 1) * PAGE_SIZE;
    return (
      <>
        <div className="vr-one-bar">
          <div className="mc-field vr-one-pick">
            <label className="mc-field-label" htmlFor="vd-pick">
              Record
            </label>
            <select
              id="vd-pick"
              className="mc-input"
              value={current?.row_no ?? ""}
              onChange={(e) => setCur(offset + rows.findIndex((r) => r.row_no === Number(e.target.value)))}
            >
              {rows.map((r) => (
                <option key={r.row_no} value={r.row_no}>
                  Row {r.row_no} · {r.input.name || "Unnamed"} · {r.tag}
                </option>
              ))}
            </select>
          </div>
          <span className="mc-caption vr-one-pos" aria-live="polite">
            Record {(cur + 1).toLocaleString()} of {total.toLocaleString()}
            {hasFilters ? " (filtered)" : ""}
          </span>
          <div className="vr-one-actions">
            <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" disabled={cur <= 0} onClick={() => setCur((c) => c - 1)}>
              <ChevronLeft size={16} />
              Previous
            </button>
            <button
              type="button"
              className="mc-btn mc-btn-secondary mc-btn-sm"
              disabled={cur >= total - 1}
              onClick={() => setCur((c) => c + 1)}
            >
              Next
              <ChevronRight size={16} />
            </button>
            {current && (
              <Link className="mc-btn mc-btn-ghost mc-btn-sm" to={recordUrl(run.run_id, current.row_no)} target="_blank" rel="noopener">
                <ExternalLink size={16} />
                Open in new tab
              </Link>
            )}
          </div>
        </div>
        {rowQ.isLoading || !rowQ.data ? (
          rowQ.isError ? (
            <div className="mc-banner mc-banner--err" role="alert">
              <AlertTriangle size={18} />
              <div className="mc-banner-body">
                <b>This record couldn&rsquo;t be loaded</b>
                <span>Choose it again or try another one.</span>
              </div>
            </div>
          ) : (
            <LoadingSkeleton rows={8} />
          )
        ) : (
          <RecordDetail run={run} row={rowQ.data} outcomes={outcomes} headingLevel={3} />
        )}
      </>
    );
  };

  return (
    <section className="mc-card">
      <div className="mc-card-head vr-data-head">
        <div className="mc-card-head-titles">
          <h2>Data</h2>
          <span className="mc-caption">Every record in this batch and what the rules decided. View only.</span>
        </div>
        <div className="vr-data-tools">
          <div className="vr-seg" role="group" aria-label="Data view">
            {VIEWS.map((v) => {
              const Icon = v.icon;
              return (
                <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => switchView(v.id)}>
                  <Icon size={16} />
                  {v.label}
                </button>
              );
            })}
          </div>
          <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" disabled={!total || !!exporting} onClick={() => download("xlsx")}>
            {exporting === "xlsx" ? <Loader2 size={16} className="vr-spin" /> : <FileSpreadsheet size={16} />}
            {exporting === "xlsx" ? "Preparing…" : "Export to Excel"}
          </button>
          <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" disabled={!total || !!exporting} onClick={() => download("csv")}>
            {exporting === "csv" ? <Loader2 size={16} className="vr-spin" /> : <FileText size={16} />}
            {exporting === "csv" ? "Preparing…" : "Export CSV"}
          </button>
        </div>
      </div>
      <div className="mc-card-body">
        <form className="vr-toolbar" role="search" aria-label="Find records" onSubmit={(e) => e.preventDefault()}>
          <div className="mc-field vr-search-field">
            <label className="mc-sr-only" htmlFor="vd-search">
              Search records
            </label>
            <div className="vr-search">
              <Search size={16} />
              <input
                id="vd-search"
                className="mc-input"
                type="search"
                placeholder="Search name, ID, city…"
                value={query}
                maxLength={100}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          {!grid && (
          <div className="mc-field">
            <label className="mc-sr-only" htmlFor="vd-outcome">
              Outcome
            </label>
            <select
              id="vd-outcome"
              className="mc-input"
              value={outcome}
              onChange={(e) => {
                setOutcome(e.target.value);
                reset();
              }}
            >
              <option value="">All outcomes</option>
              <optgroup label="Decision tree">
                {counts.match.map((o) => (
                  <option key={o.id} value={`match:${o.id}`}>
                    {o.name} ({o.count.toLocaleString()})
                  </option>
                ))}
              </optgroup>
              {counts.cot.length > 0 && (
                <optgroup label="Class of Trade">
                  {counts.cot.map((o) => (
                    <option key={o.id} value={`cot:${o.id}`}>
                      {o.name} ({o.count.toLocaleString()})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          )}
          {hasFilters && (
            <button type="button" className="mc-btn mc-btn-ghost vr-clear" onClick={clearFilters}>
              <FilterX size={16} />
              Clear filters
            </button>
          )}
        </form>

        <div className="vr-filter-group" role="group" aria-label="Filter by result">
          {results.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`vr-filter ${result === f.id ? "is-on" : ""}`}
              aria-pressed={result === f.id}
              onClick={() => pickResult(f.id)}
            >
              {f.label}
              <span className="vr-filter-count">{f.count(counts).toLocaleString()}</span>
            </button>
          ))}
        </div>

        {view === "table" && (
          <p className="mc-caption vr-shown" aria-live="polite">
            {data &&
              `Showing ${rows.length ? (page - 1) * PAGE_SIZE + 1 : 0}–${(page - 1) * PAGE_SIZE + rows.length} of ${plural(total, "record")}${
                hasFilters ? ` (filtered from ${all.toLocaleString()})` : ""
              }. Select a customer name or result to open the full record in a new tab. Export includes every ${hasFilters ? "filtered " : ""}record.`}
            {isFetching && !isLoading && <Loader2 size={14} className="vr-spin" aria-label="Updating" />}
          </p>
        )}

        {grid && (
          <Suspense fallback={<LoadingSkeleton rows={8} />}>
            <AllRecords
              key={`${run.run_id}-${run.status}`}
              run={run}
              result={result}
              q={q}
              queryRef={gridQuery}
              resetKey={gridReset}
              onColumnFilters={setColumnFilters}
              onTotal={onGridTotal}
            />
          </Suspense>
        )}
        {view === "table" && renderTable()}
        {view === "one" && renderOne()}

        {view !== "one" && (
          <p className="mc-caption">
            <b>No action needed</b>: the decision tree accepted it. <b>Needs review</b>: a person must decide; the reason is
            beside it. <b>Changed by the rules</b>: the rules updated a value from the GPO file.
          </p>
        )}
      </div>
    </section>
  );
}
