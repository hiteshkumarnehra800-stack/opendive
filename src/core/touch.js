// Mobile touch controls: virtual joystick, drag-to-look, action buttons.
// Feeds the existing Input class so game code is unchanged.

export function isTouchDevice() {
  try {
    const touch = (navigator.maxTouchPoints > 0) || ('ontouchstart' in window);
    if (!touch) return false;
    if (window.matchMedia) {
      return window.matchMedia('(pointer: coarse)').matches ||
        window.matchMedia('(hover: none)').matches;
    }
    return Math.min(screen.width, screen.height) < 820;
  } catch {
    return false;
  }
}

const LOOK_SPEED = 2.0;   // touch drag → look sensitivity multiplier
const PLACE_GRACE = 90;   // ms a place-tap stays "down" so one frame sees it

export class TouchControls {
  constructor(input) {
    this.input = input;
    input.touchMode = true;
    document.body.classList.add('touch-mode');
    this._build();
    this._bindLook();
    this._bindVisibilityPause();
  }

  _build() {
    const hud = document.getElementById('hud');
    const ui = document.createElement('div');
    ui.id = 'touch-ui';
    ui.innerHTML = `
      <div id="touch-joy"><div id="touch-joy-knob"></div></div>
      <button id="touch-sprint" class="touch-btn touch-round" aria-label="Sprint">&#187;</button>
      <button id="touch-jump" class="touch-btn touch-round" aria-label="Jump">&#9650;</button>
      <button id="touch-sneak" class="touch-btn touch-round touch-small" aria-label="Sneak/descend">&#9660;</button>
      <button id="touch-mine" class="touch-btn touch-round touch-big" aria-label="Mine / attack">&#9935;</button>
      <button id="touch-place" class="touch-btn touch-round" aria-label="Place block">&#9632;</button>
      <div id="touch-top">
        <button id="touch-inv" class="touch-btn touch-small" aria-label="Inventory">&#128188;</button>
        <button id="touch-debug" class="touch-btn touch-small" aria-label="Debug">F3</button>
        <button id="touch-pause" class="touch-btn touch-small" aria-label="Pause">&#10073;&#10073;</button>
      </div>`;
    hud.appendChild(ui);
    ui.addEventListener('contextmenu', (e) => e.preventDefault());

    this._bindJoystick();
    this._bindHold('touch-sprint', (d) => this.input.setTouchSprint(d));
    this._bindHold('touch-jump', (d) => this.input.setTouchJump(d));
    this._bindHold('touch-sneak', (d) => this.input.setTouchSneak(d));
    this._bindHold('touch-mine', (d) => this.input.setTouchButton(0, d));

    // place: tap = one block (grace keeps it down for a few frames), hold = repeat
    const place = document.getElementById('touch-place');
    let placeTimer = 0;
    this._bindHold('touch-place', (d) => {
      if (d) {
        clearTimeout(placeTimer);
        this.input.setTouchButton(2, true);
      } else {
        clearTimeout(placeTimer);
        placeTimer = setTimeout(() => this.input.setTouchButton(2, false), PLACE_GRACE);
      }
    });
    void place;

    document.getElementById('touch-inv').addEventListener('click', () => {
      this.input.onInventoryKey?.();
    });
    document.getElementById('touch-pause').addEventListener('click', () => {
      this.input.exitLock();
    });
    document.getElementById('touch-debug').addEventListener('click', () => {
      this.input.onDebugKey?.();
    });
  }

  _bindJoystick() {
    const joy = document.getElementById('touch-joy');
    const knob = document.getElementById('touch-joy-knob');
    const input = this.input;
    let pointerId = null;
    const R = 50;

    const move = (e) => {
      if (e.pointerId !== pointerId) return;
      const r = joy.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let ax = (e.clientX - cx) / R;
      let ay = (e.clientY - cy) / R;
      const len = Math.hypot(ax, ay);
      if (len > 1) { ax /= len; ay /= len; }
      knob.style.transform = `translate(${(ax * R * 0.55).toFixed(1)}px, ${(ay * R * 0.55).toFixed(1)}px)`;
      input.setTouchMove(ax, ay);
    };
    const end = (e) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      knob.style.transform = '';
      input.setTouchMove(0, 0);
    };

    joy.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pointerId = e.pointerId;
      try { joy.setPointerCapture(e.pointerId); } catch { /* noop */ }
      move(e);
    });
    joy.addEventListener('pointermove', move);
    joy.addEventListener('pointerup', end);
    joy.addEventListener('pointercancel', end);
  }

  _bindHold(id, fn) {
    const b = document.getElementById(id);
    let pointerId = null;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pointerId = e.pointerId;
      try { b.setPointerCapture(e.pointerId); } catch { /* noop */ }
      b.classList.add('active');
      fn(true);
    });
    const end = (e) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      b.classList.remove('active');
      fn(false);
    };
    b.addEventListener('pointerup', end);
    b.addEventListener('pointercancel', end);
  }

  _bindLook() {
    const canvas = document.getElementById('game-canvas');
    const input = this.input;
    const pointers = new Map();

    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { canvas.setPointerCapture(e.pointerId); } catch { /* noop */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') return;
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (dx || dy) input.addTouchLook(dx * LOOK_SPEED, dy * LOOK_SPEED);
    });
    const end = (e) => { pointers.delete(e.pointerId); };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  _bindVisibilityPause() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.input.locked) this.input.exitLock();
    });
  }
}
