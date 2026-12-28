import {
  type EntityId,
  GROUND_THICKNESS,
  type LevelConfig,
  type RenderEntityState,
  type RenderFrame,
} from "@greyboxed/contracts";
import { selectPrimaryPlayer } from "@greyboxed/view-model";
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
} from "three";

const CAMERA_OFFSET = new Vector3(0, 6.5, 10);
const CAMERA_LOOK_OFFSET = new Vector3(0, 0.5, 0);
const CAMERA_LERP_FACTOR = 0.14;

type EntityMesh = Mesh<BoxGeometry, MeshStandardMaterial>;

function createEntityMesh(entity: RenderEntityState): EntityMesh {
  const size = entity.halfExtent * 2;
  const geometry = new BoxGeometry(size, size, size);
  const color = entity.kind === "player" ? 0x38bdf8 : 0xf59e0b;
  const material = new MeshStandardMaterial({
    color,
    roughness: 0.4,
    metalness: 0.15,
  });
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export class ThreeSceneView {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  private readonly groundMesh: EntityMesh;
  private readonly gridHelper: GridHelper;
  private readonly entityMeshes = new Map<EntityId, EntityMesh>();
  private readonly desiredCameraPos = new Vector3();
  private readonly lookTarget = new Vector3();

  constructor(level: LevelConfig) {
    this.scene = new Scene();
    this.scene.background = new Color(0x0f172a);

    this.camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    this.camera.position.copy(CAMERA_OFFSET);

    const hemiLight = new HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    this.scene.add(hemiLight);

    const keyLight = new DirectionalLight(0xffffff, 1.4);
    keyLight.position.set(10, 18, 12);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 60;
    const shadowBound = level.groundHalfExtent + 4;
    keyLight.shadow.camera.left = -shadowBound;
    keyLight.shadow.camera.right = shadowBound;
    keyLight.shadow.camera.top = shadowBound;
    keyLight.shadow.camera.bottom = -shadowBound;
    this.scene.add(keyLight);

    const groundSize = level.groundHalfExtent * 2;
    const groundGeometry = new BoxGeometry(groundSize, GROUND_THICKNESS, groundSize);
    const groundMaterial = new MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.9,
      metalness: 0.05,
    });
    this.groundMesh = new Mesh(groundGeometry, groundMaterial);
    this.groundMesh.position.y = -(GROUND_THICKNESS / 2);
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);

    this.gridHelper = new GridHelper(groundSize, groundSize, 0x38bdf8, 0x334155);
    this.gridHelper.position.y = 0.01;
    this.scene.add(this.gridHelper);
  }

  applyFrame(frame: RenderFrame): void {
    const seen = new Set<EntityId>();

    for (const entity of frame.entities) {
      seen.add(entity.id);
      let mesh = this.entityMeshes.get(entity.id);
      if (mesh === undefined) {
        mesh = createEntityMesh(entity);
        this.entityMeshes.set(entity.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(entity.position.x, entity.position.y, entity.position.z);
      mesh.quaternion.set(
        entity.rotation.x,
        entity.rotation.y,
        entity.rotation.z,
        entity.rotation.w,
      );
    }

    for (const [id, mesh] of this.entityMeshes) {
      if (!seen.has(id)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
        this.entityMeshes.delete(id);
      }
    }

    const player = selectPrimaryPlayer(frame);
    if (player !== undefined) {
      this.desiredCameraPos.set(
        player.position.x + CAMERA_OFFSET.x,
        player.position.y + CAMERA_OFFSET.y,
        player.position.z + CAMERA_OFFSET.z,
      );
      this.camera.position.lerp(this.desiredCameraPos, CAMERA_LERP_FACTOR);

      this.lookTarget.set(
        player.position.x + CAMERA_LOOK_OFFSET.x,
        player.position.y + CAMERA_LOOK_OFFSET.y,
        player.position.z + CAMERA_LOOK_OFFSET.z,
      );
      this.camera.lookAt(this.lookTarget);
    }
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) {
      return;
    }
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    for (const mesh of this.entityMeshes.values()) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.entityMeshes.clear();
    this.groundMesh.geometry.dispose();
    this.groundMesh.material.dispose();
    this.gridHelper.dispose();
  }
}
