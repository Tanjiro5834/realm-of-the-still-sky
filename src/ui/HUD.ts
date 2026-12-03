export class HUD {
  private readonly root: HTMLDivElement;
  private readonly healthFill: HTMLDivElement;
  private readonly staminaFill: HTMLDivElement;
  private readonly embersText: HTMLDivElement;
  private readonly fpsText: HTMLDivElement;
  private readonly lockOverlay: HTMLDivElement;

  private frames = 0;
  private lastFpsSample = performance.now();

  constructor(container: HTMLElement, onRequestLock: () => void) {
    this.root = document.createElement("div");
    this.root.id = "hud";

    this.root.innerHTML = `
      <div class="bars-container">
        <div class="bar-track">
          <div class="bar-fill health" id="hud-health"></div>
        </div>
        <div class="bar-track stamina">
          <div class="bar-fill stamina" id="hud-stamina"></div>
        </div>
      </div>
      <div class="embers-counter" id="hud-embers">EMBERS: 0</div>
      <div class="fps-counter" id="hud-fps">FPS: --</div>
      <div class="crosshair"></div>
      <div class="lock-overlay" id="hud-lock-overlay">
        <h1>Realm of the Still Sky</h1>
        <p>Click to play &bull; WASD Move &bull; Shift Sprint &bull; Space Jump &bull; C Dodge &bull; LMB Light &bull; RMB Heavy &bull; V View</p>
      </div>
    `;

    container.appendChild(this.root);

    this.healthFill = this.root.querySelector("#hud-health") as HTMLDivElement;
    this.staminaFill = this.root.querySelector(
      "#hud-stamina",
    ) as HTMLDivElement;
    this.embersText = this.root.querySelector("#hud-embers") as HTMLDivElement;
    this.fpsText = this.root.querySelector("#hud-fps") as HTMLDivElement;
    this.lockOverlay = this.root.querySelector(
      "#hud-lock-overlay",
    ) as HTMLDivElement;

    this.lockOverlay.addEventListener("click", onRequestLock);
  }

  public setPaused(paused: boolean): void {
    this.lockOverlay.classList.toggle("hidden", !paused);
  }

  public setVitals(healthRatio: number, staminaRatio: number): void {
    this.healthFill.style.width = `${Math.max(0, Math.min(1, healthRatio)) * 100}%`;
    this.staminaFill.style.width = `${Math.max(0, Math.min(1, staminaRatio)) * 100}%`;
  }

  public setEmbers(amount: number): void {
    this.embersText.textContent = `EMBERS: ${amount}`;
  }

  public tickFps(now: number): void {
    this.frames++;
    const elapsed = now - this.lastFpsSample;
    if (elapsed >= 500) {
      const fps = Math.round((this.frames * 1000) / elapsed);
      this.fpsText.textContent = `FPS: ${fps}`;
      this.frames = 0;
      this.lastFpsSample = now;
    }
  }
}
