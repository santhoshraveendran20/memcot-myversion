import { AlertCircle } from "lucide-react";

export default function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <div className="mc-err-msg" id={id}>
      <AlertCircle size={15} />
      <span>{message}</span>
    </div>
  );
}
