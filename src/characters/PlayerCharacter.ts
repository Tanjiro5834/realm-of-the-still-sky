import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import { Character, type CharacterStats } from "./Character";
import type { EnemyCharacter } from "./EnemyCharacter";
import { PlayerMotor } from "../player/PlayerMotor";
import { Combat } from "../player/Combat";
import type { Input } from "../core/Input";

export class PlayerCharacter extends Character {
  public readonly motor: PlayerMotor;
  public readonly combat: Combat;
  public readonly bodyMesh: THREE.Group;

  constructor(
    stats: CharacterStats,
    world: RAPIER.World,
    spawnPos: THREE.Vector3,
  ) {
    super(stats);
    this.motor = new PlayerMotor(world, this, spawnPos);
    this.combat = new Combat(this, this.motor);
    this.root.position.copy(spawnPos);

    // Placeholder low-poly knight silhouette (kept separate from weaponPivot so sword stays visible in 1st person)
    this.bodyMesh = new THREE.Group();

    const armorMat = new THREE.MeshLambertMaterial({ color: 0x6c757d });
    const cloakMat = new THREE.MeshLambertMaterial({ color: 0x2b2d42 });

    const torsoGeo = new THREE.CapsuleGeometry(
      stats.capsuleRadius,
      stats.capsuleHalfHeight * 2,
      4,
      8,
    );
    const torsoMesh = new THREE.Mesh(torsoGeo, armorMat);
    this.bodyMesh.add(torsoMesh);

    const visorGeo = new THREE.BoxGeometry(0.32, 0.14, 0.25);
    const visorMesh = new THREE.Mesh(visorGeo, cloakMat);
    visorMesh.position.set(
      0,
      stats.capsuleHalfHeight + 0.1,
      -stats.capsuleRadius * 0.85,
    );
    this.bodyMesh.add(visorMesh);

    this.root.add(this.bodyMesh);
  }

  public fixedUpdate(
    dt: number,
    input: Input,
    enemies: readonly EnemyCharacter[],
  ): void {
    this.combat.step(dt, input, enemies);
    this.motor.step(dt, input, this.yaw, this.combat.isAttacking());

    // Regenerate stamina when not actively sprinting, dodging, or attacking
    const isSprinting =
      input.isKeyDown("ShiftLeft") &&
      (input.isKeyDown("KeyW") ||
        input.isKeyDown("KeyA") ||
        input.isKeyDown("KeyS") ||
        input.isKeyDown("KeyD"));

    if (!this.motor.isDodging() && !this.combat.isAttacking() && !isSprinting) {
      this.updateStaminaRegen(dt);
    }
  }

  public update(_dt: number): void {
    this.motor.getPosition(this.root.position);
    this.root.rotation.y = this.yaw;

    // Slight forward duck/tilt during dodge roll
    this.bodyMesh.rotation.x = this.motor.isDodging() ? -0.45 : 0;
  }

  public setBodyVisible(visible: boolean): void {
    this.bodyMesh.visible = visible;
  }
}
