import { useQuery } from "@tanstack/react-query";
import { getCatalog, getCotSettings, getGpoMapping, getTree, listFields, listGpos, listVersions } from "../../../api/businessSetupApi";

// sources, fields, operations and Class of Trade values the trees may use (rarely changes)
export const useCatalog = () => {
  return useQuery({
    queryKey: ["business-setup", "catalog"],
    queryFn: getCatalog,
    staleTime: 5 * 60 * 1000,
  });
};

// every version, newest first, the draft on top
export const useVersions = () => {
  return useQuery({
    queryKey: ["business-setup", "versions"],
    queryFn: listVersions,
    staleTime: 0,
  });
};

// one tree of one version, with its issues
export const useTree = (treeType, version, enabled = true) => {
  return useQuery({
    queryKey: ["business-setup", "tree", treeType, version],
    queryFn: () => getTree(treeType, version),
    enabled: enabled && !!version,
    staleTime: 0,
    retry: false,
  });
};

// Class of Trade value mapping and override settings of one version
export const useCotSettings = (version, enabled = true) => {
  return useQuery({
    queryKey: ["business-setup", "cot-settings", version],
    queryFn: () => getCotSettings(version),
    enabled: enabled && !!version,
    staleTime: 0,
    retry: false,
  });
};

// every MemCOT field a GPO file can be mapped to, standard and added
export const useFields = (enabled = true) => {
  return useQuery({
    queryKey: ["business-setup", "fields"],
    queryFn: listFields,
    enabled,
    staleTime: 0,
  });
};

// GPOs with a saved mapping, plus GPOs already used in a batch
export const useGpos = (enabled = true) => {
  return useQuery({
    queryKey: ["business-setup", "gpos"],
    queryFn: listGpos,
    enabled,
    staleTime: 0,
  });
};

// the saved column mapping of one GPO, and the columns of its last file
export const useGpoMapping = (gpo) => {
  return useQuery({
    queryKey: ["business-setup", "mapping", gpo],
    queryFn: () => getGpoMapping(gpo),
    enabled: !!gpo,
    staleTime: 0,
    retry: false,
  });
};
