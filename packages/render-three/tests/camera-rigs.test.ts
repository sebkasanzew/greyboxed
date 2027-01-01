import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { OrbitCameraRig } from "../src/camera-rigs";
import { createStubDomElement } from "./dom-test-helpers";

function elevationPitch(position: Vector3, target: Vector3): number {
  const offset = position.clone().sub(target);
  const horizontal = Math.hypot(offset.x, offset.z);
  return Math.atan2(offset.y, horizontal);
}

describe("OrbitCameraRig (Three.js OrbitControls wrapper)", () => {
  it("supports headless presets, orbit/zoom, apply, and restores default pose on reset", () => {
    const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    const rig = new OrbitCameraRig(camera);

    expect(rig.isAttached).toBe(false);
    expect(rig.enabled).toBe(false);

    const defaultTarget = new Vector3(0, 1, 0);
    const defaultPos = camera.position.clone();
    expect(defaultPos.distanceTo(defaultTarget)).toBeCloseTo(18, 4);
    expect(elevationPitch(defaultPos, defaultTarget)).toBeCloseTo(0.58, 4);
    expect(Math.atan2(defaultPos.x, defaultPos.z)).toBeCloseTo(0.65, 4);

    // Orbit rotates azimuth & elevation immediately
    rig.orbit(0.4, 0.2);
    expect(Math.atan2(camera.position.x, camera.position.z)).toBeCloseTo(1.05, 4);
    expect(elevationPitch(camera.position, defaultTarget)).toBeCloseTo(0.78, 4);

    // Zoom negative pulls closer, positive pushes farther, zero keeps distance
    rig.zoom(-5);
    expect(camera.position.distanceTo(defaultTarget)).toBeCloseTo(13, 4);
    rig.zoom(2);
    expect(camera.position.distanceTo(defaultTarget)).toBeCloseTo(15, 4);
    rig.zoom(0);
    expect(camera.position.distanceTo(defaultTarget)).toBeCloseTo(15, 4);

    // Top-down preset looks straight down from high Y over origin
    rig.setTopDown(20);
    const topDownOrigin = new Vector3(0, 0, 0);
    expect(camera.position.distanceTo(topDownOrigin)).toBeCloseTo(23, 4);
    expect(elevationPitch(camera.position, topDownOrigin)).toBeCloseTo(1.54, 4);
    expect(camera.position.y).toBeGreaterThan(22);

    // focusOn moves target, sets elevation pitch 0.5, and preserves current azimuth (0 after top-down)
    rig.focusOn(4, 2, -3, 10);
    const focusTarget = new Vector3(4, 2, -3);
    expect(camera.position.distanceTo(focusTarget)).toBeCloseTo(10, 4);
    expect(elevationPitch(camera.position, focusTarget)).toBeCloseTo(0.5, 4);
    expect(camera.position.x).toBeCloseTo(4, 4);
    expect(camera.position.z).toBeGreaterThan(-3);

    // apply copies pose when given a different camera instance
    const mirrorCamera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    rig.apply(mirrorCamera, 1 / 60);
    expect(mirrorCamera.position.distanceTo(camera.position)).toBeCloseTo(0, 5);
    expect(mirrorCamera.quaternion.angleTo(camera.quaternion)).toBeCloseTo(0, 5);

    // reset restores saved default pose even after top-down and focusOn
    rig.reset();
    expect(camera.position.distanceTo(defaultPos)).toBeCloseTo(0, 4);
    expect(camera.position.distanceTo(defaultTarget)).toBeCloseTo(18, 4);

    rig.dispose();
  });

  it("clamps polar angle and distance within configured bounds", () => {
    const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    const rig = new OrbitCameraRig(camera);
    const defaultTarget = new Vector3(0, 1, 0);

    // Clamp pitch high (minPolarAngle = PI/2 - 1.54) and low (maxPolarAngle = PI/2 - 0.12)
    rig.orbit(0, 10);
    expect(elevationPitch(camera.position, defaultTarget)).toBeCloseTo(1.54, 4);

    rig.orbit(0, -10);
    expect(elevationPitch(camera.position, defaultTarget)).toBeCloseTo(0.12, 4);

    // Clamp zoom distance to [3, 80]
    rig.zoom(-500);
    expect(camera.position.distanceTo(defaultTarget)).toBeCloseTo(3, 4);

    rig.zoom(500);
    expect(camera.position.distanceTo(defaultTarget)).toBeCloseTo(80, 4);

    // Clamp preset distances to [3, 80]
    rig.setTopDown(0.5);
    expect(camera.position.length()).toBeCloseTo(3, 4);

    rig.setTopDown(200);
    expect(camera.position.length()).toBeCloseTo(80, 4);

    rig.focusOn(1, 0, 2, 0.5);
    expect(camera.position.distanceTo(new Vector3(1, 0, 2))).toBeCloseTo(3, 4);

    rig.focusOn(1, 0, 2, 200);
    expect(camera.position.distanceTo(new Vector3(1, 0, 2))).toBeCloseTo(80, 4);

    rig.dispose();
  });

  it("manages attach, detach, element swap, and idempotent dispose cleanly", () => {
    const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    const rig = new OrbitCameraRig(camera);

    // Headless dispose without ever attaching must not throw
    const headlessRig = new OrbitCameraRig(new PerspectiveCamera());
    expect(() => headlessRig.dispose()).not.toThrow();
    expect(() => headlessRig.dispose()).not.toThrow();
    expect(headlessRig.apply(new PerspectiveCamera())).toBe(false);

    const stubA = createStubDomElement();
    const stubB = createStubDomElement();

    rig.attach(stubA.element);
    expect(rig.isAttached).toBe(true);
    expect(rig.enabled).toBe(true);
    expect(stubA.style.touchAction).toBe("none");
    expect(stubA.activeElementListeners.get("pointerdown")).toBe(1);
    expect(stubA.activeElementListeners.get("wheel")).toBe(1);
    expect(stubA.activeDocumentListeners.get("keydown")).toBe(1);

    // Re-attaching the same element does not duplicate listeners
    rig.attach(stubA.element);
    expect(stubA.activeElementListeners.get("pointerdown")).toBe(1);

    // Attaching a second element detaches the first cleanly
    rig.attach(stubB.element);
    expect(stubA.activeElementListeners.size).toBe(0);
    expect(stubA.activeDocumentListeners.size).toBe(0);
    expect(stubA.style.touchAction).toBe("");
    expect(stubB.activeElementListeners.get("pointerdown")).toBe(1);
    expect(stubB.style.touchAction).toBe("none");

    // detach removes all listeners and restores touchAction
    rig.detach();
    expect(rig.isAttached).toBe(false);
    expect(rig.enabled).toBe(false);
    expect(stubB.activeElementListeners.size).toBe(0);
    expect(stubB.activeDocumentListeners.size).toBe(0);
    expect(stubB.style.touchAction).toBe("");

    // dispose while attached cleans up and locks out future attach/apply calls
    rig.attach(stubA.element);
    expect(rig.isAttached).toBe(true);
    rig.dispose();
    expect(rig.isAttached).toBe(false);
    expect(rig.enabled).toBe(false);
    expect(stubA.activeElementListeners.size).toBe(0);
    expect(stubA.activeDocumentListeners.size).toBe(0);
    expect(stubA.style.touchAction).toBe("");

    rig.attach(stubB.element);
    expect(rig.isAttached).toBe(false);
    expect(stubB.activeElementListeners.size).toBe(0);
    expect(rig.apply(camera, 1 / 60)).toBe(false);
  });
});
