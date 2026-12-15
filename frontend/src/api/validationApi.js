import { client } from "./api";

export const getFields = () => client.get("/validation/fields").then((r) => r.data);

export const getCatalog = () => client.get("/validation/catalog").then((r) => r.data);

export const uploadRoster = (file, gpo, mode) => {
  const form = new FormData();
  form.append("file", file);
  if (gpo) form.append("gpo", gpo);
  if (mode) form.append("mode", mode);
  return client.post("/validation/runs", form).then((r) => r.data);
};

export const listRuns = (params) => client.get("/validation/runs", { params }).then((r) => r.data);

export const getRun = (runId) => client.get(`/validation/runs/${runId}`).then((r) => r.data);

export const saveMapping = (runId, mapping) => client.put(`/validation/runs/${runId}/mapping`, { mapping }).then((r) => r.data);

export const startRun = (runId) => client.post(`/validation/runs/${runId}/start`).then((r) => r.data);

export const rerun = (runId) => client.post(`/validation/runs/${runId}/rerun`).then((r) => r.data);

export const listRows = (runId, params) => client.get(`/validation/runs/${runId}/rows`, { params }).then((r) => r.data);

export const getRow = (runId, rowNo) => client.get(`/validation/runs/${runId}/rows/${rowNo}`).then((r) => r.data);

export const getRecordColumns = (runId) => client.get(`/validation/runs/${runId}/records/columns`).then((r) => r.data);

export const listRecords = (runId, page, size, query, signal) =>
  client.get(`/validation/runs/${runId}/records`, { params: { page, size, ...recordParams(query) }, signal }).then((r) => r.data);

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

export const exportRows = (runId, format, params) =>
  download(`/validation/runs/${runId}/export`, { ...params, format }, `batch_${runId}_data.${format}`);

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
