import * as THREE from "three";

export class Checkpoint {
  public readonly position: THREE.Vector3;
  public readonly facingYaw: number;

  constructor(position: THREE.Vector3, facingYaw = 0) {
    this.position = position.clone();
    this.facingYaw = facingYaw;
  }
}