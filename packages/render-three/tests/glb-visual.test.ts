import { DEFAULT_LEVEL_CONFIG, type LevelConfig } from "@greyboxed/contracts";
import { AnimationMixer, Group, SkinnedMesh } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import { describe, expect, it, vi } from "vitest";
import { GLTFAssetLoader, type GlbSceneLoader, type LoadedGlbAsset, ThreeSceneView } from "../src";
import {
  findLod,
  flushMicrotasks,
  makeAnimatedScene,
  makeBeaconFrame,
  makeLabeledMesh,
  makeSkinnedGlbScene,
} from "./glb-test-helpers";

describe("GLB multi-LOD switching", () => {
  it("switches LOD levels at 5m, 18m, and 35m and disposes all levels once", async () => {
    const lod0 = makeLabeledMesh("lod0");
    const lod1 = makeLabeledMesh("lod1");
    const lod2 = makeLabeledMesh("lod2");
    const disposals = [
      vi.spyOn(lod0.geometry, "dispose"),
      vi.spyOn(lod1.geometry, "dispose"),
      vi.spyOn(lod2.geometry, "dispose"),
    ];
    const assets: Record<string, LoadedGlbAsset> = {
      "/assets/props/beacon/beacon.glb": { scene: lod0.scene, animations: [] },
      "/assets/props/beacon/beacon.lod1.glb": { scene: lod1.scene, animations: [] },
      "/assets/props/beacon/beacon.lod2.glb": { scene: lod2.scene, animations: [] },
    };
    const loader: GlbSceneLoader = {
      loadScene: (url) => Promise.resolve(assets[url]?.scene ?? new Group()),
      loadAsset: (url) => {
        const asset = assets[url];
        return asset !== undefined ? Promise.resolve(asset) : Promise.reject(new Error(url));
      },
    };
    const lods = {
      lod1: "/assets/props/beacon/beacon.lod1.glb",
      lod2: "/assets/props/beacon/beacon.lod2.glb",
    };

    const view = new ThreeSceneView(DEFAULT_LEVEL_CONFIG, loader);
    view.applyFrame(makeBeaconFrame(1, 0.016, 10, undefined, lods));
    await flushMicrotasks();

    const lodNode = findLod(view.scene);
    expect(lodNode).toBeDefined();
    expect(lodNode?.levels.map((level) => level.distance)).toEqual([0, 12, 28]);

    // Camera is at (0, 7.1, 10); place prop to hit ~7m, ~18m, and ~35m distances
    view.applyFrame(makeBeaconFrame(2, 0.016, 10, undefined, lods));
    expect(lodNode?.getCurrentLevel()).toBe(0);
    expect(lod0.scene.visible).toBe(true);
    expect(lod1.scene.visible).toBe(false);

    view.applyFrame(makeBeaconFrame(3, 0.016, -6.5, undefined, lods));
    expect(lodNode?.getCurrentLevel()).toBe(1);
    expect(lod1.scene.visible).toBe(true);
    expect(lod2.scene.visible).toBe(false);

    view.applyFrame(makeBeaconFrame(4, 0.016, -24.2, undefined, lods));
    expect(lodNode?.getCurrentLevel()).toBe(2);
    expect(lod2.scene.visible).toBe(true);

    view.dispose();
    for (const spy of disposals) {
      expect(spy).toHaveBeenCalledOnce();
    }
  });
});

