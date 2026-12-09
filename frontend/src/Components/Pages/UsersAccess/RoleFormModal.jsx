import { useId, useRef, useState } from "react";
import { Info } from "lucide-react";
import AppModal from "../../common/AppModal";
import FieldError from "../../common/FieldError";
import { createRole, updateRole } from "../../../api/roleApi";
import { errorStatus, errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import {
  ROLE_DESCRIPTION_MAX_LENGTH,
  ROLE_DESCRIPTION_MIN_LENGTH,
  ROLE_NAME_MAX_LENGTH,
} from "./usersAccessData";

/**
 * Add or edit a role (name + description).
 *
 * Props:
 *   role    - null to add, or the role to edit
 *   roles   - current list, to catch a duplicate name before saving
 *   onClose / onSaved(role)
 *
 * Built-in role names are fixed; only their description can change.
 */
export default function RoleFormModal({ role, roles, onClose, onSaved }) {
  const isNew = !role;
  const isBuiltIn = !!role?.is_system;
  const id = useId();
  const nameRef = useRef(null);
  const descriptionRef = useRef(null);

  const [form, setForm] = useState({
    name: role?.name || "",
    description: role?.description || "",
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const validate = () => {
    const next = {};
    const name = form.name.trim();
    if (!name) next.name = "Enter a role name.";
    else if (
      roles.some((r) => r.name.toLowerCase() === name.toLowerCase() && r.role_id !== role?.role_id)
    ) {
      next.name = "A role with this name already exists.";
    }
    if (form.description.trim().length < ROLE_DESCRIPTION_MIN_LENGTH) {
      next.description = "Add a short description of this role.";
    }
    return next;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const fieldErrors = validate();
    setErrors(fieldErrors);
    if (fieldErrors.name) {
      nameRef.current?.focus();
      return;
    }
    if (fieldErrors.description) {
      descriptionRef.current?.focus();
      return;
    }

    const payload = { name: form.name.trim(), description: form.description.trim() };
    setSubmitting(true);
    try {
      const saved = isNew ? await createRole(payload) : await updateRole(role.role_id, payload);
      if (isNew) notify.success(`${saved.name} added`, "Set its permissions now.");
      else notify.success("Role updated");
      onSaved(saved);
    } catch (err) {
      setSubmitting(false);
      // 409 = the name is already taken
      if (errorStatus(err) === 409) {
        setErrors({ name: errorText(err, "A role with this name already exists.") });
        nameRef.current?.focus();
        return;
      }
      notify.error(
        isNew ? "Couldn't add the role" : "Couldn't update the role",
        errorText(err, "Please try again."),
      );
    }
  };

  return (
    <AppModal
      title={isNew ? "Add role" : `Edit ${role.name}`}
      busy={submitting}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="mc-btn mc-btn-secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            form={`${id}-form`}
            className="mc-btn mc-btn-primary"
            disabled={submitting}
          >
            {submitting ? "Saving…" : isNew ? "Add role" : "Save changes"}
          </button>
        </>
      }
    >
      <form id={`${id}-form`} className="mc-form" noValidate onSubmit={handleSubmit}>
        <div className="mc-field">
          <label className="mc-field-label" htmlFor={`${id}-name`}>
            Role name <span className="mc-req" aria-hidden="true">*</span>
          </label>
          <input
            ref={nameRef}
            id={`${id}-name`}
            className="mc-input"
            autoComplete="off"
            autoFocus
            maxLength={ROLE_NAME_MAX_LENGTH}
            readOnly={isBuiltIn}
            value={form.name}
            onChange={(e) => handleChange("name", e.target.value)}
            aria-invalid={!!errors.name || undefined}
            aria-describedby={`${id}-name-hint${errors.name ? ` ${id}-name-err` : ""}`}
          />
          <span className="mc-hint" id={`${id}-name-hint`}>
            {isBuiltIn ? "Built-in role names can't be changed." : `Up to ${ROLE_NAME_MAX_LENGTH} characters.`}
          </span>
          <FieldError id={`${id}-name-err`} message={errors.name} />
        </div>

        <div className="mc-field">
          <label className="mc-field-label" htmlFor={`${id}-description`}>
            Description <span className="mc-req" aria-hidden="true">*</span>
          </label>
          <textarea
            ref={descriptionRef}
            id={`${id}-description`}
            className="mc-input"
            rows={3}
            maxLength={ROLE_DESCRIPTION_MAX_LENGTH}
            value={form.description}
            onChange={(e) => handleChange("description", e.target.value)}
            aria-invalid={!!errors.description || undefined}
            aria-describedby={`${id}-description-hint${errors.description ? ` ${id}-description-err` : ""}`}
          />
          <span className="mc-hint" id={`${id}-description-hint`}>
            Say what people in this role do.
          </span>
          <FieldError id={`${id}-description-err`} message={errors.description} />
        </div>

        {isNew && (
          <div className="mc-banner mc-banner--info">
            <Info size={18} />
            <div className="mc-banner-body">New roles start with view-only access. Set permissions next.</div>
          </div>
        )}
      </form>
    </AppModal>
  );
}
