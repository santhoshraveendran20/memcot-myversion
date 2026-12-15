import { useId } from "react";
import { Modal } from "reactstrap";
import { X } from "lucide-react";
import "./common.css";

export default function AppModal({ title, footer, wide = false, busy = false, onClose, children }) {
  const titleId = useId();
  const handleClose = busy ? undefined : onClose;

  return (
    <Modal
      isOpen
      toggle={handleClose}
      centered
      autoFocus={false}
      labelledBy={titleId}
      className={`mc-modal ${wide ? "mc-modal--wide" : ""}`}
      contentClassName="mc-modal-content"
      backdropClassName="mc-modal-backdrop"
    >
      <div className="mc-modal-head">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="mc-icon-btn"
          aria-label="Close dialog"
          onClick={handleClose}
          disabled={busy}
        >
          <X size={18} />
        </button>
      </div>
      <div className="mc-modal-body">{children}</div>
      {footer && <div className="mc-modal-foot">{footer}</div>}
    </Modal>
  );
}
