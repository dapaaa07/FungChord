import { render } from "solid-js/web";
import App from "./App";
import { OsdLyricsWindow } from "./components/OsdLyricsWindow";
import "./styles/astra.css";

const isOsdMode = new URLSearchParams(window.location.search).get("mode") === "osd";

render(
  () => (isOsdMode ? <OsdLyricsWindow /> : <App />),
  document.getElementById("root") as HTMLElement
);
