import type { TriggerKind, TriggerVolume } from "@greyboxed/contracts";
import { Mesh, MeshBasicMaterial } from "three";
import { buildPrimitiveGeometry, type ManagedVisual } from "./visual-factory";

const TRIGGER_COLOR_HEX: Readonly<Record<TriggerKind, number>> = {
  goal: 0x10b981,
  hazard: 0xef4444,
  checkpoint: 0x38bdf8,
};

const TRIGGER_OPACITY = 0.28;

export function createTriggerVisual(volume: TriggerVolume): ManagedVisual | undefined {
  if (volume.collider.shape === "trimesh") {
    return undefined;
  }
  const geometry = buildPrimitiveGeometry(volume.collider);
  const material = new MeshBasicMaterial({
    color: TRIGGER_COLOR_HEX[volume.kind],
    transparent: true,
    opacity: TRIGGER_OPACITY,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.set(volume.position.x, volume.position.y, volume.position.z);
  mesh.quaternion.set(volume.rotation.x, volume.rotation.y, volume.rotation.z, volume.rotation.w);
  return {
    root: mesh,
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
