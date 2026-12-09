import { useRouteError } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import EmptyState from "../../../common/EmptyState";

/**
 * Router error element: a page crashed while rendering. Shown without the app
 * shell, because the shell itself may be what failed.
 */
export default function RouteError() {
  const error = useRouteError();
  console.error("Page failed to render", error);

  return (
    <div className="mc-page mc-page--standalone">
      <section className="mc-card">
        <EmptyState
          icon={AlertTriangle}
          title="Something went wrong on this page"
          text="Reload the page to try again. If it keeps happening, tell the MemCOT team what you were doing."
          action={
            <button type="button" className="mc-btn mc-btn-primary" onClick={() => window.location.reload()}>
              Reload page
            </button>
          }
        />
      </section>
    </div>
  );
}
