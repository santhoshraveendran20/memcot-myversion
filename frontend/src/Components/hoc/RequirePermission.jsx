import { useSelector } from "react-redux";
import AccessDenied from "../Pages/ErrorPages/AccessDenied/AccessDenied";
import { can } from "../../utils/permissions";

export default function RequirePermission({ area, action, children }) {
  const { user } = useSelector((state) => state.auth);

  if (!can(user, area, action)) {
    return <AccessDenied />;
  }

  return children;
}
