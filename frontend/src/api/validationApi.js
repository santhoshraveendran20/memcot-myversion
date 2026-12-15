// Ad hoc validation API calls: upload a roster, map its columns, run the published rules, read the results.
import { client } from "./api";

// [{ key, label, requirement: "required" | "id" | "optional", cleanup }]
export const getFields = () => client.get("/validation/fields").then((r) => r.data);

// Same shape as the Business setup catalog; used to describe conditions in the results.
export const getCatalog = () => client.get("/validation/catalog").then((r) => r.data);

// { run, fields, sample, mapping_problems }
export const uploadRoster = (file, gpo) => {
  const form = new FormData();
  form.append("file", file);
  if (gpo) form.append("gpo", gpo);
  return client.post("/validation/runs", form).then((r) => r.data);
};

// params: { page, size, sort, desc, q, status, batch, file, gpo, started_by, date_from, date_to }
// { total, all, page, size, gpos, runs: [run + done_rows, auto_rows, review_rows, state, run_type] }
export const listRuns = (params) => client.get("/validation/runs", { params }).then((r) => r.data);

// { run, version, sample, counts: { rows, match, cot, needs_review, auto } }
export const getRun = (runId) => client.get(`/validation/runs/${runId}`).then((r) => r.data);

// mapping: { fieldKey: "Column in the file" }. Returns { run, skipped: [{ row_no, reason, name }] }
export const saveMapping = (runId, mapping) => client.put(`/validation/runs/${runId}/mapping`, { mapping }).then((r) => r.data);

export const startRun = (runId) => client.post(`/validation/runs/${runId}/start`).then((r) => r.data);

// Checks the same file again with the rules published now. Returns the new run.
export const rerun = (runId) => client.post(`/validation/runs/${runId}/rerun`).then((r) => r.data);

// params: { page, size, match, cot, status, review, changed, q }
// rows: [{ row_no, status, tag, changed, why: [text], rule: { node, branch, score }, input, matched, match, cot, changes }]
export const listRows = (runId, params) => client.get(`/validation/runs/${runId}/rows`, { params }).then((r) => r.data);

// One row with raw values, record after changes, the full trace, sources [{ key, name, status, record, score }], prev, next, total.
export const getRow = (runId, rowNo) => client.get(`/validation/runs/${runId}/rows/${rowNo}`).then((r) => r.data);

// All records grid. { run_id, groups: [{ key, label, columns: [{ key, label, filter: "text" | "set" | "number" | null,
// sortable, show: "always" | "open", kind, options: [{ value, label, color }], compare, header }] }] }
export const getRecordColumns = (runId) => client.get(`/validation/runs/${runId}/records/columns`).then((r) => r.data);

// query: { sort, desc, result, q, filters: { columnKey: value } }. Returns { total, page, size, rows: [{ columnKey: value }] }.
export const listRecords = (runId, page, size, query, signal) =>
  client.get(`/validation/runs/${runId}/records`, { params: { page, size, ...recordParams(query) }, signal }).then((r) => r.data);

// Downloads the All records columns for the records that match query. format: "xlsx" | "csv". Returns the file name.
export const exportRecords = (runId, format, query) =>
  download(`/validation/runs/${runId}/records/export`, { ...recordParams(query), format }, `batch_${runId}_records.${format}`);

const recordParams = ({ sort, desc, result, q, filters } = {}) => {
  const used = Object.fromEntries(Object.entries(filters || {}).filter(([, v]) => String(v ?? "").trim()));
  return {
    ...(sort && { sort, desc }),
    ...(result && result !== "all" && { result }),
    ...(q && { q }),
    ...(Object.keys(used).length && { filters: JSON.stringify(used) }),
  };
};

// Downloads the records that match params (same filters as listRows). format: "xlsx" | "csv". Returns the file name.
export const exportRows = (runId, format, params) =>
  download(`/validation/runs/${runId}/export`, { ...params, format }, `batch_${runId}_data.${format}`);

// Downloads the batch list with the same filters and sort as listRuns. Returns the file name.
export const exportRuns = (format, params) =>
  download("/validation/runs/export", { ...params, format }, `validation_history.${format}`);

const download = async (path, params, name) => {
  try {
    const r = await client.get(path, { params, responseType: "blob" });
    const url = URL.createObjectURL(r.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return name;
  } catch (err) {
    const data = err?.response?.data;
    if (data instanceof Blob) {
      try {
        err.response.data = JSON.parse(await data.text());
      } catch {
        err.response.data = {};
      }
    }
    throw err;
  }
};
