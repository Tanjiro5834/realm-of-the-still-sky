export class Input {
  private readonly keysDown = new Set<string>();
  private readonly keysPressed = new Set<string>();
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private locked = false;

  private readonly targetElement: HTMLElement;
  private readonly onLockChangeCallback?: (locked: boolean) => void;

  constructor(
    targetElement: HTMLElement,
    onLockChange?: (locked: boolean) => void,
  ) {
    this.targetElement = targetElement;
    this.onLockChangeCallback = onLockChange;

    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("mousedown", this.handleMouseDown);
    window.addEventListener("mouseup", this.handleMouseUp);
    window.addEventListener("mousemove", this.handleMouseMove);
    window.addEventListener("contextmenu", this.handleContextMenu);
    document.addEventListener(
      "pointerlockchange",
      this.handlePointerLockChange,
    );
  }

  public requestPointerLock(): void {
    if (!this.locked) {
      this.targetElement.requestPointerLock();
    }
  }

  public isPointerLocked(): boolean {
    return this.locked;
  }

  public isKeyDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  public wasKeyPressed(code: string): boolean {
    return this.keysPressed.has(code);
  }

  public consumeMouseDelta(): { x: number; y: number } {
    const delta = { x: this.mouseDeltaX, y: this.mouseDeltaY };
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return delta;
  }

  public endFrame(): void {
    this.keysPressed.clear();
  }

  public dispose(): void {
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("mousedown", this.handleMouseDown);
    window.removeEventListener("mouseup", this.handleMouseUp);
    window.removeEventListener("mousemove", this.handleMouseMove);
    window.removeEventListener("contextmenu", this.handleContextMenu);
    document.removeEventListener(
      "pointerlockchange",
      this.handlePointerLockChange,
    );
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.keysDown.has(e.code)) {
      this.keysPressed.add(e.code);
    }
    this.keysDown.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.locked) return;
    const code = `Mouse${e.button}`;
    if (!this.keysDown.has(code)) {
      this.keysPressed.add(code);
    }
    this.keysDown.add(code);
  };

  private handleMouseUp = (e: MouseEvent): void => {
    this.keysDown.delete(`Mouse${e.button}`);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.locked) return;
    this.mouseDeltaX += e.movementX;
    this.mouseDeltaY += e.movementY;
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.locked) {
      e.preventDefault();
    }
  };

  private handlePointerLockChange = (): void => {
    this.locked = document.pointerLockElement === this.targetElement;
    if (!this.locked) {
      this.keysDown.clear();
      this.keysPressed.clear();
      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;
    }
    this.onLockChangeCallback?.(this.locked);
  };
}
