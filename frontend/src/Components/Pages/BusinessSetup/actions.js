import { useQuery } from "@tanstack/react-query";
import { getCatalog, getCotSettings, getGpoMapping, getTree, listFields, listGpos, listVersions } from "../../../api/businessSetupApi";

export const useCatalog = () => {
  return useQuery({
    queryKey: ["business-setup", "catalog"],
    queryFn: getCatalog,
    staleTime: 5 * 60 * 1000,
  });
};

export const useVersions = () => {
  return useQuery({
    queryKey: ["business-setup", "versions"],
    queryFn: listVersions,
    staleTime: 0,
  });
};

export const useTree = (treeType, version, enabled = true) => {
  return useQuery({
    queryKey: ["business-setup", "tree", treeType, version],
    queryFn: () => getTree(treeType, version),
    enabled: enabled && !!version,
    staleTime: 0,
    retry: false,
  });
};

export const useCotSettings = (version, enabled = true) => {
  return useQuery({
    queryKey: ["business-setup", "cot-settings", version],
    queryFn: () => getCotSettings(version),
    enabled: enabled && !!version,
    staleTime: 0,
    retry: false,
  });
};

export const useFields = (enabled = true) => {
  return useQuery({
    queryKey: ["business-setup", "fields"],
    queryFn: listFields,
    enabled,
    staleTime: 0,
  });
};

export const useGpos = (enabled = true) => {
  return useQuery({
    queryKey: ["business-setup", "gpos"],
    queryFn: listGpos,
    enabled,
    staleTime: 0,
  });
};

export const useGpoMapping = (gpo) => {
  return useQuery({
    queryKey: ["business-setup", "mapping", gpo],
    queryFn: () => getGpoMapping(gpo),
    enabled: !!gpo,
    staleTime: 0,
    retry: false,
  });
};
