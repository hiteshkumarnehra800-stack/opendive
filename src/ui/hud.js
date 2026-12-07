// HUD: hotbar, item names, toasts, debug overlay, inventory screen.

import { BLOCK_DEFS, BLOCK } from '../core/blocks.js';

export class HUD {
  constructor({ icons }) {
    this.icons = icons;
    this.hud = document.getElementById('hud');
    this.hotbarEl = document.getElementById('hotbar');
    this.itemNameEl = document.getElementById('item-name');
    this.toastEl = document.getElementById('toast');
    this.debugEl = document.getElementById('debug');
    this.hintEl = document.getElementById('hint');
    this.invEl = document.getElementById('inventory');
    this.invGrid = document.getElementById('inv-grid');
    this.invHotbar = document.getElementById('inv-hotbar');

    this.slots = []; // 9 divs
    this.activeSlot = 0;
    this.debugVisible = false;
    this.invOpen = false;
    this.selectedInvItem = null;

    this.onSlotClick = null;
    this.onInvAssign = null;

    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.innerHTML = `<span class="key">${i + 1}</span>`;
      slot.addEventListener('click', () => this.onSlotClick?.(i));
      this.hotbarEl.appendChild(slot);
      this.slots.push(slot);
    }

    this._itemNameTimer = null;
    this._toastTimer = null;
    this._hintTimer = setTimeout(() => this.hintEl?.classList.add('fading'), 14000);

