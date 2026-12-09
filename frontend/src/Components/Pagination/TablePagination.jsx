import { ArrowLeft, ArrowRight } from "lucide-react";
import "./pagination.css";

// Compact page list with ellipses, e.g. 1 2 3 … 9 10.
function buildPageNumbers(total, current) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, 2, total - 1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out = [];
  let prev = 0;
  sorted.forEach((p) => {
    if (p - prev > 1) out.push("…");
    out.push(p);
    prev = p;
  });
  return out;
}

/**
 * Previous / page numbers / Next under a client-side paged table.
 * Renders nothing when everything fits on one page.
 */
export default function TablePagination({ page, totalPages, onPageChange }) {
  if (totalPages <= 1) return null;

  return (
    <nav className="mc-pagination" aria-label="Pages">
      <button
        type="button"
        className="mc-pagination-btn"
        disabled={page === 1}
        onClick={() => onPageChange(page - 1)}
      >
        <ArrowLeft size={16} />
        Previous
      </button>
      <div className="mc-pagination-numbers">
        {buildPageNumbers(totalPages, page).map((n, i) => (
          <button
            key={`${n}-${i}`}
            type="button"
            className={`mc-pagination-num ${n === page ? "is-active" : ""}`}
            disabled={n === "…"}
            aria-current={n === page ? "page" : undefined}
            onClick={() => typeof n === "number" && onPageChange(n)}
          >
            {n}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="mc-pagination-btn"
        disabled={page === totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next
        <ArrowRight size={16} />
      </button>
    </nav>
  );
}
