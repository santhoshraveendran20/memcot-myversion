import { useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { ChevronDown, LogOut, User } from "lucide-react";
import Popover from "../../common/Popover";
import ConfirmModal from "../../common/ConfirmModal";
import { logout } from "../../redux/features/auth";
import { notify } from "../../../utils/notify";

const initialsOf = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

/** Account button in the top bar: profile info and sign out. */
export default function ProfileMenu() {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const buttonRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const handleProfile = () => {
    setOpen(false);
    notify.info(
      "Your profile comes from Microsoft",
      "Name and email are managed in your SRM Tech Microsoft account.",
    );
  };

  // PrivateRoutes sends the user to the sign-in page once the session is cleared.
  const handleSignOut = () => {
    dispatch(logout("signed-out"));
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="mc-btn mc-btn-ghost topbar-profile-btn"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="topbar-avatar" aria-hidden="true">
          {initialsOf(user?.name)}
        </span>
        <span className="topbar-profile-text">
          <span className="topbar-profile-name">{user?.name}</span>
          <span className="mc-caption topbar-profile-role">{user?.role_name}</span>
        </span>
        <ChevronDown size={18} />
      </button>

      {open && (
        <Popover
          anchorRef={buttonRef}
          align="end"
          className="mc-pop--menu"
          role="dialog"
          aria-label="Account"
          onClose={() => setOpen(false)}
        >
          <div className="topbar-account">
            <b>{user?.name}</b>
            <div className="mc-caption">{user?.email}</div>
            <div className="topbar-account-chips">
              <span className="mc-chip mc-chip--ok">Active</span>
              <span className="mc-chip mc-chip--info">{user?.role_name}</span>
            </div>
          </div>
          <div className="mc-divider" />
          <button type="button" className="mc-menu-item" onClick={handleProfile}>
            <User size={18} />
            My profile
          </button>
          <button
            type="button"
            className="mc-menu-item"
            onClick={() => {
              setOpen(false);
              setConfirmSignOut(true);
            }}
          >
            <LogOut size={18} />
            Sign out
          </button>
        </Popover>
      )}

      {confirmSignOut && (
        <ConfirmModal
          title="Sign out of MemCOT?"
          message="Your batches are saved. You can continue where you left off after you sign in again."
          confirmLabel="Sign out"
          onClose={() => setConfirmSignOut(false)}
          onConfirm={handleSignOut}
        />
      )}
    </>
  );
}
