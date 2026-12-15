import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileSpreadsheet,
  FilterX,
  Info,
  LayoutGrid,
  Loader2,
  MessageSquare,
  PanelRight,
  Search,
  SearchX,
  TableProperties,
} from "lucide-react";
import Dropdown from "../../common/Dropdown";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import RecordDetail, { ResultTags } from "./RecordDetail";
import { CotSelect, OutcomeSelect } from "./RecordEdits";
import { useCanEditRecords, useRecordEdit, useRecordSync, useRow, useRows } from "./actions";
import { exportRecords } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { RESULT_FILTERS, editChips, plural, recordTag, scoreBand, tagText } from "./validationData";
import "./BatchData.css";

const AllRecords = lazy(() => import("./AllRecords"));

const PAGE_SIZE = 25;
const VIEWS = [
  { id: "table", label: "Table", icon: TableProperties },
  { id: "one", label: "One record", icon: PanelRight },
  { id: "all", label: "All records", icon: LayoutGrid },
];

const recordUrl = (runId, rowNo) => `/batches/${runId}/rows/${rowNo}`;

function RuleCell({ rule }) {
  if (!rule) return <span className="mc-caption">—</span>;
  return (
    <>
      <span className="vr-dt-rule">
        {rule.node} › {rule.branch}
      </span>
      {rule.score !== null && rule.score !== undefined && (
        <span className={`vr-dt-sim vr-dt-sim--${scoreBand(rule.score)}`}>{rule.score}%</span>
      )}
    </>
  );
}

