import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useBlocker, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Nav, NavItem, NavLink } from "reactstrap";
import {
  AlertTriangle, CheckCircle2, Columns3, CornerDownRight, Eraser, Eye, FilePlus2, Flag, GitFork, Lock, Pencil, PencilLine,
  Plus, Save, Send, Settings2, ShieldCheck, Tags, Trash2, Undo2, Workflow, XCircle, ZoomIn, ZoomOut,
} from "lucide-react";
import Layouts from "../Layouts/Layouts";
import HelpButton from "../../common/HelpButton";
import ConfirmModal from "../../common/ConfirmModal";
import AppModal from "../../common/AppModal";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import Popover from "../../common/Popover";
import TreeCanvas from "./TreeCanvas";
import NodeEditor from "./NodeEditor";
import OutcomesModal from "./OutcomesModal";
import CotExtras from "./CotExtras";
import ColumnMapping from "./ColumnMapping";
import { useCatalog, useCotSettings, useTree, useVersions } from "./actions";
import { createDraft, discardDraft, publishDraft, saveCotSettings, saveTree, validateDraft } from "../../../api/businessSetupApi";
import { errorStatus, errorText } from "../../../utils/errorText";
import { formatDateTime } from "../../../utils/formatDate";
import { notify } from "../../../utils/notify";
import { ACTIONS, AREAS, can } from "../../../utils/permissions";
import {
  buildCtx, clone, EMPTY, exitOf, JUMP, newAction, newRule, NODE, OUT, ownedBy, ownerOf, reachFrom,
  removeNodes, starterTree, toText, TREE_TABS, versionLabel,
} from "./treeModel";
import "./businessSetup.css";

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 1.3;

/**
 * Business setup (Admin), Version 7 design: the match rules and the Class of
 * Trade rules are decision trees of rule and action nodes that business users
 * build on the chart. Published versions are read-only; changes go into one
 * draft, are saved with "Save draft", and publishing makes the next version.
 * The Column mapping tab (MemCOT fields and each GPO's mapping) is saved
 * straight away and is not part of a version.
 * URL keeps the view: ?tree=cot&version=draft, ?tree=mapping
 */
