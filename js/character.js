// ---------------------------------------------------------------------------
// ACE ARENA — tennis player
// The shared rigged athlete (blonde/curly hair variants, 74-bone skeleton)
// dressed for tennis, with a runtime racket and a procedural two-bone IK
// swing layered over the authored Idle / Run clips.
// ---------------------------------------------------------------------------
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { clone as cloneSkeleton } from '../vendor/SkeletonUtils.js';
import { PLAY, clamp } from './config.js';

const SOURCE = './public/models/tennis-player.glb?v=7';
const loader = new GLTFLoader();
let asset = null;
let loading = false;
const waiting = [];

function loadAsset() {
  if (loading || asset) return;
  loading = true;
  loader.loadAsync(SOURCE)
    .then((gltf) => {
      asset = gltf;
      const names = gltf.animations.map((a) => a.name).join(', ');
      console.info(`[tennis] player rig ready (${names})`);
      for (const cb of waiting.splice(0)) cb(gltf);
    })
    .catch((err) => {
      console.warn('[tennis] player rig failed, using fallback body', err);
      for (const cb of waiting.splice(0)) cb(null);
    });
}

export function preloadPlayer(cb) {
  if (asset) { cb(asset); return; }
  waiting.push(cb);
  loadAsset();
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m1 = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

function basisQuat(yDir, zDir, out) {
  const y = _v1.copy(yDir).normalize();
  const z = _v2.copy(zDir);
  z.addScaledVector(y, -z.dot(y));
  if (z.lengthSq() < 0.0001) z.copy(UP);
  z.normalize();
  const x = _v3.crossVectors(y, z).normalize();
  z.crossVectors(x, y).normalize();
  _m1.makeBasis(x, y, z);
  return out.setFromRotationMatrix(_m1);
}

function makeRacket(frameColor, accentColor) {
  const grp = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.38, metalness: 0.28 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.9 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.6 });

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.28, 10), gripMat);
  handle.position.y = 0.14;
  grp.add(handle);

  const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.17, 8), frameMat);
  throat.position.y = 0.34;
  grp.add(throat);

  const head = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.016, 8, 30), frameMat);
  head.scale.set(1, 1.18, 1);
  head.position.y = 0.53;
  grp.add(head);

  // strings
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(235,242,248,.85)';
  ctx.lineWidth = 1;
  for (let i = 4; i < 128; i += 8) {
    ctx.beginPath(); ctx.moveTo(i, 4); ctx.lineTo(i, 124); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, i); ctx.lineTo(124, i); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const strings = new THREE.Mesh(
    new THREE.PlaneGeometry(0.29, 0.345),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false })
  );
  strings.position.y = 0.53;
  grp.add(strings);

  // throat bridge
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.022, 0.028), frameMat);
  bridge.position.y = 0.41;
  grp.add(bridge);

  // grip band
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.035, 10), accentMat);
  band.position.y = 0.275;
  grp.add(band);

  grp.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; }
  });
  grp.userData.length = 0.69;
  return grp;
}

export class TennisPlayer {
  constructor(scene, athlete, opts = {}) {
    this.scene = scene;
    this.athlete = athlete;
    this.isUser = !!opts.isUser;
    this.baseYaw = opts.baseYaw ?? (this.isUser ? Math.PI / 2 : -Math.PI / 2);
    this.root = new THREE.Group();
    this.root.position.set(opts.x ?? 0, 0, opts.z ?? (this.isUser ? 11.4 : -11.4));
    this.root.rotation.y = this.baseYaw;
    this.pos = new THREE.Vector3(this.root.position.x, 0, this.root.position.z);
    this.vel = new THREE.Vector3();
    this.yaw = this.baseYaw;
    this.targetYaw = this.baseYaw;
    this.speed = 0;
    this.swing = null;
    this.contactEvent = null;
    this.glb = null;
    this.mixer = null;
    this.actions = {};
    this.currentAction = null;
    this.ready = false;
    this.contacts = 0;
    this.lastBall = null;

    scene.add(this.root);
    this._buildShadow();
    // The user's player is already identified by the third-person camera;
    // keep the floating tag only over the opponent.
    if (!this.isUser) this._buildLabel();

    this.racket = makeRacket(athlete.racket || 0xffd23f, athlete.trim || 0xffffff);
    this.racket.visible = false;
    scene.add(this.racket);

    preloadPlayer((gltf) => {
      if (gltf) this.attachGLB(gltf);
      else this.buildFallback();
    });
  }