describe("GLB AnimationMixer playback and SkeletonUtils cloning", () => {
  it("drives clip playback, speed, crossfades, LoopOnce, unknown clips, fade-out, and uncacheRoot", async () => {
    const { scene, body, clips } = makeAnimatedScene();
    const stopSpy = vi.spyOn(AnimationMixer.prototype, "stopAllAction");
    const uncacheSpy = vi.spyOn(AnimationMixer.prototype, "uncacheRoot");
    const loader: GlbSceneLoader = {
      loadScene: () => Promise.resolve(scene),
      loadAsset: () => Promise.resolve({ scene, animations: clips }),
    };
    const view = new ThreeSceneView(DEFAULT_LEVEL_CONFIG, loader);

    view.applyFrame(makeBeaconFrame(1, 0.016, 0, { clip: "idle", speed: 2 }));
    await flushMicrotasks();

    // Advance 0.25s at speed 2 => 0.5s into 1s idle clip => body.position.y === 1.0
    view.applyFrame(makeBeaconFrame(2, 0.25, 0, { clip: "idle", speed: 2 }));
    expect(body.position.y).toBeCloseTo(1, 2);

    // Unknown clip name is a graceful no-op without throwing
    view.applyFrame(makeBeaconFrame(3, 0.016, 0, { clip: "missing_clip" }));

    // Crossfade to walk clip with loop: false (LoopOnce + clampWhenFinished)
    view.applyFrame(makeBeaconFrame(4, 0.075, 0, { clip: "walk", loop: false }));
    expect(body.position.x).toBeGreaterThan(0);
    expect(body.position.y).toBeGreaterThan(0);
    view.applyFrame(makeBeaconFrame(5, 1.2, 0, { clip: "walk", loop: false }));
    expect(body.position.x).toBeCloseTo(4, 2);

    // Clearing animation fades out and stops active playback cleanly
    view.applyFrame(makeBeaconFrame(6, 0.2, 0, undefined));
    const settledX = body.position.x;
    view.applyFrame(makeBeaconFrame(7, 0.5, 0, undefined));
    expect(body.position.x).toBeCloseTo(settledX, 5);

    view.dispose();
    expect(stopSpy).toHaveBeenCalledOnce();
    expect(uncacheSpy).toHaveBeenCalledWith(scene);
    stopSpy.mockRestore();
    uncacheSpy.mockRestore();
  });

  it("clones SkinnedMesh rigs with independent bones via SkeletonUtils and discards late loads after dispose", async () => {
    const { scene: riggedScene, rootBone, childBone } = makeSkinnedGlbScene();
    const clonedRig = cloneSkeleton(riggedScene);
    const clonedSkinned = clonedRig.getObjectByName("rigged_mesh");
    expect(clonedSkinned).toBeInstanceOf(SkinnedMesh);
    if (clonedSkinned instanceof SkinnedMesh) {
      expect(clonedSkinned.skeleton.bones).toHaveLength(2);
      expect(clonedSkinned.skeleton.bones[0]).not.toBe(rootBone);
      expect(clonedSkinned.skeleton.bones[1]).not.toBe(childBone);
      expect(clonedSkinned.skeleton.bones[1]?.parent).toBe(clonedSkinned.skeleton.bones[0]);
    }

    const loader = new GLTFAssetLoader();
    const minimalGltfJson = JSON.stringify({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "root_node" }],
    });
    const parsedGltf = await new GLTFLoader().parseAsync(minimalGltfJson, "");
    vi.spyOn(loader, "loadGlb").mockResolvedValue(parsedGltf);
    const loaded = await loader.loadAsset("/assets/props/rig/rig.glb");
    expect(loaded.scene.getObjectByName("root_node")).toBeDefined();
    expect(loaded.scene).not.toBe(parsedGltf.scene);

    let resolvePending: ((value: LoadedGlbAsset) => void) | undefined;
    const lateAsset = makeLabeledMesh("late");
    const lateDispose = vi.spyOn(lateAsset.geometry, "dispose");
    const pendingLoader: GlbSceneLoader = {
      loadScene: () => Promise.resolve(new Group()),
      loadAsset: () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
    };
    const emptyLevel: LevelConfig = { ...DEFAULT_LEVEL_CONFIG, staticObjects: [] };
    const view = new ThreeSceneView(emptyLevel, pendingLoader);
    view.applyFrame(makeBeaconFrame(1, 0.016, 0));
    view.dispose();
    resolvePending?.({ scene: lateAsset.scene, animations: [] });
    await flushMicrotasks();
    expect(lateDispose).toHaveBeenCalledOnce();
  });
});
