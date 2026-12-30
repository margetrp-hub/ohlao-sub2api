import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BunkerApp, BunkerErrorBoundary } from "./BunkerApp";

const mount = document.querySelector<HTMLElement>("#bunker-app");
if (mount) {
  createRoot(mount).render(
    <StrictMode>
      <BunkerErrorBoundary>
        <BunkerApp />
      </BunkerErrorBoundary>
    </StrictMode>,
  );
}
