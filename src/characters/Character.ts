import * as THREE from "three";

export interface AttackStepStats {
  damage: number;
  staminaCost: number;
  windup: number;
  active: number;
  recovery: number;
  reach: number;
  radius: number;
  lungeSpeed: number;
}

export interface CharacterStats {
  id: string;
  name: string;
  maxHealth: number;
  maxStamina: number;
  staminaRegenPerSec?: number;
  staminaRegenDelay?: number;
  sprintStaminaCostPerSec?: number;
  jumpStaminaCost?: number;
  dodgeStaminaCost?: number;
  dodgeSpeed?: number;
  dodgeDuration?: number;
  dodgeIFrameStart?: number;
  dodgeIFrameEnd?: number;
  dodgeCooldown?: number;
  walkSpeed: number;
  sprintSpeed: number;
  jumpVelocity: number;
  gravity: number;
  capsuleHalfHeight: number;
  capsuleRadius: number;
  respawnDelay?: number;
  lightAttacks?: AttackStepStats[];
  heavyAttack?: AttackStepStats;
}

export interface DamageInfo {
  amount: number;
  sourcePosition: THREE.Vector3;
  knockback?: number;
}

export abstract class Character {
  public readonly stats: CharacterStats;
  public readonly root = new THREE.Group();

  public health: number;
  public stamina: number;
  public yaw = 0;
  public invulnerable = false;

  private staminaRegenTimer = 0;

  constructor(stats: CharacterStats) {
    this.stats = stats;
    this.health = stats.maxHealth;
    this.stamina = stats.maxStamina;
  }

  public get position(): THREE.Vector3 {
    return this.root.position;
  }

  public get isDead(): boolean {
    return this.health <= 0;
  }

  public tryConsumeStamina(amount: number): boolean {
    if (this.stamina < amount) return false;
    this.stamina = Math.max(0, this.stamina - amount);
    this.staminaRegenTimer = this.stats.staminaRegenDelay ?? 0.9;
    return true;
  }

  public drainStaminaContinuous(amountPerSec: number, dt: number): boolean {
    if (this.stamina <= 0.1) return false;
    this.stamina = Math.max(0, this.stamina - amountPerSec * dt);
    this.staminaRegenTimer = this.stats.staminaRegenDelay ?? 0.9;
    return this.stamina > 0;
  }

  protected updateStaminaRegen(dt: number): void {
    if (this.stats.maxStamina <= 0) return;
    if (this.staminaRegenTimer > 0) {
      this.staminaRegenTimer -= dt;
      return;
    }
    const regenRate = this.stats.staminaRegenPerSec ?? 25;
    this.stamina = Math.min(
      this.stats.maxStamina,
      this.stamina + regenRate * dt,
    );
  }

  public takeDamage(info: DamageInfo): boolean {
    if (this.isDead || this.invulnerable) return false;
    this.health = Math.max(0, this.health - info.amount);
    this.onDamaged(info);
    if (this.health === 0) {
      this.onDeath();
    }
    return true;
  }

  protected onDamaged(_info: DamageInfo): void {}
  protected onDeath(): void {}

  public abstract update(dt: number): void;
}
