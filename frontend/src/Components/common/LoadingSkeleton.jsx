import "./common.css";

/** Shimmering placeholder bars shown while a list loads. */
export default function LoadingSkeleton({ rows = 4 }) {
  return (
    <div className="mc-skeleton-list" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="mc-skeleton" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </div>
  );
}
