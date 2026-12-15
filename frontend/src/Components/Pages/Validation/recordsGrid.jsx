import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { useGridFilter } from "ag-grid-react";
import {
  CellStyleModule,
  ColumnApiModule,
  CustomFilterModule,
  InfiniteRowModelModule,
  ModuleRegistry,
  NumberFilterModule,
  PaginationModule,
  RowStyleModule,
  TextFilterModule,
  TooltipModule,
  ValidationModule,
  themeQuartz,
} from "ag-grid-community";
import { TAG_CHIP, differs, outcomeChip } from "./validationData";

ModuleRegistry.registerModules([
  InfiniteRowModelModule,
  PaginationModule,
  TextFilterModule,
  NumberFilterModule,
  CustomFilterModule,
  TooltipModule,
  CellStyleModule,
  RowStyleModule,
  ColumnApiModule,
  ...(import.meta.env.DEV ? [ValidationModule] : []),
]);

export const GRID_THEME = themeQuartz.withParams({
  fontFamily: "Montserrat, system-ui, sans-serif",
  fontSize: 13,
  headerFontSize: 12.5,
  headerFontWeight: 600,
  headerBackgroundColor: "#EEF0F8",
  headerTextColor: "#0E1954",
  foregroundColor: "#1C1D24",
  accentColor: "#2C3F94",
  borderColor: "#DDE1EC",
  rowHoverColor: "#F2F4FA",
  selectedRowBackgroundColor: "#E3E7F5",
  oddRowBackgroundColor: "#FAFBFD",
  wrapperBorderRadius: 8,
  spacing: 6,
});

export const BLOCK_SIZE = 100;
export const PAGE_SIZES = [25, 50, 100];

const WIDTHS = { row_no: 84, "f.name": 260, tag: 180, rule: 270, cot_value: 190, match: 190, score: 120, cot: 190, why: 320, changes: 300, reason: 240 };
const SOURCE_CHIP = { Matched: "mc-chip--ok", "No match": "mc-chip--err", "Not checked": "mc-chip--neutral" };

export const recordUrl = (runId, rowNo) => `/batches/${runId}/rows/${rowNo}`;

// Grid filter model -> { columnKey: value } for the API.
export const toFilters = (model) =>
  Object.fromEntries(
    Object.entries(model || {})
      .map(([key, m]) => [key, typeof m === "string" ? m : String(m?.filter ?? "")])
      .filter(([, v]) => v.trim()),
  );

