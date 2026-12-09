import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Columns3, Eye, Pencil, Plus, Save, Trash2, Undo2, XCircle } from "lucide-react";
import AppModal from "../../common/AppModal";
import ConfirmModal from "../../common/ConfirmModal";
import EmptyState from "../../common/EmptyState";
import FieldError from "../../common/FieldError";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import FieldModal from "./FieldModal";
import { useFields, useGpoMapping, useGpos } from "./actions";
import { CLEANUP_LABEL } from "./fieldOptions";
import { createField, removeField, saveGpoMapping } from "../../../api/businessSetupApi";
import { errorText } from "../../../utils/errorText";
import { formatDateTime } from "../../../utils/formatDate";
import { notify } from "../../../utils/notify";

// Column names match ignoring capitals, spaces and punctuation (same as the back end).
const nameKey = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const filled = (cols) =>
  Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, (v || "").trim()]).filter(([, v]) => v));
const sameMapping = (a, b) => JSON.stringify(Object.entries(filled(a)).sort()) === JSON.stringify(Object.entries(filled(b)).sort());
const detailErrors = (err) => {
  const d = err?.response?.data?.detail;
  return Array.isArray(d?.errors) ? d.errors : [errorText(err, "Please try again.")];
};

/**
 * Business setup › Column mapping (Version 8 design). For one GPO at a time:
 * which column in its file holds each MemCOT field. Applied automatically when
 * a file from that GPO is uploaded; analysts can still adjust it in step 2.
 * Fields can be added here for client columns MemCOT doesn't know yet (e.g. HIN
 * activeness). Fields and mappings are saved straight away; they are not part
 * of a rules version.
 * Props: canManage, onDirtyChange(bool) so the page can warn before leaving.
 */
