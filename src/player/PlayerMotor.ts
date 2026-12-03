import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import type { Character } from "../characters/Character";
import type { Input } from "../core/Input";

export class PlayerMotor {
  private readonly world: RAPIER.World;
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly character: Character;

  private verticalVelocity = 0;
  private grounded = false;

  // Dodge state
  private dodgeTimer = 0;
  private dodgeCooldownTimer = 0;
  private readonly dodgeDir = new THREE.Vector3();

  // External movement override (e.g. attack forward lunge)
  private lungeTimer = 0;
  private lungeSpeed = 0;
  private readonly lungeDir = new THREE.Vector3();

  // Reusable math objects
  private readonly forwardVec = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();
  private readonly moveDir = new THREE.Vector3();

  constructor(
    world: RAPIER.World,
    character: Character,
    spawnPos: THREE.Vector3,
  ) {
    this.world = world;
    this.character = character;
    const stats = character.stats;

    const bodyDesc =
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        spawnPos.x,
        spawnPos.y,
        spawnPos.z,
      );
    this.body = this.world.createRigidBody(bodyDesc);

    const colliderDesc = RAPIER.ColliderDesc.capsule(
      stats.capsuleHalfHeight,
      stats.capsuleRadius,
    );
    this.collider = this.world.createCollider(colliderDesc, this.body);

    const offset = 0.02;
    this.controller = this.world.createCharacterController(offset);
    this.controller.enableAutostep(0.35, 0.2, true);
    this.controller.enableSnapToGround(0.25);
    this.controller.setMaxSlopeClimbAngle((45 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((50 * Math.PI) / 180);
  }

  private readonly controller: RAPIER.KinematicCharacterController;

  public getColliderHandle(): number {
    return this.collider.handle;
  }

  public getPosition(out: THREE.Vector3): THREE.Vector3 {
    const t = this.body.translation();
    return out.set(t.x, t.y, t.z);
  }

  public isGrounded(): boolean {
    return this.grounded;
  }

  public isDodging(): boolean {
    return this.dodgeTimer > 0;
  }

  public triggerLunge(yaw: number, speed: number, duration: number): void {
    this.lungeDir.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    this.lungeSpeed = speed;
    this.lungeTimer = duration;
  }

  public step(
    dt: number,
    input: Input,
    yaw: number,
    isAttacking: boolean,
  ): void {
    const stats = this.character.stats;

    if (this.dodgeCooldownTimer > 0) {
      this.dodgeCooldownTimer -= dt;
    }

    // Camera-mode independent horizontal basis from character yaw
    this.forwardVec.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    this.rightVec.set(Math.cos(yaw), 0, -Math.sin(yaw));

    this.moveDir.set(0, 0, 0);
    if (input.isKeyDown("KeyW")) this.moveDir.add(this.forwardVec);
    if (input.isKeyDown("KeyS")) this.moveDir.sub(this.forwardVec);
    if (input.isKeyDown("KeyD")) this.moveDir.add(this.rightVec);
    if (input.isKeyDown("KeyA")) this.moveDir.sub(this.rightVec);

    if (this.moveDir.lengthSq() > 0) {
      this.moveDir.normalize();
    }

    // Check Dodge trigger (KeyC) — allowed if grounded, not already dodging, off cooldown, and enough stamina
    if (
      input.wasKeyPressed("KeyC") &&
      this.grounded &&
      this.dodgeTimer <= 0 &&
      this.dodgeCooldownTimer <= 0 &&
      !isAttacking
    ) {
      const dodgeCost = stats.dodgeStaminaCost ?? 22;
      if (this.character.tryConsumeStamina(dodgeCost)) {
        const duration = stats.dodgeDuration ?? 0.28;
        this.dodgeTimer = duration;
        this.dodgeCooldownTimer = stats.dodgeCooldown ?? 0.45;
        this.lungeTimer = 0;

        if (this.moveDir.lengthSq() > 0) {
          this.dodgeDir.copy(this.moveDir);
        } else {
          // Backstep if no directional keys are held
          this.dodgeDir.copy(this.forwardVec).negate();
        }
      }
    }

    // Compute horizontal displacement
    let horizX = 0;
    let horizZ = 0;

    if (this.dodgeTimer > 0) {
      const totalDuration = stats.dodgeDuration ?? 0.28;
      const elapsed = totalDuration - this.dodgeTimer;
      const iStart = stats.dodgeIFrameStart ?? 0.03;
      const iEnd = stats.dodgeIFrameEnd ?? 0.22;
      this.character.invulnerable = elapsed >= iStart && elapsed <= iEnd;

      const dodgeSpeed = stats.dodgeSpeed ?? 13.5;
      horizX = this.dodgeDir.x * dodgeSpeed * dt;
      horizZ = this.dodgeDir.z * dodgeSpeed * dt;

      this.dodgeTimer -= dt;
      if (this.dodgeTimer <= 0) {
        this.dodgeTimer = 0;
        this.character.invulnerable = false;
      }
    } else {
      this.character.invulnerable = false;

      if (this.lungeTimer > 0) {
        this.lungeTimer -= dt;
        horizX = this.lungeDir.x * this.lungeSpeed * dt;
        horizZ = this.lungeDir.z * this.lungeSpeed * dt;
      } else if (isAttacking) {
        // Slow micro-step allowed while swinging
        horizX = this.moveDir.x * (stats.walkSpeed * 0.25) * dt;
        horizZ = this.moveDir.z * (stats.walkSpeed * 0.25) * dt;
      } else {
        const wantsSprint =
          input.isKeyDown("ShiftLeft") && this.moveDir.lengthSq() > 0;
        const canSprint =
          wantsSprint &&
          this.character.drainStaminaContinuous(
            stats.sprintStaminaCostPerSec ?? 18,
            dt,
          );

        const speed = canSprint ? stats.sprintSpeed : stats.walkSpeed;
        horizX = this.moveDir.x * speed * dt;
        horizZ = this.moveDir.z * speed * dt;
      }
    }

    // Gravity & Jump
    if (this.grounded) {
      if (this.verticalVelocity < 0) {
        this.verticalVelocity = -2.0;
      }
      if (
        input.wasKeyPressed("Space") &&
        this.dodgeTimer <= 0 &&
        !isAttacking &&
        this.character.tryConsumeStamina(stats.jumpStaminaCost ?? 12)
      ) {
        this.verticalVelocity = stats.jumpVelocity;
        this.grounded = false;
      }
    } else {
      this.verticalVelocity -= stats.gravity * dt;
    }

    const desiredTranslation = {
      x: horizX,
      y: this.verticalVelocity * dt,
      z: horizZ,
    };

    this.controller.computeColliderMovement(
      this.collider,
      desiredTranslation,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
    );

    const corrected = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();

    if (desiredTranslation.y > 0 && corrected.y < desiredTranslation.y * 0.5) {
      this.verticalVelocity = 0;
    }

    const current = this.body.translation();
    this.body.setNextKinematicTranslation({
      x: current.x + corrected.x,
      y: current.y + corrected.y,
      z: current.z + corrected.z,
    });
  }
}
