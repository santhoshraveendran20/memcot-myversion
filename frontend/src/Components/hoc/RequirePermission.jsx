import { useSelector } from "react-redux";
import AccessDenied from "../Pages/ErrorPages/AccessDenied/AccessDenied";
import { can } from "../../utils/permissions";

/**
 * Route-level permission check:
 *   <RequirePermission area={AREAS.ADMIN}><UsersAccess /></RequirePermission>
 * Shows the No access page (inside the app shell) when the role can't view the area.
 */
export default function RequirePermission({ area, action, children }) {
  const { user } = useSelector((state) => state.auth);

  if (!can(user, area, action)) {
    return <AccessDenied />;
  }

  return children;
}
