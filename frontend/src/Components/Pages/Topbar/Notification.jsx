import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Bell, CheckCircle2, XCircle } from "lucide-react";
import Popover from "../../common/Popover";
import { DEMO_NOTIFICATIONS } from "./notificationData";
import { formatDateTime } from "../../../utils/formatDate";
import { notify } from "../../../utils/notify";

const TONE_ICONS = { warn: AlertCircle, err: XCircle, ok: CheckCircle2 };

/** Bell button with the unread count and the notifications list. */
export default function Notification() {
  const navigate = useNavigate();
  const buttonRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(DEMO_NOTIFICATIONS.length);

  const handleOpen = (item) => {
    setOpen(false);
    navigate(item.link);
  };

  const handleMarkAllRead = () => {
    setUnreadCount(0);
    setOpen(false);
    notify.success("All notifications marked as read");
    buttonRef.current?.focus();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="mc-icon-btn"
        aria-label={
          unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications, none unread"
        }
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="topbar-badge" aria-hidden="true">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <Popover
          anchorRef={buttonRef}
          align="end"
          className="mc-pop--menu"
          role="dialog"
          aria-label="Notifications"
          onClose={() => setOpen(false)}
        >
          <div className="topbar-notif-head">
            <h4>Notifications</h4>
            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" onClick={handleMarkAllRead}>
              Mark all as read
            </button>
          </div>
          {DEMO_NOTIFICATIONS.map((item) => {
            const Icon = TONE_ICONS[item.tone];
            return (
              <button
                key={item.id}
                type="button"
                className="mc-menu-item topbar-notif-item"
                onClick={() => handleOpen(item)}
              >
                <span className={`mc-chip mc-chip--${item.tone} topbar-notif-icon`}>
                  <Icon size={14} />
                </span>
                <span className="topbar-notif-text">
                  <b>{item.title}</b>
                  <span className="mc-caption">{item.text}</span>
                  <span className="mc-caption topbar-notif-time">{formatDateTime(item.at)}</span>
                </span>
              </button>
            );
          })}
        </Popover>
      )}
    </>
  );
}
