// Keyboard + mouse (pointer lock) input state.

/**
 * Pure helper: virtual-joystick axis (-1..1) → movement direction flags.
 * ax: -1 left … +1 right; ay: -1 forward … +1 back. Dead zone 0.3.
 */
export function moveAxis(ax, ay) {
  return {
    forward: ay < -0.3,
    back: ay > 0.3,
    left: ax < -0.3,
    right: ax > 0.3,
  };
}

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.touchMode = false; // set by TouchControls on mobile
    this.keys = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.buttons = [false, false, false];
    this.wheelDelta = 0;
    this.locked = false;
    this.sensitivity = 0.0023;
    this.sprintLatch = false;
    this._lastW = 0;

    // edge events consumed once per frame
    this._pressed = new Set();
    this._mousePressed = [false, false, false];
    this._mouseReleased = [false, false, false];
    this.onLockChange = null;
    this.onNumberKey = null; // (n) => void  1..9
    this.onInventoryKey = null;
    this.onDebugKey = null;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      // don't hijack keys while the user is typing in a menu field
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
      this._pressed.add(e.code);
      // double-tap W = sprint latch (browser-safe alternative to Ctrl)
      if (e.code === 'KeyW') {
        const now = performance.now();
        if (now - this._lastW < 280) this.sprintLatch = true;
        this._lastW = now;
      }
      if (e.code.startsWith('Digit')) {
        const n = +e.code.slice(5);
        if (n >= 1 && n <= 9) this.onNumberKey?.(n - 1);
      }
      if (e.code === 'KeyE') this.onInventoryKey?.();
      if (e.code === 'F3') { e.preventDefault(); this.onDebugKey?.(); }
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyW') this.sprintLatch = false;
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.sprintLatch = false;
      this.buttons = [false, false, false];
      this._mousePressed = [false, false, false];
    });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      this.buttons[e.button] = true;
      this._mousePressed[e.button] = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (this.buttons[e.button]) this._mouseReleased[e.button] = true;
      this.buttons[e.button] = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    window.addEventListener('wheel', (e) => {
      if (!this.locked) return;
      this.wheelDelta += Math.sign(e.deltaY);
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) {
        this.keys.clear();
        this._pressed.clear();
        this.buttons = [false, false, false];
        this.sprintLatch = false;
      }
      this.onLockChange?.(this.locked);
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('contextmenu', (e) => {
      if (this.locked) e.preventDefault();
    });
  }

  requestLock() {
    if (this.touchMode) {
      // no pointer lock on touch devices — "locked" just means playing
      if (!this.locked) {
        this.locked = true;
        this.onLockChange?.(true);
      }
      return;
    }
    try {
      const p = this.canvas.requestPointerLock?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* pointer lock unavailable */ }
  }

  exitLock() {
    if (this.touchMode) {
      if (this.locked) {
        this.locked = false;
        this.keys.clear();
        this._pressed.clear();
        this.buttons = [false, false, false];
        this._mousePressed = [false, false, false];
        this._mouseReleased = [false, false, false];
        this.sprintLatch = false;
        this.onLockChange?.(false);
      }
      return;
    }
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  // ---------------- touch feeding API (mobile) ----------------
  setTouchMove(ax, ay) {
    const d = moveAxis(ax, ay);
    const set = (code, on) => { if (on) this.keys.add(code); else this.keys.delete(code); };
    set('KeyW', d.forward);
    set('KeyS', d.back);
    set('KeyA', d.left);
    set('KeyD', d.right);
  }

  setTouchJump(down) {
    if (down) {
      if (!this.keys.has('Space')) {
        this.keys.add('Space');
        this._pressed.add('Space'); // edge for jumpPressed / double-tap fly
      }
    } else {
      this.keys.delete('Space');
    }
  }

  setTouchSneak(on) {
    if (on) this.keys.add('ShiftLeft');
    else this.keys.delete('ShiftLeft');
  }

  setTouchButton(button, down) {
    if (down && !this.buttons[button]) {
      this.buttons[button] = true;
      this._mousePressed[button] = true;
    } else if (!down && this.buttons[button]) {
      this.buttons[button] = false;
      this._mouseReleased[button] = true;
    }
  }

  setTouchSprint(on) {
    this.sprintLatch = !!on;
  }

  addTouchLook(dx, dy) {
    if (!this.locked) return;
    this.mouseDX += dx;
    this.mouseDY += dy;
  }

  // per-frame snapshot for the player controller
  state() {
    return {
      forward: this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      back: this.keys.has('KeyS') || this.keys.has('ArrowDown'),
      left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
      jump: this.keys.has('Space'),
      jumpPressed: this._pressed.has('Space'),
      sneak: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      sprint: this.sprintLatch,
      onJump: null, onStep: null, onFlyToggle: null,
    };
  }

  consumeMouse() {
    const dx = this.mouseDX, dy = this.mouseDY, wheel = this.wheelDelta;
    this.mouseDX = 0; this.mouseDY = 0; this.wheelDelta = 0;
    return { dx, dy, wheel };
  }

  consumePressed() {
    const p = this._pressed;
    this._pressed = new Set();
    return p;
  }

  consumeMouseButton(button) {
    const was = this._mousePressed[button];
    this._mousePressed[button] = false;
    return was;
  }

  isDown(button) { return this.buttons[button]; }

  isKeyDown(code) { return this.keys.has(code); }
}
