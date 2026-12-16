import { useEffect } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSelector } from "react-redux";
import { ACTIONS, AREAS, can } from "../../../utils/permissions";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import {
  addComment,
  deleteComment,
  editComment,
  editRow,
  getCatalog,
  getFields,
  getFlow,
  getReview,
  getRecordColumns,
  getRow,
  getRun,
  getRunAudit,
  getUnfinished,
  listGpos,
  listRows,
  listRuns,
} from "../../../api/validationApi";

export const useFields = () =>
  useQuery({ queryKey: ["val-fields"], queryFn: getFields, staleTime: 5 * 60 * 1000 });

export const useValidationCatalog = () =>
  useQuery({ queryKey: ["val-catalog"], queryFn: getCatalog, staleTime: 5 * 60 * 1000 });

export const useRun = (runId) =>
  useQuery({
    queryKey: ["val-run", runId],
    queryFn: () => getRun(runId),
    enabled: !!runId,
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.run.status === "Running" ? 1000 : false),
  });

export const useFlow = (runId, status) =>
  useQuery({
    queryKey: ["val-flow", runId, status],
    queryFn: () => getFlow(runId),
    enabled: !!runId && !!status,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });

export const useReview = (runId, enabled = true) =>
  useQuery({ queryKey: ["val-review", runId], queryFn: () => getReview(runId), enabled: !!runId && enabled, staleTime: 0 });

export const useGpoList = () => useQuery({ queryKey: ["val-gpos"], queryFn: listGpos, staleTime: 60 * 1000 });

export const useUnfinished = (enabled) =>
  useQuery({
    queryKey: ["val-unfinished"],
    queryFn: getUnfinished,
    enabled: enabled,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

export const useRuns = (params) =>
  useQuery({
    queryKey: ["val-runs", params],
    queryFn: () => listRuns(params),
    staleTime: 0,
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.runs.some((r) => r.status === "Running") ? 2000 : false),
  });

export const useRows = (runId, params, enabled = true) =>
  useQuery({
    queryKey: ["val-rows", runId, params],
    queryFn: () => listRows(runId, params),
    enabled: !!runId && enabled,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });

export const useRow = (runId, rowNo) =>
  useQuery({
    queryKey: ["val-row", runId, rowNo],
    queryFn: () => getRow(runId, rowNo),
    enabled: !!runId && !!rowNo,
  });

export const useRecordColumns = (runId, status) =>
  useQuery({
    queryKey: ["val-record-columns", runId, status],
    queryFn: () => getRecordColumns(runId),
    enabled: !!runId,
    staleTime: 5 * 60 * 1000,
  });

export const useRunAudit = (runId, enabled = true) =>
  useQuery({ queryKey: ["val-audit", runId], queryFn: () => getRunAudit(runId), enabled: !!runId && enabled, staleTime: 0 });

const SYNC_CHANNEL = "memcot-validation-records";
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(SYNC_CHANNEL);

const refreshRun = (queryClient, runId) =>
  Promise.all(
    [["val-rows", runId], ["val-row", runId], ["val-run", runId], ["val-runs"], ["val-audit", runId]].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );

const useRefreshRecord = (runId) => {
  const queryClient = useQueryClient();
  return () => {
    channel?.postMessage({ runId });
    return refreshRun(queryClient, runId);
  };
};

export const useRecordSync = (runId, onChange) => {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!channel || !runId) return undefined;
    const listen = (e) => {
      if (e.data?.runId !== runId) return;
      refreshRun(queryClient, runId);
      onChange?.();
    };
    channel.addEventListener("message", listen);
    return () => channel.removeEventListener("message", listen);
  }, [queryClient, runId, onChange]);
};

export const useEditRow = (runId) => {
  const refresh = useRefreshRecord(runId);
  return useMutation({ mutationFn: ({ rowNo, change }) => editRow(runId, rowNo, change), onSuccess: refresh });
};

export const useComments = (runId, rowNo) => {
  const refresh = useRefreshRecord(runId);
  return {
    add: useMutation({ mutationFn: (text) => addComment(runId, rowNo, text), onSuccess: refresh }),
    edit: useMutation({ mutationFn: ({ id, text }) => editComment(runId, rowNo, id, text), onSuccess: refresh }),
    remove: useMutation({ mutationFn: (id) => deleteComment(runId, rowNo, id), onSuccess: refresh }),
  };
};

export const useCanEditRecords = (run) => {
  const { user } = useSelector((state) => state.auth);
  const allowed = can(user, AREAS.VALIDATION, ACTIONS.RUN) || can(user, AREAS.VALIDATION, ACTIONS.REVIEW);
  return { canEdit: allowed && run?.status !== "Running", allowed, user };
};

export function useRecordEdit(runId) {
  const mutation = useEditRow(runId);
  const save = async (row, change) => {
    const name = row.input?.name || `Row ${row.row_no}`;
    try {
      await mutation.mutateAsync({ rowNo: row.row_no, change });
      if ("cot" in change) {
        const back = change.cot === (row.cot.rule_value ?? row.cot.value);
        notify.success(back ? "Class of Trade back to the rule value" : "Class of Trade overridden", `${name}: ${change.cot || "empty"}. Saved with your name.`);
      } else {
        notify.success("Outcome changed", `${name}: ${change.outcome}. Saved with your name.`);
      }
      return true;
    } catch (err) {
      notify.error("Couldn't save the change", errorText(err, "Try again."));
      return false;
    }
  };
  return { save, saving: mutation.isPending ? mutation.variables?.rowNo : null };
}

