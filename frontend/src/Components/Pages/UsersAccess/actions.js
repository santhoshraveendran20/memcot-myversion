import { useQuery } from "@tanstack/react-query";
import { listUsers } from "../../../api/userApi";
import { getRolePermissions, listRoles } from "../../../api/roleApi";

export const useUsers = () => {
  return useQuery({
    queryKey: ["users"],
    queryFn: listUsers,
    staleTime: 0,
  });
};

export const useRoles = () => {
  return useQuery({
    queryKey: ["roles"],
    queryFn: listRoles,
    staleTime: 0,
  });
};

export const useRolePermissions = (roleId) => {
  return useQuery({
    queryKey: ["role-permissions", roleId],
    queryFn: () => getRolePermissions(roleId),
    enabled: !!roleId,
    staleTime: 0,
  });
};