export default function ColumnMapping({ canManage, onDirtyChange }) {
  const queryClient = useQueryClient();
  const fieldsQ = useFields();
  const gposQ = useGpos();
  const fields = useMemo(() => fieldsQ.data || [], [fieldsQ.data]);

  // GPOs typed with "New GPO" that have no saved mapping yet
  const [newGpos, setNewGpos] = useState([]);
  const gpoNames = useMemo(() => {
    const names = (gposQ.data || []).map((g) => g.name);
    newGpos.forEach((g) => !names.some((n) => n.toLowerCase() === g.toLowerCase()) && names.push(g));
    return names;
  }, [gposQ.data, newGpos]);

  const [gpo, setGpo] = useState("");
  useEffect(() => {
    if (!gpo && gposQ.data?.length) setGpo((gposQ.data.find((g) => g.has_mapping) || gposQ.data[0]).name);
  }, [gpo, gposQ.data]);

  const mapQ = useGpoMapping(gpo);
  const saved = mapQ.data;

  // Working copy { field key: column }, loaded once per GPO so refetches don't wipe unsaved edits.
  const [cols, setCols] = useState({});
  const [loadedFor, setLoadedFor] = useState(null);
  useEffect(() => {
    if (saved && loadedFor !== gpo) {
      setCols({ ...saved.mapping });
      setLoadedFor(gpo);
    }
  }, [saved, gpo, loadedFor]);
  const ready = !!saved && loadedFor === gpo;
  const dirty = ready && canManage && !sameMapping(cols, saved.mapping);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  useEffect(() => {
    if (!dirty) return undefined;
    const stop = (e) => e.preventDefault();
    window.addEventListener("beforeunload", stop);
    return () => window.removeEventListener("beforeunload", stop);
  }, [dirty]);

  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const [serverErrors, setServerErrors] = useState([]);
  const [form, setForm] = useState({ label: "", column: "" });
  const [addError, setAddError] = useState("");
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [pendingGpo, setPendingGpo] = useState(null);
  const [newGpo, setNewGpo] = useState(null);

  // ---------- derived ----------
  const current = filled(cols);
  const idFields = fields.filter((f) => f.requirement === "id");
  const byColumn = {};
  Object.entries(current).forEach(([k, v]) => {
    (byColumn[nameKey(v)] = byColumn[nameKey(v)] || []).push(k);
  });
  const dupColumns = new Set(Object.keys(byColumn).filter((c) => byColumn[c].length > 1));
  const labelOf = (k) => fields.find((f) => f.key === k)?.label || k;
  const problems = [...dupColumns].map((c) => `Column ${current[byColumn[c][0]]} is used for more than one field: ${byColumn[c].map(labelOf).join(", ")}. Keep it on one.`);
  const warnings = [
    ...fields.filter((f) => f.requirement === "required" && !current[f.key]).map((f) => `${f.label} is required, but no column is mapped to it.`),
    ...(idFields.length && !idFields.some((f) => current[f.key]) ? [`Map at least one of ${idFields.map((f) => f.label).join(", ")}.`] : []),
  ];
  const lastFile = saved?.last_file;
  const fileCols = lastFile?.columns || [];
  const usedColumns = new Set(Object.values(current).map(nameKey));
  const free = fileCols.filter((c) => !usedColumns.has(nameKey(c)));
  const std = fields.filter((f) => !f.is_custom).length;
  const mapped = fields.filter((f) => current[f.key]).length;

  // ---------- actions ----------
  const refreshFields = () => {
    queryClient.invalidateQueries({ queryKey: ["business-setup", "fields"] });
    queryClient.invalidateQueries({ queryKey: ["business-setup", "catalog"] });
    queryClient.invalidateQueries({ queryKey: ["val-fields"] });
    queryClient.invalidateQueries({ queryKey: ["val-catalog"] });
  };

  const setColumn = (key, value) => {
    setCols((c) => ({ ...c, [key]: value }));
    setServerErrors([]);
  };

  const pickGpo = (name) => {
    if (name === gpo) return;
    if (dirty) setPendingGpo(name);
    else {
      setGpo(name);
      setShowProblems(false);
      setServerErrors([]);
    }
  };

  const handleSave = async () => {
    if (problems.length) {
      setShowProblems(true);
      return;
    }
    setBusy(true);
    try {
      const res = await saveGpoMapping(gpo, current);
      queryClient.setQueryData(["business-setup", "mapping", res.gpo], res);
      if (res.gpo !== gpo) setGpo(res.gpo);
      setLoadedFor(res.gpo);
      setCols({ ...res.mapping });
      setNewGpos((x) => x.filter((g) => g.toLowerCase() !== res.gpo.toLowerCase()));
      setShowProblems(false);
      setServerErrors([]);
      queryClient.invalidateQueries({ queryKey: ["business-setup", "gpos"] });
      if (!res.saved) notify.info(`${res.gpo} mapping cleared`, "Uploads match columns by name and reuse the last batch.");
      else if (res.warnings.length) notify.warning(`${res.gpo} mapping saved`, res.warnings.join(" "));
      else notify.success(`${res.gpo} mapping saved`, `New ${res.gpo} files use it from now on.`);
    } catch (err) {
      setServerErrors(detailErrors(err));
      notify.error("Couldn't save the mapping", errorText(err, "Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = () => {
    setCols({ ...saved.mapping });
    setShowProblems(false);
    setServerErrors([]);
    notify.info("Changes discarded");
  };

  // Adds a field; when a column is given it is mapped too (saved with "Save mapping").
  const addField = async (label, column) => {
    setAdding(true);
    try {
      const f = await createField({ label });
      refreshFields();
      if (column) setColumn(f.key, column);
      notify.success(
        `${f.label} added`,
        column ? `Mapped to ${column}. Save the mapping to keep it. The field can be used in the decision tree now.` : "Map it to a column, and use it in the decision tree.",
      );
      return null;
    } catch (err) {
      return detailErrors(err).join(" ");
    } finally {
      setAdding(false);
    }
  };

  const submitAdd = async (e) => {
    e.preventDefault();
    const label = form.label.trim();
    if (!label) return setAddError("Enter a name for the field.");
    if (fields.some((f) => nameKey(f.label) === nameKey(label))) return setAddError("A field with this name already exists.");
    setAddError("");
    const error = await addField(label, form.column.trim());
    if (error) setAddError(error);
    else setForm({ label: "", column: "" });
  };

  // A column of the last file that isn't mapped: map it to the field it names, or add a field for it.
  const mapFree = async (col) => {
    const match = fields.find((f) => [f.key, f.label, ...f.headers].some((n) => nameKey(n) === nameKey(col)));
    if (match) {
      setColumn(match.key, col);
      notify.info(`${col} mapped to ${match.label}`, current[match.key] ? `It replaces ${current[match.key]}. Save the mapping to keep it.` : "Save the mapping to keep it.");
      return;
    }
    const error = await addField(col, col);
    if (error) notify.error(`Couldn't add ${col}`, error);
  };

  const handleRemove = async () => {
    const f = removing;
    try {
      await removeField(f.key);
      setCols((c) => {
        const next = { ...c };
        delete next[f.key];
        return next;
      });
      refreshFields();
      queryClient.invalidateQueries({ queryKey: ["business-setup", "mapping"] });
      notify.success(`${f.label} removed`, "Batches already checked keep the column.");
    } catch (err) {
      notify.error(`Couldn't remove ${f.label}`, detailErrors(err).join(" "));
    } finally {
      setRemoving(null);
    }
  };

  const submitNewGpo = (e) => {
    e.preventDefault();
    const name = newGpo.name.replace(/\s+/g, " ").trim();
    if (!name) return setNewGpo((g) => ({ ...g, error: "Enter the GPO name." }));
    const existing = gpoNames.find((n) => n.toLowerCase() === name.toLowerCase());
    if (!existing) setNewGpos((x) => [...x, name]);
    setNewGpo(null);
    pickGpo(existing || name);
  };

  // ---------- render ----------
  if (fieldsQ.isLoading || gposQ.isLoading) return <LoadingSkeleton rows={6} />;
  if (fieldsQ.isError || gposQ.isError) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Couldn't load the column mapping"
        text="Check that the API is running, then try again."
        action={<button type="button" className="mc-btn mc-btn-secondary" onClick={() => { fieldsQ.refetch(); gposQ.refetch(); }}>Try again</button>}
      />
    );
  }

  const newGpoButton = canManage && (
    <button type="button" className="mc-btn mc-btn-secondary" onClick={() => setNewGpo({ name: "", error: "" })} disabled={busy}>
      <Plus size={16} /> New GPO
    </button>
  );

  return (
    <>
      <div className="mc-banner mc-banner--info">
        <Columns3 size={18} />
        <div className="mc-banner-body">
          <b>Match each GPO&rsquo;s columns to MemCOT fields</b>
          <span>
            The mapping is applied automatically when a file from that GPO is uploaded. Analysts can still adjust it in step 2, Map columns.
            Fields and mappings are saved straight away; they aren&rsquo;t part of a rules version.
          </span>
        </div>
      </div>

      {!canManage && (
        <div className="mc-banner mc-banner--info">
          <Eye size={18} />
          <div className="mc-banner-body">
            <b>View only</b>
            <span>Your role can see the column mapping but not change it.</span>
          </div>
        </div>
      )}

      {!gpoNames.length ? (
        <EmptyState icon={Columns3} title="No GPOs yet" text={canManage ? "Add a GPO to set up how its files are read." : "An admin has not added any GPOs yet."} action={newGpoButton} />
      ) : (
        <>
          <div className="bs-map-top">
            <div className="mc-field bs-map-gpo">
              <label className="mc-field-label" htmlFor="bs-map-gpo">GPO</label>
              <select id="bs-map-gpo" className="mc-input" value={gpo} disabled={busy} onChange={(e) => pickGpo(e.target.value)}>
                {!gpo && <option value="">Choose a GPO</option>}
                {gpoNames.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
            {newGpoButton}
            {ready && (
              <p className="mc-caption bs-map-note">
                {saved.saved
                  ? `Saved by ${saved.updated_by} on ${formatDateTime(saved.updated_at)}.`
                  : `No saved mapping for ${gpo} yet. Until there is one, uploads match columns by name and reuse the last ${gpo} batch.`}
              </p>
            )}
          </div>

          {mapQ.isLoading && <LoadingSkeleton rows={6} />}
          {mapQ.isError && <EmptyState icon={AlertTriangle} title={`Couldn't load the ${gpo} mapping`} text={errorText(mapQ.error, "Please try again.")} />}

          {ready && (
            <section className="mc-card">
              <div className="mc-card-head">
                <div className="mc-card-head-titles">
                  <h2 className="bs-card-title">{saved.gpo} column mapping</h2>
                  <span className="mc-caption">
                    {lastFile
                      ? `The last ${saved.gpo} file, ${lastFile.name} (batch ${lastFile.batch}, ${formatDateTime(lastFile.uploaded_at)}), has ${fileCols.length} columns, ${free.length} not mapped.`
                      : `No ${saved.gpo} file has been uploaded yet. Type the column names as they appear in the file.`}
                  </span>
                </div>
              </div>
              <div className="mc-card-body">
                <div className="bs-mapsum">
                  <span className="mc-chip mc-chip--info">
                    <Columns3 size={14} /> {fields.length} MemCOT fields · {std} standard, {fields.length - std} added
                  </span>
                  <span className={`mc-chip ${mapped === fields.length ? "mc-chip--ok" : "mc-chip--neutral"}`}>
                    {mapped} of {fields.length} mapped
                  </span>
                </div>

                {[...(showProblems ? problems : []), ...serverErrors].length > 0 && (
                  <div className="mc-banner mc-banner--err" role="alert">
                    <XCircle size={18} />
                    <div className="mc-banner-body">
                      <b>Fix this to save</b>
                      <ul className="bs-msg-list">
                        {[...(showProblems ? problems : []), ...serverErrors].map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                {(saved.saved || dirty) && warnings.length > 0 && (
                  <div className="mc-banner mc-banner--warn">
                    <AlertTriangle size={18} />
                    <div className="mc-banner-body">
                      <b>Check this</b>
                      <ul className="bs-msg-list">
                        {warnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                <div className="mc-table-wrap bs-map-wrap">
                  <table className="mc-table bs-map-table">
                    <caption className="mc-sr-only">{saved.gpo} column mapping</caption>
                    <thead>
                      <tr>
                        <th scope="col">MemCOT field</th>
                        <th scope="col">Required</th>
                        <th scope="col">Column name in the {saved.gpo} file</th>
                        <th scope="col">Clean-up before checks</th>
                        {canManage && (
                          <th scope="col">
                            <span className="mc-sr-only">Actions</span>
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {fields.map((f) => {
                        const value = cols[f.key] || "";
                        const twice = !!value.trim() && dupColumns.has(nameKey(value));
                        const inTrees = f.used_in.filter((u) => !u.startsWith("Data source"));
                        return (
                          <tr key={f.key} className={f.is_custom ? "bs-map-added" : undefined}>
                            <th scope="row">
                              <div className="bs-map-name">
                                {f.label}
                                {f.is_custom && <span className="bs-tag bs-tag--info">Added</span>}
                              </div>
                              {f.headers.length > 0 && <div className="mc-caption bs-map-alt">Also matches {f.headers.join(", ")}</div>}
                            </th>
                            <td>
                              {f.requirement === "id" ? (
                                <span className="mc-chip mc-chip--info">One of {idFields.map((x) => x.label).join(", ")}</span>
                              ) : f.requirement === "required" ? (
                                <span className="mc-chip mc-chip--warn">Required</span>
                              ) : (
                                <span className="mc-caption">Optional</span>
                              )}
                            </td>
                            <td>
                              <input
                                className="mc-input"
                                list="bs-map-cols"
                                value={value}
                                maxLength={120}
                                placeholder="Not mapped"
                                disabled={!canManage || busy}
                                aria-label={`${saved.gpo} column for ${f.label}`}
                                aria-invalid={twice || undefined}
                                onChange={(e) => setColumn(f.key, e.target.value)}
                              />
                              {twice && <FieldError message="This column is used for another field too." />}
                            </td>
                            <td>{CLEANUP_LABEL[f.cleanup] || f.cleanup}</td>
                            {canManage && (
                              <td className="bs-map-actions">
                                <button type="button" className="mc-icon-btn" aria-label={`Edit ${f.label}`} title="Edit field" onClick={() => setEditing(f)}>
                                  <Pencil size={16} />
                                </button>
                                {f.is_custom && (
                                  <button
                                    type="button"
                                    className="mc-icon-btn"
                                    aria-label={`Remove ${f.label}`}
                                    title={inTrees.length ? `Used in ${inTrees.join("; ")}. Take it out of the tree first.` : "Remove field"}
                                    disabled={inTrees.length > 0}
                                    onClick={() => setRemoving(f)}
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <datalist id="bs-map-cols">
                  {fileCols.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>

                {canManage && (
                  <form className="bs-map-add bs-colmap-add" onSubmit={submitAdd} noValidate>
                    <div className="mc-field">
                      <label className="mc-field-label" htmlFor="bs-add-name">Add a field</label>
                      <input
                        id="bs-add-name"
                        className="mc-input"
                        value={form.label}
                        maxLength={60}
                        placeholder="e.g. HIN activeness"
                        aria-invalid={!!addError || undefined}
                        aria-describedby="bs-add-err"
                        onChange={(e) => {
                          setForm((x) => ({ ...x, label: e.target.value }));
                          setAddError("");
                        }}
                      />
                      <FieldError id="bs-add-err" message={addError} />
                    </div>
                    <div className="mc-field">
                      <label className="mc-field-label" htmlFor="bs-add-col">Column in the {saved.gpo} file</label>
                      <input id="bs-add-col" className="mc-input" list="bs-map-cols" value={form.column} maxLength={120} placeholder="Pick or type a column" onChange={(e) => setForm((x) => ({ ...x, column: e.target.value }))} />
                    </div>
                    <button type="submit" className="mc-btn mc-btn-secondary" disabled={adding}>
                      <Plus size={15} /> {adding ? "Adding…" : "Add field"}
                    </button>
                  </form>
                )}

                {canManage && free.length > 0 && (
                  <div className="bs-map-free">
                    <span className="mc-caption">Columns in the last {saved.gpo} file not mapped yet:</span>
                    {free.map((c) => (
                      <button key={c} type="button" className="mc-chip mc-chip--neutral bs-chip-btn" disabled={adding || busy} title={`Map ${c}, or add it as a field`} onClick={() => mapFree(c)}>
                        <Plus size={13} /> {c}
                      </button>
                    ))}
                  </div>
                )}
                <p className="mc-caption">
                  Column names match ignoring capitals, spaces and punctuation. An added field can be used in the decision tree straight away.
                </p>
              </div>
            </section>
          )}
        </>
      )}

      {dirty && (
        <div className="bs-savebar" role="region" aria-label="Unsaved changes">
          <span>
            <b>Unsaved changes</b> in the {gpo} column mapping.
          </span>
          <div className="bs-savebar-actions">
            <button type="button" className="mc-btn mc-btn-secondary" onClick={handleDiscard} disabled={busy}>
              <Undo2 size={16} /> Discard changes
            </button>
            <button type="button" className="mc-btn mc-btn-primary" onClick={handleSave} disabled={busy}>
              <Save size={16} /> {busy ? "Saving…" : "Save mapping"}
            </button>
          </div>
        </div>
      )}

      {editing && (
        <FieldModal
          field={editing}
          onClose={() => setEditing(null)}
          onSaved={(f) => {
            setEditing(null);
            refreshFields();
            notify.success(`${f.label} saved`);
          }}
        />
      )}

      {removing && (
        <ConfirmModal
          title={`Remove ${removing.label}?`}
          message={`It is taken out of every GPO's mapping and can't be used in the decision tree any more. Batches already checked keep the column.`}
          confirmLabel="Remove field"
          danger
          onClose={() => setRemoving(null)}
          onConfirm={handleRemove}
        />
      )}

      {pendingGpo && (
        <ConfirmModal
          title="Discard unsaved changes?"
          message={`You changed the ${gpo} mapping but did not save it.`}
          confirmLabel="Discard changes"
          danger
          onClose={() => setPendingGpo(null)}
          onConfirm={() => {
            setGpo(pendingGpo);
            setPendingGpo(null);
            setShowProblems(false);
            setServerErrors([]);
          }}
        />
      )}

      {newGpo && (
        <AppModal
          title="New GPO"
          onClose={() => setNewGpo(null)}
          footer={
            <>
              <button type="button" className="mc-btn mc-btn-secondary" onClick={() => setNewGpo(null)}>Cancel</button>
              <button type="submit" form="bs-new-gpo" className="mc-btn mc-btn-primary">Continue</button>
            </>
          }
        >
          <form id="bs-new-gpo" className="mc-form" onSubmit={submitNewGpo} noValidate>
            <div className="mc-field">
              <label className="mc-field-label" htmlFor="bs-new-gpo-name">GPO name</label>
              <input
                id="bs-new-gpo-name"
                className="mc-input"
                value={newGpo.name}
                maxLength={60}
                placeholder="As analysts type it on upload, e.g. Premier"
                aria-invalid={!!newGpo.error || undefined}
                aria-describedby="bs-new-gpo-err"
                onChange={(e) => setNewGpo({ name: e.target.value, error: "" })}
                autoFocus
              />
              <FieldError id="bs-new-gpo-err" message={newGpo.error} />
            </div>
            <p className="mc-caption">The GPO is saved with its first mapping.</p>
          </form>
        </AppModal>
      )}
    </>
  );
}
