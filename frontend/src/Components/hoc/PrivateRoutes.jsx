import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { logout, updateProfile } from "../redux/features/auth";
import { getMe } from "../../api/authApi";
import { notify } from "../../utils/notify";

const IDLE_TIMEOUT_MINUTES = 30;
const IDLE_WARNING_MINUTES = 1;
const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "touchstart", "scroll"];

export default function PrivateRoutes() {
  const dispatch = useDispatch();
  const location = useLocation();
  const { sessionEmail } = useSelector((state) => state.auth);

  const idleTimerRef = useRef(null);
  const warningTimerRef = useRef(null);
  const lastResetRef = useRef(0);

  useEffect(() => {
    if (!sessionEmail) return;
    getMe()
      .then((me) => dispatch(updateProfile(me)))
      .catch((err) => console.error("Failed to refresh the signed-in user", err));
  }, [sessionEmail, dispatch]);

  useEffect(() => {
    if (!sessionEmail) return undefined;

    const armTimers = () => {
      clearTimeout(idleTimerRef.current);
      clearTimeout(warningTimerRef.current);

      warningTimerRef.current = setTimeout(() => {
        notify.warning(
          "Your session is about to end",
          `For security, MemCOT signs you out after ${IDLE_TIMEOUT_MINUTES} minutes without activity.`,
          { id: "idle-warning" },
        );
      }, (IDLE_TIMEOUT_MINUTES - IDLE_WARNING_MINUTES) * 60 * 1000);

      idleTimerRef.current = setTimeout(() => {
        dispatch(logout("session-expired"));
      }, IDLE_TIMEOUT_MINUTES * 60 * 1000);
    };

    const handleActivity = () => {
      const now = Date.now();
      if (now - lastResetRef.current < 1000) return;
      lastResetRef.current = now;
      armTimers();
    };

    ACTIVITY_EVENTS.forEach((evt) => window.addEventListener(evt, handleActivity));
    armTimers();

    return () => {
      clearTimeout(idleTimerRef.current);
      clearTimeout(warningTimerRef.current);
      ACTIVITY_EVENTS.forEach((evt) => window.removeEventListener(evt, handleActivity));
    };
  }, [sessionEmail, dispatch]);

  if (!sessionEmail) {
    return <Navigate to="/" replace state={{ from: location.pathname + location.search }} />;
  }

  return <Outlet />;
}
