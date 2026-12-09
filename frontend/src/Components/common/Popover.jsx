import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./common.css";

const GAP = 6;
const EDGE = 12;

/**
 * Floating panel under a button: help callouts, the notifications list and the
 * account menu. Closes on an outside click or Escape (focus returns to the
 * button). Rendered into <body>, so a scrolling parent or a dialog never clips it.
 *
 * Props:
 *   anchorRef     - ref of the button it belongs to
 *   align         - "start" (left edges line up) or "end" (right edges line up)
 *   initialFocus  - "first" focuses the first button/link, "panel" the panel itself
 *   onClose       - called when it should close
 */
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

  // Place under the anchor; keep it inside the window.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    const rect = anchor.getBoundingClientRect();
    const width = panel.offsetWidth;
    let left = align === "end" ? rect.right - width : rect.left;
    if (left + width > window.innerWidth - EDGE) left = rect.right - width;
    left = Math.max(EDGE, left);
    setPosition({
      top: rect.bottom + window.scrollY + GAP,
      left: left + window.scrollX,
    });
  }, [anchorRef, align]);

  // Move focus into the panel once it is placed.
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
      onCloseRef.current();
    };
    // Escape on keyup, in the capture phase: reactstrap's Modal closes on keyup,
    // so catching it first closes only the popover, not a dialog behind it.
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
