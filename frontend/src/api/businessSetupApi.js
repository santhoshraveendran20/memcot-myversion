import { client } from "./api";

export const getCatalog = () => client.get("/business-setup/catalog").then((r) => r.data);

export const listVersions = () => client.get("/business-setup/versions").then((r) => r.data);

export const getTree = (treeType, version) =>
  client.get(`/business-setup/trees/${treeType}`, { params: { version } }).then((r) => r.data);

export const getCotSettings = (version) =>
  client.get("/business-setup/cot-settings", { params: { version } }).then((r) => r.data);

export const createDraft = (note) => client.post("/business-setup/draft", { note: note || null }).then((r) => r.data);

export const discardDraft = () => client.delete("/business-setup/draft").then((r) => r.data);

export const saveTree = (treeType, tree) =>
  client.put(`/business-setup/draft/trees/${treeType}`, tree).then((r) => r.data);

export const saveCotSettings = (settings) =>
  client.put("/business-setup/draft/cot-settings", settings).then((r) => r.data);

export const validateDraft = () => client.post("/business-setup/draft/validate").then((r) => r.data);

export const publishDraft = (note) => client.post("/business-setup/publish", { note: note || null }).then((r) => r.data);

export const listFields = () => client.get("/business-setup/fields").then((r) => r.data);

export const createField = (field) => client.post("/business-setup/fields", field).then((r) => r.data);

export const updateField = (key, changes) => client.put(`/business-setup/fields/${encodeURIComponent(key)}`, changes).then((r) => r.data);

export const removeField = (key) => client.delete(`/business-setup/fields/${encodeURIComponent(key)}`).then((r) => r.data);

export const listGpos = () => client.get("/business-setup/gpos").then((r) => r.data);

export const getGpoMapping = (gpo) => client.get("/business-setup/mappings", { params: { gpo } }).then((r) => r.data);

export const saveGpoMapping = (gpo, mapping) => client.put("/business-setup/mappings", { gpo, mapping }).then((r) => r.data);
