import toast from "react-hot-toast";
import ToastMessage from "../Components/common/ToastMessage";

// Toast messages in the V3 style: a bold title plus an optional detail line.
//   notify.success("Arun Kumar added", "They can now sign in as Admin.");
// Errors stay longer (10 s) so people have time to read them.
const DURATION = { success: 5000, info: 5000, warning: 5000, error: 10000 };

const show = (tone) => (title, message, options = {}) =>
  toast.custom(
    (t) => <ToastMessage toast={t} tone={tone} title={title} message={message} />,
    { duration: DURATION[tone], ...options },
  );

export const notify = {
  success: show("success"),
  error: show("error"),
  warning: show("warning"),
  info: show("info"),
};
