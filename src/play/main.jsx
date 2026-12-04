import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/caveat";
import "../styles/global.css";
import PlayApp from "./PlayApp.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <PlayApp />
  </StrictMode>,
);
