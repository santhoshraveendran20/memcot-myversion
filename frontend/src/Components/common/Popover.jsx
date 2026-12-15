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
