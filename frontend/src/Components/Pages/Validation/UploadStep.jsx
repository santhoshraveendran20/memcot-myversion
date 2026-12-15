import { useId, useRef, useState } from "react";
import { ArrowRight, FileCheck2, FileSpreadsheet, FolderOpen, Loader2, Trash2, XCircle } from "lucide-react";
import { uploadRoster } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { ACCEPTED_TYPES, MAX_FILE_MB, MAX_ROWS, RUN_MODES, fileExtOk, fileSize, plural } from "./validationData";
import "./UploadStep.css";

export default function UploadStep({ gpoOptions, onUploaded }) {
  const [gpo, setGpo] = useState("");
  const [mode, setMode] = useState(RUN_MODES[0].value);
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState(null);
  const [gpoError, setGpoError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const gpoRef = useRef(null);
  const listId = useId();

  const takeFile = (f) => {
    if (!f) return;
    if (!fileExtOk(f.name)) {
      setFile(null);
      setFileError({ title: `${f.name} can't be used`, text: "MemCOT reads Excel (.xlsx) and CSV files. Save the file in one of these formats and add it again." });
      return;
    }
    if (f.size === 0) {
      setFile(null);
      setFileError({ title: `${f.name} is empty`, text: "Check that you exported the right sheet." });
      return;
    }
    if (f.size > MAX_FILE_MB * 1024 * 1024) {
      setFile(null);
      setFileError({ title: `${f.name} is larger than ${MAX_FILE_MB} MB`, text: `Split it into smaller files of up to ${MAX_ROWS.toLocaleString()} rows each.` });
      return;
    }
    setFileError(null);
    setFile(f);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (!busy) takeFile(e.dataTransfer.files?.[0]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const gpoMissing = !gpo.trim();
    setGpoError(gpoMissing ? "Enter the GPO that sent this file." : "");
    if (!file) setFileError({ title: "Add a roster to continue", text: "Drag an Excel or CSV file here, or choose one." });
    if (gpoMissing || !file) {
      if (gpoMissing) gpoRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await uploadRoster(file, gpo.trim(), mode);
      const problems = res.mapping_problems.length;
      const how = res.saved_mapping ? `The saved ${res.run.gpo} column mapping was applied. ` : "";
      notify.success(
        `Batch ${res.run.run_id} created`,
        `${plural(res.run.total_rows, "record")} read. ${how}${problems ? "Some fields still need a column." : "Check the column mapping next."}`,
      );
      onUploaded(res.run.run_id);
    } catch (err) {
      const message = errorText(err, "The file couldn't be uploaded. Try again.");
      setFileError({ title: `${file.name} couldn't be read`, text: message });
      notify.error("Upload failed", message);
      setBusy(false);
    }
  };

  return (
    <section className="mc-card">
      <form onSubmit={handleSubmit} noValidate>
        <div className="mc-card-head">
          <div className="mc-card-head-titles">
            <h2>1. Upload the roster</h2>
          </div>
        </div>
        <div className="mc-card-body vr-upload">
          <div className="vr-upload-top">
            <div className="mc-field vr-gpo-field">
            <label className="mc-field-label" htmlFor="vr-gpo">
              GPO that sent the file <span className="mc-req">*</span>
            </label>
            <input
              id="vr-gpo"
              ref={gpoRef}
              className="mc-input"
              list={listId}
              value={gpo}
              maxLength={60}
              placeholder="e.g. Vizient"
              aria-invalid={!!gpoError}
              aria-describedby="vr-gpo-hint"
              disabled={busy}
              onChange={(e) => {
                setGpo(e.target.value);
                if (gpoError) setGpoError("");
              }}
            />
            <datalist id={listId}>
              {gpoOptions.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
            {gpoError ? (
              <span className="mc-err-msg" id="vr-gpo-hint">{gpoError}</span>
            ) : (
              <span className="mc-hint" id="vr-gpo-hint">The column mapping saved for this GPO in Business setup is applied for you, or the one used last time.</span>
            )}
          </div>

          <fieldset className="mc-field vr-mode-field">
            <legend className="mc-field-label">Validation type</legend>
            <div className="vr-mode-options">
              {RUN_MODES.map((m) => (
                <label key={m.value} className={`vr-mode-opt ${mode === m.value ? "is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="vr-mode"
                    value={m.value}
                    checked={mode === m.value}
                    disabled={busy}
                    onChange={() => setMode(m.value)}
                  />
                  <span className="vr-mode-radio" aria-hidden="true" />
                  <span className="vr-mode-text">
                    <b>{m.title}</b>
                    <span className="mc-caption">{m.text}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          </div>

          <div className="mc-field">
            <span className="mc-field-label" id="vr-file-label">
              Roster file <span className="mc-req">*</span>
            </span>
            <div
              className={`vr-drop ${dragging ? "is-over" : ""}`}
              onDragEnter={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragOver={(e) => e.preventDefault()}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              <span className="vr-drop-icon">
                <FileSpreadsheet size={28} />
              </span>
              <b>Drag your roster here, or choose a file</b>
              <span className="mc-caption" id="vr-file-hint">
                Excel (.xlsx) or CSV, up to {MAX_FILE_MB} MB and {MAX_ROWS.toLocaleString()} records. The first row must hold the column names.
              </span>
              <button type="button" className="mc-btn mc-btn-secondary" disabled={busy} onClick={() => inputRef.current?.click()}>
                <FolderOpen size={18} />
                Choose file
              </button>
              <input
                ref={inputRef}
                type="file"
                accept={ACCEPTED_TYPES}
                className="mc-sr-only"
                tabIndex={-1}
                aria-labelledby="vr-file-label"
                aria-describedby="vr-file-hint"
                onChange={(e) => {
                  takeFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>

            <div aria-live="polite">
              {file && (
                <div className="vr-filecard">
                  <span className="vr-filecard-icon">
                    <FileCheck2 size={20} />
                  </span>
                  <span className="vr-filecard-text">
                    <b>{file.name}</b>
                    <span className="mc-caption">{fileSize(file.size)} · ready to upload</span>
                  </span>
                  <button
                    type="button"
                    className="mc-btn mc-btn-ghost mc-btn-sm"
                    disabled={busy}
                    aria-label={`Remove ${file.name}`}
                    onClick={() => setFile(null)}
                  >
                    <Trash2 size={16} />
                    Remove
                  </button>
                </div>
              )}
              {fileError && (
                <div className="mc-banner mc-banner--err" role="alert">
                  <XCircle size={18} />
                  <div className="mc-banner-body">
                    <b>{fileError.title}</b>
                    <span>{fileError.text}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="vr-card-foot">
          <span className="mc-caption">Each upload is saved as a batch. You can leave and continue later from Validation history.</span>
          <button type="submit" className="mc-btn mc-btn-primary" disabled={busy}>
            {busy ? <Loader2 size={18} className="vr-spin" /> : null}
            {busy ? "Uploading and reading columns…" : "Upload and map columns"}
            {!busy && <ArrowRight size={18} />}
          </button>
        </div>
      </form>
    </section>
  );
}
