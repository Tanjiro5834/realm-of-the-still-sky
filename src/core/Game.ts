import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import kaelStats from "../data/kael.json";
import dummyStats from "../data/dummy.json";
import { Input } from "./Input";
import { PlayerCharacter } from "../characters/PlayerCharacter";
import { EnemyCharacter } from "../characters/EnemyCharacter";
import { TrainingDummy } from "../characters/TrainingDummy";
import { CameraRig } from "../player/CameraRig";
import { HUD } from "../ui/HUD";

export class Game {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly input: Input;
  private readonly hud: HUD;

  private world!: RAPIER.World;
  private player!: PlayerCharacter;
  private cameraRig!: CameraRig;
  private readonly enemies: EnemyCharacter[] = [];

  private renderScale = 1.0;
  private paused = true;
  private rafId = 0;

  private readonly fixedStep = 1 / 60;
  private accumulator = 0;
  private lastTime = 0;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: "high-performance",
      stencil: false,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x161922);
    this.scene.fog = new THREE.Fog(0x161922, 25, 75);

    this.camera = new THREE.PerspectiveCamera(65, 1, 0.1, 120);

    this.input = new Input(this.renderer.domElement, (locked) => {
      this.paused = !locked;
      this.hud.setPaused(this.paused);
    });

    this.hud = new HUD(this.container, () => {
      this.input.requestPointerLock();
    });

    this.hud.setVitals(1.0, 1.0);
    this.hud.setEmbers(0);

    this.applyRenderScale(this.renderScale);
    window.addEventListener("resize", this.handleResize);
  }

  public async init(): Promise<void> {
    await RAPIER.init();

    this.world = new RAPIER.World({ x: 0, y: -kaelStats.gravity, z: 0 });
    this.buildTestLevel();

    const spawnPos = new THREE.Vector3(0, 1.5, 4);
    this.player = new PlayerCharacter(kaelStats, this.world, spawnPos);
    this.scene.add(this.player.root);

    // Spawn Training Dummy in front of the player
    const dummy = new TrainingDummy(
      dummyStats,
      this.world,
      new THREE.Vector3(2.8, 0.98, 1.5),
    );
    this.enemies.push(dummy);
    this.scene.add(dummy.root);

    this.cameraRig = new CameraRig(this.camera, this.world, this.player);

    (window as unknown as Record<string, unknown>).setRenderScale = (
      scale: number,
    ) => {
      this.applyRenderScale(scale);
    };

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public applyRenderScale(scale: number): void {
    this.renderScale = THREE.MathUtils.clamp(scale, 0.25, 1.0);
    const width = Math.floor(this.container.clientWidth * this.renderScale);
    const height = Math.floor(this.container.clientHeight * this.renderScale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect =
      this.container.clientWidth / Math.max(1, this.container.clientHeight);
    this.camera.updateProjectionMatrix();
  }

  private buildTestLevel(): void {
    const hemiLight = new THREE.HemisphereLight(0xcbd5e1, 0x292524, 1.1);
    this.scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff1d0, 1.2);
    dirLight.position.set(12, 24, 10);
    this.scene.add(dirLight);

    const groundGeo = new THREE.PlaneGeometry(60, 60);
    const groundMat = new THREE.MeshLambertMaterial({ color: 0x333740 });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    this.scene.add(groundMesh);

    const groundBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(30, 0.1, 30).setTranslation(0, -0.1, 0),
      groundBody,
    );

    const obstacles: Array<{
      pos: [number, number, number];
      size: [number, number, number];
      color: number;
    }> = [
      { pos: [0, 1.5, -5], size: [6, 3, 1.5], color: 0x4a505e },
      { pos: [-5, 0.5, -1], size: [2, 1, 2], color: 0x525866 },
      { pos: [-5, 1.25, -3.5], size: [2, 2.5, 2], color: 0x5c6373 },
      { pos: [5, 1.0, -2], size: [2.5, 2, 2.5], color: 0x4f5563 },
      { pos: [0, 0.15, 0], size: [2.5, 0.3, 1.5], color: 0x62697a },
    ];

    for (const obs of obstacles) {
      const geo = new THREE.BoxGeometry(obs.size[0], obs.size[1], obs.size[2]);
      const mat = new THREE.MeshLambertMaterial({ color: obs.color });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(obs.pos[0], obs.pos[1], obs.pos[2]);
      this.scene.add(mesh);

      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(
          obs.pos[0],
          obs.pos[1],
          obs.pos[2],
        ),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(
          obs.size[0] / 2,
          obs.size[1] / 2,
          obs.size[2] / 2,
        ),
        body,
      );
    }
  }

  private handleResize = (): void => {
    this.applyRenderScale(this.renderScale);
  };

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const frameDt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (!this.paused) {
      this.accumulator += frameDt;

      while (this.accumulator >= this.fixedStep) {
        this.player.fixedUpdate(this.fixedStep, this.input, this.enemies);
        this.world.step();
        this.accumulator -= this.fixedStep;
      }

      this.player.update(frameDt);
      for (const enemy of this.enemies) {
        enemy.update(frameDt);
      }
      this.cameraRig.update(frameDt, this.input);

      this.hud.setVitals(
        this.player.health / this.player.stats.maxHealth,
        this.player.stamina / this.player.stats.maxStamina,
      );
    }

    this.input.endFrame();
    this.renderer.render(this.scene, this.camera);
    this.hud.tickFps(now);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.handleResize);
    this.input.dispose();
    this.renderer.dispose();
  }
}