function WhyCell({ row }) {
  if (row.why.length) {
    return (
      <ul className="vr-dt-why">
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

export default function BatchData({ run, counts }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { canEdit } = useCanEditRecords(run);
  const { save, saving } = useRecordEdit(run.run_id);
  const finished = run.status === "Done" && !counts.needs_review;
  const [gridRefresh, setGridRefresh] = useState(0);
  const bumpGrid = useCallback(() => setGridRefresh((n) => n + 1), []);
  useRecordSync(run.run_id, bumpGrid);
  const view = VIEWS.some((v) => v.id === searchParams.get("view")) ? searchParams.get("view") : "table";
  const gridQuery = useRef({});
  const [gridTotal, setGridTotal] = useState(null);
  const [columnFilters, setColumnFilters] = useState(0);
  const [gridReset, setGridReset] = useState(0);
  const [result, setResult] = useState("all");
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

  const results = RESULT_FILTERS.filter((f) => f.id === "all" || f.count(counts) > 0);

  const filters = {
    ...RESULT_FILTERS.find((f) => f.id === result).params,
    ...(q && { q }),
  };
  const grid = view === "all";
  const listPage = view === "one" ? Math.floor(cur / PAGE_SIZE) + 1 : page;
  const params = { page: listPage, size: PAGE_SIZE, ...filters };
  const { data, isLoading, isError, isFetching, refetch } = useRows(run.run_id, params, !grid);
  const rows = data?.rows || [];
  const total = grid ? gridTotal ?? 0 : data?.total ?? 0;
  const totalPages = data ? Math.max(1, Math.ceil(total / PAGE_SIZE)) : 1;
  const all = RESULT_FILTERS[0].count(counts);
  const hasFilters = grid ? result !== "all" || columnFilters > 0 : result !== "all" || q !== "";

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
        if (id === "table") next.delete("view");
        else next.set("view", id);
        return next;
      },
      { replace: true },
    );
  };
  const exportQuery = () => {
    if (grid) return gridQuery.current;
    return { result, q };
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
          text="Clear the search or choose another tag."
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

  const start = rows.length ? (page - 1) * PAGE_SIZE + 1 : 0;
  const end = (page - 1) * PAGE_SIZE + rows.length;

  const renderTable = () =>
    renderState() || (
      <>
        <div className="vr-dt-wrap">
          <table className="vr-dt">
            <caption className="mc-sr-only">
              Records in batch {run.run_id}. Select a customer name or result to open the record in a new window.
            </caption>
            <thead>
              <tr>
                <th scope="col" className="vr-dt-no">Row</th>
                <th scope="col" className="vr-dt-name">GPO customer name</th>
                <th scope="col">Result</th>
                <th scope="col" className="vr-dt-whyh">Why it needs review</th>
                <th scope="col">Class of Trade</th>
                <th scope="col">Outcome</th>
                <th scope="col">Business rule</th>
                <th scope="col" className="vr-dt-cm">
                  <span className="mc-sr-only">Comments</span>
                  <MessageSquare size={16} aria-hidden="true" />
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.row_no} className={r.result === "Needs review" ? "is-review" : ""}>
                  <td className="vr-dt-no">{r.row_no}</td>
                  <th scope="row" className="vr-dt-name">
                    <Link className="vr-dt-link" to={recordUrl(run.run_id, r.row_no)} target="_blank" rel="noopener">
                      {r.input.name || "Unnamed record"}
                      <ExternalLink size={14} aria-hidden="true" />
                      <span className="mc-sr-only"> (opens in a new window)</span>
                    </Link>
                    <span className="mc-caption">{[r.input.city, r.input.state].filter(Boolean).join(", ")}</span>
                  </th>
                  <td>
                    <Link
                      className="vr-dt-tag"
                      to={recordUrl(run.run_id, r.row_no)}
                      target="_blank"
                      rel="noopener"
                      aria-label={`Result ${[recordTag(r)[0], ...editChips(r).map((c) => c[0])].join(", ")}. Open the record in a new window.`}
                    >
                      <ResultTags row={r} />
                    </Link>
                  </td>
                  <td>
                    <WhyCell row={r} />
                  </td>
                  <td className="vr-dt-cot">
                    <CotSelect row={r} size="sm" disabled={!canEdit || saving === r.row_no} onChange={(v) => save(r, { cot: v })} />
                    {r.cot_over && <span className="mc-caption">Rule: {r.cot.rule_value || "none"}</span>}
                  </td>
                  <td className="vr-dt-out">
                    <OutcomeSelect row={r} size="sm" disabled={!canEdit || saving === r.row_no} onChange={(v) => save(r, { outcome: v })} />
                  </td>
                  <td>
                    <RuleCell rule={r.rule} />
                  </td>
                  <td className="vr-dt-cm">
                    <Link
                      className="mc-btn mc-btn-ghost mc-btn-sm"
                      to={recordUrl(run.run_id, r.row_no)}
                      target="_blank"
                      rel="noopener"
                      aria-label={`${plural(r.comments, "comment")} on ${r.input.name || `row ${r.row_no}`}. Opens in a new window.`}
                    >
                      <MessageSquare size={16} aria-hidden="true" />
                      {r.comments}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="vr-dt-pager">
            <span className="mc-caption">
              Page {page} of {totalPages}
            </span>
            <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft size={16} />
              Previous
            </button>
            <button
              type="button"
              className="mc-btn mc-btn-secondary mc-btn-sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </>
    );

  const renderOne = () => {
    const state = renderState();
    if (state) return state;
    const offset = (listPage - 1) * PAGE_SIZE;
    return (
      <>
        <div className="vr-dt-onebar">
          <div className="mc-field vr-dt-pick">
            <label className="mc-field-label" htmlFor="vd-pick">
              Record
            </label>
            <Dropdown
              id="vd-pick"
              value={current?.row_no ?? ""}
              onChange={(v) => setCur(offset + rows.findIndex((r) => r.row_no === Number(v)))}
              options={rows.map((r) => ({ value: r.row_no, label: `Row ${r.row_no} · ${r.input.name || "Unnamed"} · ${tagText(r)}` }))}
            />
          </div>
          <span className="vr-dt-spacer" />
          <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" disabled={cur <= 0} onClick={() => setCur((c) => c - 1)}>
            <ChevronLeft size={16} />
            Previous
          </button>
          <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" disabled={cur >= total - 1} onClick={() => setCur((c) => c + 1)}>
            Next
            <ChevronRight size={16} />
          </button>
          {current && (
            <Link className="mc-btn mc-btn-ghost mc-btn-sm" to={recordUrl(run.run_id, current.row_no)} target="_blank" rel="noopener">
              <ExternalLink size={16} />
              Open in new window
            </Link>
          )}
        </div>
        {hasFilters && (
          <p className="mc-caption" aria-live="polite">
            Stepping through {plural(total, "record")} that match the Table filter.
          </p>
        )}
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
          <RecordDetail run={run} row={rowQ.data} headingLevel={3} idPrefix="h1" />
        )}
      </>
    );
  };

  const resultChips = (
    <div className="vr-qf" role="group" aria-label="Filter by tag">
      {results.map((f) => (
        <button key={f.id} type="button" aria-pressed={result === f.id} onClick={() => pickResult(f.id)}>
          {f.label}
          <span className="vr-qf-count">{f.count(counts).toLocaleString()}</span>
        </button>
      ))}
    </div>
  );

  return (
    <section className="mc-card">
      <div className="mc-card-head vr-dt-head">
        <h2>Data</h2>
        <div className="vr-dt-tools">
          <div className="vr-dt-seg" role="group" aria-label="Data view">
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
          <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" disabled={!total || !!exporting} onClick={() => download("csv")}>
            {exporting ? <Loader2 size={16} className="vr-spin" /> : <FileSpreadsheet size={16} />}
            {exporting ? "Preparing…" : "Export (CSV)"}
          </button>
        </div>
      </div>
      <div className="mc-card-body vr-dt-body">
        {view === "table" && (
          <>
            {finished && (
              <div className="mc-banner mc-banner--info">
                <Info size={18} />
                <div className="mc-banner-body">
                  <b>This batch is finished</b>
                  <span>Changes here are saved with your name and the audit log. Download the output again to include them.</span>
                </div>
              </div>
            )}
            <form className="vr-dt-toolbar" role="search" aria-label="Find records" onSubmit={(e) => e.preventDefault()}>
              <div className="vr-search vr-dt-search">
                <label className="mc-sr-only" htmlFor="vd-search">
                  Search
                </label>
                <Search size={16} />
                <input
                  id="vd-search"
                  className="mc-input"
                  type="search"
                  placeholder="Search name, city, rule, reason…"
                  value={query}
                  maxLength={100}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              {resultChips}
            </form>
            <p className="mc-caption" aria-live="polite">
              {data &&
                `Showing ${start ? `${start}–${end}` : 0} of ${total.toLocaleString()}${
                  hasFilters ? ` (filtered from ${all.toLocaleString()})` : ""
                }. Select a customer name or result to open the full record in a new window.`}
              {isFetching && !isLoading && <Loader2 size={14} className="vr-spin" aria-label="Updating" />}
            </p>
          </>
        )}

        {grid && (
          <Suspense fallback={<LoadingSkeleton rows={8} />}>
            <AllRecords
              key={`${run.run_id}-${run.status}`}
              run={run}
              all={all}
              result={result}
              chips={resultChips}
              queryRef={gridQuery}
              resetKey={gridReset}
              refreshKey={gridRefresh}
              onColumnFilters={setColumnFilters}
              onTotal={setGridTotal}
              onClear={clearFilters}
              canClear={hasFilters}
            />
          </Suspense>
        )}
        {view === "table" && renderTable()}
        {view === "one" && renderOne()}

        {view === "table" && (
          <p className="mc-caption">
            <b>Auto-validated by business rules</b>: the decision tree accepted it. <b>Needs review</b>: a person must
            decide; the reason is beside it. <b>Changed</b>: a value was updated. <b>COT overridden</b>: someone changed the
            Class of Trade from the rule&rsquo;s value.
          </p>
        )}
      </div>
    </section>
  );
}
