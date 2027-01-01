import { bootstrapGame } from "../src/bootstrap";

const root = document.querySelector<HTMLElement>("#app");
if (root === null) {
  throw new Error("Missing #app mount element");
}

await bootstrapGame(root, {
  initialDevOpen: true,
  defaultLevelId: "courtyard",
});
