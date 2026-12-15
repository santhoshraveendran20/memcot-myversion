import { useState } from "react";
import AppModal from "./AppModal";

export default function ConfirmModal({
  title,
  message,
  confirmLabel = "Confirm",
  busyLabel = "Working…",
  danger = false,
  onClose,
  onConfirm,
}) {
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppModal
      title={title}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="mc-btn mc-btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={`mc-btn ${danger ? "mc-btn-danger" : "mc-btn-primary"}`}
            onClick={handleConfirm}
            disabled={busy}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </>
      }
    >
      <p>{message}</p>
    </AppModal>
  );
}
