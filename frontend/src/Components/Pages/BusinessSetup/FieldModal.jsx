import { useState } from "react";
import { XCircle } from "lucide-react";
import AppModal from "../../common/AppModal";
import { updateField } from "../../../api/businessSetupApi";
import { errorText } from "../../../utils/errorText";
import { CLEANUPS } from "./fieldOptions";

/**
 * Edit one MemCOT field: name, clean-up and the other column names it is
 * matched by. Added fields can also be made required; standard fields keep
 * their requirement. Saved straight away (fields are not part of a rules version).
 * Props: field (from GET /business-setup/fields), onClose, onSaved(savedField)
 */
export default function FieldModal({ field, onClose, onSaved }) {
  const [form, setForm] = useState({
    label: field.label,
    required: field.requirement === "required",
    cleanup: field.cleanup,
    headers: field.headers.join(", "),
  });
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const handleSave = async () => {
    const label = form.label.trim();
    if (!label) {
      setErrors(["Enter a name for the field."]);
      return;
    }
    const changes = {
      label,
      cleanup: form.cleanup,
      headers: form.headers.split(",").map((h) => h.trim()).filter(Boolean),
    };
    if (field.is_custom) changes.requirement = form.required ? "required" : "optional";
    setBusy(true);
    try {
      onSaved(await updateField(field.key, changes));
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setErrors(Array.isArray(detail?.errors) ? detail.errors : [errorText(err, "Please try again.")]);
    } finally {
      setBusy(false);
    }
  };

  const fixedRule =
    field.requirement === "id"
      ? "Identifier: every row needs at least one of HIN, DEA number or 340B ID."
      : field.requirement === "required"
        ? "Required in every row. Standard fields keep this setting."
        : "Optional. Standard fields keep this setting.";

  return (
    <AppModal
      title={`Edit ${field.label}`}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="mc-btn mc-btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="mc-btn mc-btn-primary" onClick={handleSave} disabled={busy}>
            {busy ? "Saving…" : "Save field"}
          </button>
        </>
      }
    >
      <div className="mc-form">
        {errors.length > 0 && (
          <div className="mc-banner mc-banner--err" role="alert">
            <XCircle size={18} />
            <div className="mc-banner-body">
              <b>The field wasn&rsquo;t saved</b>
              <ul className="bs-msg-list">
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        <div className="mc-field">
          <label className="mc-field-label" htmlFor="bs-f-label">Name</label>
          <input id="bs-f-label" className="mc-input" value={form.label} maxLength={60} onChange={(e) => set("label", e.target.value)} autoFocus />
          <span className="mc-hint">Key used in exports and the API: {field.key}</span>
        </div>
        {field.is_custom ? (
          <label className="mc-check">
            <input type="checkbox" checked={form.required} onChange={(e) => set("required", e.target.checked)} />
            <span>
              <b>Required</b>
              <br />
              <span className="mc-caption">Rows without a value are skipped, and every GPO file needs a column for it.</span>
            </span>
          </label>
        ) : (
          <p className="mc-caption">{fixedRule}</p>
        )}
        <div className="mc-field">
          <label className="mc-field-label" htmlFor="bs-f-clean">Clean-up before checks</label>
          <select id="bs-f-clean" className="mc-input" value={form.cleanup} onChange={(e) => set("cleanup", e.target.value)}>
            {CLEANUPS.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
          <span className="mc-hint">Applies to files from every GPO.</span>
        </div>
        <div className="mc-field">
          <label className="mc-field-label" htmlFor="bs-f-headers">Other column names</label>
          <input id="bs-f-headers" className="mc-input" value={form.headers} maxLength={300} onChange={(e) => set("headers", e.target.value)} placeholder="e.g. Postal Code, Zip" />
          <span className="mc-hint">A file column with one of these names is mapped to this field automatically. Separate names with commas.</span>
        </div>
        {field.used_in.length > 0 && (
          <div>
            <span className="mc-field-label">Used in</span>
            <ul className="bs-msg-list mc-caption">
              {field.used_in.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </AppModal>
  );
}
