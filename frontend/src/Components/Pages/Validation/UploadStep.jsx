import { useRef, useState } from "react";
import {
  ArrowRight,
  FileCheck2,
  FileDown,
  FileSpreadsheet,
  FileWarning,
  FolderOpen,
  Loader2,
  Trash2,
  XCircle,
} from "lucide-react";
import Dropdown from "../../common/Dropdown";
import HelpButton from "../../common/HelpButton";
import { downloadTemplate, uploadRoster } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { ACCEPTED_TYPES, MAX_FILE_MB, MAX_ROWS, RUN_MODES, fileExtOk, fileSize, plural } from "./validationData";
import "./UploadStep.css";

export default function UploadStep({ gpos, gposLoading, onUploaded }) {
  const [gpo, setGpo] = useState("");
  const [mode, setMode] = useState(RUN_MODES[0].value);
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState(null);
  const [gpoError, setGpoError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const browseRef = useRef(null);

  const savedGpo = gpos.find((g) => g.name === gpo);

  const takeFile = (f) => {
    if (!f) return;
    if (!fileExtOk(f.name)) {
      setFile(null);
      setFileError({ title: `${f.name} can't be used`, text: "MemCOT reads Excel (.xlsx) and CSV files. Save the file in one of these formats, then upload it again." });
      notify.error("Wrong file type", "Upload an Excel (.xlsx) or CSV file.");
      return;
    }
    if (f.size === 0) {
      setFile(null);
      setFileError({ title: `${f.name} is empty`, text: "The file has no rows. Check that you exported the right sheet." });
      notify.error("The file is empty");
      return;
    }
    if (f.size > MAX_FILE_MB * 1024 * 1024) {
      setFile(null);
      setFileError({ title: `${f.name} is larger than ${MAX_FILE_MB} MB`, text: `Split it into smaller files of up to ${MAX_ROWS.toLocaleString()} rows each.` });
      notify.error("File too large");
      return;
    }
    setFileError(null);
    setFile(f);
    notify.success("File added", `${f.name} is ready to upload.`);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (!busy) takeFile(e.dataTransfer.files?.[0]);
  };

  const handleTemplate = async () => {
    try {
      const name = await downloadTemplate();
      notify.success("Template downloaded", `${name} lists every column MemCOT reads. Required ones are in bold.`);
    } catch (err) {
      notify.error("Template not downloaded", errorText(err, "Try again."));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const gpoMissing = !gpo;
    setGpoError(gpoMissing ? "Choose the GPO that sent this file." : "");
    if (!file) setFileError({ title: "Add a roster to continue", text: "Drag an Excel or CSV file here, or choose one." });
    if (gpoMissing || !file) {
      if (gpoMissing) document.getElementById("vr-gpo")?.focus();
      else browseRef.current?.focus();
      notify.error("Some details are missing", "Fix the highlighted fields to continue.");
      return;
    }
    setBusy(true);
    try {
      const res = await uploadRoster(file, gpo, mode);
      const problems = res.mapping_problems.length;
      if (res.mapping_skipped) {
        notify.success(
          `Batch ${res.run.run_id} created`,
          `The saved ${res.run.gpo} mapping matched every column, so column mapping was skipped.`,
        );
      } else {
        notify.success(
          `Batch ${res.run.run_id} created`,
          `${plural(res.run.total_rows, "record")} read. ${problems ? "Some fields still need a column." : "Check the column mapping next."}`,
        );
      }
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
                GPO that sent the file <span className="mc-req">*</span> <HelpButton topic="gpo" />
              </label>
              <Dropdown
                id="vr-gpo"
                value={gpo}
                placeholder={gposLoading ? "Loading GPOs…" : "Choose a GPO"}
                disabled={busy || gposLoading}
                invalid={!!gpoError}
                describedBy="vr-gpo-hint"
                options={gpos.map((g) => g.name)}
                onChange={(v) => {
                  setGpo(v);
                  setGpoError("");
                }}
              />
              {gpoError ? (
                <span className="mc-err-msg" id="vr-gpo-hint">{gpoError}</span>
              ) : (
                <span className="mc-hint" id="vr-gpo-hint">
                  {!gposLoading && !gpos.length
                    ? "No GPOs are set up yet. An admin adds them in Business setup, Column mapping."
                    : !gpo || savedGpo?.has_mapping
                      ? "Its saved column mapping is applied for you."
                      : "Columns are matched by name. You can save the mapping for next time."}
                </span>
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
                    </span>
                    <HelpButton topic={m.value === "Step by step" ? "modeStep" : "modeAll"} />
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="mc-field">
            <span className="mc-field-label" id="vr-file-label">
              Roster <span className="mc-req">*</span>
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
                <FileSpreadsheet size={26} />
              </span>
              <b>Drag your Excel file here, or choose one</b>
              <span className="mc-caption" id="vr-file-hint">
                .xlsx or .csv, up to {MAX_FILE_MB} MB and {MAX_ROWS.toLocaleString()} rows. The first row must hold the column names.
              </span>
              <div className="vr-drop-actions">
                <button
                  ref={browseRef}
                  type="button"
                  className="mc-btn mc-btn-secondary"
                  disabled={busy}
                  onClick={() => inputRef.current?.click()}
                >
                  <FolderOpen size={18} />
                  Choose file
                </button>
              </div>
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
                    onClick={() => {
                      setFile(null);
                      notify.info("File removed");
                      browseRef.current?.focus();
                    }}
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

            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm vr-template" onClick={handleTemplate}>
              <FileDown size={16} />
              Download the roster template
            </button>
          </div>
        </div>
        <div className="vr-card-foot">
          <span className="mc-caption vr-foot-start">Your progress is saved after every step.</span>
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
