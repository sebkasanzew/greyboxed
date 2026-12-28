import { init } from "@dimforge/rapier3d-deterministic-compat";
import type { PhysicsAdapterIdentity } from "@greyboxed/contracts";

export const RAPIER_ADAPTER_IDENTITY: PhysicsAdapterIdentity = {
  id: "rapier3d-deterministic",
  version: "0.21.0",
};

let initPromise: Promise<void> | undefined;

export function initRapier(): Promise<void> {
  if (initPromise === undefined) {
    initPromise = init();
  }
  return initPromise;
}
