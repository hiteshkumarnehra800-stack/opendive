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
  }

  show() {
    this.hud.classList.remove('hidden');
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

  toast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('fading', 'hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toastEl.classList.add('fading'), 1500);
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
