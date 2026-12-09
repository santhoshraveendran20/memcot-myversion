import "./common.css";

/**
 * Centered "nothing here" message with an icon, used inside cards and tables.
 *   <EmptyState icon={SearchX} title="No users match" text="…" action={<button…/>} />
 */
export default function EmptyState({ icon, title, text, action }) {
  const Icon = icon;
  return (
    <div className="mc-empty">
      <div className="mc-empty-icon">
        <Icon size={26} />
      </div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}
