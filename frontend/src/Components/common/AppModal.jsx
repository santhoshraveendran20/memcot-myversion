import { useId } from "react";
import { Modal } from "reactstrap";
import { X } from "lucide-react";
import "./common.css";

/**
 * Dialog frame used by every MemCOT dialog: title bar with a close button,
 * scrolling body and right-aligned footer buttons. Built on reactstrap's Modal
 * (focus return, Escape and backdrop click come from it).
 *
 * Mount it only while it should be visible:
 *   {showForm && <UserFormModal onClose={…} />}
 *
 * Props:
 *   title    - dialog heading
 *   footer   - buttons shown bottom-right
 *   wide     - 760px instead of 560px
 *   busy     - blocks closing while a request is running
 *   onClose  - called by the X button, Escape and backdrop click
 */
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
