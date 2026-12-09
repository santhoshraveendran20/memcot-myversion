import Layouts from "../Layouts/Layouts";

/**
 * Blank stand-in for pages that are not built yet: shows only the page title.
 * The menu, route and breadcrumbs already work; replace this with the real
 * page component in router.jsx.
 */
export default function PagePlaceholder({ title, description }) {
  return (
    <Layouts>
      <div className="mc-page">
        <div className="mc-page-head">
          <div className="mc-page-titles">
            <h1>{title}</h1>
            {description && <p className="mc-page-subtitle">{description}</p>}
          </div>
        </div>
      </div>
    </Layouts>
  );
}
