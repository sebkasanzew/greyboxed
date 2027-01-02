import { bootstrapGame } from "./bootstrap";

void import("@greyboxed/runtime/touch-controls.css");

const root = document.querySelector<HTMLElement>("#app");
if (root === null) {
  throw new Error("Missing #app mount element");
}

await bootstrapGame(root);
