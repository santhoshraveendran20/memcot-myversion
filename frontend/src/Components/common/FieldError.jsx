import { AlertCircle } from "lucide-react";

/**
 * Red message under a form field. Point the field's aria-describedby at `id`.
 *   <FieldError id={`${id}-name-err`} message={errors.name} />
 */
export default function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <div className="mc-err-msg" id={id}>
      <AlertCircle size={15} />
      <span>{message}</span>
    </div>
  );
}
