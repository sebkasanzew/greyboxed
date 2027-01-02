import { type Vec3Meters, vec3Meters } from "@greyboxed/contracts";
import type { AudioContextLike } from "./audio-types";
import type { ListenerPose } from "./procedural-voices";

export const DEFAULT_LISTENER_POSE: ListenerPose = {
  position: vec3Meters(0, 1.5, 0),
  forward: vec3Meters(0, 0, -1),
  up: vec3Meters(0, 1, 0),
};

export function computeListenerPose(
  position: Vec3Meters,
  lookYaw: number,
  lookPitch: number,
): ListenerPose {
  const cosPitch = Math.cos(lookPitch);
  const sinPitch = Math.sin(lookPitch);
  const sinYaw = Math.sin(lookYaw);
  const cosYaw = Math.cos(lookYaw);
  return {
    position,
    forward: vec3Meters(-sinYaw * cosPitch, sinPitch, -cosYaw * cosPitch),
    up: vec3Meters(sinYaw * sinPitch, cosPitch, cosYaw * sinPitch),
  };
}

export function writeListenerPose(ctx: AudioContextLike, pose: ListenerPose): void {
  const { listener, currentTime: now } = ctx;
  const { position: p, forward: f, up: u } = pose;
  if (
    listener.positionX !== undefined &&
    listener.positionY !== undefined &&
    listener.positionZ !== undefined
  ) {
    listener.positionX.setValueAtTime(p.x, now);
    listener.positionY.setValueAtTime(p.y, now);
    listener.positionZ.setValueAtTime(p.z, now);
  } else {
    listener.setPosition?.(p.x, p.y, p.z);
  }
  if (
    listener.forwardX !== undefined &&
    listener.forwardY !== undefined &&
    listener.forwardZ !== undefined &&
    listener.upX !== undefined &&
    listener.upY !== undefined &&
    listener.upZ !== undefined
  ) {
    listener.forwardX.setValueAtTime(f.x, now);
    listener.forwardY.setValueAtTime(f.y, now);
    listener.forwardZ.setValueAtTime(f.z, now);
    listener.upX.setValueAtTime(u.x, now);
    listener.upY.setValueAtTime(u.y, now);
    listener.upZ.setValueAtTime(u.z, now);
  } else {
    listener.setOrientation?.(f.x, f.y, f.z, u.x, u.y, u.z);
  }
}
