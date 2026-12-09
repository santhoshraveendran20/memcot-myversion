import { Link, useMatches } from "react-router-dom";
import { useSelector } from "react-redux";
import { LayoutDashboard, Lock } from "lucide-react";
import Layouts from "../../Layouts/Layouts";
import EmptyState from "../../../common/EmptyState";

/** Shown when the user's role can't open a page (inside the app shell). */
export default function AccessDenied() {
  const { user } = useSelector((state) => state.auth);
  const page = useMatches().findLast((match) => match.handle?.crumb)?.handle.crumb;

  return (
    <Layouts>
      <div className="mc-page">
        <div className="mc-page-head">
          <div className="mc-page-titles">
            <h1>No access</h1>
          </div>
        </div>
        <section className="mc-card">
          <EmptyState
            icon={Lock}
            title={`Your role can't open ${page || "this page"}`}
            text={`You are signed in as ${user?.role_name}. Ask a MemCOT admin to change your role in Users & access if you need this page.`}
            action={
              <Link to="/dashboard" className="mc-btn mc-btn-primary">
                <LayoutDashboard size={18} />
                Go to Dashboard
              </Link>
            }
          />
        </section>
      </div>
    </Layouts>
  );
}
