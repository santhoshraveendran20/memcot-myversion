import Layouts from "../Layouts/Layouts";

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
