import * as THREE from "three";

/**
 * Builds a lightweight procedural TV bezel/housing behind an HTML Surface screen plane.
 */
export function createTvBezel(
  widthMeters: number,
  heightMeters: number,
  colorHex = 0x1e293b,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "html-surface-tv-bezel";
  const frameThick = Math.max(0.05, Math.min(widthMeters, heightMeters) * 0.045);
  const depth = 0.08;
  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.45,
    metalness: 0.35,
  });

  const backGeo = new THREE.BoxGeometry(
    widthMeters + frameThick * 2,
    heightMeters + frameThick * 2,
    depth,
  );
  const backMesh = new THREE.Mesh(backGeo, material);
  backMesh.position.z = -depth / 2 - 0.008;
  backMesh.castShadow = true;
  backMesh.receiveShadow = true;
  group.add(backMesh);

  const standHeight = Math.max(0.18, heightMeters * 0.25);
  const neckGeo = new THREE.BoxGeometry(widthMeters * 0.14, standHeight, 0.09);
  const neckMesh = new THREE.Mesh(neckGeo, material);
  neckMesh.position.set(0, -heightMeters / 2 - frameThick - standHeight / 2 + 0.02, -depth / 2);
  group.add(neckMesh);

  const footGeo = new THREE.BoxGeometry(widthMeters * 0.45, 0.04, 0.36);
  const footMesh = new THREE.Mesh(footGeo, material);
  footMesh.position.set(0, -heightMeters / 2 - frameThick - standHeight + 0.02, -0.04);
  footMesh.receiveShadow = true;
  group.add(footMesh);

  return group;
}

export function disposeObjectGroup(group: THREE.Group): void {
  const materials = new Set<THREE.Material>();
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        for (const mat of obj.material) materials.add(mat);
      } else {
        materials.add(obj.material);
      }
    }
  });
  for (const mat of materials) {
    mat.dispose();
  }
}
