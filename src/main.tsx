import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

// Font dimuat lebih dulu: dipakai UI sekaligus dilukis ke tekstur mobil dan papan sirkuit.
const fonts = ["500 20px", "600 20px", "700 40px", "italic 700 40px"].map((f) => document.fonts.load(`${f} "Chakra Petch"`).catch(() => []));
const patience = new Promise((r) => setTimeout(r, 2000));

void Promise.race([Promise.all(fonts), patience]).then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
});
