// ---------------------------------------------------------------------------
// ACE ARENA — ball physics
// Fixed small substeps, quadratic drag, topspin kick, net cord and a solver
// that lands the ball on the aiming reticle despite drag.
// ---------------------------------------------------------------------------
import * as THREE from '../vendor/three.module.js';
import { COURT, PHYS, clamp, rand } from './config.js';
import { netHeightAt } from './world.js';

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();

function makeBallTexture() {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d8f03c';
  ctx.fillRect(0, 0, W, H);
  // felt speckle
  for (let i = 0; i < 3500; i++) {
    ctx.fillStyle = `rgba(${Math.random() > 0.5 ? '120,150,20' : '255,255,220'},${Math.random() * 0.12})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  // the classic S seam, drawn twice around the sphere
  ctx.strokeStyle = 'rgba(255,255,255,.92)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const offset of [0, Math.PI]) {
    ctx.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const u = x / W;
      const y = H / 2 + Math.sin(u * Math.PI * 2 + offset) * H * 0.26;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // vertical seam
  ctx.beginPath();
  for (let y = 0; y <= H; y += 4) {
    const u = y / H;
    const x = W / 2 + Math.sin(u * Math.PI * 2) * W * 0.09;
    if (y === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function simulateLanding(pos, vel, maxT = 6) {
  const p = pos.clone();
  const v = vel.clone();
  const dt = 0.008;
  let t = 0;
  while (t < maxT) {
    const sp = v.length();
    _a.set(-v.x * sp * PHYS.drag, -PHYS.gravity - v.y * sp * PHYS.drag, -v.z * sp * PHYS.drag);
    v.addScaledVector(_a, dt);
    p.addScaledVector(v, dt);
    t += dt;
    if (p.y <= PHYS.ballR && v.y < 0) {
      return { pos: p.clone(), vel: v.clone(), time: t };
    }
  }
  return null;
}

// Solve an initial velocity so the ball (after drag) first touches y=0 at target.
function solveToTarget(from, target, flightTime, gravity = PHYS.gravity) {
  const vel = new THREE.Vector3();
  const T = Math.max(0.2, flightTime);
  vel.x = (target.x - from.x) / T;
  vel.z = (target.z - from.z) / T;
  vel.y = (target.y - from.y + 0.5 * gravity * T * T) / T;
  return vel;
}

function solveWithDrag(from, target, flightTime, aim = 1) {
  let T = flightTime;
  let best = null;
  for (let pass = 0; pass < 4; pass++) {
    let vel = solveToTarget(from, target, T);
    // compensate: simulate, then scale horizontal aim toward the target
    const sim = simulateLanding(from, vel, 4);
    if (sim) {
      const dx = target.x - from.x, dz = target.z - from.z;
      const lx = sim.pos.x - from.x, lz = sim.pos.z - from.z;
      const d = Math.hypot(dx, dz);
      const ld = Math.hypot(lx, lz);
      if (ld > 0.001 && d > 0.001) {
        const scale = clamp(d / ld, 0.75, 1.35) * aim;
        vel.x *= scale;
        vel.z *= scale;
        // re-solve vertical for the same landing time with the corrected horizontal
        vel.y = (target.y - from.y + 0.5 * PHYS.gravity * T * T) / T;
      }
    }
    best = { vel, T };
    // short pass to refine T when the target is behind the contact or very close
    const sim2 = simulateLanding(from, best.vel, 4);
    if (sim2) {
      const dd = Math.hypot(sim2.pos.x - target.x, sim2.pos.z - target.z);
      if (dd < 0.45) break;
      T *= clamp(1 + (dd * 0.02), 0.94, 1.08);
    }
  }
  return best;
}

function netClearance(from, vel) {
  if (Math.abs(from.z) < 0.01) return { y: from.y, clears: from.y > COURT.netH };
  const t = -from.z / vel.z;
  if (t < 0) return { y: 999, clears: true };
  const y = from.y + vel.y * t - 0.5 * PHYS.gravity * t * t;
  const x = from.x + vel.x * t;
  return { y, x, clears: Math.abs(x) > COURT.netPostX ? true : y > netHeightAt(x) + 0.08 };
}

export class Ball {
  constructor(scene) {
    this.scene = scene;
    this.pos = new THREE.Vector3(0, 1, 11);
    this.prev = this.pos.clone();
    this.vel = new THREE.Vector3();
    this.spin = 0;
    this.inPlay = false;
    this.dead = true;
    this.serve = false;
    this.lastHitter = null;
    this.bounces = 0;
    this.netTouched = false;
    this.events = [];
    this.hitCount = 0;
    this.maxSpeed = 0;

    const geo = new THREE.SphereGeometry(PHYS.ballR, 18, 14);
    const mat = new THREE.MeshStandardMaterial({
      map: makeBallTexture(), roughness: 0.82, metalness: 0,
      emissive: 0x8a9a10, emissiveIntensity: 0.22,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);

    // readable glow shell
    this.glow = new THREE.Mesh(
      new THREE.SphereGeometry(PHYS.ballR * 1.5, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xd8ff4c, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    scene.add(this.glow);

    // trail puffs
    const puffCanvas = document.createElement('canvas');
    puffCanvas.width = 64; puffCanvas.height = 64;
    const pctx = puffCanvas.getContext('2d');
    const pg = pctx.createRadialGradient(32, 32, 1, 32, 32, 31);
    pg.addColorStop(0, 'rgba(240,255,140,.95)');
    pg.addColorStop(0.4, 'rgba(200,240,60,.45)');
    pg.addColorStop(1, 'rgba(160,220,20,0)');
    pctx.fillStyle = pg;
    pctx.fillRect(0, 0, 64, 64);
    const puffTex = new THREE.CanvasTexture(puffCanvas);
    this.trail = [];
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({
        map: puffTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.scale.setScalar(0.2);
      scene.add(m);
      this.trail.push({ mesh: m, life: 0 });
    }
    this.trailClock = 0;

    // shadow
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(PHYS.ballR * 1.3, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })
    );
    this.shadow.rotation.x = -Math.PI / 2;
    scene.add(this.shadow);

    // bounce marks
    this.marks = [];
    const ringGeo = new THREE.RingGeometry(0.16, 0.2, 24);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
        color: 0xf3ffb0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
      }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      scene.add(m);
      this.marks.push({ mesh: m, life: 0 });
    }
    this.markIndex = 0;
  }

  resetAt(x, y, z) {
    this.pos.set(x, y, z);
    this.prev.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.inPlay = false;
    this.dead = true;
    this.serve = false;
    this.lastHitter = null;
    this.bounces = 0;
    this.netTouched = false;
    this.spin = 0;
    this.events.length = 0;
    this.hitCount = 0;
    this.mesh.position.copy(this.pos);
    this.glow.position.copy(this.pos);
    this.shadow.position.set(x, 0.015, z);
  }

  holdAt(x, y, z) {
    this.pos.set(x, y, z);
    this.prev.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.mesh.position.copy(this.pos);
    this.glow.position.copy(this.pos);
    this.shadow.position.set(x, 0.015, z);
  }

  // Launch a shot from the current position toward target (y = 0).
  // opts: { speed, power, spin, arc, aimScale, player }
  hitToward(target, opts = {}) {
    const power = clamp(opts.power ?? 0.6, 0, 1);
    const spin = clamp(opts.spin ?? 0.3, 0, 1);
    const from = this.pos.clone();
    const dx = target.x - from.x, dz = target.z - from.z;
    const dist = Math.hypot(dx, dz);
    const speed = opts.speed ?? (17 + power * 17);
    let T = clamp(dist / Math.max(8, speed), 0.55, 1.7);
    if (opts.arc) T = clamp(T * opts.arc, 0.5, 2.1);

    let { vel } = solveWithDrag(from, new THREE.Vector3(target.x, 0, target.z), T, opts.aimScale ?? 1);

    // make sure it clears the net; if not, add arc until it does (max 4 tries)
    for (let i = 0; i < 5; i++) {
      const nc = netClearance(from, vel);
      if (nc.clears || Math.abs(from.z) < 0.5) break;
      T *= 1.11;
      const solved = solveWithDrag(from, new THREE.Vector3(target.x, 0, target.z), T, opts.aimScale ?? 1);
      vel = solved.vel;
    }

    this.vel.copy(vel);
    this.spin = spin;
    this.inPlay = true;
    this.dead = false;
    this.serve = false;
    this.lastHitter = opts.player ?? null;
    this.bounces = 0;
    this.netTouched = false;
    this.hitCount++;
    this.maxSpeed = Math.max(this.maxSpeed, this.vel.length());
    this.events.push({ type: 'launch', speed: this.vel.length(), player: this.lastHitter });
  }

  serveTo(target, opts = {}) {
    const from = this.pos.clone();
    const dist = Math.hypot(target.x - from.x, target.z - from.z);
    const speed = opts.speed ?? 34;
    let T = clamp(dist / speed, 0.5, 1.05);
    let { vel } = solveWithDrag(from, new THREE.Vector3(target.x, 0, target.z), T, 1);
    for (let i = 0; i < 4; i++) {
      const nc = netClearance(from, vel);
      if (nc.clears) break;
      T *= 1.08;
      vel = solveWithDrag(from, new THREE.Vector3(target.x, 0, target.z), T, 1).vel;
    }
    this.vel.copy(vel);
    this.spin = 0.55;
    this.inPlay = true;
    this.dead = false;
    this.serve = true;
    this.lastHitter = opts.player ?? null;
    this.bounces = 0;
    this.netTouched = false;
    this.hitCount = 0;
    this.maxSpeed = this.vel.length();
    this.events.push({ type: 'launch', speed: this.vel.length(), player: this.lastHitter, serve: true });
  }

  // Predicted first ground contact, used by the AI.
  predictLanding(maxT = 4.5) {
    if (!this.inPlay || this.dead) return null;
    const sim = simulateLanding(this.pos, this.vel, maxT);
    if (!sim) return null;
    return { x: sim.pos.x, z: sim.pos.z, time: sim.time, vel: sim.vel };
  }

  // Where (and when) the ball reaches a comfortable strike zone on the +Z
  // half after its bounce.  The player's auto-pilot stands there and the hit
  // assist uses the time to time the swing.
  predictStrike(maxT = 4.5) {
    if (!this.inPlay || this.dead) return null;
    const p = this.pos.clone();
    const v = this.vel.clone();
    const dt = 0.012;
    let t = 0;
    let bounced = false;
    while (t < maxT) {
      const sp = v.length();
      _a.set(-v.x * sp * PHYS.drag, -PHYS.gravity - v.y * sp * PHYS.drag, -v.z * sp * PHYS.drag);
      v.addScaledVector(_a, dt);
      p.addScaledVector(v, dt);
      t += dt;
      if (p.y <= PHYS.ballR && v.y < 0) {
        p.y = PHYS.ballR;
        v.y = -v.y * PHYS.bounceY;
        v.x *= PHYS.bounceXZ;
        v.z *= PHYS.bounceXZ;
        bounced = true;
      }
      if (bounced && p.z > 0.35 && v.y < 0 && p.y > 0.6 && p.y < 1.7) {
        return { x: p.x, z: p.z, y: p.y, time: t };
      }
    }
    return null;
  }

  update(dt, surfaceBounce = 1) {
    this.prev.copy(this.pos);
    if (!this.inPlay || this.dead) {
      this.mesh.position.copy(this.pos);
      this.glow.position.copy(this.pos);
      this._updateFx(dt);
      return;
    }
    const steps = Math.min(8, Math.max(1, Math.ceil(dt / 0.008)));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      const sp = this.vel.length();
      _a.set(
        -this.vel.x * sp * PHYS.drag,
        -PHYS.gravity - this.vel.y * sp * PHYS.drag,
        -this.vel.z * sp * PHYS.drag
      );
      this.vel.addScaledVector(_a, h);
      if (this.vel.length() > PHYS.maxSpeed) this.vel.setLength(PHYS.maxSpeed);
      const pz = this.pos.z;
      const px = this.pos.x, py = this.pos.y;
      this.pos.addScaledVector(this.vel, h);

      // net cord
      if ((pz > 0 && this.pos.z <= 0) || (pz < 0 && this.pos.z >= 0)) {
        const t = pz / (pz - this.pos.z || 1);
        const cx = px + (this.pos.x - px) * t;
        const cy = py + (this.pos.y - py) * t;
        if (Math.abs(cx) < COURT.netWidth / 2 && cy < netHeightAt(cx) - PHYS.ballR * 0.35) {
          this.netTouched = true;
          this.pos.z = Math.sign(pz || 1) * 0.09;
          this.vel.z *= -PHYS.netDamp;
          this.vel.x *= 0.45;
          this.vel.y *= 0.35;
          this.events.push({ type: 'net', x: cx, y: cy });
          continue;
        }
      }

      // ground bounce
      if (this.pos.y <= PHYS.ballR && this.vel.y < 0) {
        const impactSpeed = Math.abs(this.vel.y);
        this.pos.y = PHYS.ballR;
        this.vel.y = -this.vel.y * PHYS.bounceY * surfaceBounce;
        const kick = 1 + this.spin * 0.14 + PHYS.bounceBoost * this.spin;
        this.vel.x *= PHYS.bounceXZ * kick;
        this.vel.z *= PHYS.bounceXZ * kick;
        this.spin *= 0.55;
        this.bounces++;
        this.events.push({
          type: 'bounce', x: this.pos.x, z: this.pos.z,
          side: this.pos.z > 0 ? 'user' : 'ai',
          bounceIndex: this.bounces, impactSpeed,
        });
        if (this.vel.length() < 1.3) {
          this.vel.multiplyScalar(0.5);
        }
        this._spawnMark(this.pos.x, this.pos.z);
      }

      // stop runaway balls
      if (Math.abs(this.pos.x) > 19 || Math.abs(this.pos.z) > 26 || this.pos.y > 30) {
        this.dead = true;
        this.inPlay = false;
        this.events.push({ type: 'lost', x: this.pos.x, z: this.pos.z });
        break;
      }
    }

    this.mesh.position.copy(this.pos);
    this.mesh.rotation.x += this.vel.z * dt * 1.4;
    this.mesh.rotation.z -= this.vel.x * dt * 1.4;
    this.mesh.rotation.y += this.vel.length() * dt * 1.1;
    this.glow.position.copy(this.pos);
    this.glow.scale.setScalar(1 + Math.sin(performance.now() * 0.008) * 0.08);
    this.shadow.position.set(this.pos.x, 0.014, this.pos.z);
    const shadowScale = clamp(1 - this.pos.y / 12, 0.35, 1);
    this.shadow.scale.setScalar(shadowScale);
    this.shadow.material.opacity = 0.3 * shadowScale;
    this._updateFx(dt);
  }

  _spawnMark(x, z) {
    const m = this.marks[this.markIndex];
    this.markIndex = (this.markIndex + 1) % this.marks.length;
    m.mesh.position.set(x, 0.02, z);
    m.mesh.scale.setScalar(1);
    m.mesh.visible = true;
    m.life = 1;
    m.mesh.material.opacity = 0.85;
  }

  _updateFx(dt) {
    this.trailClock += dt;
    if (this.trailClock > 0.016 && this.inPlay && !this.dead) {
      this.trailClock = 0;
      const item = this.trail.find((t) => t.life <= 0) || this.trail[0];
      item.life = 1;
      item.mesh.position.copy(this.pos);
      item.mesh.scale.setScalar(0.26 + this.vel.length() * 0.003);
    }
    for (const t of this.trail) {
      if (t.life > 0) {
        t.life -= dt * 3.2;
        t.mesh.material.opacity = Math.max(0, t.life) * 0.5;
        t.mesh.scale.multiplyScalar(1 - dt * 1.2);
      } else if (t.mesh.material.opacity !== 0) {
        t.mesh.material.opacity = 0;
      }
    }
    for (const m of this.marks) {
      if (m.life > 0) {
        m.life -= dt * 1.6;
        m.mesh.scale.addScalar(dt * 2.6);
        m.mesh.material.opacity = Math.max(0, m.life) * 0.8;
        if (m.life <= 0) m.mesh.visible = false;
      }
    }
  }

  consumeEvents() {
    const list = this.events.slice();
    this.events.length = 0;
    return list;
  }

  setVisible(v) {
    this.mesh.visible = v;
    this.glow.visible = v;
    this.shadow.visible = v;
    if (!v) for (const t of this.trail) t.mesh.visible = false;
    else for (const t of this.trail) t.mesh.visible = true;
  }

  burst() {
    for (let i = 0; i < this.trail.length; i++) {
      const t = this.trail[i];
      t.life = 0.4 + Math.random() * 0.3;
      t.mesh.position.copy(this.pos);
      t.mesh.position.x += rand(-0.15, 0.15);
      t.mesh.position.y += rand(-0.1, 0.2);
      t.mesh.position.z += rand(-0.15, 0.15);
      t.mesh.scale.setScalar(rand(0.2, 0.45));
    }
  }
}
