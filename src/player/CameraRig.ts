import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import type { PlayerCharacter } from "../characters/PlayerCharacter";
import type { Input } from "../core/Input";

export type CameraMode = "first" | "third";

export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly world: RAPIER.World;
  private readonly player: PlayerCharacter;

  private mode: CameraMode = "third";
  private blend = 1.0; // 0 = first-person, 1 = third-person
  private readonly transitionDuration = 0.25;

  private yaw = 0;
  private pitch = -0.15;
  private readonly sensitivity = 0.0022;
  private readonly minPitch = -Math.PI * 0.44;
  private readonly maxPitch = Math.PI * 0.44;

  // Offsets relative to player capsule center
  private readonly headHeightOffset = 0.72;
  private readonly thirdPersonLocalOffset = new THREE.Vector3(0.55, 0.95, 3.6);
  private readonly thirdPersonLookOffset = new THREE.Vector3(0, 0.65, 0);

  // Reusable vectors
  private readonly headPos = new THREE.Vector3();
  private readonly pivotPos = new THREE.Vector3();
  private readonly desiredThirdPos = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();
  private readonly finalPos = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");

  constructor(
    camera: THREE.PerspectiveCamera,
    world: RAPIER.World,
    player: PlayerCharacter,
  ) {
    this.camera = camera;
    this.world = world;
    this.player = player;
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public toggleMode(): void {
    this.mode = this.mode === "third" ? "first" : "third";
  }

  public update(dt: number, input: Input): void {
    if (input.wasKeyPressed("KeyV")) {
      this.toggleMode();
    }

    const mouse = input.consumeMouseDelta();
    this.yaw -= mouse.x * this.sensitivity;
    this.pitch -= mouse.y * this.sensitivity;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch,
      this.minPitch,
      this.maxPitch,
    );

    // Sync character facing yaw with camera yaw
    this.player.yaw = this.yaw;

    // Smooth ~0.25s transition between first (0) and third (1)
    const targetBlend = this.mode === "third" ? 1.0 : 0.0;
    const step = dt / this.transitionDuration;
    if (this.blend < targetBlend) {
      this.blend = Math.min(targetBlend, this.blend + step);
    } else if (this.blend > targetBlend) {
      this.blend = Math.max(targetBlend, this.blend - step);
    }

    // Hide body mesh once fully in first-person
    this.player.setBodyVisible(this.blend > 0.12);

    // 1. First-person eye position
    this.headPos.copy(this.player.position);
    this.headPos.y += this.headHeightOffset;

    // 2. Third-person orbit position with Rapier wall-clip raycast
    this.pivotPos.copy(this.player.position).add(this.thirdPersonLookOffset);

    this.euler.set(this.pitch, this.yaw, 0);
    this.desiredThirdPos
      .copy(this.thirdPersonLocalOffset)
      .applyEuler(this.euler)
      .add(this.pivotPos);

    this.rayDir.subVectors(this.desiredThirdPos, this.pivotPos);
    const maxDist = this.rayDir.length();

    if (maxDist > 0.001) {
      this.rayDir.divideScalar(maxDist);
      const ray = new RAPIER.Ray(
        { x: this.pivotPos.x, y: this.pivotPos.y, z: this.pivotPos.z },
        { x: this.rayDir.x, y: this.rayDir.y, z: this.rayDir.z },
      );

      const playerColliderHandle = this.player.motor.getColliderHandle();
      const hit = this.world.castRay(
        ray,
        maxDist,
        true,
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        undefined,
        undefined,
        (collider) => collider.handle !== playerColliderHandle,
      );

      if (hit !== null) {
        const safeDist = Math.max(0.25, hit.timeOfImpact - 0.2);
        this.desiredThirdPos
          .copy(this.pivotPos)
          .addScaledVector(this.rayDir, safeDist);
      }
    }

    // 3. Smoothly interpolate camera position and orientation
    const smoothT = this.blend * this.blend * (3 - 2 * this.blend); // smoothstep
    this.finalPos.lerpVectors(this.headPos, this.desiredThirdPos, smoothT);

    // Subtle smoothing for third-person follow while keeping first-person crisp
    const followFactor = THREE.MathUtils.lerp(
      1.0,
      1 - Math.exp(-22 * dt),
      smoothT,
    );
    this.camera.position.lerp(this.finalPos, followFactor);

    if (smoothT < 0.01) {
      this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    } else {
      // Blend look direction between forward look (1st) and shoulder pivot (3rd)
      const forwardLook = this.headPos
        .clone()
        .add(new THREE.Vector3(0, 0, -5).applyEuler(this.euler));
      this.lookTarget.lerpVectors(forwardLook, this.pivotPos, smoothT);
      this.camera.lookAt(this.lookTarget);
    }
  }
}
