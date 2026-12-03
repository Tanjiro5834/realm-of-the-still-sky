import * as THREE from "three";
import type { Character, AttackStepStats } from "../characters/Character";
import type { EnemyCharacter } from "../characters/EnemyCharacter";
import type { PlayerMotor } from "./PlayerMotor";
import type { Input } from "../core/Input";

export type AttackPhase = "idle" | "windup" | "active" | "recovery";
export type AttackKind = "light" | "heavy";

export class Combat {
  private readonly owner: Character;
  private readonly motor: PlayerMotor;

  private phase: AttackPhase = "idle";
  private kind: AttackKind = "light";
  private comboIndex = 0; // 0, 1, 2 for 3-hit light combo
  private phaseTimer = 0;
  private phaseDuration = 0;
  private currentAttack: AttackStepStats | null = null;
  private bufferedAttack: AttackKind | null = null;

  // Prevent hitting the same enemy twice during a single swing
  private readonly hitThisSwing = new Set<EnemyCharacter>();

  // Visual sword pivot attached to character root (visible in both 1st and 3rd person)
  public readonly weaponPivot = new THREE.Group();
  private readonly bladeMat: THREE.MeshLambertMaterial;

  // Reusable math objects
  private readonly forward = new THREE.Vector3();
  private readonly hitCenter = new THREE.Vector3();

