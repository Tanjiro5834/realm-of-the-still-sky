import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { Character, type CharacterStats, type DamageInfo } from "./Character";

export abstract class EnemyCharacter extends Character {
  protected readonly world: RAPIER.World;
  protected readonly body: RAPIER.RigidBody;
  public readonly collider: RAPIER.Collider;
  public readonly hitRadius: number;

  protected hitFlashTimer = 0;

  constructor(
    stats: CharacterStats,
    world: RAPIER.World,
    spawnPos: THREE.Vector3,
  ) {
    super(stats);
    this.world = world;
    this.hitRadius = stats.capsuleRadius;
    this.root.position.copy(spawnPos);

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
  }

  public getColliderHandle(): number {
    return this.collider.handle;
  }

  protected override onDamaged(_info: DamageInfo): void {
    this.hitFlashTimer = 0.14;
  }
}
