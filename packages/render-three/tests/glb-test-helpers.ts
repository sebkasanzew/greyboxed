import {
  entityId,
  IDENTITY_QUAT,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  type RenderFrame,
  radians,
  seconds,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import {
  AnimationClip,
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  LOD,
  Mesh,
  MeshStandardMaterial,
  NumberKeyframeTrack,
  type Object3D,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
} from "three";

export async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

export function makeLabeledMesh(name: string): {
  scene: Group;
  geometry: BoxGeometry;
  material: MeshStandardMaterial;
} {
  const scene = new Group();
  const geometry = new BoxGeometry(1, 1, 1);
  const material = new MeshStandardMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  scene.add(mesh);
  return { scene, geometry, material };
}

export function makeAnimatedScene(): {
  scene: Group;
  body: Mesh;
  clips: AnimationClip[];
} {
  const scene = new Group();
  const body = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  body.name = "body";
  scene.add(body);

  const idle = new AnimationClip("idle", 1, [
    new NumberKeyframeTrack("body.position[y]", [0, 1], [0, 2]),
  ]);
  const walk = new AnimationClip("walk", 1, [
    new NumberKeyframeTrack("body.position[x]", [0, 1], [0, 4]),
  ]);
  return { scene, body, clips: [idle, walk] };
}

export function makeSkinnedGlbScene(): { scene: Group; rootBone: Bone; childBone: Bone } {
  const scene = new Group();
  const rootBone = new Bone();
  rootBone.name = "root_bone";
  const childBone = new Bone();
  childBone.name = "child_bone";
  childBone.position.y = 1;
  rootBone.add(childBone);

  const geometry = new BoxGeometry(1, 2, 1);
  const count = geometry.attributes["position"]?.count ?? 0;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    skinWeights[i * 4] = 1;
  }
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute("skinWeight", new Float32BufferAttribute(skinWeights, 4));

  const skinned = new SkinnedMesh(geometry, new MeshStandardMaterial());
  skinned.name = "rigged_mesh";
  skinned.add(rootBone);
  skinned.bind(new Skeleton([rootBone, childBone]));
  scene.add(skinned);
  return { scene, rootBone, childBone };
}

export function makeBeaconFrame(
  t: number,
  dt: number,
  propZ: number,
  animation?: { readonly clip: string; readonly speed?: number; readonly loop?: boolean },
  lods?: { readonly lod1?: string; readonly lod2?: string },
): RenderFrame {
  return {
    tick: tick(t),
    alpha: 1,
    dtSeconds: seconds(dt),
    events: [],
    entities: [
      {
        id: PLAYER_ENTITY_ID,
        position: vec3Meters(0, 0.6, 0),
        velocity: vec3MetersPerSecond(0, 0, 0),
        rotation: IDENTITY_QUAT,
        visual: {
          shape: "capsule",
          halfHeight: PLAYER_CAPSULE_HALF_HEIGHT,
          radius: PLAYER_CAPSULE_RADIUS,
          colorHex: 0x38bdf8,
        },
        state: { kind: "player", grounded: true, lookYaw: radians(0), lookPitch: radians(0) },
      },
      {
        id: entityId("beacon"),
        position: vec3Meters(0, 0, propZ),
        velocity: vec3MetersPerSecond(0, 0, 0),
        rotation: IDENTITY_QUAT,
        visual: {
          shape: "glb",
          url: "/assets/props/beacon/beacon.glb",
          scale: vec3Meters(1, 1, 1),
          ...(lods !== undefined ? { lods } : {}),
        },
        state: { kind: "prop" },
        ...(animation !== undefined ? { animation } : {}),
      },
    ],
  };
}

export function findLod(root: Object3D): LOD | undefined {
  let found: LOD | undefined;
  root.traverse((node) => {
    if (node instanceof LOD) found = node;
  });
  return found;
}
