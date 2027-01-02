import type { RenderBackendPreference } from "@greyboxed/contracts";
import {
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
} from "three";
import { InstancedEntityPool } from "./instanced-entity-pool";
import { createRenderer, type GameRenderer, resizePerspectiveCamera } from "./renderer";

const GROUND_COLOR_HEX = 0x1e293b;
const BG_COLOR_HEX = 0x0f172a;
const ARENA_SIZE = 48;

export interface InstancedPoolStats {
  readonly backend: string;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly lastRenderCpuMs: number;
}

export interface InstancedPoolViewOptions {
  readonly canvas: HTMLCanvasElement;
  readonly backend?: RenderBackendPreference;
  readonly entityCount: number;
}

export interface InstancedPoolView {
  setEntityCount(entityCount: number): void;
  applyTransformBuffer(buffer: Float32Array, count: number): void;
  resize(width: number, height: number): void;
  getStats(): InstancedPoolStats;
  dispose(): void;
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : 0;
}

class ThreeInstancedPoolView implements InstancedPoolView {
  private readonly renderer: GameRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(50, 16 / 9, 0.2, 240);
  private readonly groundGeometry = new PlaneGeometry(ARENA_SIZE, ARENA_SIZE);
  private readonly groundMaterial = new MeshStandardMaterial({
    color: GROUND_COLOR_HEX,
    roughness: 0.9,
    metalness: 0.05,
  });
  private readonly gridHelper = new GridHelper(ARENA_SIZE, 24, 0x38bdf8, 0x334155);
  private readonly pool: InstancedEntityPool;
  private orbitAngle = 0.6;
  private lastRenderCpuMs = 0;

  constructor(renderer: GameRenderer, entityCount: number) {
    this.renderer = renderer;
    this.scene.background = new Color(BG_COLOR_HEX);
    this.camera.position.set(24, 18, 28);
    this.camera.lookAt(0, 2, 0);

    this.scene.add(new HemisphereLight(0xe0f2fe, 0x1e293b, 0.9));
    const keyLight = new DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(18, 28, 20);
    this.scene.add(keyLight);

    const ground = new Mesh(this.groundGeometry, this.groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);

    this.gridHelper.position.y = 0.01;
    this.scene.add(this.gridHelper);

    this.pool = new InstancedEntityPool({ capacity: entityCount });
    this.scene.add(this.pool.group);
  }

  setEntityCount(entityCount: number): void {
    this.pool.setCapacity(entityCount);
  }

  applyTransformBuffer(buffer: Float32Array, count: number): void {
    const startMs = nowMs();
    this.orbitAngle += 0.0025;
    this.camera.position.set(Math.cos(this.orbitAngle) * 32, 18, Math.sin(this.orbitAngle) * 32);
    this.camera.lookAt(0, 2, 0);

    this.pool.applyTransformBuffer(buffer, count);
    this.renderer.render(this.scene, this.camera);
    this.lastRenderCpuMs = nowMs() - startMs;
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height);
    resizePerspectiveCamera(this.camera, width, height);
  }

  getStats(): InstancedPoolStats {
    const telemetry = this.renderer.getRenderTelemetry();
    return {
      backend: this.renderer.backend,
      drawCalls: telemetry.drawCalls,
      triangles: telemetry.triangles,
      lastRenderCpuMs: this.lastRenderCpuMs,
    };
  }

  dispose(): void {
    this.pool.dispose();
    this.groundGeometry.dispose();
    this.groundMaterial.dispose();
    this.gridHelper.dispose();
    this.renderer.dispose();
  }
}

/** Creates a standalone instanced crowd benchmark view backed by WebGPU or WebGL2. */
export async function createInstancedPoolView(
  options: InstancedPoolViewOptions,
): Promise<InstancedPoolView> {
  const renderer = await createRenderer(options.canvas, options.backend ?? "auto");
  return new ThreeInstancedPoolView(renderer, options.entityCount);
}
