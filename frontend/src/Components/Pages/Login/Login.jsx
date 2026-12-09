import { useId, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Navigate, useLocation } from "react-router-dom";
import { AlertTriangle, FileCheck2, Info, ListChecks, LogIn, Upload } from "lucide-react";
import HelpButton from "../../common/HelpButton";
import FieldError from "../../common/FieldError";
import { setCredentials } from "../../redux/features/auth";
import { startSession } from "../../../api/authApi";
import { errorText } from "../../../utils/errorText";
import { isValidEmail } from "../../../utils/validators";
import { notify } from "../../../utils/notify";
import { APP_VERSION } from "../../../config/env";
import logoOnDark from "../../../images/logo/memcot-logo-on-dark.png";
import "./login.css";

// Remembers the last email typed on this computer, to save retyping.
const LAST_EMAIL_KEY = "memcot_last_email";

// Messages shown above the sign-in form after signing out or a timeout.
const NOTICES = {
  "signed-out": {
    tone: "info",
    title: "You've signed out",
    text: "Your batches are saved. Sign in again to continue where you left off.",
  },
  "session-expired": {
    tone: "warn",
    title: "Your session ended",
    text: "For security, MemCOT signs you out after 30 minutes without activity. Your batches are saved.",
  },
};

const NOTICE_ICONS = { info: Info, warn: AlertTriangle };

const STEPS = [
  {
    icon: Upload,
    title: "Upload and map",
    text: "Add the GPO file and confirm how its columns match MemCOT fields.",
  },
  {
    icon: ListChecks,
    title: "Run checks in order",
    text: "Model N, HIN, DEA, 340B and Class of Trade, then the relationship checks.",
  },
  {
    icon: FileCheck2,
    title: "Review, stage and export",
    text: "Decide only what needs you, then export a Model N-ready file.",
  },
];

/**
 * Sign-in page. Until Microsoft sign-in (Entra ID) is connected, people sign in
 * with the work email of an active MemCOT user.
 */
export default function Login() {
  const dispatch = useDispatch();
  const location = useLocation();
  const { sessionEmail, signOutReason } = useSelector((state) => state.auth);
  const id = useId();
  const [email, setEmail] = useState(() => localStorage.getItem(LAST_EMAIL_KEY) || "");
  const [error, setError] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  // Signed in (now, or already): go to the page they asked for, else Dashboard.
  if (sessionEmail) {
    return <Navigate to={location.state?.from || "/dashboard"} replace />;
  }

  const notice = NOTICES[signOutReason];
  const NoticeIcon = notice ? NOTICE_ICONS[notice.tone] : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const value = email.trim().toLowerCase();
    if (!value) return setError("Enter your work email.");
    if (!isValidEmail(value)) return setError("Enter an email in the format name@company.com.");

    setSigningIn(true);
    try {
      const me = await startSession(value);
      localStorage.setItem(LAST_EMAIL_KEY, value);
      // Storing the session re-renders this page, which then redirects (above).
      dispatch(setCredentials(me));
      notify.success(`Signed in as ${me.name}`, `${me.role_name} · SRM Tech`);
    } catch (err) {
      setError(
        err.response
          ? errorText(err, "Sign-in didn't work. Try again.")
          : "Can't reach MemCOT. Check that the backend is running.",
      );
      setSigningIn(false);
    }
  };

  return (
    <div className="lg-root">
      <section className="lg-brand" aria-label="About MemCOT">
        <div className="lg-brand-head">
          <img className="lg-logo" src={logoOnDark} width="142" height="36" alt="MemCOT" />
          <div className="lg-brand-sub">SRM Technologies · GPO roster validation</div>
        </div>

        <div className="lg-brand-body">
          <h2>Validate GPO rosters in one clear flow.</h2>
          <p>
            Members, relationships and roster updates all follow the same five steps, so you
            always know what comes next.
          </p>
          <ol className="lg-steps">
            {STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <li key={step.title}>
                  <span className="lg-step-icon">
                    <Icon size={18} />
                  </span>
                  <span>
                    <b>{step.title}</b>
                    {step.text}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        <p className="lg-brand-foot">MemCOT {APP_VERSION}</p>
      </section>

      <main className="lg-main">
        <div className="lg-card-wrap">
          <section className="mc-card">
            <form className="mc-card-body lg-card-body" noValidate onSubmit={handleSubmit}>
              <div className="lg-title">
                <h1>Sign in to MemCOT</h1>
                <p>Use your SRM Tech work email. MemCOT has no separate password.</p>
              </div>

              {notice && (
                <div className={`mc-banner mc-banner--${notice.tone}`} role="status">
                  <NoticeIcon size={18} />
                  <div className="mc-banner-body">
                    <b>{notice.title}</b>
                    <span>{notice.text}</span>
                  </div>
                </div>
              )}

              <div className="mc-field">
                <label className="mc-field-label" htmlFor={`${id}-email`}>
                  Work email
                </label>
                <input
                  id={`${id}-email`}
                  className="mc-input"
                  type="email"
                  autoComplete="username"
                  autoFocus
                  placeholder="name@srmtech.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                  aria-invalid={!!error || undefined}
                  aria-describedby={error ? `${id}-email-err` : undefined}
                />
                <FieldError id={`${id}-email-err`} message={error} />
              </div>

              <button type="submit" className="mc-btn mc-btn-primary lg-submit" disabled={signingIn}>
                <LogIn size={18} />
                {signingIn ? "Signing you in…" : "Sign in"}
              </button>

              <p className="mc-caption lg-help">
                Can&apos;t sign in? <HelpButton topic="signin" />
              </p>
            </form>
          </section>

          <p className="mc-caption lg-copyright">© 2026 SRM Technologies. All rights reserved.</p>

          <p className="lg-demo-note">
            <b>For now:</b> sign in with the email of an active MemCOT user. This is replaced by
            Microsoft sign-in (Entra ID) later.
          </p>
        </div>
      </main>
    </div>
  );
}
