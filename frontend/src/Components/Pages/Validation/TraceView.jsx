import {
  ArrowRight,
  CheckCircle2,
  GitBranch,
  MinusCircle,
  StickyNote,
  Wand2,
  XCircle,
} from "lucide-react";
import { condText, isUnary } from "../BusinessSetup/treeModel";
import { outcomeChip, plural } from "./validationData";

const ORIGIN = { matched: "Matched record", id: "Same ID as the file", file: "GPO file" };

export const Outcome = ({ outcome, fallback = "—" }) =>
  outcome ? <span className={`mc-chip ${outcomeChip(outcome)}`}>{outcome.name}</span> : <span className="mc-caption">{fallback}</span>;

const quoted = (v) => (v === "" || v === null || v === undefined ? <i className="vr-empty">empty</i> : `“${v}”`);

function Conditions({ conds, ctx, node }) {
  return (
    <ul className="vr-conds">
      {conds.map((c, i) => (
        <li key={i} className={c.ok ? "is-ok" : "is-no"}>
          {c.ok ? <CheckCircle2 size={14} aria-label="true" /> : <XCircle size={14} aria-label="false" />}
          <span className="vr-cond-text">
            {condText(ctx, node, c)}
            <span className="vr-cond-values">
              {quoted(c.a)}
              {!isUnary(ctx, c.op) && (
                <>
                  {" vs "}
                  {quoted(c.b)}
                </>
              )}
              {c.score !== null && c.score !== undefined && <b className="vr-score">{c.score}%</b>}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Route({ to, next, outcomes }) {
  if (to?.t === "out") {
    return (
      <span className="vr-route">
        <ArrowRight size={14} /> <Outcome outcome={outcomes[to.id]} fallback={to.id} />
      </span>
    );
  }
  if (to?.t === "node" || to?.t === "jump") {
    return (
      <span className="vr-route">
        <ArrowRight size={14} /> {next?.name || to.id}
      </span>
    );
  }
  return null;
}

// The route one record took through a tree: every node, branch and condition.
export function Trace({ steps, ctx, outcomes, sourceName, fieldLabel }) {
  return (
    <ol className="vr-trace">
      {steps.map((st, i) => {
        const next = steps[i + 1];
        const node = { src: st.src };
        if (st.type === "action") {
          return (
            <li key={`${st.node}-${i}`} className="vr-step">
              <div className="vr-step-head">
                <Wand2 size={16} />
                <b>{st.name}</b>
              </div>
              <ul className="vr-changes">
                {st.changes.map((ch, j) => (
                  <li key={j}>
                    {fieldLabel(ch.field)}:{" "}
                    {ch.skipped ? (
                      <span className="mc-caption">not changed, there was no value to copy</span>
                    ) : (
                      <>
                        {quoted(ch.old)} → <b>{quoted(ch.new)}</b>
                      </>
                    )}
                  </li>
                ))}
                {st.note && (
                  <li className="mc-caption">
                    <StickyNote size={13} /> {st.note}
                  </li>
                )}
              </ul>
              <Route to={st.to} next={next} outcomes={outcomes} />
            </li>
          );
        }
        const chosenTried = st.tried.some((t) => t.branch === st.branch);
        return (
          <li key={`${st.node}-${i}`} className="vr-step">
            <div className="vr-step-head">
              <GitBranch size={16} />
              <b>{st.name}</b>
              {st.src && (
                <span className="mc-caption">
                  Looked up {sourceName(st.src)}: {plural(st.found, "record")} found
                </span>
              )}
            </div>
            <ul className="vr-branches">
              {st.tried.map((t) => (
                <li key={t.branch} className={t.ok ? "is-chosen" : ""}>
                  <div className="vr-branch-head">
                    {t.ok ? <CheckCircle2 size={15} /> : <MinusCircle size={15} />}
                    <span>{t.name}</span>
                    {t.record && (
                      <span className="mc-caption">
                        {t.ok ? `record ${t.record}` : `closest record ${t.record}`}
                        {t.hits > 1 ? ` · ${t.hits} records matched` : ""}
                      </span>
                    )}
                    {!t.record && st.src && !t.ok && t.conds.length === 0 && <span className="mc-caption">no record to compare</span>}
                  </div>
                  {t.conds.length > 0 && <Conditions conds={t.conds} ctx={ctx} node={node} />}
                </li>
              ))}
              {!chosenTried && (
                <li className="is-chosen">
                  <div className="vr-branch-head">
                    <CheckCircle2 size={15} />
                    <span>{st.multi ? "Several records matched" : st.branch_name || "Otherwise"}</span>
                    {!st.multi && <span className="mc-caption">no branch above was true</span>}
                  </div>
                </li>
              )}
            </ul>
            <Route to={st.to} next={next} outcomes={outcomes} />
          </li>
        );
      })}
    </ol>
  );
}

// Class of Trade from each source, the vote, and the COT tree route.
export function CotDecision({ cot, ctx, outcomes, sourceName, fieldLabel, collapsed = false }) {
  const steps = <Trace steps={cot.steps} ctx={ctx} outcomes={outcomes} sourceName={sourceName} fieldLabel={fieldLabel} />;
  return (
    <>
      <div className="mc-table-wrap">
        <table className="mc-table vr-cot-table">
          <caption className="mc-sr-only">Class of Trade from each source</caption>
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col">Value</th>
              <th scope="col">After mapping</th>
              <th scope="col">Taken from</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(cot.sources).map(([k, s]) => (
              <tr key={k}>
                <th scope="row">{ctx.cotLabel[k]?.short || k}</th>
                <td className="is-wrapping">{s.value || "—"}</td>
                <td className="is-wrapping">{s.mapped || "—"}</td>
                <td className="is-wrapping">{ORIGIN[s.from] || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="vr-cot-sum">
        <span>
          Most common: <b>{cot.values.top || "none"}</b>
        </span>
        <span>
          Sources agreeing: <b>{cot.values.agree}</b> of {cot.values.count}
        </span>
        <span>
          Tie: <b>{cot.values.tie}</b>
        </span>
      </p>
      {collapsed ? (
        <details className="vr-route-box">
          <summary>Show every step ({cot.steps.length} {cot.steps.length === 1 ? "step" : "steps"})</summary>
          {steps}
        </details>
      ) : (
        steps
      )}
    </>
  );
}
