import { useId, useRef, useState } from "react";
import { CircleHelp, X } from "lucide-react";
import Popover from "./Popover";
import { HELP_TOPICS } from "./helpTopics";

export default function HelpButton({ topic }) {
  const { title, text } = HELP_TOPICS[topic];
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const titleId = useId();

  const handleClose = () => setOpen(false);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="mc-help"
        aria-label={`Help: ${title}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={(e) => {
          e.preventDefault();
          setOpen((prev) => !prev);
        }}
      >
        <CircleHelp size={16} />
      </button>

      {open && (
        <Popover
          anchorRef={buttonRef}
          className="mc-pop--callout"
          initialFocus="panel"
          role="dialog"
          aria-labelledby={titleId}
          onClose={handleClose}
        >
          <h4 id={titleId}>{title}</h4>
          <p>{text}</p>
          <button
            type="button"
            className="mc-icon-btn mc-pop-close"
            aria-label="Close help"
            onClick={() => {
              handleClose();
              buttonRef.current?.focus();
            }}
          >
            <X size={18} />
          </button>
        </Popover>
      )}
    </>
  );
}