export default function BusinessSetup() {
  const queryClient = useQueryClient();
  const { user } = useSelector((state) => state.auth);
  const canManage = can(user, AREAS.ADMIN, ACTIONS.MANAGE);
  const [searchParams, setSearchParams] = useSearchParams();
  const isMapping = searchParams.get("tree") === "mapping";
  const treeType = searchParams.get("tree") === "cot" ? "cot" : "match";
  const tab = TREE_TABS.find((t) => t.id === treeType);
  const [mapDirty, setMapDirty] = useState(false);

  const { data: catalog, isLoading: catalogLoading, isError: catalogError } = useCatalog();
  const { data: versions = [], isLoading: versionsLoading, isError: versionsError, refetch: refetchVersions } = useVersions();
  const draft = versions.find((v) => v.status === "Draft");
  const active = versions.find((v) => v.status === "Published");
  const version = searchParams.get("version") || (draft && canManage ? "draft" : active ? "active" : draft ? "draft" : null);
  const viewing =
    version === "draft" ? draft : version === "active" ? active : versions.find((v) => String(v.version_no) === String(version));
  const hasTree = !!viewing?.trees?.includes(treeType);
  const editable = canManage && viewing?.status === "Draft";

  const { data: treeData, isLoading: treeLoading, error: treeError } = useTree(treeType, version, hasTree && !isMapping);
  const { data: cotData } = useCotSettings(version, treeType === "cot" && !!viewing && !isMapping);
  const { data: publishedData } = useTree(treeType, "active", editable && !!active?.trees?.includes(treeType));
  const ctx = useMemo(() => (catalog ? buildCtx(catalog, treeType) : null), [catalog, treeType]);

  // Local copy being edited; saved with "Save draft".
  const [work, setWork] = useState(null);
  const serverTree = treeData?.tree;
  const serverCot = useMemo(() => (cotData ? { reason: cotData.reason, approval: cotData.approval, map: cotData.map } : null), [cotData]);
  useEffect(() => {
    setWork(serverTree ? { tree: clone(serverTree), cot: serverCot ? clone(serverCot) : null } : null);
  }, [serverTree, serverCot]);
  const tree = work?.tree?.tree_type === treeType ? work.tree : null;
  const treeDirty = !!(tree && serverTree && JSON.stringify(tree) !== JSON.stringify(serverTree));
  const cotDirty = !!(treeType === "cot" && work?.cot && serverCot && JSON.stringify(work.cot) !== JSON.stringify(serverCot));
  const dirty = editable && (treeDirty || cotDirty);

  const [openId, setOpenId] = useState(null);
  const [menu, setMenu] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [pending, setPending] = useState(null);
  const [showOutcomes, setShowOutcomes] = useState(false);
  const [zoom, setZoom] = useState(0.9);
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishNote, setPublishNote] = useState("");
  const [publishErrors, setPublishErrors] = useState([]);
  const anchorRef = useRef(null);

  const unsaved = dirty || mapDirty;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsaved && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return undefined;
    const stop = (e) => e.preventDefault();
    window.addEventListener("beforeunload", stop);
    return () => window.removeEventListener("beforeunload", stop);
  }, [dirty]);

  const guard = (next) => (unsaved ? setPending(() => next) : next());
  const change = useCallback((fn) => setWork((w) => {
    const t = clone(w.tree);
    fn(t);
    return { ...w, tree: t };
  }), []);

  const issues = useMemo(() => treeData?.issues || [], [treeData]);
  const errorNodes = useMemo(() => new Set(issues.filter((i) => i.severity === "error" && i.node).map((i) => i.node)), [issues]);
  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");

  const go = (params) =>
    guard(() => {
      setOpenId(null);
      setMenu(null);
      setSearchParams({ ...(treeType !== "match" ? { tree: treeType } : {}), ...(searchParams.get("version") ? { version: searchParams.get("version") } : {}), ...params });
    });

  const invalidateAll = () => queryClient.invalidateQueries({ queryKey: ["business-setup"] });

  // After publish or discard the draft is gone: show the active version, then forget the draft's cache.
  const toActive = () => {
    setOpenId(null);
    setSearchParams({ ...(treeType !== "match" ? { tree: treeType } : {}), version: "active" });
    setTimeout(() => {
      ["match", "cot"].forEach((t) => queryClient.removeQueries({ queryKey: ["business-setup", "tree", t, "draft"] }));
      queryClient.removeQueries({ queryKey: ["business-setup", "cot-settings", "draft"] });
      invalidateAll();
    }, 0);
  };

  const run = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const handleSave = () =>
    run(async () => {
      try {
        if (treeDirty) {
          const saved = await saveTree(treeType, work.tree);
          queryClient.setQueryData(["business-setup", "tree", treeType, version], saved);
        }
        if (cotDirty) {
          const savedCot = await saveCotSettings(work.cot);
          queryClient.setQueryData(["business-setup", "cot-settings", version], savedCot);
        }
        const fresh = queryClient.getQueryData(["business-setup", "tree", treeType, version]);
        const n = fresh?.summary?.errors || 0;
        if (n) notify.warning("Draft saved", `${n} problem${n === 1 ? "" : "s"} to fix before you publish.`);
        else notify.success("Draft saved", "Publish when you're ready.");
        queryClient.invalidateQueries({ queryKey: ["business-setup", "versions"] });
      } catch (err) {
        notify.error("Couldn't save the draft", errorText(err, "Please try again."));
      }
    });

  const handleUndo = () => {
    setWork({ tree: clone(serverTree), cot: serverCot ? clone(serverCot) : null });
    setOpenId(null);
    notify.info("Changes discarded");
  };

  const handleCreateDraft = () =>
    run(async () => {
      try {
        const res = await createDraft(null);
        notify.success("Draft created", res.message);
        setOpenId(null);
        setSearchParams({ ...(treeType !== "match" ? { tree: treeType } : {}), version: "draft" });
        invalidateAll();
      } catch (err) {
        notify.error("Couldn't create a draft", errorText(err, "Please try again."));
      }
    });

  const handleDiscardDraft = async () => {
    try {
      await discardDraft();
      notify.success("Draft discarded", "The published version is unchanged.");
      setConfirm(null);
      setWork(null);
      toActive();
    } catch (err) {
      setConfirm(null);
      notify.error("Couldn't discard the draft", errorText(err, "Please try again."));
    }
  };

  const handleValidate = () =>
    run(async () => {
      try {
        const res = await validateDraft();
        const e = res.trees.reduce((n, t) => n + t.summary.errors, 0);
        if (res.ready_to_publish) notify.success("Ready to publish", "Both trees pass every check.");
        else if (!res.trees.length) notify.warning("Nothing to publish", "The draft has no trees yet.");
        else notify.error(`${e} problem${e === 1 ? "" : "s"} to fix`, "See Fix before publishing on each tree.");
        queryClient.invalidateQueries({ queryKey: ["business-setup", "tree"] });
      } catch (err) {
        notify.error("Couldn't check the draft", errorText(err, "Please try again."));
      }
    });

  const handlePublish = () =>
    run(async () => {
      try {
        const res = await publishDraft(publishNote.trim() || null);
        notify.success(`Version ${res.version.version_no} published`, "New batches use it; running batches keep their version.");
        setPublishing(false);
        setPublishNote("");
        setPublishErrors([]);
        setWork(null);
        toActive();
      } catch (err) {
        const detail = err?.response?.data?.detail;
        if (errorStatus(err) === 422 && detail?.trees) {
          setPublishErrors(detail.trees.flatMap((t) => t.issues.filter((i) => i.severity === "error").map((i) => ({ ...i, tree: t.tree_type }))));
        } else {
          notify.error("Couldn't publish", errorText(err, "Please try again."));
        }
      }
    });

  const handleStartTree = () =>
    run(async () => {
      try {
        const saved = await saveTree(treeType, starterTree(treeType));
        queryClient.setQueryData(["business-setup", "tree", treeType, version], saved);
        await queryClient.invalidateQueries({ queryKey: ["business-setup", "versions"] });
        notify.success(`${tab.label} started`, "Add the first node.");
      } catch (err) {
        notify.error("Couldn't start the tree", errorText(err, "Please try again."));
      }
    });

  // ---------- chart menus (same choices as the Version 7 design) ----------

  const openMenu = ({ mode, key, anchor }) => {
    anchorRef.current = anchor;
    setMenu({ mode, key });
  };

  const menuSections = () => {
    if (!menu || !tree) return [];
    const [pid, bid] = menu.key === "root" ? [null, null] : menu.key.split("|");
    const P = pid ? tree.nodes[pid] : null;
    const b = P ? exitOf(P, bid) : null;
    const cur = b ? b.to : tree.root ? NODE(tree.root) : EMPTY();

    const setRoute = (to) => {
      const owned = cur.t === "node" ? ownedBy(tree, cur.id) : new Set();
      const apply = () =>
        change((t) => {
          if (owned.size && !(to.t === "node" && to.id === cur.id)) removeNodes(t, owned);
          if (pid) exitOf(t.nodes[pid], bid).to = to;
          else t.root = to.id;
        });
      if (owned.size && !(to.t === "node" && owned.has(to.id))) {
        setConfirm({
          title: `Replace ${owned.size} node${owned.size > 1 ? "s" : ""}?`,
          message: `This removes ${[...owned].map((id) => `"${tree.nodes[id].name}"`).join(", ")} from the tree.`,
          confirmLabel: "Replace",
          onConfirm: () => {
            apply();
            setConfirm(null);
          },
        });
      } else apply();
    };

    const add = (type, insert) => {
      const keep = insert ? (b ? b.to : NODE(tree.root)) : cur.t === "empty" ? null : cur;
      const node = type === "rule" ? newRule(ctx, tree, "New rule", P ? P.src : undefined, keep) : newAction(ctx, tree, "New action", keep);
      change((t) => {
        t.nodes[node.id] = node;
        if (pid) exitOf(t.nodes[pid], bid).to = NODE(node.id);
        else t.root = node.id;
      });
      setOpenId(node.id);
      if (insert) notify.success("Node inserted", `What came after it now follows "${type === "rule" ? "Otherwise" : "Then"}".`);
    };

    const ins = menu.mode === "insert";
    const owned = cur.t === "node" ? ownedBy(tree, cur.id) : new Set();
    const jumps = P
      ? Object.values(tree.nodes).filter((n) => n.id !== P.id && !reachFrom(tree, n.id).has(P.id) && !(cur.t === "node" && owned.has(n.id)))
      : [];
    return [
      {
        title: ins ? "Insert above the next node" : cur.t === "node" ? "Put a new node here" : "Add a node here",
        items: [
          { label: "Rule node: check conditions", icon: GitFork, fn: () => add("rule", ins) },
          { label: "Action node: change the record", icon: PencilLine, fn: () => add("action", ins) },
        ],
      },
      ...(ins
        ? []
        : [
            {
              title: "End with an outcome",
              items: [
                ...tree.outcomes.map((o) => ({ label: o.name, dot: o.color, current: cur.t === "out" && cur.id === o.id, fn: () => setRoute(OUT(o.id)) })),
                { label: "Manage outcomes…", icon: Settings2, fn: () => setShowOutcomes(true) },
              ],
            },
            {
              title: "Go to an existing node",
              items: jumps.map((n) => ({ label: n.name, icon: CornerDownRight, current: cur.t === "jump" && cur.id === n.id, fn: () => setRoute(JUMP(n.id)) })),
            },
            ...(P && cur.t !== "empty" ? [{ title: "", items: [{ label: "Clear this route", icon: Eraser, danger: true, fn: () => setRoute(EMPTY()) }] }] : []),
          ]),
      ...(menu.mode === "branch" && P ? [{ title: "", items: [{ label: `Edit "${P.name}"`, icon: Pencil, fn: () => setOpenId(P.id) }] }] : []),
    ].filter((s) => s.items.length);
  };

  // ---------- deleting from the editor ----------

  const deleteNode = (id) => {
    const n = tree.nodes[id];
    const own = ownedBy(tree, id);
    const first = n.type === "rule" ? n.other?.to || EMPTY() : n.then?.to || EMPTY();
    const keepable = first.t !== "node";
    setConfirm({
      title: `Delete "${n.name}"?`,
      message:
        own.size > 1
          ? `This also removes ${own.size - 1} node${own.size > 2 ? "s" : ""} below it. The route that led here will need a new end.`
          : `The route that led here will ${keepable && first.t !== "empty" ? `go to ${toText(tree, first)}` : "need a new end"} instead.`,
      confirmLabel: "Delete",
      onConfirm: () => {
        change((t) => {
          const owner = ownerOf(t, id);
          const ids = ownedBy(t, id);
          removeNodes(t, ids);
          if (owner && !owner.root && ids.size === 1 && keepable) exitOf(t.nodes[owner.n.id], owner.b.id).to = first;
        });
        setOpenId(null);
        setConfirm(null);
        notify.info(`"${n.name}" deleted`, "Save the draft to keep it.");
      },
    });
  };

  const deleteBranch = (nodeId, i) => {
    const b = tree.nodes[nodeId].branches[i];
    const own = b.to.t === "node" ? ownedBy(tree, b.to.id) : new Set();
    const apply = () =>
      change((t) => {
        if (own.size) removeNodes(t, own);
        t.nodes[nodeId].branches.splice(i, 1);
      });
    if (own.size) {
      setConfirm({
        title: `Delete branch "${b.name}"?`,
        message: `It also removes ${[...own].map((x) => `"${tree.nodes[x].name}"`).join(", ")}, which only this branch leads to.`,
        confirmLabel: "Delete branch",
        onConfirm: () => {
          apply();
          setConfirm(null);
        },
      });
    } else apply();
  };

  useEffect(() => {
    if (openId && tree && !tree.nodes[openId]) setOpenId(null);
  }, [openId, tree]);

  const loading = catalogLoading || versionsLoading;
  const loadFailed = catalogError || versionsError;
  const viewingLabel = viewing ? (viewing.status === "Draft" ? "draft" : viewing.status === "Published" ? "active" : String(viewing.version_no)) : "";
  const nextNo = Math.max(0, ...versions.map((v) => v.version_no || 0)) + 1;

  return (
    <Layouts>
      <div className="mc-page bs-root">
        <div className="mc-page-head">
          <div className="mc-page-titles">
            <h1 className="bs-title">
              Business setup <HelpButton topic="setup" />
            </h1>
            <p className="mc-page-subtitle">
              Rules the back end uses to match records with each data source and assign Class of Trade.
              {active && ` Version ${active.version_no} published ${formatDateTime(active.published_at)} by ${active.published_by}.`}
            </p>
          </div>
          {active && (
            <div className="mc-page-actions">
              <span className="mc-chip mc-chip--ok">
                <CheckCircle2 size={14} /> Rules version {active.version_no} · active
              </span>
            </div>
          )}
        </div>

        {loading && <div className="mc-card"><div className="mc-card-body"><LoadingSkeleton rows={4} /></div></div>}

        {loadFailed && (
          <div className="mc-card">
            <EmptyState icon={AlertTriangle} title="Couldn't load Business setup" text="Check that the API is running, then try again." action={<button type="button" className="mc-btn mc-btn-secondary" onClick={() => refetchVersions()}>Try again</button>} />
          </div>
        )}

        {!loading && !loadFailed && !versions.length && (
          <div className="mc-card">
            <EmptyState
              icon={Workflow}
              title="No rules yet"
              text={canManage ? "Create a draft to build the first decision tree." : "An admin has not set up any rules yet."}
              action={canManage && <button type="button" className="mc-btn mc-btn-primary" onClick={handleCreateDraft} disabled={busy}><FilePlus2 size={16} /> Create draft</button>}
            />
          </div>
        )}

        {!loading && !loadFailed && versions.length > 0 && ctx && (
          <>
            {!isMapping && (
            <div className="mc-card bs-versionbar">
              <div className="bs-versionbar-main">
                <label className="mc-field-label" htmlFor="bs-version">Showing</label>
                <select id="bs-version" className="mc-input bs-version-select" value={viewingLabel} onChange={(e) => go({ version: e.target.value })}>
                  {versions.map((v) => (
                    <option key={v.version_id} value={v.status === "Draft" ? "draft" : v.status === "Published" ? "active" : String(v.version_no)}>
                      {versionLabel(v)}
                    </option>
                  ))}
                </select>
                {viewing && (
                  <span className={`mc-chip ${viewing.status === "Draft" ? "mc-chip--warn" : viewing.status === "Published" ? "mc-chip--ok" : "mc-chip--neutral"}`}>
                    {viewing.status === "Draft" ? <Pencil size={13} /> : viewing.status === "Published" ? <CheckCircle2 size={13} /> : <Lock size={13} />}
                    {viewing.status}
                  </span>
                )}
                {viewing && (
                  <span className="mc-caption">
                    {viewing.status === "Draft"
                      ? `Started by ${viewing.created_by} on ${formatDateTime(viewing.created_at)}`
                      : `Published by ${viewing.published_by} on ${formatDateTime(viewing.published_at)}`}
                    {viewing.note ? ` · ${viewing.note}` : ""}
                  </span>
                )}
              </div>
              {canManage && (
                <div className="bs-versionbar-actions">
                  {!draft && (
                    <button type="button" className="mc-btn mc-btn-primary" onClick={handleCreateDraft} disabled={busy}>
                      <FilePlus2 size={16} /> Create draft
                    </button>
                  )}
                  {draft && viewing?.status !== "Draft" && (
                    <button type="button" className="mc-btn mc-btn-secondary" onClick={() => go({ version: "draft" })}>
                      <Pencil size={16} /> Open draft
                    </button>
                  )}
                  {draft && viewing?.status === "Draft" && (
                    <>
                      <button type="button" className="mc-btn mc-btn-ghost" onClick={() => setConfirm({ title: "Discard the draft?", message: "All changes in the draft are lost. The published version stays as it is.", confirmLabel: "Discard draft", onConfirm: handleDiscardDraft })} disabled={busy}>
                        <Trash2 size={16} /> Discard draft
                      </button>
                      <button type="button" className="mc-btn mc-btn-secondary" onClick={handleValidate} disabled={busy || dirty} title={dirty ? "Save the draft first" : undefined}>
                        <ShieldCheck size={16} /> Check draft
                      </button>
                      <button type="button" className="mc-btn mc-btn-primary" onClick={() => { setPublishErrors([]); setPublishing(true); }} disabled={busy || dirty} title={dirty ? "Save the draft first" : undefined}>
                        <Send size={16} /> Publish version {nextNo}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            )}

            {!isMapping && viewing && viewing.status !== "Draft" && (
              <div className="mc-banner mc-banner--info">
                <Eye size={18} />
                <div className="mc-banner-body">
                  <b>View only</b>
                  <span>
                    {viewing.status === "Published" ? "This is the version new batches use." : "This version is retired; batches that ran on it keep it."}{" "}
                    {canManage ? (draft ? "Open the draft to change rules." : "Create a draft to change rules.") : "Your role can view rules but not change them."}
                  </span>
                </div>
              </div>
            )}

            <div className="mc-card bs-tabcard">
              <Nav className="bs-tabs" role="tablist" aria-label="Business setup">
                {[{ id: "mapping", label: "Column mapping" }, ...TREE_TABS].map((t) => {
                  const current = isMapping ? t.id === "mapping" : t.id === treeType;
                  return (
                    <NavItem key={t.id} role="presentation">
                      <NavLink tag="button" type="button" role="tab" active={current} aria-selected={current} onClick={() => !current && go({ tree: t.id })}>
                        {t.id === "mapping" ? <Columns3 size={17} /> : t.id === "match" ? <Workflow size={17} /> : <Tags size={17} />}
                        {t.label}
                      </NavLink>
                    </NavItem>
                  );
                })}
              </Nav>

              {isMapping ? (
                <div className="bs-tabbody">
                  <ColumnMapping canManage={canManage} onDirtyChange={setMapDirty} />
                </div>
              ) : (
              <div className="bs-tabbody">
                <div className="mc-banner mc-banner--info">
                  {treeType === "cot" ? <Tags size={18} /> : <Workflow size={18} />}
                  <div className="mc-banner-body">
                    <b>{tab.title}</b>
                    <span>{tab.body}</span>
                  </div>
                </div>

                {hasTree && treeLoading && <LoadingSkeleton rows={5} />}

                {viewing && !hasTree && (
                  <EmptyState
                    icon={GitFork}
                    title={`No ${tab.label.toLowerCase()} in this version`}
                    text={editable ? "Start the tree, then add its first node." : "Nothing has been set up here yet."}
                    action={editable && <button type="button" className="mc-btn mc-btn-primary" onClick={handleStartTree} disabled={busy}><Plus size={16} /> Start this tree</button>}
                  />
                )}

                {treeError && <EmptyState icon={AlertTriangle} title="Couldn't load the tree" text={errorText(treeError, "Please try again.")} />}

                {hasTree && tree && (
                  <>
                    <section className="mc-card">
                      <div className="mc-card-head">
                        <div className="mc-card-head-titles">
                          <h2 className="bs-card-title">{tab.card}</h2>
                          <span className="mc-caption">{editable ? "Select a node to edit it, a branch label to change where it goes, or + to add a node." : "Select a node to see its rules."}</span>
                        </div>
                        <div className="mc-card-head-end">
                          <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" onClick={() => setShowOutcomes(true)}>
                            <Flag size={15} /> Outcomes
                          </button>
                        </div>
                      </div>
                      <div className="mc-card-body">
                        <div className="bs-tools">
                          <span className="mc-caption">
                            {Object.keys(tree.nodes).length} node{Object.keys(tree.nodes).length === 1 ? "" : "s"} · {tree.outcomes.length} outcomes
                          </span>
                          <div className="bs-zoom" role="group" aria-label="Zoom">
                            <button type="button" className="mc-icon-btn" disabled={zoom <= ZOOM_MIN} onClick={() => setZoom((z) => Math.max(ZOOM_MIN, Math.round((z - 0.1) * 10) / 10))} aria-label="Zoom out">
                              <ZoomOut size={17} />
                            </button>
                            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" onClick={() => setZoom(1)} aria-label="Reset zoom">
                              {Math.round(zoom * 100)}%
                            </button>
                            <button type="button" className="mc-icon-btn" disabled={zoom >= ZOOM_MAX} onClick={() => setZoom((z) => Math.min(ZOOM_MAX, Math.round((z + 0.1) * 10) / 10))} aria-label="Zoom in">
                              <ZoomIn size={17} />
                            </button>
                          </div>
                        </div>
                        <div className={`bs-stage${openId ? " has-ed" : ""}`}>
                          <TreeCanvas
                            tree={tree}
                            ctx={ctx}
                            published={editable ? publishedData?.tree : null}
                            selectedId={openId}
                            errorNodes={errorNodes}
                            zoom={zoom}
                            readOnly={!editable}
                            startText={tab.start}
                            centerKey={`${treeType}-${viewingLabel}`}
                            onOpenNode={(id) => setOpenId(id)}
                            onMenu={openMenu}
                          />
                          {openId && tree.nodes[openId] && (
                            <NodeEditor
                              key={openId}
                              tree={tree}
                              ctx={ctx}
                              nodeId={openId}
                              readOnly={!editable}
                              issues={issues.filter((i) => i.node === openId)}
                              onChange={change}
                              onDeleteNode={deleteNode}
                              onDeleteBranch={deleteBranch}
                              onClose={() => setOpenId(null)}
                            />
                          )}
                        </div>
                        <ul className="bs-legend" aria-label="Legend">
                          <li><span className="bs-pill bs-pill--rule">◇</span>Rule node</li>
                          <li><span className="bs-pill bs-pill--action">=</span>Action node</li>
                          <li><span className="bs-pill bs-pill--jump"><CornerDownRight size={11} /></span>Go to another node</li>
                          {editable && <li><span className="bs-tag">Changed</span>Not published yet</li>}
                        </ul>
                      </div>
                    </section>

                    {(errors.length > 0 || warnings.length > 0 || dirty) && (
                      <div className="bs-msgs">
                        {dirty && <p className="mc-caption">Save the draft to check your latest changes.</p>}
                        {errors.length > 0 && (
                          <div className="mc-banner mc-banner--err" role="alert">
                            <XCircle size={18} />
                            <div className="mc-banner-body">
                              <b>Fix before publishing</b>
                              <ul className="bs-msg-list">
                                {errors.slice(0, 8).map((i, k) => (
                                  <li key={k}>
                                    {i.node && tree.nodes[i.node] ? (
                                      <button type="button" className="bs-link" onClick={() => setOpenId(i.node)}>{i.message}</button>
                                    ) : (
                                      i.message
                                    )}
                                  </li>
                                ))}
                                {errors.length > 8 && <li>…and {errors.length - 8} more</li>}
                              </ul>
                            </div>
                          </div>
                        )}
                        {warnings.length > 0 && (
                          <div className="mc-banner mc-banner--warn">
                            <AlertTriangle size={18} />
                            <div className="mc-banner-body">
                              <b>Check this</b>
                              <ul className="bs-msg-list">
                                {warnings.map((i, k) => (
                                  <li key={k}>{i.message}</li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {treeType === "cot" && work?.cot && (
                      <CotExtras settings={work.cot} ctx={ctx} readOnly={!editable} onChange={(cot) => setWork((w) => ({ ...w, cot }))} />
                    )}
                  </>
                )}
              </div>
              )}
            </div>
          </>
        )}
      </div>

      {dirty && !isMapping && (
        <div className="bs-savebar" role="region" aria-label="Unsaved changes">
          <span>
            <b>Unsaved changes</b> in the draft {treeType === "cot" ? "Class of Trade tree" : "decision tree"}.
          </span>
          <div className="bs-savebar-actions">
            <button type="button" className="mc-btn mc-btn-secondary" onClick={handleUndo} disabled={busy}>
              <Undo2 size={16} /> Discard changes
            </button>
            <button type="button" className="mc-btn mc-btn-primary" onClick={handleSave} disabled={busy}>
              <Save size={16} /> {busy ? "Saving…" : "Save draft"}
            </button>
          </div>
        </div>
      )}

      {ctx?.cot && (
        <datalist id="bs-cot-classes">
          {ctx.cotClasses.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      )}

      {menu && (
        <Popover anchorRef={anchorRef} className="mc-pop--menu bs-menu" onClose={() => setMenu(null)} role="menu">
          {menuSections().map((s, si) => (
            <div key={si} className="bs-menu-sec">
              {si > 0 && <div className="mc-divider" role="separator" />}
              {s.title && <div className="bs-menu-title" aria-hidden="true">{s.title}</div>}
              {s.items.map((it, k) => {
                const Icon = it.icon;
                return (
                  <button
                    key={k}
                    type="button"
                    role="menuitem"
                    className={`mc-menu-item${it.danger ? " bs-danger" : ""}`}
                    aria-current={it.current || undefined}
                    onClick={() => {
                      setMenu(null);
                      it.fn();
                    }}
                  >
                    {it.dot ? <span className={`bs-dot bs-dot--${it.dot}`} aria-hidden="true" /> : Icon ? <Icon size={15} /> : null}
                    <span>{it.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </Popover>
      )}

      {showOutcomes && tree && (
        <OutcomesModal tree={tree} ctx={ctx} readOnly={!editable} onChange={change} onClose={() => setShowOutcomes(false)} />
      )}

      {confirm && (
        <ConfirmModal
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.confirmLabel}
          danger
          onClose={() => setConfirm(null)}
          onConfirm={confirm.onConfirm}
        />
      )}

      {publishing && (
        <AppModal
          title={`Publish version ${nextNo}`}
          busy={busy}
          onClose={() => setPublishing(false)}
          footer={
            <>
              <button type="button" className="mc-btn mc-btn-secondary" onClick={() => setPublishing(false)} disabled={busy}>Cancel</button>
              <button type="button" className="mc-btn mc-btn-primary" onClick={handlePublish} disabled={busy}>
                {busy ? "Publishing…" : `Publish version ${nextNo}`}
              </button>
            </>
          }
        >
          <div className="mc-form">
            <p>New batches will use these rules. Batches already running keep the version they started with.</p>
            <div className="mc-field">
              <label className="mc-field-label" htmlFor="bs-publish-note">What changed (optional)</label>
              <input id="bs-publish-note" className="mc-input" value={publishNote} maxLength={200} onChange={(e) => setPublishNote(e.target.value)} placeholder="e.g. Name similarity lowered to 75%" autoFocus />
            </div>
            {publishErrors.length > 0 && (
              <div className="mc-banner mc-banner--err">
                <AlertTriangle size={18} />
                <div className="mc-banner-body">
                  <b>Fix these before publishing</b>
                  <ul className="bs-msg-list">
                    {publishErrors.map((i, n) => (
                      <li key={n}>
                        {TREE_TABS.find((t) => t.id === i.tree)?.label}: {i.message}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </AppModal>
      )}

      {pending && (
        <ConfirmModal
          title="Discard unsaved changes?"
          message={mapDirty ? "You changed the column mapping but did not save it." : "You changed the draft but did not save it."}
          confirmLabel="Discard changes"
          danger
          onClose={() => setPending(null)}
          onConfirm={() => {
            const next = pending;
            setPending(null);
            setWork(serverTree ? { tree: clone(serverTree), cot: serverCot ? clone(serverCot) : null } : null);
            setMapDirty(false);
            next();
          }}
        />
      )}

      {blocker.state === "blocked" && (
        <ConfirmModal
          title="Leave without saving?"
          message={`You have unsaved changes in the ${mapDirty ? "column mapping" : "draft"}. If you leave now they are lost.`}
          confirmLabel="Discard and leave"
          danger
          onClose={() => blocker.reset()}
          onConfirm={() => blocker.proceed()}
        />
      )}
    </Layouts>
  );
}
