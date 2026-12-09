import { useId, useRef, useState } from "react";
import AppModal from "../../common/AppModal";
import FieldError from "../../common/FieldError";
import HelpButton from "../../common/HelpButton";
import SingleSelect from "../../Select/SingleSelect";
import { createUser, updateUser } from "../../../api/userApi";
import { isValidEmail } from "../../../utils/validators";
import { errorStatus, errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { isSuperAdmin, SUPER_ADMIN } from "../../../utils/permissions";
import { USER_STATUS } from "./usersAccessData";

/**
 * Add or edit a user.
 *
 * Props:
 *   user        - null to add, or the user to edit
 *   roles       - roles for the dropdown
 *   users       - current list, to catch a duplicate email before saving
 *   currentUser - the signed-in user (nobody can change their own role or status)
 *   onClose / onSaved
 *
 * Email can't be changed after adding: it links to the person's Microsoft account.
 * Only a Super Admin can give the Super Admin role.
 */
export default function UserFormModal({ user, roles, users, currentUser, onClose, onSaved }) {
  const isNew = !user;
  const isSelf = !isNew && user.user_id === currentUser?.user_id;
  const id = useId();
  const nameRef = useRef(null);
  const emailRef = useRef(null);
  const roleRef = useRef(null);

  const [form, setForm] = useState({
    name: user?.name || "",
    email: user?.email || "",
    roleId: user?.role_id || "",
    isActive: isNew || user.status === USER_STATUS.ACTIVE,
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const roleOptions = roles
    .filter((role) => isSuperAdmin(currentUser) || role.name !== SUPER_ADMIN)
    .map((role) => ({ label: role.name, value: role.role_id }));

  const handleChange = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const validate = () => {
    const next = {};
    const email = form.email.trim().toLowerCase();
    if (form.name.trim().length < 2) next.name = "Enter the person's full name.";
    if (isNew) {
      if (!email) next.email = "Enter a work email address.";
      else if (!isValidEmail(email)) next.email = "Enter an email in the format name@company.com.";
      else if (users.some((u) => u.email === email)) {
        next.email = "A user with this email already exists.";
      }
    }
    if (!form.roleId) next.roleId = "Choose a role.";
    return next;
  };

  const focusFirstError = (fieldErrors) => {
    if (fieldErrors.name) nameRef.current?.focus();
    else if (fieldErrors.email) emailRef.current?.focus();
    else if (fieldErrors.roleId) roleRef.current?.focus();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const fieldErrors = validate();
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) {
      focusFirstError(fieldErrors);
      return;
    }

    setSubmitting(true);
    try {
      if (isNew) {
        const created = await createUser({
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          role_id: form.roleId,
        });
        notify.success(`${created.name} added`, `They can now sign in as ${created.role_name}.`);
      } else {
        const status = isSelf
          ? user.status
          : form.isActive
            ? USER_STATUS.ACTIVE
            : USER_STATUS.INACTIVE;
        const updated = await updateUser(user.user_id, {
          name: form.name.trim(),
          role_id: isSelf ? user.role_id : form.roleId,
          status,
        });
        notify.success(
          "Changes saved",
          updated.status !== user.status
            ? `${updated.name} is now ${updated.status.toLowerCase()}.`
            : undefined,
        );
      }
      onSaved();
    } catch (err) {
      setSubmitting(false);
      // 409 = the email is already taken (someone added it meanwhile)
      if (errorStatus(err) === 409) {
        setErrors({ email: errorText(err, "A user with this email already exists.") });
        emailRef.current?.focus();
        return;
      }
      notify.error(
        isNew ? "Couldn't add the user" : "Couldn't save the changes",
        errorText(err, "Please try again."),
      );
    }
  };

  const describedBy = (...ids) => ids.filter(Boolean).join(" ") || undefined;

  return (
    <AppModal
      title={isNew ? "Add user" : `Edit ${user.name}`}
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
            {submitting ? "Saving…" : isNew ? "Add user" : "Save changes"}
          </button>
        </>
      }
    >
      <form id={`${id}-form`} className="mc-form" noValidate onSubmit={handleSubmit}>
        <div className="mc-field">
          <label className="mc-field-label" htmlFor={`${id}-name`}>
            Full name <span className="mc-req" aria-hidden="true">*</span>
          </label>
          <input
            ref={nameRef}
            id={`${id}-name`}
            className="mc-input"
            autoComplete="off"
            autoFocus
            maxLength={100}
            value={form.name}
            onChange={(e) => handleChange("name", e.target.value)}
            aria-invalid={!!errors.name || undefined}
            aria-describedby={describedBy(errors.name && `${id}-name-err`)}
          />
          <FieldError id={`${id}-name-err`} message={errors.name} />
        </div>

        <div className="mc-field">
          <label className="mc-field-label" htmlFor={`${id}-email`}>
            Work email <span className="mc-req" aria-hidden="true">*</span>
          </label>
          <input
            ref={emailRef}
            id={`${id}-email`}
            className="mc-input"
            type="email"
            autoComplete="off"
            maxLength={255}
            readOnly={!isNew}
            value={form.email}
            onChange={(e) => handleChange("email", e.target.value)}
            aria-invalid={!!errors.email || undefined}
            aria-describedby={describedBy(`${id}-email-hint`, errors.email && `${id}-email-err`)}
          />
          <span className="mc-hint" id={`${id}-email-hint`}>
            {isNew
              ? "They sign in with this Microsoft account."
              : "Email can't be changed. It links to the person's Microsoft account."}
          </span>
          <FieldError id={`${id}-email-err`} message={errors.email} />
        </div>

        <div className="mc-field">
          <label className="mc-field-label" htmlFor={`${id}-role`}>
            Role <span className="mc-req" aria-hidden="true">*</span>
            <HelpButton topic="perms" />
          </label>
          <SingleSelect
            selectRef={roleRef}
            inputId={`${id}-role`}
            options={roleOptions}
            value={form.roleId}
            onChange={(value) => handleChange("roleId", value)}
            placeholder="Choose a role"
            isDisabled={isSelf}
            hasError={!!errors.roleId}
            ariaDescribedBy={describedBy(
              isSelf && `${id}-role-hint`,
              errors.roleId && `${id}-role-err`,
            )}
          />
          {isSelf && (
            <span className="mc-hint" id={`${id}-role-hint`}>
              You can&apos;t change your own role.
            </span>
          )}
          <FieldError id={`${id}-role-err`} message={errors.roleId} />
        </div>

        {!isNew && !isSelf && (
          <label className="mc-check">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => handleChange("isActive", e.target.checked)}
            />
            <span>
              <b>Active</b>
              <br />
              <span className="mc-caption">Inactive users can&apos;t sign in. Their history is kept.</span>
            </span>
          </label>
        )}

        <p className="mc-caption">
          <span className="mc-req">*</span> Required
        </p>
      </form>
    </AppModal>
  );
}
