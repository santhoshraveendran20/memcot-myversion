import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./common.css";

const GAP = 6;
const EDGE = 12;

export default function Popover({
  anchorRef,
  align = "start",
  initialFocus = "first",
  className = "",
  onClose,
  children,
  ...rest
}) {
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [position, setPosition] = useState(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!anchorRef.current || !panel) return undefined;
    const place = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      let left = align === "end" ? rect.right - width : rect.left;
      if (left + width > window.innerWidth - EDGE) left = rect.right - width;
      left = Math.max(EDGE, left);
      const below = rect.bottom + GAP + height <= window.innerHeight - EDGE;
      const above = rect.top - GAP - height >= EDGE;
      const top = !below && above ? rect.top - GAP - height : rect.bottom + GAP;
      setPosition((p) => {
        const next = { top: top + window.scrollY, left: left + window.scrollX };
        return p && p.top === next.top && p.left === next.left ? p : next;
      });
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(panel);
    return () => observer?.disconnect();
  }, [anchorRef, align]);

  const isPlaced = position !== null;
  useEffect(() => {
    if (!isPlaced) return;
    const panel = panelRef.current;
    const target =
      initialFocus === "panel" ? panel : panel?.querySelector("button, a[href]") || panel;
    target?.focus();
  }, [isPlaced, initialFocus]);

  useEffect(() => {
    const handleMouseDown = (e) => {
      if (panelRef.current?.contains(e.target) || anchorRef.current?.contains(e.target)) return;
      if (e.target.closest?.(".mc-dd-portal")) return;
      onCloseRef.current();
    };
    const handleKeyUp = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onCloseRef.current();
      anchorRef.current?.focus();
    };
    const handleResize = () => onCloseRef.current();

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [anchorRef]);

  return createPortal(
    <div
      ref={panelRef}
      className={`mc-pop ${className}`}
      tabIndex={-1}
      style={position ? { top: position.top, left: position.left } : { visibility: "hidden" }}
      {...rest}
    >
      {children}
    </div>,
    document.body,
  );
}
