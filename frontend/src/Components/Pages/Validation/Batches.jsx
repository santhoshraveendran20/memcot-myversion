import { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Download, FileSpreadsheet, FileText, FilterX, Layers3, Loader2, Search, SearchX, ShieldCheck } from "lucide-react";
import Layouts from "../Layouts/Layouts";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import Popover from "../../common/Popover";
import SortableHeader from "../../common/SortableHeader";
import TablePagination from "../../Pagination/TablePagination";
import DateRangeFilter from "./DateRangeFilter";
import { useRuns } from "./actions";
import { exportRuns } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { formatDateTime } from "../../../utils/formatDate";
import { notify } from "../../../utils/notify";
import { ACTIONS, AREAS, can } from "../../../utils/permissions";
import { RUN_STATES, autoShare, plural, runOwner, runStatus } from "./validationData";
import "./validationShared.css";
import "./Batches.css";

const PAGE_SIZE = 25;
const NOT_CHECKED = ["Uploaded", "Mapped"];
const NO_TEXT = { q: "", batch: "", file: "", gpo: "", user: "", minRows: "", minAuto: "" };
const NO_DATES = { from: "", to: "" };
const DEFAULT_SORT = { key: "batch", direction: "desc" };
const TEXT_SORTS = ["file", "gpo", "user"];