  _buildLabel() {
    const W = 256, H = 96;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const accent = this.isUser ? '#d8ff4c' : '#ff8a6b';
    // panel
    const x0 = 8, y0 = 4, w = W - 16, h = 62, r = 18;
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0);
    ctx.arcTo(x0 + w, y0, x0 + w, y0 + h, r);
    ctx.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
    ctx.arcTo(x0, y0 + h, x0, y0, r);
    ctx.arcTo(x0, y0, x0 + w, y0, r);
    ctx.closePath();
    ctx.fillStyle = 'rgba(4,12,21,.86)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = accent;
    ctx.stroke();
    // pointer
    ctx.beginPath();
    ctx.moveTo(W / 2 - 12, y0 + h - 1);
    ctx.lineTo(W / 2 + 12, y0 + h - 1);
    ctx.lineTo(W / 2, H - 8);
    ctx.closePath();
    ctx.fillStyle = 'rgba(4,12,21,.86)';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // text
    ctx.fillStyle = accent;
    ctx.font = '900 34px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.isUser ? 'YOU' : 'RIVAL', W / 2, y0 + h / 2 - 1);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex, transparent: true, depthTest: false, depthWrite: false,
    });
    this.label = new THREE.Sprite(mat);
    this.label.scale.set(0.9, 0.337, 1);
    this.label.position.set(0, 2.18, 0);
    this.label.renderOrder = 30;
    this.root.add(this.label);
  }

  _buildShadow() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,.5)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.65),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.75 })
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    this.root.add(this.shadow);
  }

  attachGLB(gltf) {
    if (this.glb) return;
    const athlete = this.athlete;
    const model = cloneSkeleton(gltf.scene);
    const tint = (mat) => {
      if (!mat) return mat;
      const c = mat.clone();
      const name = c.name || '';
      if (name === 'kit_jersey') c.color.setHex(athlete.shirt);
      else if (name === 'kit_shorts') c.color.setHex(athlete.shorts);
      else if (name === 'kit_socks') c.color.setHex(athlete.socks);
      else if (name === 'kit_trim') c.color.setHex(athlete.trim);
      else if (name === 'skin') c.color.setHex(athlete.skin);
      else if (name === 'hair') c.color.setHex(athlete.hair);
      else if (name === 'boot') c.color.setHex(athlete.boot ?? 0xffffff);
      else if (name === 'boot_sole') c.color.setHex(0x22262c);
      else if (name.startsWith('kit_number')) {
        c.color.setHex(athlete.shirt);
        c.transparent = true;
        c.alphaTest = 0.01;
        c.depthWrite = false;
      }
      c.needsUpdate = true;
      return c;
    };

    const hideNumber = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = false;
      o.frustumCulled = false;
      if (Array.isArray(o.material)) o.material = o.material.map(tint);
      else o.material = tint(o.material);
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.some((m) => m && (m.name || '').startsWith('kit_number'))) hideNumber.push(o);
    });
    for (const o of hideNumber) o.visible = false;

    // one hair style
    const hair = [];
    model.traverse((o) => {
      const mm = (o.name || '').match(/^hair_(\d+)$/);
      if (mm) hair.push({ o, i: Number(mm[1]) });
    });
    for (const h of hair) h.o.visible = h.i === athlete.hairVariant;

    this.glbPivot = new THREE.Group();
    this.glbPivot.rotation.y = Math.PI / 2;
    this.glbPivot.scale.setScalar(athlete.scale ?? 1);
    this.glbPivot.add(model);
    this.root.add(this.glbPivot);
    this.glb = model;
    this.racket.visible = true;

    // GLTFLoader sanitizes the Blender names ("scout:wrist.R" ->
    // "scoutwristR"), so look up the sanitized spelling and keep fallbacks.
    const bone = (...names) => {
      for (const n of names) {
        const o = model.getObjectByName(n);
        if (o) return o;
      }
      return null;
    };
    this.bones = {
      spine: bone('scoutspine05', 'scoutspine04', 'scout:spine05'),
      chest: bone('scoutspine04', 'scout:spine04'),
      head: bone('scouthead', 'scout:head'),
      upperR: bone('scoutupperarm01R', 'scout:upperarm01.R'),
      lowerR: bone('scoutlowerarm01R', 'scout:lowerarm01.R'),
      wristR: bone('scoutwristR', 'scout:wrist.R'),
      upperL: bone('scoutupperarm01L', 'scout:upperarm01.L'),
      lowerL: bone('scoutlowerarm01L', 'scout:lowerarm01.L'),
      wristL: bone('scoutwristL', 'scout:wrist.L'),
    };
    console.info('[tennis] bones', Object.fromEntries(Object.entries(this.bones).map(([k, v]) => [k, !!v])));

    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      this.actions[clip.name] = this.mixer.clipAction(clip);
    }
    this.playLocomotion('Idle', 0);
    this.mixer.update(0);
    this.root.updateMatrixWorld(true);

    this._smoothHand = null;
    this._racketQInit = false;
    this.ready = true;
  }

  buildFallback() {
    if (this.glb) return;
    const a = this.athlete;
    const grp = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: a.skin, roughness: 0.72 });
    const shirt = new THREE.MeshStandardMaterial({ color: a.shirt, roughness: 0.82 });
    const shorts = new THREE.MeshStandardMaterial({ color: a.shorts, roughness: 0.85 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 4, 10), shirt);
    torso.position.y = 1.18;
    grp.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), skin);
    head.position.y = 1.66;
    grp.add(head);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.58, 4, 8), shorts);
      leg.position.set(0.1 * s, 0.52, 0);
      grp.add(leg);
    }
    this.root.add(grp);
    this.fallbackBody = grp;
    this.racket.visible = true;
    this.ready = true;
  }

  playLocomotion(name, fade = 0.2) {
    const next = this.actions[name];
    if (!next || this.currentAction === next) return;
    next.reset().setLoop(THREE.LoopRepeat, Infinity).play();
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.setEffectiveTimeScale(1);
    const prev = this.currentAction;
    if (prev && fade > 0) prev.crossFadeTo(next, fade, false);
    else if (prev) prev.stop();
    this.currentAction = next;
  }

  // duration in seconds, contact is a fraction of the swing
  startSwing(kind = 'forehand', dur = PLAY.swingTime) {
    if (this.swing) return false;
    this.swing = {
      kind, t: 0, dur,
      contact: kind === 'serve' ? PLAY.serveContact : PLAY.swingContact,
      fired: false, consumed: false,
      // Turn the body toward the ball side while hitting. Forehand is the
      // player's right, backhand the left; this is a limited shoulder turn,
      // never a full spin.
      turn: kind === 'forehand' ? -0.5 : kind === 'backhand' ? 0.5 : 0,
      contactPoint: new THREE.Vector3(),
    };
    this.contacts++;
    return true;
  }

  takeContactEvent() {
    if (!this.swing || !this.swing.fired || this.swing.consumed) return null;
    this.swing.consumed = true;
    return this.swing;
  }

  get isSwinging() { return !!this.swing; }

  reset(x, z, yaw = this.baseYaw) {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.targetYaw = yaw;
    this.root.position.set(x, 0, z);
    this.root.rotation.y = yaw;
    this.swing = null;
    this.contactEvent = null;
    this.speed = 0;
    this._smoothHand = null;
    this._racketQInit = false;
    this.syncRoot();
  }

  move(dt, mx, mz, speedScale = 1, bounds = {}) {
    const speed = PLAY.playerSpeed * speedScale;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const wantX = mx * speed, wantZ = mz * speed;
    const rate = (len > 0.05 ? PLAY.accel : PLAY.decel) * dt;
    this.vel.x += clamp(wantX - this.vel.x, -rate, rate);
    this.vel.z += clamp(wantZ - this.vel.z, -rate, rate);
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    const minX = bounds.minX ?? -PLAY.sideStopX;
    const maxX = bounds.maxX ?? PLAY.sideStopX;
    const minZ = bounds.minZ ?? (this.isUser ? PLAY.netStopZ : -PLAY.backStopZ);
    const maxZ = bounds.maxZ ?? (this.isUser ? PLAY.backStopZ : -PLAY.netStopZ);
    this.pos.x = clamp(this.pos.x, minX, maxX);
    this.pos.z = clamp(this.pos.z, minZ, maxZ);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.syncRoot();
  }

  syncRoot() {
    this.root.position.set(this.pos.x, 0, this.pos.z);
    this.root.rotation.y = this.yaw;
    if (this.shadow) this.shadow.position.y = 0.02;
  }

  updateVisual(dt, ball) {
    if (!this.ready) return;
    this.ballX = ball ? ball.pos.x - this.pos.x : 0;

    // Body faces the opponent player directly (not the ball, not the lean).
    // A clamped offset keeps the stance sane if they converge at the net.
    let off = 0;
    if (this.opponent) {
      const dx = this.opponent.pos.x - this.pos.x;
      const dz = this.opponent.pos.z - this.pos.z;
      const desired = Math.atan2(-dz, dx);
      let da = desired - this.baseYaw;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      off = clamp(da, -0.55, 0.55);
    }
    // A slice of the body turn toward the ball side makes the swing read
    // correctly and keeps the racket on the same side as the ball.
    if (this.swing && this.swing.kind !== 'serve') off += this.swing.turn;
    this.targetYaw = this.baseYaw + clamp(off, -0.85, 0.85);

    // smooth facing with a capped angular speed (no spinning)
    let diff = ((this.targetYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    const step = clamp(diff * 10 * dt, -6 * dt, 6 * dt);
    this.yaw += step;
    this.root.rotation.y = this.yaw;
    if (this.mixer) {
      if (!this.isSwinging) this.playLocomotion(this.speed > 0.4 ? 'Run' : 'Idle', 0.22);
      const run = this.actions.Run;
      if (run) run.setEffectiveTimeScale(clamp(this.speed / 5.2, 0.75, 1.5));
      this.mixer.update(dt);
    }

    if (this.swing) {
      this.swing.t += dt;
      if (!this.swing.fired && this.swing.t >= this.swing.contact) {
        this.swing.fired = true;
        this.contactEvent = this.swing;
      }
      if (this.swing.t >= this.swing.dur) {
        this.swing = null;
        this.contactEvent = null;
      }
    }

    this.root.updateMatrixWorld(true);
    if (this.glb && this.bones && this.bones.upperR) this._poseArms(ball, dt);
    this._placeRacket(ball, dt);
    if (this.glb) this.root.updateMatrixWorld(true);
  }

  _shoulderWorld(out) {
    return this.bones.upperR.getWorldPosition(out);
  }

  _poseArms(ball, dt) {
    const b = this.bones;
    const shoulder = this._shoulderWorld(_v1.clone());
    // Analytic body axes: local +X is forward, local +Z is the player's right.
    const forward = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const right = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));

    let handTarget = new THREE.Vector3();
    let handleDir = new THREE.Vector3();
    let faceDir = new THREE.Vector3();

    if (this.swing) {
      const s = this.swing;
      const kind = s.kind;
      const p = clamp(s.t / s.dur, 0, 1);
      // 0 = wind-up, 1 = contact, 2 = follow-through
      const cp = s.kind === 'serve' ? PLAY.serveContact / PLAY.serveSwingTime : PLAY.swingContact / PLAY.swingTime;
      let seg, q;
      if (p < cp * 0.86) { seg = 0; q = clamp(p / (cp * 0.86), 0, 1); }
      else if (p < cp) { seg = 0.5; q = clamp((p - cp * 0.86) / (cp * 0.14), 0, 1); }
      else { seg = 1; q = clamp((p - cp) / (1 - cp), 0, 1); }
      q = q * q * (3 - 2 * q);

      if (kind === 'serve') {
        // low start -> overhead contact -> snap down
        const low = new THREE.Vector3().copy(shoulder)
          .addScaledVector(forward, 0.2).addScaledVector(right, 0.1).addScaledVector(UP, -0.3);
        const high = new THREE.Vector3().copy(shoulder)
          .addScaledVector(forward, 0.16).addScaledVector(right, 0.08).addScaledVector(UP, 0.52);
        const down = new THREE.Vector3().copy(shoulder)
          .addScaledVector(forward, 0.46).addScaledVector(right, -0.2).addScaledVector(UP, 0.02);
        if (p < 0.35) handTarget.lerpVectors(low, low.clone().addScaledVector(UP, 0.14), q);
        else if (p < cp) handTarget.lerpVectors(low.clone().addScaledVector(UP, 0.14), high, q);
        else handTarget.lerpVectors(high, down, q);
      } else if (kind === 'backhand') {
        const wind = new THREE.Vector3().copy(shoulder)
          .addScaledVector(forward, 0.16).addScaledVector(right, -0.4).addScaledVector(UP, 0.06);
        const hit = new THREE.Vector3().copy(shoulder)
          .addScaledVector(forward, 0.42).addScaledVector(right, -0.24).addScaledVector(UP, -0.04);
        const follow = new THREE.Vector3().copy(shoulder)
          .addScaledVector(forward, 0.4).addScaledVector(right, -0.08).addScaledVector(UP, 0.18);
        if (seg === 0) handTarget.lerpVectors(wind, wind, q);
        else if (seg === 0.5) handTarget.lerpVectors(wind, hit, q);
        else handTarget.lerpVectors(hit, follow, q);
      } else {
        const wind = new THREE.Vector3().copy(shoulder)
          .addScaledVector(forward, 0.06).addScaledVector(right, 0.42).addScaledVector(UP, 0.02);
        const hit = new THREE.Vector3().copy(shoulder)
          .addScaledVector(forward, 0.44).addScaledVector(right, 0.26).addScaledVector(UP, -0.02);
        const follow = new THREE.Vector3().copy(shoulder)
          .addScaledVector(forward, 0.4).addScaledVector(right, 0.08).addScaledVector(UP, 0.2);
        if (seg === 0) handTarget.lerpVectors(wind, wind, q);
        else if (seg === 0.5) handTarget.lerpVectors(wind, hit, q);
        else handTarget.lerpVectors(hit, follow, q);
      }

      if (kind === 'serve') {
        if (p < cp) {
          handleDir.copy(UP).multiplyScalar(0.8).addScaledVector(forward, 0.25).addScaledVector(right, 0.15);
          faceDir.copy(forward);
        } else {
          handleDir.copy(UP).multiplyScalar(0.55).addScaledVector(forward, 0.7);
          faceDir.copy(forward).addScaledVector(UP, 0.1);
        }
      } else if (kind === 'backhand') {
        handleDir.copy(UP).multiplyScalar(0.62).addScaledVector(right, -0.62).addScaledVector(forward, 0.3);
        faceDir.copy(forward).addScaledVector(UP, 0.16).addScaledVector(right, -0.1);
      } else {
        handleDir.copy(UP).multiplyScalar(0.58).addScaledVector(right, 0.7).addScaledVector(forward, 0.28);
        faceDir.copy(forward).addScaledVector(UP, 0.14).addScaledVector(right, 0.1);
      }

      // No spine-yaw override: the body turn plus the arm swing is enough.
      // Previously a large coil could visually spin the upper body.
    } else {
      // ready carry: racket held across the hip, head up
      handTarget.copy(shoulder)
        .addScaledVector(forward, 0.27)
        .addScaledVector(right, -0.02)
        .addScaledVector(UP, -0.26);
      handleDir.copy(UP).multiplyScalar(0.72).addScaledVector(forward, 0.5).addScaledVector(right, 0.12);
      faceDir.copy(forward).addScaledVector(UP, -0.12);
    }

    // Keep the hand in front of the shoulder and within a sane reach. This
    // prevents the two-bone IK from flipping the arm around the body when a
    // late or very wide ball would otherwise be behind the player.
    const rel = handTarget.clone().sub(shoulder);
    let fwd = rel.dot(forward);
    let side = rel.dot(right);
    let up = rel.y;
    fwd = Math.max(0.06, fwd);
    side = clamp(side, -0.52, 0.52);
    up = clamp(up, -0.34, 0.52);
    handTarget.copy(shoulder)
      .addScaledVector(forward, fwd)
      .addScaledVector(right, side)
      .addScaledVector(UP, up);
    const maxReach = 0.5;
    const l = handTarget.distanceTo(shoulder);
    if (l > maxReach) handTarget.lerp(shoulder, 1 - maxReach / l);

    // Smooth the hand path in world space. Without this the carry-to-windup
    // jump (and the follow-through back to carry) snaps the whole arm.
    if (!this._smoothHand) this._smoothHand = handTarget.clone();
    const maxStep = 6.0 * Math.max(0.001, dt);
    const delta = handTarget.clone().sub(this._smoothHand);
    const dl = delta.length();
    if (dl > maxStep) delta.multiplyScalar(maxStep / dl);
    this._smoothHand.add(delta);
    handTarget.copy(this._smoothHand);

    this._twoBoneIK(handTarget);
    this._racketTarget = { handleDir, faceDir, handTarget };
  }

  _twoBoneIK(target) {
    const b = this.bones;
    const S = new THREE.Vector3();
    const E0 = new THREE.Vector3();
    const W0 = new THREE.Vector3();
    b.upperR.getWorldPosition(S);
    b.lowerR.getWorldPosition(E0);
    b.wristR.getWorldPosition(W0);
    const l1 = S.distanceTo(E0);
    const l2 = E0.distanceTo(W0);
    const toT = new THREE.Vector3().subVectors(target, S);
    let d = toT.length();
    if (d < 0.001) return;
    const dir = toT.clone().multiplyScalar(1 / d);
    d = clamp(d, 0.08, l1 + l2 - 0.012);
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    let perp = new THREE.Vector3().subVectors(E0, S);
    perp.addScaledVector(dir, -perp.dot(dir));
    if (perp.lengthSq() < 0.0004) perp.set(0, -1, 0);
    perp.normalize();
    const elbow = new THREE.Vector3().copy(S).addScaledVector(dir, a).addScaledVector(perp, h);
    this._aimBone(b.upperR, b.lowerR, elbow);
    this._aimBone(b.lowerR, b.wristR, target);
  }

  _aimBone(bone, child, target) {
    const start = new THREE.Vector3();
    const end = new THREE.Vector3();
    bone.getWorldPosition(start);
    child.getWorldPosition(end);
    const cur = end.sub(start);
    if (cur.lengthSq() < 1e-8) return;
    cur.normalize();
    const want = target.clone().sub(start).normalize();
    _q1.setFromUnitVectors(cur, want);
    const parentQ = new THREE.Quaternion();
    bone.parent.getWorldQuaternion(parentQ);
    const pqInv = parentQ.clone().invert();
    const local = pqInv.multiply(_q1).multiply(parentQ);
    bone.quaternion.premultiply(local);
    bone.updateWorldMatrix(false, true);
  }

  _addWorldYaw(bone, angle) {
    if (!angle) return;
    const parentQ = new THREE.Quaternion();
    bone.parent.getWorldQuaternion(parentQ);
    const pqInv = parentQ.clone().invert();
    const q = new THREE.Quaternion().setFromAxisAngle(UP, angle);
    bone.quaternion.premultiply(pqInv.multiply(q).multiply(parentQ));
    bone.updateWorldMatrix(false, true);
  }

  _placeRacket(ball, dt = 0.016) {
    if (!this.racket) return;
    if (!this.ready) { this.racket.visible = false; return; }
    this.racket.visible = true;
    const target = this._racketTarget;
    const b = this.bones;
    if (b && b.wristR) {
      const grip = new THREE.Vector3();
      b.wristR.getWorldPosition(grip);
      this.racket.position.copy(grip);
    } else {
      // fallback body: a simple hand position in front of the torso
      const forward = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      this.racket.position.copy(this.root.position)
        .addScaledVector(forward, 0.3)
        .add(new THREE.Vector3(0, 1.05, 0));
    }
    const want = new THREE.Quaternion();
    if (target) {
      basisQuat(target.handleDir, target.faceDir, want);
    } else {
      const forward = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      basisQuat(UP, forward, want);
    }
    if (!this._racketQ || !this._racketQInit) {
      this._racketQ = want.clone();
      this._racketQInit = true;
    } else {
      const ang = this._racketQ.angleTo(want);
      const maxAng = 12 * Math.max(0.001, dt);
      const t = ang > 0.00001 ? Math.min(1, maxAng / ang) : 1;
      this._racketQ.slerp(want, t);
    }
    this.racket.quaternion.copy(this._racketQ);
  }

  // world-space point a shot would leave from, for effects and ball checks
  racketContactPoint(out = new THREE.Vector3()) {
    if (this.racket) this.racket.localToWorld(out.set(0, 0.53, 0));
    else out.set(this.pos.x, 1.0, this.pos.z);
    return out;
  }

  dispose() {
    this.scene.remove(this.root);
    if (this.racket) this.scene.remove(this.racket);
  }
}
