import { useState } from "react";
import { MessageSquarePlus, Pencil, Trash2 } from "lucide-react";
import ConfirmModal from "../../common/ConfirmModal";
import Dropdown from "../../common/Dropdown";
import FieldError from "../../common/FieldError";
import { useComments, useValidationCatalog } from "./actions";
import { errorText } from "../../../utils/errorText";
import { formatDateTime } from "../../../utils/formatDate";
import { notify } from "../../../utils/notify";
import { outcomeOptions } from "./validationData";
import "./RecordEdits.css";

export function CotSelect({ id, row, disabled, onChange, size = "md", className = "" }) {
  const { data: catalog } = useValidationCatalog();
  const classes = catalog?.cot_classes || [];
  const value = row.cot?.value || "";
  return (
    <Dropdown
      id={id}
      className={`vr-sel ${className}`}
      size={size}
      value={value}
      disabled={disabled}
      ariaLabel={id ? undefined : `Class of Trade for ${row.input?.name || `row ${row.row_no}`}`}
      onChange={onChange}
      options={[
        { value: "", label: "Not set" },
        ...classes,
        ...(value && !classes.includes(value) ? [value] : []),
      ]}
    />
  );
}

export function OutcomeSelect({ id, row, disabled, onChange, size = "md", className = "" }) {
  return (
    <Dropdown
      id={id}
      className={`vr-sel ${className}`}
      size={size}
      value={row.result}
      disabled={disabled}
      ariaLabel={id ? undefined : `Outcome for ${row.input?.name || `row ${row.row_no}`}`}
      onChange={onChange}
      options={outcomeOptions(row)}
    />
  );
}

const sameEmail = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

function CommentItem({ comment, mine, comments }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(comment.body);
  const [confirm, setConfirm] = useState(false);
  const id = `vr-ce-${comment.comment_id}`;

  const save = async () => {
    const v = text.trim();
    if (!v) {
      notify.warning("A comment can't be empty", "Delete it instead.");
      return;
    }
    try {
      await comments.edit.mutateAsync({ id: comment.comment_id, text: v });
      setEditing(false);
      notify.success("Comment saved");
    } catch (err) {
      notify.error("Couldn't save the comment", errorText(err, "Try again."));
    }
  };

  const remove = async () => {
    try {
      await comments.remove.mutateAsync(comment.comment_id);
      setConfirm(false);
      notify.info("Comment deleted");
    } catch (err) {
      notify.error("Couldn't delete the comment", errorText(err, "Try again."));
    }
  };

  if (editing) {
    return (
      <li>
        <div className="mc-field">
          <label className="mc-field-label" htmlFor={id}>
            Edit comment
          </label>
          <textarea id={id} className="mc-input" rows={3} maxLength={2000} value={text} autoFocus onChange={(e) => setText(e.target.value)} />
        </div>
        <div className="vr-cm-actions">
          <button type="button" className="mc-btn mc-btn-primary mc-btn-sm" disabled={comments.edit.isPending} onClick={save}>
            {comments.edit.isPending ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            className="mc-btn mc-btn-secondary mc-btn-sm"
            disabled={comments.edit.isPending}
            onClick={() => {
              setText(comment.body);
              setEditing(false);
            }}
          >
            Cancel
          </button>
        </div>
      </li>
    );
  }

  return (
    <li>
      <div className="vr-cm-head">
        <b>{comment.author_name}</b>
        <span className="mc-caption">
          {formatDateTime(comment.created_at)}
          {comment.edited_at ? " · edited" : ""}
        </span>
        {mine && (
          <>
            <span className="vr-cm-spacer" />
            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" onClick={() => setEditing(true)}>
              <Pencil size={15} />
              Edit
            </button>
            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" onClick={() => setConfirm(true)}>
              <Trash2 size={15} />
              Delete
            </button>
          </>
        )}
      </div>
      <div className="vr-cm-text">{comment.body}</div>
      {confirm && (
        <ConfirmModal
          title="Delete this comment?"
          message="It is removed for everyone."
          confirmLabel="Delete"
          busyLabel="Deleting…"
          danger
          onClose={() => setConfirm(false)}
          onConfirm={remove}
        />
      )}
    </li>
  );
}

export function CommentsCard({ runId, row, user, idPrefix = "rd", heading = "h3" }) {
  const Heading = heading;
  const comments = useComments(runId, row.row_no);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const list = row.comment_list || [];
  const fieldId = `${idPrefix}-cm`;

  const submit = async (e) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) {
      setError("Write a comment first.");
      document.getElementById(fieldId)?.focus();
      return;
    }
    try {
      await comments.add.mutateAsync(v);
      setText("");
      notify.success("Comment added");
    } catch (err) {
      notify.error("Couldn't add the comment", errorText(err, "Try again."));
    }
  };

  return (
    <section className="mc-card">
      <div className="mc-card-head">
        <div className="mc-card-head-titles">
          <Heading>
            Comments <span className="vr-count">{list.length}</span>
          </Heading>
        </div>
      </div>
      <div className="mc-card-body vr-cm-body">
        {list.length > 0 && (
          <ol className="vr-cm">
            {list.map((c) => (
              <CommentItem key={c.comment_id} comment={c} mine={sameEmail(c.author_email, user?.email)} comments={comments} />
            ))}
          </ol>
        )}
        <form className="vr-cm-form" onSubmit={submit} noValidate>
          <div className="mc-field">
            <label className="mc-field-label" htmlFor={fieldId}>
              Add a comment
            </label>
            <textarea
              id={fieldId}
              className="mc-input"
              rows={3}
              maxLength={2000}
              placeholder="e.g. Checked with the GPO, the clinic moved in March."
              value={text}
              aria-invalid={!!error || undefined}
              aria-describedby={`${fieldId}-err`}
              onChange={(e) => {
                setText(e.target.value);
                setError("");
              }}
            />
            <FieldError id={`${fieldId}-err`} message={error} />
          </div>
          <button type="submit" className="mc-btn mc-btn-primary mc-btn-sm vr-cm-add" disabled={comments.add.isPending}>
            <MessageSquarePlus size={16} />
            {comments.add.isPending ? "Adding…" : "Add comment"}
          </button>
        </form>
      </div>
    </section>
  );
}

export function HistoryCard({ row, heading = "h3" }) {
  const Heading = heading;
  const list = row.history || [];
  return (
    <section className="mc-card">
      <div className="mc-card-head">
        <div className="mc-card-head-titles">
          <Heading>Change history</Heading>
        </div>
      </div>
      <div className="mc-card-body">
        <ol className="vr-hist">
          {list.length ? (
            list.map((h) => (
              <li key={h.history_id}>
                <b>{h.change_text}</b>
                <span className="mc-caption">
                  {h.changed_by} · {formatDateTime(h.changed_at)}
                </span>
              </li>
            ))
          ) : (
            <li className="mc-caption vr-hist-empty">No changes since the rules ran.</li>
          )}
        </ol>
      </div>
    </section>
  );
}
