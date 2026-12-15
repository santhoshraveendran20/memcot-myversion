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
import "./recordsGrid.css";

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

const WIDTHS = { row_no: 84, "f.name": 260, tag: 190, rule: 300, score: 130, cot_value: 190, match: 200, cot: 200, why: 320, changes: 300, reason: 240 };
const SOURCE_CHIP = { Matched: "mc-chip--ok", "No match": "mc-chip--err", "Not checked": "mc-chip--neutral" };
const TEXT_OPTIONS = ["contains", "notContains", "equals", "notEqual", "startsWith", "endsWith", "blank", "notBlank"];
const NUMBER_OPTIONS = ["equals", "notEqual", "greaterThan", "greaterThanOrEqual", "lessThan", "lessThanOrEqual"];
const NO_VALUE = ["blank", "notBlank"];

export const toFilters = (model) =>
  Object.fromEntries(
    Object.entries(model || {})
      .map(([key, m]) => {
        if (typeof m === "string") return [key, m.trim()];
        const value = String(m?.filter ?? "").trim();
        return [key, value || NO_VALUE.includes(m?.type) ? { type: m.type, filter: value } : ""];
      })
      .filter(([, v]) => v),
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
    <select className="vr-ff-select" aria-label={`Filter ${label}`} value={model ?? ""} onChange={(e) => onModelChange(e.target.value || null)}>
      <option value="">Any</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function TagCell({ value, data }) {
  if (!data) return null;
  return (
    <span className="vr-grid-tags">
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

function TextCell({ value }) {
  return value ? value : <span className="vr-grid-empty">—</span>;
}

const RENDERERS = { tag: TagCell, outcome: OutcomeCell, source: SourceCell, score: ScoreCell };

function filterSettings(c) {
  if (c.filter === "text") {
    return {
      filter: "agTextColumnFilter",
      filterParams: { filterOptions: TEXT_OPTIONS, maxNumConditions: 1, debounceMs: 450, trimInput: true, buttons: ["reset"] },
    };
  }
  if (c.filter === "number") {
    return {
      filter: "agNumberColumnFilter",
      filterParams: { filterOptions: NUMBER_OPTIONS, maxNumConditions: 1, debounceMs: 450, allowedCharPattern: "\\d", buttons: ["reset"] },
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

function columnDef(c) {
  const def = {
    colId: c.key,
    headerName: c.label,
    valueGetter: (p) => p.data?.[c.key],
    sortable: c.sortable,
    floatingFilter: !!c.filter,
    suppressHeaderMenuButton: true,
    suppressHeaderFilterButton: true,
    columnGroupShow: c.show === "open" ? "open" : undefined,
    width: WIDTHS[c.key] || (c.kind === "source" ? 150 : 170),
    minWidth: 80,
    pinned: c.pin,
    lockPinned: true,
    headerTooltip: c.header ? `${c.label}: from the file column "${c.header}"` : c.label,
    ...filterSettings(c),
  };
  const Renderer = RENDERERS[c.kind];
  if (Renderer) {
    def.cellRenderer = Renderer;
    def.cellRendererParams = { options: c.options || [] };
  } else if (c.key !== "row_no") {
    def.cellRenderer = TextCell;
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

const groupClass = (key) => (key.startsWith("s.") ? "source" : key);

export const buildColumnDefs = (groups) =>
  groups.map((g) => ({
    groupId: `g.${g.key}`,
    headerName: g.label,
    headerClass: `vr-gh vr-gh--${groupClass(g.key)}`,
    marryChildren: true,
    openByDefault: false,
    children: g.columns.map(columnDef),
  }));
