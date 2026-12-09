import { useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "~/lib/utils";

/** The accessible row and drag target stay mounted while expensive card controls are offscreen. */
export function SidebarCardContents({
  renderContents, cardHeight, titleGrows, title, children,
}: {
  renderContents: boolean;
  cardHeight: string;
  titleGrows: boolean;
  title: string;
  children: () => ReactNode;
}) {
  const [containsFocus, setContainsFocus] = useState(false);
  const visible = renderContents || containsFocus;
  return (
    <div
      className={cn(
        "relative z-10 px-(--sidebar-row-content-inset) py-(--sidebar-content-inset)",
        titleGrows ? "min-h-(--sidebar-card-height)" : "h-(--sidebar-card-height)",
      )}
      style={{ "--sidebar-card-height": cardHeight } as CSSProperties}
      onFocusCapture={() => setContainsFocus(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setContainsFocus(false);
      }}
    >
      {visible ? children() : <span data-sidebar-card-placeholder="" className="block truncate">{title}</span>}
    </div>
  );
}
