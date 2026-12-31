import {
  DEFAULT_LEVEL_CONFIG,
  entityId,
  IDENTITY_QUAT,
  type LevelConfig,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  radians,
  seconds,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { ThreeSceneView } from "../src";
import { SpringArmCamera } from "../src/spring-arm-camera";

function createWall(x: number, y: number, z: number, width = 10, height = 10, depth = 0.5): Mesh {
  const wall = new Mesh(new BoxGeometry(width, height, depth), new MeshBasicMaterial());
  wall.position.set(x, y, z);
  wall.updateMatrixWorld(true);
  return wall;
}

function disposeMesh(mesh: Mesh): void {
  mesh.geometry.dispose();
  if (mesh.material instanceof MeshBasicMaterial) {
    mesh.material.dispose();
  }
}

describe("SpringArmCamera", () => {
  it("snaps on initial update, orbits by yaw/pitch, and snaps again on reset or non-positive dt", () => {
    const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    const arm = new SpringArmCamera(camera, []);

    arm.update(vec3Meters(0, 0.6, 0), radians(0), radians(0), seconds(0.016));
    expect(camera.position.x).toBeCloseTo(0, 5);
    expect(camera.position.z).toBeCloseTo(10, 5);
    const levelY = camera.position.y;

    arm.reset();
    arm.update(vec3Meters(0, 0.6, 0), radians(Math.PI / 2), radians(0.5), seconds(0.016));
    expect(camera.position.x).toBeCloseTo(10, 4);
    expect(camera.position.z).toBeCloseTo(0, 4);
    expect(camera.position.y).toBeLessThan(levelY);

    arm.update(vec3Meters(5, 0.6, -2), radians(0), radians(0), seconds(0));
    expect(camera.position.x).toBeCloseTo(5, 4);
    expect(camera.position.z).toBeCloseTo(8, 4);
  });

  it("pulls camera in front of obstructing wall faster than it eases back out when cleared", () => {
    const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    const wall = createWall(0, 4, 5, 10, 12, 0.4);
    const obstacles: Mesh[] = [];
    const arm = new SpringArmCamera(camera, obstacles);

    // Initialize unobstructed
    arm.update(vec3Meters(0, 0.6, 0), radians(0), radians(0), seconds(0.016));
    const fullDistance = camera.position.z;
    expect(fullDistance).toBeCloseTo(10, 4);

    // Place wall directly in camera path -> pull-in after 0.05s is very fast (rate 30)
    obstacles.push(wall);
    arm.update(vec3Meters(0, 0.6, 0), radians(0), radians(0), seconds(0.05));
    const pulledInZ = camera.position.z;
    expect(pulledInZ).toBeLessThan(fullDistance);
    const pullFraction = (fullDistance - pulledInZ) / (fullDistance - 4.5);
    expect(pullFraction).toBeCloseTo(1 - Math.exp(-30 * 0.05), 3);

    // Settle fully inside wall buffer and clear obstacle -> ease-out after 0.05s is gentler (rate 8)
    arm.reset();
    arm.update(vec3Meters(0, 0.6, 0), radians(0), radians(0), seconds(0.016));
    const snappedInFrontOfWallZ = camera.position.z;
    expect(snappedInFrontOfWallZ).toBeLessThan(4.8);
    expect(snappedInFrontOfWallZ).toBeGreaterThan(3.5);

    obstacles.length = 0;
    arm.update(vec3Meters(0, 0.6, 0), radians(0), radians(0), seconds(0.05));
    const easedOutZ = camera.position.z;
    expect(easedOutZ).toBeGreaterThan(snappedInFrontOfWallZ);
    expect(easedOutZ).toBeLessThan(fullDistance);

    const easeOutFraction =
      (easedOutZ - snappedInFrontOfWallZ) / (fullDistance - snappedInFrontOfWallZ);
    expect(easeOutFraction).toBeCloseTo(1 - Math.exp(-8 * 0.05), 4);
    expect(easeOutFraction).toBeLessThan(pullFraction);

    disposeMesh(wall);
  });

  it("clamps minimum arm distance when an obstruction sits immediately behind the player", () => {
    const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    const closeWall = createWall(0, 1.5, 0.6, 10, 10, 0.2);
    const arm = new SpringArmCamera(camera, [closeWall]);

    arm.update(vec3Meters(0, 0.6, 0), radians(0), radians(0), seconds(0.016));
    const lookTargetY = 1.1;
    const distance = Math.hypot(
      camera.position.x,
      camera.position.y - lookTargetY,
      camera.position.z,
    );
    expect(distance).toBeCloseTo(1.2, 4);

    disposeMesh(closeWall);
  });

  it("applies dtSeconds-independent exponential damping for lookTarget and arm recovery", () => {
    const camSingle = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    const camSub = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    const wallA = createWall(0, 4, 5, 10, 12, 0.4);
    const wallB = createWall(0, 4, 5, 10, 12, 0.4);
    const obstaclesA = [wallA];
    const obstaclesB = [wallB];
    const armSingle = new SpringArmCamera(camSingle, obstaclesA);
    const armSub = new SpringArmCamera(camSub, obstaclesB);

    // Both start snapped behind the wall at x=0
    armSingle.update(vec3Meters(0, 0.6, 0), radians(0), radians(0), seconds(0.016));
    armSub.update(vec3Meters(0, 0.6, 0), radians(0), radians(0), seconds(0.016));

    // Remove walls and shift player to x=8: one 0.1s step must match ten 0.01s steps
    obstaclesA.length = 0;
    obstaclesB.length = 0;
    armSingle.update(vec3Meters(8, 0.6, 0), radians(0), radians(0), seconds(0.1));
    for (let i = 0; i < 10; i += 1) {
      armSub.update(vec3Meters(8, 0.6, 0), radians(0), radians(0), seconds(0.01));
    }

    expect(camSingle.position.x).toBeCloseTo(camSub.position.x, 4);
    expect(camSingle.position.y).toBeCloseTo(camSub.position.y, 4);
    expect(camSingle.position.z).toBeCloseTo(camSub.position.z, 4);

    disposeMesh(wallA);
    disposeMesh(wallB);
  });

  it("replaces staticRoots via setStaticRoots and reports accurate arm telemetry", () => {
    const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    const wall = createWall(0, 4, 5, 10, 12, 0.4);
    const arm = new SpringArmCamera(camera);

    arm.update(vec3Meters(0, 0.6, 0), radians(0), radians(0), seconds(0.016));
    const clearTel = arm.getTelemetry();
    expect(clearTel.occluded).toBe(false);
    expect(clearTel.currentDistance).toBeCloseTo(clearTel.idealDistance, 4);

    arm.setStaticRoots([wall]);
    arm.reset();
    arm.update(vec3Meters(0, 0.6, 0), radians(0), radians(0), seconds(0.016));
    const occludedTel = arm.getTelemetry();
    expect(occludedTel.occluded).toBe(true);
    expect(occludedTel.currentDistance).toBeLessThan(occludedTel.idealDistance);

    arm.setStaticRoots([]);
    arm.reset();
    arm.update(vec3Meters(0, 0.6, 0), radians(0), radians(0), seconds(0.016));
    const restoredTel = arm.getTelemetry();
    expect(restoredTel.occluded).toBe(false);
    expect(restoredTel.currentDistance).toBeCloseTo(restoredTel.idealDistance, 4);

    disposeMesh(wall);
  });

  it("updates staticRoots across ThreeSceneView.setLevel so switched levels occlude the camera", () => {
    const view = new ThreeSceneView(DEFAULT_LEVEL_CONFIG);
    const frame = {
      tick: tick(1),
      alpha: 1,
      dtSeconds: seconds(0.016),
      events: [],
      entities: [
        {
          id: PLAYER_ENTITY_ID,
          position: vec3Meters(0, 0.6, 0),
          velocity: vec3MetersPerSecond(0, 0, 0),
          rotation: IDENTITY_QUAT,
          visual: {
            shape: "capsule" as const,
            halfHeight: PLAYER_CAPSULE_HALF_HEIGHT,
            radius: PLAYER_CAPSULE_RADIUS,
            colorHex: 0x38bdf8,
          },
          state: {
            kind: "player" as const,
            grounded: true,
            lookYaw: radians(0),
            lookPitch: radians(0),
          },
        },
      ],
    };

    view.applyFrame(frame);
    expect(view.getCameraArmTelemetry().occluded).toBe(false);

    const walledLevel: LevelConfig = {
      ...DEFAULT_LEVEL_CONFIG,
      id: "walled-level",
      staticObjects: [
        {
          id: entityId("rear-wall"),
          position: vec3Meters(0, 4, 4),
          rotation: IDENTITY_QUAT,
          collider: { shape: "box", halfExtents: vec3Meters(6, 6, 0.25) },
          visual: { shape: "box", halfExtents: vec3Meters(6, 6, 0.25), colorHex: 0x475569 },
        },
      ],
    };
    view.setLevel(walledLevel);
    view.applyFrame({ ...frame, tick: tick(2) });
    const occluded = view.getCameraArmTelemetry();
    expect(occluded.occluded).toBe(true);
    expect(occluded.currentDistance).toBeLessThan(occluded.idealDistance);
    view.dispose();
  });
});
