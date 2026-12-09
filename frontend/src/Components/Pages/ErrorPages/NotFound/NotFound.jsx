import { Link } from "react-router-dom";
import { MapPinOff } from "lucide-react";
import Layouts from "../../Layouts/Layouts";
import EmptyState from "../../../common/EmptyState";

/** Unknown address inside the app. */
export default function NotFound() {
  return (
    <Layouts>
      <div className="mc-page">
        <section className="mc-card">
          <EmptyState
            icon={MapPinOff}
            title="Page not found"
            text="The address may be mistyped, or the page has moved."
            action={
              <Link to="/dashboard" className="mc-btn mc-btn-primary">
                Go to Dashboard
              </Link>
            }
          />
        </section>
      </div>
    </Layouts>
  );
}