function SelectFilter({ model, onModelChange, colDef }) {
  useGridFilter({ doesFilterPass: () => true });
  const { options, label } = colDef.filterParams;
  return (
    <div className="vr-grid-filter">
      <label className="mc-field-label" htmlFor={`gf-${colDef.colId}`}>
        {label}
      </label>
      <select id={`gf-${colDef.colId}`} className="mc-input" value={model ?? ""} onChange={(e) => onModelChange(e.target.value || null)}>
        <option value="">Any</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function SelectFloatingFilter({ model, onModelChange, column }) {
  const { options, label } = column.getColDef().filterParams;
  return (
    <select
      className="vr-ff-select"
      aria-label={`Filter ${label}`}
      value={model ?? ""}
      onChange={(e) => onModelChange(e.target.value || null)}
    >
      <option value="">Any</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function RecordCell({ value, data, context }) {
  if (!data) return null;
  return (
    <Link className="vr-reclink" to={recordUrl(context.runId, data.row_no)} target="_blank" rel="noopener" title={`Open row ${data.row_no} in a new tab`}>
      <span className="vr-reclink-text">{value || "Unnamed record"}</span>
      <ExternalLink size={13} aria-hidden="true" />
      <span className="mc-sr-only"> (opens in a new tab)</span>
    </Link>
  );
}

function TagCell({ value, data }) {
  if (!data) return null;
  return (
    <span className="vr-tags vr-grid-tags">
      <span className={`mc-chip ${TAG_CHIP[value] || "mc-chip--neutral"} vr-chip-sm`}>{value}</span>
      {data.changed && <span className="mc-chip mc-chip--info vr-chip-sm">Changed</span>}
    </span>
  );
}

function OutcomeCell({ value, colDef }) {
  if (!value) return <span className="vr-grid-empty">—</span>;
  const o = colDef.cellRendererParams.options.find((x) => x.value === value) || { label: value };
  return <span className={`mc-chip ${outcomeChip({ color: o.color })} vr-chip-sm`}>{o.label}</span>;
}

function SourceCell({ value }) {
  if (!value) return <span className="vr-grid-empty">—</span>;
  return <span className={`mc-chip ${SOURCE_CHIP[value] || "mc-chip--neutral"} vr-chip-sm`}>{value}</span>;
}

function ScoreCell({ value }) {
  return value === null || value === undefined ? <span className="vr-grid-empty">—</span> : `${value}%`;
}

const RENDERERS = { record: RecordCell, tag: TagCell, outcome: OutcomeCell, source: SourceCell, score: ScoreCell };

function filterSettings(c) {
  if (c.filter === "text") {
    return {
      filter: "agTextColumnFilter",
      filterParams: { filterOptions: ["contains"], maxNumConditions: 1, debounceMs: 450, trimInput: true },
    };
  }
  if (c.filter === "number") {
    return {
      filter: "agNumberColumnFilter",
      filterParams: { filterOptions: ["equals"], maxNumConditions: 1, debounceMs: 450, allowedCharPattern: "\\d" },
    };
  }
  if (c.filter === "set") {
    return {
      filter: SelectFilter,
      floatingFilterComponent: SelectFloatingFilter,
      filterParams: { options: c.options, label: c.label },
    };
  }
  return { filter: false };
}

function columnDef(c, group) {
  const pinned = group.key === "member" ? "left" : undefined;
  const def = {
    colId: c.key,
    headerName: c.label,
    valueGetter: (p) => p.data?.[c.key],
    sortable: c.sortable,
    floatingFilter: !!c.filter,
    suppressFloatingFilterButton: true,
    suppressHeaderMenuButton: true,
    suppressHeaderFilterButton: true,
    columnGroupShow: c.show === "open" ? "open" : undefined,
    width: WIDTHS[c.key] || (c.kind === "source" ? 150 : 170),
    minWidth: 80,
    pinned,
    lockPinned: true,
    headerTooltip: c.header ? `${c.label}: from the file column "${c.header}"` : c.label,
    ...filterSettings(c),
  };
  const Renderer = RENDERERS[c.kind];
  if (Renderer) {
    def.cellRenderer = Renderer;
    def.cellRendererParams = { options: c.options || [] };
  } else {
    def.tooltipValueGetter = (p) => (p.value ? String(p.value) : undefined);
  }
  if (c.compare) {
    def.cellClassRules = { "vr-cell-diff": (p) => differs(p.data?.[c.compare], p.value) };
    def.tooltipValueGetter = (p) => {
      if (!p.value) return undefined;
      const file = p.data?.[c.compare];
      return differs(file, p.value) ? `${p.value} (GPO file: ${file})` : String(p.value);
    };
  }
  if (c.key === "row_no") def.cellClass = "vr-cell-num";
  return def;
}

// API column groups -> AG Grid column groups. Detail columns open with the arrow in the group header.
export const buildColumnDefs = (groups) =>
  groups.map((g) => ({
    groupId: g.key,
    headerName: g.label,
    headerClass: `vr-gh vr-gh--${g.key.startsWith("s.") ? "source" : g.key}`,
    marryChildren: true,
    openByDefault: false,
    children: g.columns.map((c) => columnDef(c, g)),
  }));

export const hasDetail = (groups) => groups.some((g) => g.columns.some((c) => c.show === "open"));
