// ---------------------------------------------------------------------------
// ACE ARENA — opponent brain
// Predictive court coverage, open-court shot selection, difficulty-scaled
// reaction, error and serve planning.
// ---------------------------------------------------------------------------
import * as THREE from '../vendor/three.module.js';
import { COURT, PLAY, clamp, rand, pick } from './config.js';

const _t = new THREE.Vector3();

export class AIBrain {
  constructor(player, diff, opts = {}) {
    this.player = player;
    this.diff = diff;
    this.side = opts.side ?? 'ai';        // 'ai' defends -Z
    this.home = new THREE.Vector3(opts.homeX ?? 0, 0, -11.1);
    this.target = new THREE.Vector3().copy(this.home);
    this.reactT = 0;
    this.swingCd = 0;
    this.pendingShot = null;
    this.lastHitAt = -10;
    this.plan = null;
    this.aggression = opts.aggression ?? 0.55;
    this.reset();
  }

  reset() {
    this.target.copy(this.home);
    this.reactT = 0;
    this.swingCd = 0;
    this.pendingShot = null;
  }

  setHome(x, z) {
    this.home.set(x, 0, z);
    this.target.copy(this.home);
  }

  update(dt, ball, user, time) {
    this.swingCd = Math.max(0, this.swingCd - dt);
    this.reactT -= dt;

    const onMySide = ball.pos.z < -0.2;
    const incoming = ball.inPlay && !ball.dead && ball.lastHitter !== 'ai';

    if (incoming) {
      if (this.reactT <= 0) {
        this.reactT = this.diff.aiReact * 0.5;
        this._readBall(ball);
      }
    } else if (!ball.inPlay || ball.dead || ball.lastHitter === 'ai') {
      // recovery / split step
      const homeX = clamp(user ? -user.pos.x * 0.18 : 0, -2.4, 2.4);
      const z = this.player.isUser ? 11.1 : -11.1;
      this.target.set(homeX, 0, z);
    }

    // drive toward the interception point
    const dx = this.target.x - this.player.pos.x;
    const dz = this.target.z - this.player.pos.z;
    const dist = Math.hypot(dx, dz);
    let mx = 0, mz = 0;
    if (dist > 0.18) {
      const sp = Math.min(1, dist / 1.4);
      mx = (dx / dist) * sp;
      mz = (dz / dist) * sp;
    }

    // swing decision
    if (incoming && onMySide && this.swingCd <= 0 && !this.player.isSwinging) {
      const canReturn = !ball.serve || ball.bounces > 0;
      if (canReturn) {
        const lead = PLAY.swingContact;
        const predicted = _t.copy(ball.pos).addScaledVector(ball.vel, lead);
        predicted.y += 0.5 * -11.4 * lead * lead - ball.vel.y * 0; // gravity drop
        const d = Math.hypot(predicted.x - this.player.pos.x, predicted.z - this.player.pos.z);
        const reach = PLAY.reach * this.diff.aiReach;
        if (d < reach * 1.15 && ball.pos.y < 2.35) {
          this._beginSwing(ball, user, d, reach);
        }
      }
    }

    return { x: mx, z: mz, speedScale: this.diff.aiSpeed };
  }

  _readBall(ball) {
    const landing = ball.predictLanding();
    if (!landing) return;
    if (ball.bounces >= 1) {
      // already bounced: chase the rolling ball
      const tx = clamp(ball.pos.x, -COURT.halfSingles + 0.3, COURT.halfSingles - 0.3);
      const tz = clamp(ball.pos.z - 0.35, -12.6, -1.3);
      this.target.set(tx, 0, tz);
      return;
    }
    if (landing.z < -0.4) {
      let tx = landing.x;
      let tz = landing.z - 0.75; // stand behind the bounce
      // difficulty read error
      if (this.diff.aimErr > 0.9) {
        tx += rand(-0.7, 0.7);
        tz += rand(-0.5, 0.5);
      }
      this.target.set(
        clamp(tx, -COURT.halfSingles - 0.5, COURT.halfSingles + 0.5),
        0,
        clamp(tz, -13.2, -1.4)
      );
    } else {
      // ball is still on the user's side: recover to a neutral spot
      this.target.set(clamp(-ball.pos.x * 0.2, -2.5, 2.5), 0, -11.1);
    }
  }

