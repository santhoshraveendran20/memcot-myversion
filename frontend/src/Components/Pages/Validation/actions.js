import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getCatalog, getFields, getRecordColumns, getRow, getRun, listRows, listRuns } from "../../../api/validationApi";

export const useFields = () =>
  useQuery({ queryKey: ["val-fields"], queryFn: getFields, staleTime: 5 * 60 * 1000 });

export const useValidationCatalog = () =>
  useQuery({ queryKey: ["val-catalog"], queryFn: getCatalog, staleTime: 5 * 60 * 1000 });

// Polls every second while the run is checking rows.
export const useRun = (runId) =>
  useQuery({
    queryKey: ["val-run", runId],
    queryFn: () => getRun(runId),
    enabled: !!runId,
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.run.status === "Running" ? 1000 : false),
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

// Columns of the All records grid; they change only when the batch is checked again.
export const useRecordColumns = (runId, status) =>
  useQuery({
    queryKey: ["val-record-columns", runId, status],
    queryFn: () => getRecordColumns(runId),
    enabled: !!runId,
    staleTime: 5 * 60 * 1000,
  });
