import { useEffect, useMemo, useRef, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import { AlertTriangle, Eye, FilterX, Maximize2, Minimize2, SearchX } from "lucide-react";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import { listRecords } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { useRecordColumns } from "./actions";
import { BLOCK_SIZE, GRID_THEME, PAGE_SIZES, buildColumnDefs, toFilters } from "./recordsGrid";
import "./AllRecords.css";

const DEFAULT_COL = { resizable: true };
const rowClass = (p) => (p.data?.outcome === "Needs review" ? "vr-row-review" : undefined);
const rowId = (p) => String(p.data.row_no);

export default function AllRecords({ run, all, result, chips, queryRef, resetKey, refreshKey, onColumnFilters, onTotal, onClear, canClear, banner }) {
  const colsQ = useRecordColumns(run.run_id, run.status);
  const apiRef = useRef(null);
  const requestRef = useRef(0);
  const fullButton = useRef(null);
  const [total, setTotal] = useState(null);
  const [error, setError] = useState("");
  const [full, setFull] = useState(false);
  const groups = colsQ.data?.groups;
  const columnDefs = useMemo(() => (groups ? buildColumnDefs(groups) : []), [groups]);
  const datasource = useMemo(
    () => ({
      getRows: async (p) => {
        const id = ++requestRef.current;
        const size = p.endRow - p.startRow;
        const sort = p.sortModel[0];
        const query = { result, filters: toFilters(p.filterModel), ...(sort && { sort: sort.colId, desc: sort.sort === "desc" }) };
        queryRef.current = query;
        try {
          const data = await listRecords(run.run_id, Math.floor(p.startRow / size) + 1, size, query);
          p.successCallback(data.rows, data.total);
          if (id === requestRef.current) {
            setTotal(data.total);
            onTotal(data.total);
            setError("");
          }
        } catch (err) {
          p.failCallback();
          if (id === requestRef.current) setError(errorText(err, "Check your connection and try again."));
        }
      },
    }),
    [run.run_id, result, queryRef, onTotal],
  );

  useEffect(() => {
    if (resetKey && apiRef.current) apiRef.current.setFilterModel(null);
  }, [resetKey]);

  useEffect(() => {
    if (refreshKey) apiRef.current?.refreshInfiniteCache();
  }, [refreshKey]);

  useEffect(() => {
    if (!full) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector(".ag-popup")) setFull(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.classList.add("vr-no-scroll");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("vr-no-scroll");
    };
  }, [full]);

  useEffect(() => {
    fullButton.current?.focus();
  }, [full]);

  const retry = () => {
    setError("");
    apiRef.current?.purgeInfiniteCache();
  };

  if (colsQ.isLoading) return <LoadingSkeleton rows={8} />;
  if (colsQ.isError) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Couldn't load the records"
        text={errorText(colsQ.error, "Check your connection and try again.")}
        action={
          <button type="button" className="mc-btn mc-btn-secondary" onClick={() => colsQ.refetch()}>
            Try again
          </button>
        }
      />
    );
  }

  const filtered = total !== null && total < all;

  return (
    <div className="vr-all-wrap">
      {banner || (
        <div className="mc-banner mc-banner--info vr-all-banner" role="status">
          <Eye size={18} />
          <div className="mc-banner-body">
            <b>View only</b>
            <span>
              {run.status === "Running"
                ? "Checks are still running. Records show here as they are checked."
                : "Check every record and each data source here. Nothing is changed in this view."}
            </span>
          </div>
        </div>
      )}

      <div
        className={`vr-all ${full ? "is-full" : ""}`}
        role={full ? "dialog" : "region"}
        aria-modal={full || undefined}
        aria-label={`All records in batch ${run.run_id}`}
      >
        <div className="vr-all-bar">
          {chips}
          <div className="vr-all-tools">
            {canClear && (
              <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" onClick={onClear}>
                <FilterX size={16} />
                Clear filters
              </button>
            )}
            <button ref={fullButton} type="button" className="mc-btn mc-btn-secondary mc-btn-sm" aria-pressed={full} onClick={() => setFull((f) => !f)}>
              {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              {full ? "Exit full screen" : "Full screen"}
            </button>
          </div>
        </div>

        <p className="mc-caption vr-all-count" aria-live="polite">
          {total === null
            ? "Loading records…"
            : `Showing ${total.toLocaleString()} of ${all.toLocaleString()} ${all === 1 ? "record" : "records"}${filtered ? " (filtered)" : ""}`}
        </p>

        {error && (
          <div className="mc-banner mc-banner--err" role="alert">
            <AlertTriangle size={18} />
            <div className="mc-banner-body">
              <b>Couldn&rsquo;t load the records</b>
              <span>{error}</span>
            </div>
            <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" onClick={retry}>
              Try again
            </button>
          </div>
        )}

        <div className="vr-grid">
          <AgGridReact
            theme={GRID_THEME}
            columnDefs={columnDefs}
            defaultColDef={DEFAULT_COL}
            rowModelType="infinite"
            datasource={datasource}
            cacheBlockSize={BLOCK_SIZE}
            maxBlocksInCache={20}
            pagination
            paginationPageSize={50}
            paginationPageSizeSelector={PAGE_SIZES}
            getRowId={rowId}
            getRowClass={rowClass}
            rowHeight={42}
            headerHeight={40}
            groupHeaderHeight={40}
            floatingFiltersHeight={42}
            tooltipShowDelay={400}
            suppressNoRowsOverlay
            enableCellTextSelection
            ensureDomOrder
            onGridReady={(e) => {
              apiRef.current = e.api;
            }}
            onFilterChanged={(e) => onColumnFilters(Object.keys(e.api.getFilterModel() || {}).length)}
          />
          {total === 0 && !error && (
            <div className="vr-grid-none" role="status">
              <SearchX size={22} aria-hidden="true" />
              <b>No records match</b>
              <span>Change or clear the filters.</span>
            </div>
          )}
        </div>

        <p className="mc-caption vr-all-tip">
          <b>Tip:</b> Select the arrow in a group header to open its detail columns. Filter with the box under any header, or
          the filter icon for more options. <mark className="vr-diff-key">Highlighted</mark> cells differ from the GPO file.
        </p>
      </div>
    </div>
  );
}
