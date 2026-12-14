import type { ServerProviderApp } from "@t3tools/contracts";
import { BlocksIcon } from "lucide-react";
import { useState } from "react";

export function CodexAppIcon({
  app,
  theme,
}: {
  readonly app: ServerProviderApp;
  readonly theme: "light" | "dark";
}) {
  const src =
    theme === "dark" ? (app.iconUrlDark ?? app.iconUrl) : (app.iconUrl ?? app.iconUrlDark);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) {
    return <BlocksIcon aria-hidden="true" className="size-4 shrink-0 text-secondary-label" />;
  }
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      className="size-4 shrink-0 rounded-xs object-contain"
      onError={() => setFailedSrc(src)}
    />
  );
}