  constructor(owner: Character, motor: PlayerMotor) {
    this.owner = owner;
    this.motor = motor;

    // Position right-hand weapon pivot so blade is visible in 1st-person lower-right & 3rd-person
    this.weaponPivot.position.set(0.38, 0.25, -0.22);

    this.bladeMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
    const hiltMat = new THREE.MeshLambertMaterial({ color: 0x5c4033 });

    const hilt = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.24, 0.06),
      hiltMat,
    );
    hilt.position.set(0, 0.1, 0);
    this.weaponPivot.add(hilt);

    const guard = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.04, 0.06),
      hiltMat,
    );
    guard.position.set(0, 0.22, 0);
    this.weaponPivot.add(guard);

    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.95, 0.09),
      this.bladeMat,
    );
    blade.position.set(0, 0.72, 0);
    this.weaponPivot.add(blade);

    this.resetWeaponPose();
    this.owner.root.add(this.weaponPivot);
  }

  public isAttacking(): boolean {
    return this.phase !== "idle";
  }

  public step(
    dt: number,
    input: Input,
    enemies: readonly EnemyCharacter[],
  ): void {
    // Dodge cancels recovery/windup cleanly
    if (this.motor.isDodging()) {
      this.cancelAttack();
      return;
    }

    const wantsLight = input.wasKeyPressed("Mouse0");
    const wantsHeavy = input.wasKeyPressed("Mouse2");

    if (this.phase === "idle") {
      if (wantsHeavy) {
        this.startAttack("heavy", 0);
      } else if (wantsLight) {
        this.startAttack("light", 0);
      }
      return;
    }

    // Input buffering during active or recovery frames
    if (this.phase === "active" || this.phase === "recovery") {
      if (wantsHeavy) {
        this.bufferedAttack = "heavy";
      } else if (wantsLight) {
        this.bufferedAttack = "light";
      }
    }

    this.phaseTimer += dt;
    const progress =
      this.phaseDuration > 0
        ? Math.min(1, this.phaseTimer / this.phaseDuration)
        : 1;

    this.updateWeaponVisual(progress);

    if (this.phase === "active" && this.currentAttack) {
      this.evaluateHitbox(this.currentAttack, enemies);
    }

    if (this.phaseTimer >= this.phaseDuration) {
      this.advancePhase();
    }
  }

  private startAttack(kind: AttackKind, comboIdx: number): void {
    const stats = this.owner.stats;
    const lightList = stats.lightAttacks ?? [];
    const spec =
      kind === "heavy"
        ? stats.heavyAttack
        : lightList[comboIdx % Math.max(1, lightList.length)];

    if (!spec) return;
    if (!this.owner.tryConsumeStamina(spec.staminaCost)) return;

    this.kind = kind;
    this.comboIndex = comboIdx;
    this.currentAttack = spec;
    this.bufferedAttack = null;
    this.hitThisSwing.clear();

    this.phase = "windup";
    this.phaseTimer = 0;
    this.phaseDuration = spec.windup;
  }

  private advancePhase(): void {
    if (!this.currentAttack) {
      this.cancelAttack();
      return;
    }

    if (this.phase === "windup") {
      this.phase = "active";
      this.phaseTimer = 0;
      this.phaseDuration = this.currentAttack.active;
      this.bladeMat.color.setHex(this.kind === "heavy" ? 0xf4a261 : 0xffffff);

      // Forward lunge impulse on swing release
      this.motor.triggerLunge(
        this.owner.yaw,
        this.currentAttack.lungeSpeed,
        this.currentAttack.active,
      );
    } else if (this.phase === "active") {
      this.phase = "recovery";
      this.phaseTimer = 0;
      this.phaseDuration = this.currentAttack.recovery;
      this.bladeMat.color.setHex(0xcbd5e1);
    } else if (this.phase === "recovery") {
      const nextBuffered = this.bufferedAttack;
      const lightCount = this.owner.stats.lightAttacks?.length ?? 3;

      if (nextBuffered === "heavy") {
        this.startAttack("heavy", 0);
      } else if (nextBuffered === "light") {
        const nextCombo =
          this.kind === "light" ? (this.comboIndex + 1) % lightCount : 0;
        this.startAttack("light", nextCombo);
      } else {
        this.cancelAttack();
      }
    }
  }

  private evaluateHitbox(
    attack: AttackStepStats,
    enemies: readonly EnemyCharacter[],
  ): void {
    this.forward.set(-Math.sin(this.owner.yaw), 0, -Math.cos(this.owner.yaw));
    this.hitCenter
      .copy(this.owner.position)
      .addScaledVector(this.forward, attack.reach * 0.65);

    for (const enemy of enemies) {
      if (enemy.isDead || this.hitThisSwing.has(enemy)) continue;

      // Horizontal distance check (generous vertical tolerance for slopes/steps)
      const dx = enemy.position.x - this.hitCenter.x;
      const dz = enemy.position.z - this.hitCenter.z;
      const dy = Math.abs(enemy.position.y - this.owner.position.y);
      const maxRange = attack.radius + enemy.hitRadius;

      if (dy <= 1.6 && dx * dx + dz * dz <= maxRange * maxRange) {
        this.hitThisSwing.add(enemy);
        enemy.takeDamage({
          amount: attack.damage,
          sourcePosition: this.owner.position,
          knockback: this.kind === "heavy" ? 2.2 : 1.0,
        });
      }
    }
  }

  private updateWeaponVisual(t: number): void {
    // Distinct swing arcs per combo step + overhead cleave for heavy
    if (this.kind === "heavy") {
      if (this.phase === "windup") {
        this.weaponPivot.rotation.set(
          THREE.MathUtils.lerp(-0.35, 0.85, t),
          0,
          0,
        );
      } else if (this.phase === "active") {
        this.weaponPivot.rotation.set(
          THREE.MathUtils.lerp(0.85, -1.55, t),
          0,
          0,
        );
      } else {
        this.weaponPivot.rotation.set(
          THREE.MathUtils.lerp(-1.55, -0.35, t),
          0,
          0,
        );
      }
      return;
    }

    const dir = this.comboIndex === 1 ? -1 : 1; // Alternating horizontal slashes, 3rd thrust/cleave
    if (this.comboIndex === 2) {
      if (this.phase === "windup") {
        this.weaponPivot.rotation.set(-0.2, 0, -0.4 * t);
        this.weaponPivot.position.z = THREE.MathUtils.lerp(-0.22, -0.05, t);
      } else if (this.phase === "active") {
        this.weaponPivot.rotation.set(-1.35, 0, 0);
        this.weaponPivot.position.z = THREE.MathUtils.lerp(-0.05, -0.75, t);
      } else {
        this.weaponPivot.rotation.set(
          THREE.MathUtils.lerp(-1.35, -0.35, t),
          0,
          0,
        );
        this.weaponPivot.position.z = THREE.MathUtils.lerp(-0.75, -0.22, t);
      }
    } else {
      if (this.phase === "windup") {
        this.weaponPivot.rotation.set(-0.85, dir * 0.9 * t, dir * 0.8 * t);
      } else if (this.phase === "active") {
        this.weaponPivot.rotation.set(
          -1.15,
          dir * THREE.MathUtils.lerp(0.9, -1.2, t),
          dir * 0.7,
        );
      } else {
        this.weaponPivot.rotation.set(
          THREE.MathUtils.lerp(-1.15, -0.35, t),
          dir * THREE.MathUtils.lerp(-1.2, 0, t),
          dir * THREE.MathUtils.lerp(0.7, -0.15, t),
        );
      }
    }
  }

  private cancelAttack(): void {
    this.phase = "idle";
    this.comboIndex = 0;
    this.phaseTimer = 0;
    this.phaseDuration = 0;
    this.currentAttack = null;
    this.bufferedAttack = null;
    this.hitThisSwing.clear();
    this.bladeMat.color.setHex(0xcbd5e1);
    this.resetWeaponPose();
  }

  private resetWeaponPose(): void {
    this.weaponPivot.position.set(0.38, 0.25, -0.22);
    this.weaponPivot.rotation.set(-0.35, 0, -0.15);
  }
}
