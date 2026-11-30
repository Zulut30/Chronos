import { useState, type CSSProperties, type ReactNode } from "react";

/**
 * The accessible row and drag target stay mounted while expensive card controls are offscreen.
 * The host's card box (class and height variable) is kept, so the placeholder holds the same height.
 */
export function SidebarCardContents({
  renderContents, title, className, style, children,
}: {
  renderContents: boolean;
  title: string;
  className: string;
  style?: CSSProperties;
  children: () => ReactNode;
}) {
  const [containsFocus, setContainsFocus] = useState(false);
  const visible = renderContents || containsFocus;
  return (
    <div
      className={className}
      style={style}
      onFocusCapture={() => setContainsFocus(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setContainsFocus(false);
      }}
    >
      {visible ? children() : <span data-sidebar-card-placeholder="" className="block truncate">{title}</span>}
    </div>
  );
}
