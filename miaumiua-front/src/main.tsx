import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { vigilarAvisoMaps } from "./lib/maps-auth.mjs";
import "./index.css";

vigilarAvisoMaps(document.body);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch((error) => {
    console.warn("[sw]", error);
  });
}

createRoot(document.getElementById("root")!).render(<App />);
