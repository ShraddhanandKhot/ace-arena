// ---------------------------------------------------------------------------
// ACE ARENA — input
// Mouse/keyboard: move with WASD / arrows, hold to charge, drag to aim,
// release to swing.  Touch: left thumb joystick, right thumb hold/drag/release.
// ---------------------------------------------------------------------------
import * as THREE from '../vendor/three.module.js';
import { COURT, PLAY, clamp } from './config.js';

const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export class Input {
  constructor(camera, renderer) {
    this.camera = camera;
    this.renderer = renderer;
    this.keys = new Set();
    this.move = { x: 0, z: 0 };
    this.aim = new THREE.Vector3(3.0, 0, -9.2);
    this.aimManual = false;
    this.charging = false;
    this.chargeT = 0;
    this.pointerId = null;
    this.releaseQueue = [];
    this.pressQueue = [];
    this.active = false;
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.stick = { active: false, x: 0, y: 0, ox: 0, oy: 0, id: null };
    this.stickVec = { x: 0, z: 0 };
    this.lastPointer = { x: 0.5, y: 0.5 };
    this.raycaster = new THREE.Raycaster();
    this._bind();

    if (this.touch) document.body.classList.add('touch');
    this.stickEl = document.getElementById('stick');
    this.knobEl = document.getElementById('stickKnob');
  }

  _bind() {
    const el = this.renderer.domElement;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.code === 'Space' && !e.repeat) {
        this.keys.add('Space');
        if (this.active && !this.charging) this._beginCharge();
        return;
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space' && this.charging) this._releaseCharge();
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      if (this.charging) this._releaseCharge();
      this._endStick();
    });

    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      if (e.button !== undefined && e.button !== 0) return;
      if (e.pointerType === 'touch') {
        // left-bottom quadrant drives the joystick
        if (e.clientX < window.innerWidth * 0.46 && e.clientY > window.innerHeight * 0.5) {
          this._startStick(e);
          return;
        }
      }
      if (this.charging) return;
      this.pointerId = e.pointerId;
      this.aimAnchor = { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' };
      try { el.setPointerCapture?.(e.pointerId); } catch { /* synthetic / already released */ }
      // Do not snap the aim to the touch/click point: a plain hold should use
      // the service-box default (or the auto aim), while dragging aims.
      this._beginCharge();
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && this.stick.active && e.pointerId === this.stick.id) {
        this._moveStick(e);
        return;
      }
      // Touch: ignore finger jitter on a plain tap so a tap-to-swing never
      // nudges the aim.  Aiming starts once the thumb actually drags.
      if (this.aimAnchor && this.aimAnchor.touch) {
        const d = Math.hypot(e.clientX - this.aimAnchor.x, e.clientY - this.aimAnchor.y);
        if (d < 16) return;
      }
      this._updateAim(e.clientX, e.clientY);
    });
    const up = (e) => {
      if (this.stick.active && e.pointerId === this.stick.id) { this._endStick(); return; }
      if (!this.charging) return;
      if (this.pointerId !== null && e.pointerId !== undefined && e.pointerId !== this.pointerId) return;
      this._releaseCharge();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    window.addEventListener('pointerup', (e) => {
      if (this.charging && this.pointerId === null) this._releaseCharge();
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _startStick(e) {
    this.stick.active = true;
    this.stick.id = e.pointerId;
    this.stick.ox = e.clientX;
    this.stick.oy = e.clientY;
    this.stick.x = e.clientX;
    this.stick.y = e.clientY;
    if (this.stickEl) {
      this.stickEl.classList.add('on');
      this.stickEl.style.left = e.clientX + 'px';
      this.stickEl.style.top = e.clientY + 'px';
    }
    if (this.knobEl) {
      this.knobEl.style.left = e.clientX + 'px';
      this.knobEl.style.top = e.clientY + 'px';
    }
  }

  _moveStick(e) {
    const R = 44;
    let dx = e.clientX - this.stick.ox;
    let dy = e.clientY - this.stick.oy;
    const len = Math.hypot(dx, dy);
    if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
    this.stick.x = this.stick.ox + dx;
    this.stick.y = this.stick.oy + dy;
    if (this.knobEl) {
      this.knobEl.style.left = this.stick.x + 'px';
      this.knobEl.style.top = this.stick.y + 'px';
    }
    this.stickVec.x = dx / R;
    this.stickVec.z = dy / R;
  }

  _endStick() {
    this.stick.active = false;
    this.stick.id = null;
    this.stickVec.x = 0;
    this.stickVec.z = 0;
    if (this.stickEl) this.stickEl.classList.remove('on');
  }

  _beginCharge() {
    this.charging = true;
    this.chargeT = 0;
    this.pressQueue.push({ t: performance.now() });
  }

  _releaseCharge() {
    const power = clamp(this.chargeT / PLAY.chargeMax, 0.06, 1);
    this.releaseQueue.push({ power, t: performance.now() });
    this.charging = false;
    this.chargeT = 0;
    this.pointerId = null;
    this.aimAnchor = null;
  }

  _updateAim(cx, cy) {
    this.lastPointer.x = cx;
    this.lastPointer.y = cy;
    const ndc = new THREE.Vector2(
      (cx / window.innerWidth) * 2 - 1,
      -(cy / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(GROUND, hit)) {
      // map anything on the player's side onto the far side so aiming never dies
      hit.x = clamp(hit.x, -COURT.halfSingles + 0.3, COURT.halfSingles - 0.3);
      hit.z = clamp(hit.z, -COURT.halfL + 0.35, -0.85);
      this.aim.set(hit.x, 0, hit.z);
      this.aimManual = true;
    }
  }

  // Aim target with a safe auto fallback when the mouse has not been used.
  aimTarget(playerX, out = new THREE.Vector3()) {
    if (this.aimManual) return out.copy(this.aim);
    // cross-court, deep: aims away from where the player is standing
    const side = playerX > 0.4 ? -1 : 1;
    out.set(side * 2.9, 0, -9.4);
    return out;
  }

  update(dt) {
    let x = 0, z = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;
    if (this.stick.active) {
      x += this.stickVec.x;
      z += this.stickVec.z;
    }
    const len = Math.hypot(x, z);
    if (len > 1) { x /= len; z /= len; }
    this.move.x = x;
    this.move.z = clamp(z, -1, 1);
    if (this.charging) this.chargeT = Math.min(PLAY.chargeMax, this.chargeT + dt);
  }

  chargePower() {
    return clamp(this.chargeT / PLAY.chargeMax, 0.06, 1);
  }

  setActive(v) {
    this.active = v;
    if (!v) {
      this.charging = false;
      this.chargeT = 0;
      this.pointerId = null;
      this.aimAnchor = null;
      this._endStick();
      this.releaseQueue.length = 0;
      this.pressQueue.length = 0;
      this.keys.clear();
    }
  }

  takeRelease() {
    return this.releaseQueue.shift() || null;
  }

  takePress() {
    return this.pressQueue.shift() || null;
  }

  flush() {
    this.releaseQueue.length = 0;
    this.pressQueue.length = 0;
  }
}