    this._buildVitals();
    this._buildDeathScreen();
  }

  // ---------- vitals (hearts + air bubbles) ----------
  _buildVitals() {
    const wrap = document.createElement('div');
    wrap.id = 'vitals';
    wrap.className = 'hidden';
    this.heartsEl = document.createElement('div');
    this.heartsEl.className = 'hearts';
    this.bubblesEl = document.createElement('div');
    this.bubblesEl.className = 'bubbles';
    wrap.appendChild(this.heartsEl);
    wrap.appendChild(this.bubblesEl);
    document.getElementById('hud').appendChild(wrap);
    this.vitalsEl = wrap;

    this._hearts = [];
    for (let i = 0; i < 10; i++) {
      const h = document.createElement('span');
      h.className = 'heart';
      h.innerHTML = '<span class="h-back">♥</span><span class="h-fill">♥</span>';
      this.heartsEl.appendChild(h);
      this._hearts.push(h);
    }
    this._bubbles = [];
    for (let i = 0; i < 10; i++) {
      const b = document.createElement('span');
      b.className = 'bubble';
      this.bubblesEl.appendChild(b);
      this._bubbles.push(b);
    }
  }

  updateVitals(health, maxHealth, air) {
    if (!this.vitalsEl) return;
    this.vitalsEl.classList.remove('hidden');
    const hp = Math.max(0, health);
    for (let i = 0; i < 10; i++) {
      const need = i * 2 + 1; // hp for at least a half heart at i
      const full = hp >= (i + 1) * 2;
      const half = !full && hp >= need;
      const el = this._hearts[i];
      const fill = el.querySelector('.h-fill');
      fill.style.width = full ? '100%' : half ? '50%' : '0%';
      el.classList.toggle('empty', !full && !half);
    }
    const showBubbles = air < 10;
    this.bubblesEl.classList.toggle('hidden', !showBubbles);
    if (showBubbles) {
      const n = Math.ceil(air);
      for (let i = 0; i < 10; i++) {
        this._bubbles[i].classList.toggle('empty', i >= n);
      }
    }
  }

  hideVitals() {
    this.vitalsEl?.classList.add('hidden');
  }

  // ---------- death screen ----------
  _buildDeathScreen() {
    const el = document.createElement('div');
    el.id = 'death-screen';
    el.className = 'hidden';
    el.innerHTML = `
      <div class="death-box">
        <h1>You died!</h1>
        <p class="death-reason"></p>
        <button class="btn primary" id="respawn-btn">Respawn</button>
        <button class="btn" id="death-menu-btn">Title Screen</button>
      </div>`;
    document.body.appendChild(el);
    this.deathEl = el;
    this.deathReason = el.querySelector('.death-reason');
  }

  showDeath(reason, onRespawn, onMenu) {
    this.deathReason.textContent = reason || '';
    this.deathEl.classList.remove('hidden');
    el_click(this.deathEl, '#respawn-btn', onRespawn);
    el_click(this.deathEl, '#death-menu-btn', onMenu);
    document.exitPointerLock?.();
  }

  hideDeath() {
    this.deathEl?.classList.add('hidden');
  }

  // ---------- boss health bar ----------
  setBossBar(bar) {
    const key = bar ? `${bar.name}|${Math.ceil(bar.hp)}` : 'none';
    if (this._bossKey === key) return;
    this._bossKey = key;
    if (!this.bossEl) {
      const el = document.createElement('div');
      el.id = 'boss-bar';
      el.className = 'hidden';
      el.innerHTML = '<div class="boss-name"></div><div class="boss-track"><div class="boss-fill"></div></div>';
      document.getElementById('hud').appendChild(el);
      this.bossEl = el;
      this.bossName = el.querySelector('.boss-name');
      this.bossFill = el.querySelector('.boss-fill');
    }
    if (!bar) {
      this.bossEl.classList.add('hidden');
      return;
    }
    this.bossEl.classList.remove('hidden');
    this.bossName.textContent = bar.name;
    this.bossFill.style.width = `${Math.max(0, Math.min(100, (bar.hp / bar.max) * 100))}%`;
  }

  // ---------- world select ----------
  showWorldSelect({ worlds, activeId, onPlay, onCreate, onDelete }) {
    let el = document.getElementById('world-select');
    if (!el) {
      el = document.createElement('div');
      el.id = 'world-select';
      document.body.appendChild(el);
    }
    const list = worlds.map((w) => `
      <div class="world-row ${w.id === activeId ? 'active' : ''}" data-id="${w.id}">
        <div class="world-info">
          <span class="world-name">${escapeHtml(w.name)}</span>
          <span class="world-seed">Seed ${w.seed}</span>
        </div>
        <div class="world-actions">
          <button class="btn small play">Play</button>
          <button class="btn small del">✕</button>
        </div>
      </div>`).join('');

    el.innerHTML = `
      <div class="world-panel">
        <h1>TerraForge</h1>
        <h2>Select World</h2>
        <div class="world-list">
          ${list || '<div class="world-empty">No worlds yet — create one below.</div>'}
        </div>
        <div class="create-row">
          <input id="world-name" maxlength="32" placeholder="World name" value="">
          <input id="world-seed" maxlength="16" placeholder="Seed (optional)">
          <button class="btn primary" id="create-world">Create New World</button>
        </div>
        <p class="world-tip">Build a 3-wide × 4-tall obsidian frame, light it with flint &amp; steel → the Nether.</p>
      </div>`;
    el.classList.remove('hidden');

    el.querySelectorAll('.world-row').forEach((row) => {
      const id = row.dataset.id;
      row.querySelector('.play').addEventListener('click', () => onPlay?.(id));
      row.querySelector('.del').addEventListener('click', () => onDelete?.(id));
      row.addEventListener('dblclick', () => onPlay?.(id));
    });
    el.querySelector('#create-world').addEventListener('click', () => {
      const name = el.querySelector('#world-name').value;
      const seed = el.querySelector('#world-seed').value;
      onCreate?.(name, seed);
    });
    el.querySelector('#world-seed').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') el.querySelector('#create-world').click();
    });
  }

  hideWorldSelect() {
    document.getElementById('world-select')?.classList.add('hidden');
  }

  show() {
    this.hud.classList.remove('hidden');
    // re-arm the controls hint each time the HUD (re)appears
    if (this.hintEl) {
      this.hintEl.classList.remove('fading');
      clearTimeout(this._hintTimer);
      this._hintTimer = setTimeout(() => this.hintEl.classList.add('fading'), 14000);
    }
  }

  setActiveSlot(i) {
    this.activeSlot = i;
    this.slots.forEach((s, idx) => s.classList.toggle('active', idx === i));
  }

  updateHotbar(hotbar, inv) {
    for (let i = 0; i < 9; i++) {
      const slot = this.slots[i];
      const id = hotbar[i];
      const key = slot.querySelector('.key');
      const oldImg = slot.querySelector('img');
      const oldCount = slot.querySelector('.count');
      if (oldImg) oldImg.remove();
      if (oldCount) oldCount.remove();
      if (id == null) continue;
      const def = BLOCK_DEFS[id];
      const img = document.createElement('img');
      img.src = this.icons[id];
      img.alt = def?.name || '?';
      slot.appendChild(img);
      const count = inv[id] ?? 0;
      if (count > 0) {
        const c = document.createElement('span');
        c.className = 'count';
        c.textContent = count > 999 ? '999+' : count;
        slot.appendChild(c);
      }
      if (key) slot.appendChild(key);
      else {
        const k = document.createElement('span');
        k.className = 'key';
        k.textContent = i + 1;
        slot.appendChild(k);
      }
    }
    // re-append keys in order
    for (let i = 0; i < 9; i++) {
      const slot = this.slots[i];
      let key = slot.querySelector('.key');
      if (!key) {
        key = document.createElement('span');
        key.className = 'key';
        slot.appendChild(key);
      }
      key.textContent = i + 1;
      slot.appendChild(key);
    }
  }

  showItemName(name) {
    this.itemNameEl.textContent = name;
    this.itemNameEl.classList.remove('fading', 'hidden');
    clearTimeout(this._itemNameTimer);
    this._itemNameTimer = setTimeout(() => {
      this.itemNameEl.classList.add('fading');
    }, 1600);
  }

  toast(msg, duration = 1500) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('fading', 'hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toastEl.classList.add('fading'), duration);
  }

  toggleDebug(text) {
    this.debugVisible = !this.debugVisible;
    this.debugEl.classList.toggle('hidden', !this.debugVisible);
    if (this.debugVisible) this.debugEl.textContent = text;
  }

  setDebug(text) {
    if (this.debugVisible) this.debugEl.textContent = text;
  }

  // ---------- inventory ----------
  toggleInventory(hotbar, inv) {
    this.invOpen = !this.invOpen;
    this.invEl.classList.toggle('hidden', !this.invOpen);
    if (this.invOpen) this.renderInventory(hotbar, inv);
    return this.invOpen;
  }

  closeInventory() {
    this.invOpen = false;
    this.invEl.classList.add('hidden');
    this.selectedInvItem = null;
  }

  renderInventory(hotbar, inv) {
    this.invGrid.innerHTML = '';
    const ids = Object.keys(inv)
      .map(Number)
      .filter((id) => (inv[id] ?? 0) > 0 && id !== BLOCK.AIR)
      .sort((a, b) => a - b);

    if (ids.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'color:#8b939d;font-size:13px;grid-column:1/-1;padding:8px 0;';
      empty.textContent = 'Nothing collected yet — mine some blocks!';
      this.invGrid.appendChild(empty);
    }

    for (const id of ids) {
      const cell = document.createElement('div');
      cell.className = 'inv-slot' + (this.selectedInvItem === id ? ' selected' : '');
      cell.title = BLOCK_DEFS[id]?.name || '';
      const img = document.createElement('img');
      img.src = this.icons[id];
      cell.appendChild(img);
      const c = document.createElement('span');
      c.className = 'count';
      c.textContent = inv[id];
      cell.appendChild(c);
      cell.addEventListener('click', () => {
        this.selectedInvItem = this.selectedInvItem === id ? null : id;
        this.renderInventory(hotbar, inv);
      });
      this.invGrid.appendChild(cell);
    }

    this.invHotbar.innerHTML = '';
    for (let i = 0; i < 9; i++) {
      const cell = document.createElement('div');
      cell.className = 'inv-slot';
      const id = hotbar[i];
      if (id != null) {
        const img = document.createElement('img');
        img.src = this.icons[id];
        cell.appendChild(img);
        const c = document.createElement('span');
        c.className = 'count';
        c.textContent = inv[id] ?? 0;
        cell.appendChild(c);
        cell.title = BLOCK_DEFS[id]?.name || '';
      }
      cell.addEventListener('click', () => {
        if (this.selectedInvItem != null) {
          this.onInvAssign?.(i, this.selectedInvItem);
          this.selectedInvItem = null;
          this.renderInventory(hotbar, inv);
        }
      });
      this.invHotbar.appendChild(cell);
    }
  }
}

function el_click(root, sel, fn) {
  const b = root.querySelector(sel);
  if (b) b.onclick = fn; // assignment replaces any previous handler
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