export default function Batches() {
  const { user } = useSelector((state) => state.auth);
  const canRun = can(user, AREAS.VALIDATION, ACTIONS.RUN);
  const navigate = useNavigate();
  const exportRef = useRef(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [text, setText] = useState(NO_TEXT);
  const [applied, setApplied] = useState(NO_TEXT);
  const [status, setStatus] = useState("");
  const [validation, setValidation] = useState("");
  const [mode, setMode] = useState("");
  const [runType, setRunType] = useState("");
  const [dates, setDates] = useState(NO_DATES);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState("");

  useEffect(() => {
    if (text === applied) return undefined;
    const t = setTimeout(() => {
      setApplied(text);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [text, applied]);

  const badBatch = !!applied.batch.trim() && !/^#?\d+$/.test(applied.batch.trim());
  const trimmed = Object.fromEntries(Object.entries(applied).map(([k, v]) => [k, v.trim()]));
  const filters = {
    ...(trimmed.q && { q: trimmed.q }),
    ...(trimmed.batch && !badBatch && { batch: trimmed.batch.replace("#", "") }),
    ...(trimmed.file && { file: trimmed.file }),
    ...(trimmed.gpo && { gpo: trimmed.gpo }),
    ...(trimmed.user && { started_by: trimmed.user }),
    ...(validation && { validation }),
    ...(mode && { mode }),
    ...(runType && { run_type: runType }),
    ...(trimmed.minRows && /^\d+$/.test(trimmed.minRows) && { min_rows: trimmed.minRows }),
    ...(trimmed.minAuto && /^\d+$/.test(trimmed.minAuto) && Number(trimmed.minAuto) <= 100 && { min_auto: trimmed.minAuto }),
    ...(status && { status }),
    ...(dates.from && { date_from: dates.from }),
    ...(dates.to && { date_to: dates.to }),
    sort: sort.key,
    desc: sort.direction === "desc",
  };
  const params = { page, size: PAGE_SIZE, ...filters };
  const { data, isLoading, isError, isFetching, refetch } = useRuns(params);
  const runs = data?.runs || [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const filtered =
    Object.values(text).some((v) => v.trim()) || !!status || !!validation || !!mode || !!runType || !!dates.from || !!dates.to;

  const setField = (key, value) => setText((prev) => ({ ...prev, [key]: value }));
  const clearFilters = () => {
    setText(NO_TEXT);
    setApplied(NO_TEXT);
    setStatus("");
    setValidation("");
    setMode("");
    setRunType("");
    setDates(NO_DATES);
    setPage(1);
  };
  const onSort = (key) => {
    setSort((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === "desc" ? "asc" : "desc" }
        : { key, direction: TEXT_SORTS.includes(key) ? "asc" : "desc" },
    );
    setPage(1);
  };
  const open = (id, tab) => navigate(`/batches/${id}${tab ? `?tab=${tab}` : ""}`);
  const openBatch = (r) => open(r.run_id, NOT_CHECKED.includes(r.status) ? undefined : "data");

  const download = async (format) => {
    setExportOpen(false);
    setExporting(format);
    try {
      const name = await exportRuns(format, filters);
      notify.success("Batch list exported", `${name} · ${plural(data?.total, "batch", "batches")}${filtered ? " (filtered)" : ""}.`);
    } catch (err) {
      notify.error("Couldn't export the batch list", errorText(err, "Try again."));
    } finally {
      setExporting("");
    }
  };

  const textFilter = (key, label, placeholder = "") => (
    <input
      className="mc-input vr-colfilter"
      type="search"
      aria-label={`Filter by ${label}`}
      placeholder={placeholder}
      value={text[key]}
      maxLength={100}
      onChange={(e) => setField(key, e.target.value)}
    />
  );

  const selectFilter = (value, setValue, label, options) => (
    <select
      className="mc-input vr-colfilter"
      aria-label={`Filter by ${label}`}
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        setPage(1);
      }}
    >
      <option value="">All</option>
      {options.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  );

  const numFilter = (key, label, placeholder, max) => (
    <input
      className="mc-input vr-colfilter"
      type="search"
      inputMode="numeric"
      aria-label={`Filter by ${label}`}
      placeholder={placeholder}
      value={text[key]}
      maxLength={max}
      onChange={(e) => setField(key, e.target.value.replace(/[^\d]/g, ""))}
    />
  );

  const renderRows = () => {
    if (isLoading) {
      return (
        <tr>
          <td colSpan={12} className="vr-cell-state">
            <LoadingSkeleton rows={6} />
          </td>
        </tr>
      );
    }
    if (isError) {
      return (
        <tr>
          <td colSpan={12} className="vr-cell-state">
            <EmptyState
              icon={AlertTriangle}
              title="Couldn't load batches"
              text="Check your connection and try again."
              action={
                <button type="button" className="mc-btn mc-btn-secondary" onClick={() => refetch()}>
                  Try again
                </button>
              }
            />
          </td>
        </tr>
      );
    }
    if (!runs.length) {
      return (
        <tr>
          <td colSpan={12} className="vr-cell-state">
            {filtered ? (
              <EmptyState
                icon={SearchX}
                title="No batches match these filters"
                text="Try a different search or date range."
                action={
                  <button type="button" className="mc-btn mc-btn-secondary" onClick={clearFilters}>
                    <FilterX size={18} />
                    Clear filters
                  </button>
                }
              />
            ) : (
              <EmptyState
                icon={Layers3}
                title="No batches yet"
                text="Upload a GPO roster to create your first batch."
                action={
                  canRun && (
                    <Link className="mc-btn mc-btn-primary" to="/validate-roster">
                      <ShieldCheck size={18} />
                      Validate a new roster
                    </Link>
                  )
                }
              />
            )}
          </td>
        </tr>
      );
    }
    return runs.map((r) => {
      const st = runStatus(r.status, r.review_rows);
      const share = autoShare(r);
      return (
        <tr
          key={r.run_id}
          className="is-clickable"
          tabIndex={0}
          aria-label={`Batch ${r.run_id}, ${r.file_name}, ${st.label}. ${NOT_CHECKED.includes(r.status) ? "Open it." : "Open its records."}`}
          onClick={() => openBatch(r)}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              openBatch(r);
            }
          }}
        >
          <td className="vr-col-batch">
            <b>{r.run_id}</b>
            {r.rerun_of && <span className="mc-caption vr-cell-note">again from {r.rerun_of}</span>}
          </td>
          <td className="is-wrapping vr-col-file">
            <b className="vr-name">{r.file_name}</b>
            {r.version_no && <span className="mc-caption vr-cell-note">Rules version {r.version_no}</span>}
          </td>
          <td className="is-wrapping vr-col-gpo">{r.gpo || "—"}</td>
          <td className="vr-col-validation">{r.validation_type}</td>
          <td className="vr-col-mode">{r.run_mode}</td>
          <td className="vr-col-type">
            <span className={`mc-chip ${r.run_type === "Scheduled" ? "mc-chip--info" : "mc-chip--neutral"}`}>{r.run_type}</span>
          </td>
          <td className="vr-col-user" title={runOwner(r)}>
            {runOwner(r)}
          </td>
          <td className="is-wrapping vr-col-when">
            {formatDateTime(r.started_at || r.created_at).replace(/, (\d+:\d+ [AP]M)$/, "\n$1")}
          </td>
          <td className="is-wrapping vr-col-num">
            {r.total_rows.toLocaleString()}
            {r.skipped_rows > 0 && <span className="mc-caption vr-cell-note">{r.skipped_rows} skipped</span>}
          </td>
          <td className="is-wrapping vr-col-auto">
            {share === null ? (
              "—"
            ) : (
              <>
                {share}%<span className="mc-caption vr-cell-note">{plural(r.auto_rows, "record")}</span>
              </>
            )}
          </td>
          <td className="is-wrapping vr-col-status">
            <span className={`mc-chip ${st.chip}`}>
              {r.status === "Running" ? `${st.label} ${r.processed_rows}/${r.ready_rows}` : st.label}
            </span>
          </td>
          <td className="vr-col-act">
            <button
              type="button"
              className="mc-btn mc-btn-ghost mc-btn-sm vr-viewdata-btn"
              aria-label={`View data for batch ${r.run_id}`}
              onClick={(e) => {
                e.stopPropagation();
                openBatch(r);
              }}
            >
              View data
            </button>
          </td>
        </tr>
      );
    });
  };

  return (
    <Layouts>
      <div className="mc-page vr-root">
        <div className="mc-page-head">
          <div className="mc-page-titles">
            <h1>Validation history</h1>
            <p className="mc-page-subtitle">
              Every run, ad hoc and scheduled, member and relationship, newest first. Filter any column in the box under its
              heading; Date &amp; time filters between two dates. Select a row to see its summary and data.
            </p>
          </div>
          <div className="mc-page-actions">
            <button
              ref={exportRef}
              type="button"
              className="mc-btn mc-btn-secondary"
              aria-haspopup="menu"
              aria-expanded={exportOpen}
              disabled={!!exporting || !data?.total}
              onClick={() => setExportOpen((v) => !v)}
            >
              {exporting ? <Loader2 size={18} className="vr-spin" /> : <Download size={18} />}
              {exporting ? "Preparing…" : "Export list"}
            </button>
            {canRun && (
              <Link className="mc-btn mc-btn-primary" to="/validate-roster">
                <ShieldCheck size={18} />
                Validate a new roster
              </Link>
            )}
          </div>
        </div>
        {exportOpen && (
          <Popover anchorRef={exportRef} align="end" className="mc-pop--menu" role="menu" onClose={() => setExportOpen(false)}>
            <button type="button" role="menuitem" className="mc-menu-item" onClick={() => download("xlsx")}>
              <FileSpreadsheet size={18} />
              Excel (.xlsx)
            </button>
            <button type="button" role="menuitem" className="mc-menu-item" onClick={() => download("csv")}>
              <FileText size={18} />
              CSV (.csv)
            </button>
          </Popover>
        )}

        <section className="mc-card">
          <div className="mc-card-body">
            <form className="vr-toolbar" role="search" aria-label="Search batches" onSubmit={(e) => e.preventDefault()}>
              <div className="mc-field vr-search-field">
                <label className="mc-sr-only" htmlFor="vh-q">
                  Search every column
                </label>
                <div className="vr-search">
                  <Search size={16} />
                  <input
                    id="vh-q"
                    className="mc-input"
                    type="search"
                    placeholder="Search every column (batch, file, GPO, user…)"
                    value={text.q}
                    maxLength={100}
                    onChange={(e) => setField("q", e.target.value)}
                  />
                </div>
              </div>
              <button type="button" className="mc-btn mc-btn-ghost vr-clear" disabled={!filtered} onClick={clearFilters}>
                <FilterX size={16} />
                Clear filters
              </button>
            </form>
            <p className="mc-caption vr-shown" aria-live="polite">
              {data &&
                `Showing ${plural(data.total, "batch", "batches")}${filtered ? ` of ${data.all.toLocaleString()} (filtered)` : ""}`}
              {isFetching && !isLoading && <Loader2 size={14} className="vr-spin" aria-label="Updating" />}
            </p>
            {badBatch && (
              <p className="mc-err-msg" role="alert">
                Batch is a number, such as 12.
              </p>
            )}

            <div className="mc-table-wrap">
              <table className="mc-table vr-batches">
                <caption className="mc-sr-only">Batches. Sort by a column heading, filter in the row under it, select a batch to open it.</caption>
                <thead>
                  <tr>
                    <SortableHeader label="Batch" sortKey="batch" sort={sort} onSort={onSort} className="vr-col-batch" />
                    <SortableHeader label="File" sortKey="file" sort={sort} onSort={onSort} className="vr-col-file" />
                    <SortableHeader label="GPO" sortKey="gpo" sort={sort} onSort={onSort} className="vr-col-gpo" />
                    <th scope="col" className="vr-col-validation">Validation</th>
                    <th scope="col" className="vr-col-mode">Type</th>
                    <th scope="col" className="vr-col-type">Run type</th>
                    <SortableHeader label="Started by" sortKey="user" sort={sort} onSort={onSort} className="vr-col-user" />
                    <SortableHeader label="Date & time" sortKey="date" sort={sort} onSort={onSort} className="vr-col-when" />
                    <SortableHeader label="Rows" sortKey="rows" sort={sort} onSort={onSort} className="vr-col-num" />
                    <th scope="col" className="vr-col-auto">Auto-matched</th>
                    <th scope="col" className="vr-col-status">Status</th>
                    <th scope="col" className="vr-col-act">
                      <span className="mc-sr-only">Actions</span>
                    </th>
                  </tr>
                  <tr className="vr-filter-row">
                    <td>
                      <input
                        className="mc-input vr-colfilter"
                        type="search"
                        inputMode="numeric"
                        aria-label="Filter by batch number"
                        aria-invalid={badBatch}
                        value={text.batch}
                        maxLength={12}
                        onChange={(e) => setField("batch", e.target.value)}
                      />
                    </td>
                    <td>{textFilter("file", "file name")}</td>
                    <td>
                      <input
                        className="mc-input vr-colfilter"
                        type="search"
                        list="vh-gpos"
                        aria-label="Filter by GPO"
                        value={text.gpo}
                        maxLength={60}
                        onChange={(e) => setField("gpo", e.target.value)}
                      />
                      <datalist id="vh-gpos">
                        {(data?.gpos || []).map((g) => (
                          <option key={g} value={g} />
                        ))}
                      </datalist>
                    </td>
                    <td />
                    <td />
                    <td />
                    <td>{textFilter("user", "who started it")}</td>
                    <td>
                      <DateRangeFilter
                        id="vh-dates"
                        label="Date range"
                        value={dates}
                        onChange={(v) => {
                          setDates(v);
                          setPage(1);
                        }}
                      />
                    </td>
                    <td />
                    <td />
                    <td>
                      <select
                        id="vh-status"
                        className="mc-input vr-colfilter"
                        aria-label="Filter by status"
                        value={status}
                        onChange={(e) => {
                          setStatus(e.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="">All</option>
                        {RUN_STATES.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                    <td />
                  </tr>
                </thead>
                <tbody>{renderRows()}</tbody>
              </table>
            </div>
            <TablePagination page={page} totalPages={totalPages} onPageChange={setPage} />
          </div>
        </section>
      </div>
    </Layouts>
  );
}
