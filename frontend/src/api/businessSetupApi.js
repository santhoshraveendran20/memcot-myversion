// Business setup API calls: rules stored as versioned decision trees (Version 7 design).
import { client } from "./api";

// { sources, file_fields, operators, cot_values, cot_classes, outcome_colors, outcome_kinds }
export const getCatalog = () => client.get("/business-setup/catalog").then((r) => r.data);

// [{ version_id, version_no, status, note, created_by, published_by, published_at, trees: ["match", "cot"] }]
export const listVersions = () => client.get("/business-setup/versions").then((r) => r.data);

// version: "active" | "draft" | a version number
// Returns { version, tree: { root, outcomes, nodes }, summary: { errors, warnings }, issues: [{ severity, node, branch, message }] }
export const getTree = (treeType, version) =>
  client.get(`/business-setup/trees/${treeType}`, { params: { version } }).then((r) => r.data);

// { reason, approval, map: [{ src, from, to }] }
export const getCotSettings = (version) =>
  client.get("/business-setup/cot-settings", { params: { version } }).then((r) => r.data);

export const createDraft = (note) => client.post("/business-setup/draft", { note: note || null }).then((r) => r.data);

export const discardDraft = () => client.delete("/business-setup/draft").then((r) => r.data);

// tree: { name, root, outcomes: [{ id, name, color, kind, desc }], nodes: { [id]: node } }
export const saveTree = (treeType, tree) =>
  client.put(`/business-setup/draft/trees/${treeType}`, tree).then((r) => r.data);

export const saveCotSettings = (settings) =>
  client.put("/business-setup/draft/cot-settings", settings).then((r) => r.data);

// { ready_to_publish, trees: [{ tree_type, summary, issues }] }
export const validateDraft = () => client.post("/business-setup/draft/validate").then((r) => r.data);

export const publishDraft = (note) => client.post("/business-setup/publish", { note: note || null }).then((r) => r.data);

// ---------- MemCOT fields (saved straight away, not part of a rules version) ----------

// [{ key, label, requirement: "optional"|"required"|"id", cleanup, headers: [], is_custom, used_in: [], ... }]
export const listFields = () => client.get("/business-setup/fields").then((r) => r.data);

// { label, requirement?, cleanup?, headers? } -> the new field
export const createField = (field) => client.post("/business-setup/fields", field).then((r) => r.data);

// any of { label, requirement, cleanup, headers } -> the saved field
export const updateField = (key, changes) => client.put(`/business-setup/fields/${encodeURIComponent(key)}`, changes).then((r) => r.data);

export const removeField = (key) => client.delete(`/business-setup/fields/${encodeURIComponent(key)}`).then((r) => r.data);

// ---------- Column mapping per GPO ----------

// [{ name, has_mapping, columns_mapped, updated_at }]
export const listGpos = () => client.get("/business-setup/gpos").then((r) => r.data);

// { gpo, saved, mapping: { field: column }, updated_by, updated_at, warnings: [], last_file: { batch, name, uploaded_at, columns, not_mapped } | null }
export const getGpoMapping = (gpo) => client.get("/business-setup/mappings", { params: { gpo } }).then((r) => r.data);

// mapping: { field: column }. An empty mapping clears the saved one.
export const saveGpoMapping = (gpo, mapping) => client.put("/business-setup/mappings", { gpo, mapping }).then((r) => r.data);
