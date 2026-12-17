import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import App from "./App";
import { inApp } from "./commons/command";
import { applyTheme, savedTheme } from "./commons/theme";
import { loadBoards } from "./services/board/board";
import { migrateBoardImages } from "./services/board/boardImages";
import { disk, hydrateStore } from "./services/store/store";

// The window starts hidden so it never flashes the wrong theme before the UI is painted.
void hydrateStore()
  .then(() => {
    if (inApp()) loadBoards(disk);
    return migrateBoardImages();
  })
  .catch(() => {})
  .finally(() => {
    applyTheme(savedTheme()).catch(() => {});
    ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    );
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        try {
          void getCurrentWindow().show();
        } catch {
          // The preview has no Tauri window. The app still paints.
        }
      }),
    );
  });
