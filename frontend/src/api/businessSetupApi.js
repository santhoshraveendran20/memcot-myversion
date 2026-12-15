import { client } from "./api";

export const getCatalog = () => {
  return client
    .get("/business-setup/catalog")
    .then((response) => {
      return response.data;
    });
};

export const listVersions = () => {
  return client
    .get("/business-setup/versions")
    .then((response) => {
      return response.data;
    });
};

export const getTree = (treeType, version) => {
  return client
    .get(`/business-setup/trees/${treeType}`, {
      params: {
        version: version
      }
    })
    .then((response) => {
      return response.data;
    });
};

export const getCotSettings = (version) => {
  return client
    .get("/business-setup/cot-settings", {
      params: {
        version: version
      }
    })
    .then((response) => {
      return response.data;
    });
};

export const createDraft = (note) => {
  return client
    .post("/business-setup/draft", {
      note: note || null
    })
    .then((response) => {
      return response.data;
    });
};

export const discardDraft = () => {
  return client
    .delete("/business-setup/draft")
    .then((response) => {
      return response.data;
    });
};

export const saveTree = (treeType, tree) => {
  return client
    .put(`/business-setup/draft/trees/${treeType}`, tree)
    .then((response) => {
      return response.data;
    });
};

export const saveCotSettings = (settings) => {
  return client
    .put("/business-setup/draft/cot-settings", settings)
    .then((response) => {
      return response.data;
    });
};

export const validateDraft = () => {
  return client
    .post("/business-setup/draft/validate")
    .then((response) => {
      return response.data;
    });
};

export const publishDraft = (note) => {
  return client
    .post("/business-setup/publish", {
      note: note || null
    })
    .then((response) => {
      return response.data;
    });
};

export const listFields = () => {
  return client
    .get("/business-setup/fields")
    .then((response) => {
      return response.data;
    });
};

export const createField = (field) => {
  return client
    .post("/business-setup/fields", field)
    .then((response) => {
      return response.data;
    });
};

export const updateField = (key, changes) => {
  return client
    .put(`/business-setup/fields/${encodeURIComponent(key)}`, changes)
    .then((response) => {
      return response.data;
    });
};

export const removeField = (key) => {
  return client
    .delete(`/business-setup/fields/${encodeURIComponent(key)}`)
    .then((response) => {
      return response.data;
    });
};

export const listGpos = () => {
  return client
    .get("/business-setup/gpos")
    .then((response) => {
      return response.data;
    });
};

export const getGpoMapping = (gpo) => {
  return client
    .get("/business-setup/mappings", {
      params: {
        gpo: gpo
      }
    })
    .then((response) => {
      return response.data;
    });
};

export const saveGpoMapping = (gpo, mapping) => {
  return client
    .put("/business-setup/mappings", {
      gpo: gpo,
      mapping: mapping
    })
    .then((response) => {
      return response.data;
    });
};
