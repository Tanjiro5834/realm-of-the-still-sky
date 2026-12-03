import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import { EnemyCharacter } from "./EnemyCharacter";
import type { CharacterStats, DamageInfo } from "./Character";

export class TrainingDummy extends EnemyCharacter {
  private readonly bodyMat: THREE.MeshLambertMaterial;
  private readonly postMat: THREE.MeshLambertMaterial;
  private readonly healthBarFill: THREE.Mesh;
  private readonly spawnPos: THREE.Vector3;

  private respawnTimer = 0;
  private wobbleAngle = 0;
  private wobbleVelocity = 0;
  private wobbleAxis = new THREE.Vector3(0, 0, 1);

  constructor(
    stats: CharacterStats,
    world: RAPIER.World,
    spawnPos: THREE.Vector3,
  ) {
    super(stats, world, spawnPos);
    this.spawnPos = spawnPos.clone();

    this.bodyMat = new THREE.MeshLambertMaterial({ color: 0xb08968 });
    this.postMat = new THREE.MeshLambertMaterial({ color: 0x4a3b32 });

    // Torso cylinder
    const torsoGeo = new THREE.CylinderGeometry(
      stats.capsuleRadius * 0.95,
      stats.capsuleRadius * 0.85,
      stats.capsuleHalfHeight * 1.8,
      10,
    );
    const torsoMesh = new THREE.Mesh(torsoGeo, this.bodyMat);
    torsoMesh.position.y = 0.05;
    this.root.add(torsoMesh);

    // Head sphere
    const headGeo = new THREE.SphereGeometry(stats.capsuleRadius * 0.68, 10, 8);
    const headMesh = new THREE.Mesh(headGeo, this.bodyMat);
    headMesh.position.y = stats.capsuleHalfHeight + 0.25;
    this.root.add(headMesh);

    // Crossbar shoulders
    const armGeo = new THREE.BoxGeometry(stats.capsuleRadius * 3.1, 0.16, 0.16);
    const armMesh = new THREE.Mesh(armGeo, this.postMat);
    armMesh.position.y = stats.capsuleHalfHeight * 0.55;
    this.root.add(armMesh);

    // Minimalist world-space health bar above dummy (2 meshes total, unlit)
    const barBgGeo = new THREE.PlaneGeometry(1.0, 0.1);
    const barBgMat = new THREE.MeshBasicMaterial({
      color: 0x16181d,
      side: THREE.DoubleSide,
    });
    const barBg = new THREE.Mesh(barBgGeo, barBgMat);
    barBg.position.y = stats.capsuleHalfHeight + 0.72;
    this.root.add(barBg);

    const barFillGeo = new THREE.PlaneGeometry(0.96, 0.07);
    const barFillMat = new THREE.MeshBasicMaterial({
      color: 0xc1121f,
      side: THREE.DoubleSide,
    });
    this.healthBarFill = new THREE.Mesh(barFillGeo, barFillMat);
    this.healthBarFill.position.set(0, stats.capsuleHalfHeight + 0.72, 0.005);
    this.root.add(this.healthBarFill);
  }

  protected override onDamaged(info: DamageInfo): void {
    super.onDamaged(info);
    this.updateHealthBar();

    // Spring impulse away from attacker
    const pushDir = new THREE.Vector3()
      .subVectors(this.root.position, info.sourcePosition)
      .setY(0);
    if (pushDir.lengthSq() > 0.0001) {
      pushDir.normalize();
      this.wobbleAxis.set(pushDir.z, 0, -pushDir.x).normalize();
      this.wobbleVelocity = Math.min(9.0, 4.5 + (info.knockback ?? 1) * 2.0);
    }
  }

  protected override onDeath(): void {
    this.respawnTimer = this.stats.respawnDelay ?? 2.0;
    this.collider.setEnabled(false);
    this.root.visible = false;
  }

  public update(dt: number): void {
    if (this.isDead) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.resetDummy();
      }
      return;
    }

    // Hit flash feedback
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this.bodyMat.color.setHex(0xffffff);
    } else {
      this.bodyMat.color.setHex(0xb08968);
    }

    // Damped spring wobble when struck
    if (
      Math.abs(this.wobbleAngle) > 0.0005 ||
      Math.abs(this.wobbleVelocity) > 0.0005
    ) {
      const stiffness = 85;
      const damping = 9;
      const accel =
        -stiffness * this.wobbleAngle - damping * this.wobbleVelocity;
      this.wobbleVelocity += accel * dt;
      this.wobbleAngle += this.wobbleVelocity * dt;
      this.root.quaternion.setFromAxisAngle(this.wobbleAxis, this.wobbleAngle);
    } else {
      this.wobbleAngle = 0;
      this.wobbleVelocity = 0;
      this.root.quaternion.identity();
    }
  }

  private resetDummy(): void {
    this.health = this.stats.maxHealth;
    this.wobbleAngle = 0;
    this.wobbleVelocity = 0;
    this.hitFlashTimer = 0;
    this.bodyMat.color.setHex(0xb08968);
    this.root.position.copy(this.spawnPos);
    this.root.quaternion.identity();
    this.collider.setEnabled(true);
    this.root.visible = true;
    this.updateHealthBar();
  }

  private updateHealthBar(): void {
    const ratio = Math.max(0, this.health / this.stats.maxHealth);
    this.healthBarFill.scale.x = Math.max(0.001, ratio);
    this.healthBarFill.position.x = -(1 - ratio) * 0.48;
  }
}
