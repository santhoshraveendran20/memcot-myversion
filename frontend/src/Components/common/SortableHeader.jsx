import { ArrowDown, ArrowUp } from "lucide-react";

const ARIA_SORT = { asc: "ascending", desc: "descending" };

/**
 * Table header cell that sorts its column on click (A→Z, Z→A, original order).
 * Pair with utils/sortRows.js:
 *   <SortableHeader label="Name" sortKey="name" sort={sort} onSort={handleSort} />
 */
export default function SortableHeader({ label, sortKey, sort, onSort, className }) {
  const direction = sort?.key === sortKey ? sort.direction : null;

  return (
    <th scope="col" className={className} aria-sort={ARIA_SORT[direction] || "none"}>
      <button type="button" className="mc-th-sort" onClick={() => onSort(sortKey)}>
        {label}
        {direction === "asc" && <ArrowUp size={14} />}
        {direction === "desc" && <ArrowDown size={14} />}
      </button>
    </th>
  );
}
