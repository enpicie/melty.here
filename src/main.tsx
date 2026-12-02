import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Events } from "./Events.tsx";
import "./styles/site.css";
import "./styles/views.css";
import "./styles/app.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Events />
  </StrictMode>,
);
