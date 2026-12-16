import { client } from "./api";

const recordParams = (query) => {
  const { sort, desc, result, q, filters } = query || {};
  const params = {};
  const used = {};

  Object.entries(filters || {}).forEach(([key, value]) => {
    if (String(value ?? "").trim()) {
      used[key] = value;
    }
  });

  if (sort) {
    params.sort = sort;
    params.desc = desc;
  }
  if (result && result !== "all") {
    params.result = result;
  }
  if (q) {
    params.q = q;
  }
  if (Object.keys(used).length) {
    params.filters = JSON.stringify(used);
  }

  return params;
};

const download = async (path, params, name) => {
  try {
    const response = await client.get(path, {
      params: params,
      responseType: "blob"
    });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
    return name;
  } catch (error) {
    const data = error?.response?.data;
    if (data instanceof Blob) {
      try {
        error.response.data = JSON.parse(await data.text());
      } catch {
        error.response.data = {};
      }
    }
    throw error;
  }
};

export const getFields = () => {
  return client
    .get("/validation/fields")
    .then((response) => {
      return response.data;
    });
};

export const getCatalog = () => {
  return client
    .get("/validation/catalog")
    .then((response) => {
      return response.data;
    });
};

export const uploadRoster = (file, gpo, mode) => {
  const form = new FormData();
  form.append("file", file);
  if (gpo) {
    form.append("gpo", gpo);
  }
  if (mode) {
    form.append("mode", mode);
  }
  return client
    .post("/validation/runs", form)
    .then((response) => {
      return response.data;
    });
};

export const listRuns = (params) => {
  return client
    .get("/validation/runs", {
      params: params
    })
    .then((response) => {
      return response.data;
    });
};

export const getRun = (runId) => {
  return client
    .get(`/validation/runs/${runId}`)
    .then((response) => {
      return response.data;
    });
};

export const saveMapping = (runId, mapping) => {
  return client
    .put(`/validation/runs/${runId}/mapping`, {
      mapping: mapping
    })
    .then((response) => {
      return response.data;
    });
};

export const startRun = (runId) => {
  return client
    .post(`/validation/runs/${runId}/start`)
    .then((response) => {
      return response.data;
    });
};

export const rerun = (runId) => {
  return client
    .post(`/validation/runs/${runId}/rerun`)
    .then((response) => {
      return response.data;
    });
};

export const listRows = (runId, params) => {
  return client
    .get(`/validation/runs/${runId}/rows`, {
      params: params
    })
    .then((response) => {
      return response.data;
    });
};

export const getRow = (runId, rowNo) => {
  return client
    .get(`/validation/runs/${runId}/rows/${rowNo}`)
    .then((response) => {
      return response.data;
    });
};

export const getRecordColumns = (runId) => {
  return client
    .get(`/validation/runs/${runId}/records/columns`)
    .then((response) => {
      return response.data;
    });
};

export const listRecords = (runId, page, size, query, signal) => {
  return client
    .get(`/validation/runs/${runId}/records`, {
      params: {
        page: page,
        size: size,
        ...recordParams(query)
      },
      signal: signal
    })
    .then((response) => {
      return response.data;
    });
};

export const exportRecords = (runId, format, query) => {
  return download(
    `/validation/runs/${runId}/records/export`,
    {
      ...recordParams(query),
      format: format
    },
    `batch_${runId}_records.${format}`
  );
};

export const exportRows = (runId, format, params) => {
  return download(
    `/validation/runs/${runId}/export`,
    {
      ...params,
      format: format
    },
    `batch_${runId}_data.${format}`
  );
};

export const exportRuns = (format, params) => {
  return download(
    "/validation/runs/export",
    {
      ...params,
      format: format
    },
    `validation_history.${format}`
  );
};

export const downloadTemplate = () => {
  return download("/validation/template", {}, "MemCOT_Roster_Template.xlsx");
};

export const editRow = (runId, rowNo, change) => {
  return client
    .patch(`/validation/runs/${runId}/rows/${rowNo}`, change)
    .then((response) => {
      return response.data;
    });
};

export const addComment = (runId, rowNo, text) => {
  return client
    .post(`/validation/runs/${runId}/rows/${rowNo}/comments`, {
      text: text
    })
    .then((response) => {
      return response.data;
    });
};

export const editComment = (runId, rowNo, commentId, text) => {
  return client
    .put(`/validation/runs/${runId}/rows/${rowNo}/comments/${commentId}`, {
      text: text
    })
    .then((response) => {
      return response.data;
    });
};

export const deleteComment = (runId, rowNo, commentId) => {
  return client
    .delete(`/validation/runs/${runId}/rows/${rowNo}/comments/${commentId}`)
    .then((response) => {
      return response.data;
    });
};

export const getRunAudit = (runId) => {
  return client
    .get(`/validation/runs/${runId}/audit`)
    .then((response) => {
      return response.data;
    });
};

export const listGpos = () => {
  return client
    .get("/validation/gpos")
    .then((response) => {
      return response.data;
    });
};

export const getFlow = (runId) => {
  return client
    .get(`/validation/runs/${runId}/flow`)
    .then((response) => {
      return response.data;
    });
};

export const runChecks = (runId, keys = []) => {
  return client
    .post(`/validation/runs/${runId}/checks`, {
      keys: keys
    })
    .then((response) => {
      return response.data;
    });
};

export const rerunCheck = (runId, key) => {
  return client
    .post(`/validation/runs/${runId}/checks/${key}/rerun`)
    .then((response) => {
      return response.data;
    });
};

export const getReview = (runId) => {
  return client
    .get(`/validation/runs/${runId}/review`)
    .then((response) => {
      return response.data;
    });
};

export const decideItems = (runId, items, note) => {
  const body = {
    items: items
  };
  if (note) {
    body.note = note;
  }
  return client
    .put(`/validation/runs/${runId}/review`, body)
    .then((response) => {
      return response.data;
    });
};

export const stageRun = (runId) => {
  return client
    .post(`/validation/runs/${runId}/stage`)
    .then((response) => {
      return response.data;
    });
};

export const saveGpoMapping = (runId, mapping) => {
  return client
    .put(`/validation/runs/${runId}/gpo-mapping`, {
      mapping: mapping
    })
    .then((response) => {
      return response.data;
    });
};

export const getUnfinished = () => {
  return client
    .get("/validation/unfinished")
    .then((response) => {
      return response.data;
    });
};
