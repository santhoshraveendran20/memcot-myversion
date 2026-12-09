import toast from "react-hot-toast";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import "./common.css";

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

/**
 * One toast message: coloured edge + icon, bold title, optional detail line and
 * a close button. Created through utils/notify.jsx, not used directly.
 */
export default function ToastMessage({ toast: t, tone, title, message }) {
  const Icon = ICONS[tone];
  return (
    <div
      className={`mc-toast mc-toast--${tone} ${t.visible ? "" : "mc-toast--out"}`}
      role={tone === "error" ? "alert" : "status"}
    >
      <Icon size={18} className="mc-toast-icon" />
      <div className="mc-toast-body">
        <b>{title}</b>
        {message && <span className="mc-caption">{message}</span>}
      </div>
      <button
        type="button"
        className="mc-icon-btn mc-toast-close"
        aria-label="Dismiss message"
        onClick={() => toast.dismiss(t.id)}
      >
        <X size={18} />
      </button>
    </div>
  );
}