  _beginSwing(ball, user, distance, reach) {
    const kind = this._shotSide(ball);
    if (!this.player.startSwing(kind, PLAY.swingTime)) return;
    this.swingCd = PLAY.swingCooldown + 0.18;
    const pressure = clamp(distance / reach, 0, 1.2);
    const quality = clamp(this.diff.aiSwingQ - pressure * 0.22, 0.35, 1);
    this.pendingShot = {
      target: this._chooseTarget(user, ball, quality),
      power: clamp(this.diff.aiPower * (0.62 + quality * 0.34) + rand(-0.08, 0.08), 0.35, 1),
      spin: rand(0.25, 0.65),
      quality,
    };
  }

  _shotSide(ball) {
    // right-handed player: judge from where the ball will be at contact.
    const px = ball.pos.x + ball.vel.x * PLAY.swingContact;
    const dx = px - this.player.pos.x;
    const rightSign = this.player.isUser ? 1 : -1;
    return dx * rightSign >= 0 ? 'forehand' : 'backhand';
  }

  _chooseTarget(user, ball, quality) {
    const err = this.diff.aimErr * (1.4 - quality);
    const userX = user ? user.pos.x : 0;
    // hit away from the user
    let side = userX > 0.3 ? -1 : 1;
    if (Math.random() < 0.18) side *= -1; // change it up
    let tx = side * rand(2.0, 3.55);
    // Keep the depth modest: the returner now plays from inside the last line,
    // so shots must land where they can be reached from on the court.
    let tz = rand(6.6, 8.9);
    // short angle on a short ball
    if (ball.pos.z > -4.5 && Math.random() < 0.45 * this.aggression) {
      tx = side * rand(2.8, 4.0);
      tz = rand(3.4, 6.2);
    }
    // unforced misses: wide or short, never long past the baseline
    if (Math.random() < clamp(0.14 - quality * 0.11, 0.015, 0.14)) {
      if (Math.random() < 0.6) tx = side * rand(4.4, 5.4);
      else tz = rand(0.9, 1.9);
    }
    tx += rand(-err, err);
    tz += rand(-err * 0.8, err * 0.8);
    return new THREE.Vector3(
      clamp(tx, -COURT.halfSingles - 0.8, COURT.halfSingles + 0.8),
      0,
      clamp(tz, 0.7, COURT.halfL - 0.6)
    );
  }

  // Serve plan from the current serving side.  Returns a target in the
  // receiver's service box, plus a speed; sometimes deliberately errs.
  planServe(second, boxSign) {
    const secondServe = !!second;
    const faultChance = secondServe ? this.diff.aiDouble * 0.55 : this.diff.serveFault;
    const speedBase = secondServe ? 30 : 38;
    const speed = speedBase * this.diff.aiServe + rand(-1.5, 1.5);
    let tx = boxSign * rand(1.2, 2.75);
    let tz = rand(2.2, 5.7);
    if (Math.random() < faultChance) {
      // long or wide
      if (Math.random() < 0.55) tz = rand(6.5, 7.8);
      else tx = boxSign * rand(4.3, 5.4);
    } else if (!secondServe) {
      // go closer to the lines on a first serve
      tx = boxSign * rand(2.0, 3.3);
      tz = rand(3.2, 6.0);
    }
    const target = new THREE.Vector3(
      clamp(tx, -COURT.halfSingles - 0.4, COURT.halfSingles + 0.4),
      0,
      clamp(tz, 1.0, 7.6)
    );
    return { target, speed, second: secondServe };
  }
}
