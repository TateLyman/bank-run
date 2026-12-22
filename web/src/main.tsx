import "@fontsource-variable/besley/wght.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

sessionStorage.removeItem("again"); // see index.html
createRoot(document.getElementById("root")!).render(<App />);
