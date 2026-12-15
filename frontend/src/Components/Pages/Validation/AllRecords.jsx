import { useEffect, useMemo, useRef, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import { AlertTriangle, Columns3, Maximize2, Minimize2, RefreshCw, SearchX } from "lucide-react";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import { listRecords } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { useRecordColumns } from "./actions";
import { BLOCK_SIZE, GRID_THEME, PAGE_SIZES, buildColumnDefs, hasDetail, toFilters } from "./recordsGrid";
import { plural } from "./validationData";

const DEFAULT_COL = { resizable: true };
const rowClass = (p) => (p.data?.tag === "Needs review" ? "vr-row-review" : undefined);

/**
 * Batch Data > All records: every record in one wide grid. The GPO file, each data source the rules used and the
 * outcome sit side by side; a source value that differs from the file is highlighted. Paging, sorting and the
 * filter under each heading run on the server, so a 50,000-row batch stays fast. Read only.
 */
export default function AllRecords({ run, result, q, queryRef, resetKey, onColumnFilters, onTotal }) {
  const colsQ = useRecordColumns(run.run_id, run.status);
  const apiRef = useRef(null);
  const requestRef = useRef(0);
  const fullButton = useRef(null);
  const [total, setTotal] = useState(null);
  const [error, setError] = useState("");
  const [full, setFull] = useState(false);
  const [allOpen, setAllOpen] = useState(false);
  const groups = colsQ.data?.groups;
  const columnDefs = useMemo(() => (groups ? buildColumnDefs(groups) : []), [groups]);
  const context = useMemo(() => ({ runId: run.run_id }), [run.run_id]);
  const detailGroups = useMemo(() => (groups || []).filter((g) => g.columns.some((c) => c.show === "open")).map((g) => g.key), [groups]);

  const datasource = useMemo(
    () => ({
      getRows: async (p) => {
        const id = ++requestRef.current;
        const size = p.endRow - p.startRow;
        const sort = p.sortModel[0];
        const query = { result, q, filters: toFilters(p.filterModel), ...(sort && { sort: sort.colId, desc: sort.sort === "desc" }) };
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
    [run.run_id, result, q, queryRef, onTotal],
  );

  useEffect(() => {
    if (resetKey && apiRef.current) apiRef.current.setFilterModel(null);
  }, [resetKey]);

  useEffect(() => {
    if (!full) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) setFull(false);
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

  const syncOpen = () => {
    const state = apiRef.current?.getColumnGroupState() || [];
    setAllOpen(detailGroups.length > 0 && detailGroups.every((k) => state.find((s) => s.groupId === k)?.open));
  };
  const toggleColumns = () => {
    const next = !allOpen;
    detailGroups.forEach((k) => apiRef.current?.setColumnGroupOpened(k, next));
    setAllOpen(next);
  };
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

  return (
    <div
      className={`vr-all ${full ? "is-full" : ""}`}
      role={full ? "dialog" : undefined}
      aria-modal={full || undefined}
      aria-label={full ? `All records in batch ${run.run_id}` : undefined}
    >
      <div className="vr-all-bar">
        <p className="mc-caption vr-all-count" aria-live="polite">
          {total === null ? "Loading records…" : `${plural(total, "record")}.`}{" "}
          <span className="vr-all-hint">
            Open a group&rsquo;s detail columns with the arrow in its heading. <mark className="vr-diff-key">Highlighted</mark> values
            differ from the GPO file.
          </span>
        </p>
        <div className="vr-all-tools">
          {hasDetail(groups) && (
            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" aria-pressed={allOpen} onClick={toggleColumns}>
              <Columns3 size={16} />
              {allOpen ? "Hide detail columns" : "Show all columns"}
            </button>
          )}
          <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" onClick={retry}>
            <RefreshCw size={16} />
            Refresh
          </button>
          <button ref={fullButton} type="button" className="mc-btn mc-btn-secondary mc-btn-sm" onClick={() => setFull((f) => !f)}>
            {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            {full ? "Exit full screen" : "Full screen"}
          </button>
        </div>
      </div>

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
          context={context}
          rowModelType="infinite"
          datasource={datasource}
          cacheBlockSize={BLOCK_SIZE}
          maxBlocksInCache={20}
          pagination
          paginationPageSize={50}
          paginationPageSizeSelector={PAGE_SIZES}
          getRowId={(p) => String(p.data.row_no)}
          getRowClass={rowClass}
          rowHeight={42}
          headerHeight={40}
          groupHeaderHeight={40}
          floatingFiltersHeight={40}
          tooltipShowDelay={400}
          suppressNoRowsOverlay
          enableCellTextSelection
          ensureDomOrder
          onGridReady={(e) => {
            apiRef.current = e.api;
          }}
          onFilterChanged={(e) => onColumnFilters(Object.keys(e.api.getFilterModel() || {}).length)}
          onColumnGroupOpened={syncOpen}
        />
        {total === 0 && !error && (
          <div className="vr-grid-none" role="status">
            <SearchX size={22} aria-hidden="true" />
            <b>No records match</b>
            <span>Change or clear the filters.</span>
          </div>
        )}
      </div>
    </div>
  );
}
