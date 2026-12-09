// ---------------------------------------------------------------------------
// ACE ARENA — boot, match state machine, tennis scoring, camera
// ---------------------------------------------------------------------------
import * as THREE from '../vendor/three.module.js';
import {
  COURT, PLAY, DIFF, MODES, ATHLETES, SURFACES, TIME_SCALE,
  clamp, lerp, rand, pick, pointLabel, isGamePoint, serveSideFor,
} from './config.js';
import { createWorld, setTheme, updateWorld } from './world.js';
import { TennisPlayer } from './character.js';
import { Ball } from './ball.js';
import { AIBrain } from './ai.js';
import { Input } from './input.js';
import { HUD } from './hud.js';
import { Audio } from './audio.js';

// Phones/tablets: keep the frame rate smooth with a capped drawing buffer and
// a cheaper shadow pass.  Desktop keeps the full-quality settings.
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const DPR_CAP = IS_TOUCH ? 1.5 : 2;

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = IS_TOUCH ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 600);
camera.position.set(0, 11, 29);

const world = createWorld(scene, renderer);
if (IS_TOUCH) world.sun.shadow.mapSize.set(1024, 1024);
const ball = new Ball(scene);
ball.setVisible(false);
const audio = new Audio();

const hud = new HUD({
  audio,
  onStart: (sel) => startMatch(sel),
  onTheme: (sel) => { if (G.phase === 'menu') setTheme(world, sel.surface, sel.time); },
  onPause: () => pauseGame(),
  onResume: () => resumeGame(),
  onRestart: () => startMatch({ ...G.selection }, true),
  onQuit: () => quitToMenu(),
  onAgain: () => startMatch({ ...G.selection }, true),
});

const input = new Input(camera, renderer);
input.setActive(false);

const G = {
  phase: 'menu',
  pausedFrom: null,
  selection: { player: 'kai', mode: 'quick', diff: 'normal', surface: 'hard', time: 'day' },
  diff: DIFF.normal,
  mode: MODES.quick,
  surface: 'hard',
  time: 'day',
  players: null,
  aiBrain: null,
  match: null,
  server: 'user',
  serve: null,
  phaseTimer: 0,
  nextAction: null,
  pointLive: false,
  pointResolved: false,
  rallyHits: 0,
  bestRally: 0,
  pendingUserShot: null,
  userSwingCd: 0,
  userHitTimer: 0,
  shake: 0,
  elapsed: 0,
  timeScale: 1,
  stats: null,
  introT: 0,
  aimTmp: new THREE.Vector3(),
  debugNoCountdown: false,
};

// ---------------------------------------------------------------------------
// visual helpers: aim reticle, service box, trajectory
// ---------------------------------------------------------------------------
const aimGroup = new THREE.Group();
{
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.4, 32),
    new THREE.MeshBasicMaterial({ color: 0xd8ff4c, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.035;
  aimGroup.add(ring);
  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.075, 16),
    new THREE.MeshBasicMaterial({ color: 0xf4ffb8, transparent: true, opacity: 0.95, depthWrite: false })
  );
  dot.rotation.x = -Math.PI / 2;
  dot.position.y = 0.036;
  aimGroup.add(dot);
  const crossMat = new THREE.MeshBasicMaterial({ color: 0xd8ff4c, transparent: true, opacity: 0.7, depthWrite: false });
  for (const [w, h, x, z] of [[0.5, 0.022, 0, 0], [0.022, 0.5, 0, 0]]) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(w, h), crossMat);
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(x, 0.034, z);
    aimGroup.add(bar);
  }
  aimGroup.visible = false;
  scene.add(aimGroup);
}

const serveBoxGroup = new THREE.Group();
{
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0xd8ff4c, transparent: true, opacity: 0.1, depthWrite: false })
  );
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.028;
  serveBoxGroup.add(fill);
  const pts = [
    new THREE.Vector3(-0.5, 0.032, -0.5), new THREE.Vector3(0.5, 0.032, -0.5),
    new THREE.Vector3(0.5, 0.032, 0.5), new THREE.Vector3(-0.5, 0.032, 0.5),
  ];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.LineLoop(geo, new THREE.LineBasicMaterial({ color: 0xd8ff4c, transparent: true, opacity: 0.85 }));
  serveBoxGroup.add(line);
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xd8ff4c, transparent: true, opacity: 0.9, depthWrite: false });
  const edges = [];
  for (const [w, d, x, z] of [[1, 0.055, 0, -0.5], [1, 0.055, 0, 0.5], [0.055, 1, -0.5, 0], [0.055, 1, 0.5, 0]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.014, d), edgeMat);
    bar.position.set(x, 0.036, z);
    serveBoxGroup.add(bar);
    edges.push(bar);
  }
  serveBoxGroup.userData.fill = fill;
  serveBoxGroup.userData.line = line;
  serveBoxGroup.userData.edges = edgeMat;
  serveBoxGroup.visible = false;
  scene.add(serveBoxGroup);
}

const trajGeo = new THREE.BufferGeometry();
trajGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(30 * 3), 3));
const trajLine = new THREE.Line(
  trajGeo,
  new THREE.LineBasicMaterial({ color: 0xd8ff4c, transparent: true, opacity: 0.45, depthWrite: false })
);
trajLine.frustumCulled = false;
trajLine.visible = false;
scene.add(trajLine);

// brighter dotted arc on top of the thin line
const dotCanvas = document.createElement('canvas');
dotCanvas.width = 64; dotCanvas.height = 64;
{
  const dc = dotCanvas.getContext('2d');
  const dg = dc.createRadialGradient(32, 32, 1, 32, 32, 31);
  dg.addColorStop(0, 'rgba(245,255,190,1)');
  dg.addColorStop(0.4, 'rgba(216,255,76,.9)');
  dg.addColorStop(1, 'rgba(216,255,76,0)');
  dc.fillStyle = dg;
  dc.fillRect(0, 0, 64, 64);
}
const trajDotTex = new THREE.CanvasTexture(dotCanvas);
const trajPoints = new THREE.Points(
  trajGeo,
  new THREE.PointsMaterial({
    map: trajDotTex, color: 0xd8ff4c, size: 0.22, transparent: true,
    opacity: 0.85, depthWrite: false, sizeAttenuation: true,
    blending: THREE.AdditiveBlending,
  })
);
trajPoints.frustumCulled = false;
trajPoints.visible = false;
scene.add(trajPoints);

// landing marker: where the opponent's ball will first touch the court
const landingGroup = new THREE.Group();
{
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.39, 28),
    new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.033;
  landingGroup.add(ring);
  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.06, 14),
    new THREE.MeshBasicMaterial({ color: 0xdff8ff, transparent: true, opacity: 0.75, depthWrite: false })
  );
  dot.rotation.x = -Math.PI / 2;
  dot.position.y = 0.034;
  landingGroup.add(dot);
  for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const tick = new THREE.Mesh(
      new THREE.PlaneGeometry(0.02, 0.11),
      new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.6, depthWrite: false })
    );
    tick.rotation.x = -Math.PI / 2;
    tick.rotation.z = a;
    tick.position.set(Math.sin(a) * 0.35, 0.034, Math.cos(a) * 0.35);
    landingGroup.add(tick);
  }
  landingGroup.visible = false;
  scene.add(landingGroup);
}
let landingTimer = 0;
let landingPoint = null;

const other = (who) => (who === 'user' ? 'ai' : 'user');
const athleteOf = (who) => (who === 'user' ? G.players.user.athlete : G.players.ai.athlete);
const nameOf = (who) => (who === 'user' ? G.players.user.athlete.short : G.players.ai.athlete.short);
const fwdOf = (p) => new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));

// ---------------------------------------------------------------------------
// match / point setup
// ---------------------------------------------------------------------------
function freshMatch(modeId) {
  const mode = MODES[modeId] || MODES.quick;
  return {
    mode: modeId,
    setsToWin: mode.setsToWin,
    gamesToSet: mode.gamesToSet,
    tiebreakAt: mode.tiebreakAt,
    noAd: mode.noAd,
    sets: [],
    setIndex: 0,
    games: { user: 0, ai: 0 },
    points: { user: 0, ai: 0 },
    tiebreak: false,
    tb: { user: 0, ai: 0 },
    tbStartServer: 'user',
    setsWon: { user: 0, ai: 0 },
    server: 'user',
    over: false,
  };
}

// Keep the phone screen awake during a match (where supported).
let wakeLock = null;
async function requestWakeLock() {
  if (!IS_TOUCH || !('wakeLock' in navigator) || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener?.('release', () => { wakeLock = null; });
  } catch { /* not allowed / unsupported */ }
}
function releaseWakeLock() {
  try { wakeLock?.release?.(); } catch { /* already gone */ }
  wakeLock = null;
}

function startMatch(sel, rematch = false) {
  const prev = G.players;
  if (prev) {
    prev.user.dispose();
    prev.ai.dispose();
  }
  requestWakeLock();
  G.selection = { ...G.selection, ...sel };
  G.diff = DIFF[G.selection.diff] || DIFF.normal;
  G.mode = MODES[G.selection.mode] || MODES.quick;
  G.surface = G.selection.surface;
  G.time = G.selection.time;
  setTheme(world, G.surface, G.time);

  const userAthlete = ATHLETES.find((a) => a.id === G.selection.player) || ATHLETES[0];
  const idx = ATHLETES.indexOf(userAthlete);
  const rival = ATHLETES[(idx + 2) % ATHLETES.length];
  const user = new TennisPlayer(scene, userAthlete, { isUser: true, x: 2.0, z: 11.3 });
  const ai = new TennisPlayer(scene, rival, { isUser: false, x: -2.0, z: -11.3 });
  user.opponent = ai;
  ai.opponent = user;
  G.players = { user, ai };
  G.aiBrain = new AIBrain(ai, G.diff, { homeX: 0, aggression: 0.55 });

  G.match = freshMatch(G.selection.mode);
  G.stats = {
    aces: { user: 0, ai: 0 },
    doubles: { user: 0, ai: 0 },
    winners: { user: 0, ai: 0 },
    longest: 0,
  };
  G.rallyHits = 0;
  G.bestRally = 0;
  G.pointLive = false;
  G.pointResolved = false;
  G.pendingUserShot = null;
  G.userSwingCd = 0;
  G.timeScale = 1;
  G.shake = 0;
  G.server = G.match.server;
  G.rallyServer = 'ai';
  G.introT = rematch ? 1.2 : 2.5;
  input.aimManual = false;
  input.aim.set(2.0, 0, -4.6);

  hud.setPlayers(userAthlete, rival);
  hud.hideResult();
  hud.hidePause();
  hud.showHud();
  hud.setRally(0, 0);
  hud.setShotSpeed(null);
  hud.setPower(0, false);
  hud.setTiming(false);
  hud.setAimHint(false);
  input.setActive(false);
  input.flush();

  // players walk to the first serve spot and idle
  placeForServe(G.match.server);
  ball.setVisible(true);
  ball.resetAt(0, 1.1, 0);
  ball.setVisible(false);
  aimGroup.visible = false;
  serveBoxGroup.visible = false;
  trajLine.visible = false; trajPoints.visible = false;
  landingGroup.visible = false;

  G.phase = 'intro';
  G.phaseTimer = G.introT;
  G.nextAction = 'serve';
  G.pointResolved = false;
  G.autoPaused = false;
  syncHud();
  hud.message(rematch ? 'REMATCH' : (G.mode.id === 'rally' ? 'RALLY MODE' : 'MATCH READY'), G.mode.blurb, 'info');
  setTimeout(checkOrientationPause, 120);
}

function syncHud() {
  const m = G.match;
  if (!m) return;
  if (m.mode === 'rally') {
    hud.setScore({
      mode: 'rally', modeLabel: G.mode.label,
      gamesUser: '–', gamesAi: '–', pointsUser: '–', pointsAi: '–',
      setsUser: [], setsAi: [], server: G.match.server,
      info: `RALLY MODE · BEST ${G.bestRally}`,
    });
    return;
  }
  let pu, pa;
  if (m.tiebreak) {
    pu = String(m.tb.user);
    pa = String(m.tb.ai);
  } else {
    pu = pointLabel(m.points.user, m.points.ai, m.noAd);
    pa = pointLabel(m.points.ai, m.points.user, m.noAd);
  }
  if (m.over) {
    pu = '–'; pa = '–';
  }
  const sit = m.over ? '' : situationLabel();
  const serveText = m.over ? 'MATCH OVER' : (m.server === 'user' ? 'YOUR SERVE' : 'RIVAL SERVE');
  const second = G.serve?.second ? ' · 2ND SERVE' : '';
  hud.setScore({
    mode: m.mode, modeLabel: G.mode.label,
    gamesUser: m.games.user, gamesAi: m.games.ai,
    pointsUser: pu, pointsAi: pa,
    setsUser: m.sets.map((s) => s.user),
    setsAi: m.sets.map((s) => s.ai),
    server: m.server,
    info: m.over ? 'MATCH OVER' : `${m.tiebreak ? 'TIEBREAK' : `SET ${m.setIndex + 1}`} · ${serveText}${second}${sit ? ` · ${sit}` : ''}`,
  });
}

function situationLabel() {
  const m = G.match;
  if (!m || m.mode === 'rally' || m.over) return '';
  if (m.tiebreak) {
    const a = m.tb.user, b = m.tb.ai;
    if ((a >= 6 || b >= 6) && a !== b) {
      const lead = a > b ? 'user' : 'ai';
      return wouldWinMatch(lead) ? 'MATCH POINT' : 'SET POINT';
    }
    return '';
  }
  const srv = m.server, rcv = other(srv);
  const sp = m.points[srv], rp = m.points[rcv];
  const atDeuce = sp >= 3 && rp >= 3;
  if (m.noAd && atDeuce) return 'GOLDEN POINT';
  if (isGamePoint(sp, rp, m.noAd)) {
    if (projectGameWin(srv)) return wouldWinMatch(srv) ? 'MATCH POINT' : 'SET POINT';
    return 'GAME POINT';
  }
  if (isGamePoint(rp, sp, m.noAd)) {
    if (projectGameWin(rcv)) return wouldWinMatch(rcv) ? 'MATCH POINT' : 'SET POINT';
    return 'BREAK POINT';
  }
  return '';
}

function projectGameWin(who) {
  const m = G.match;
  if (m.mode === 'rally') return false;
  const ng = m.games[who] + 1;
  const no = m.games[other(who)];
  return ng >= m.gamesToSet && ng - no >= 2;
}

function wouldWinMatch(who) {
  const m = G.match;
  if (!m) return false;
  return m.setsWon[who] + 1 >= m.setsToWin;
}

function serveGeometry() {
  const m = G.match;
  const total = m.tiebreak ? m.tb.user + m.tb.ai : m.points.user + m.points.ai;
  const side = serveSideFor(total);
  const server = m.server;
  const rightSign = server === 'user' ? 1 : -1;
  const serverX = rightSign * side * 1.35;
  const recvX = -rightSign * side * 1.6;
  const serverZ = server === 'user' ? 11.25 : -11.25;
  const recvZ = server === 'user' ? -11.25 : 11.25;
  const zSign = server === 'user' ? -1 : 1;
  const xSign = -rightSign * side;
  const box = {
    xSign, zSign,
    xMin: Math.min(0, xSign * COURT.halfSingles),
    xMax: Math.max(0, xSign * COURT.halfSingles),
    zMin: Math.min(0, zSign * COURT.serviceLine),
    zMax: Math.max(0, zSign * COURT.serviceLine),
  };
  return { side, server, rightSign, serverX, recvX, serverZ, recvZ, box };
}

function placeForServe(server) {
  const g = serveGeometry();
  const user = G.players.user;
  const ai = G.players.ai;
  if (server === 'user') {
    user.reset(g.serverX, g.serverZ, Math.PI / 2);
    ai.reset(g.recvX, g.recvZ, -Math.PI / 2);
  } else {
    ai.reset(g.serverX, g.serverZ, -Math.PI / 2);
    user.reset(g.recvX, g.recvZ, Math.PI / 2);
  }
  G.server = server;
  G.aiBrain.reset();
  G.aiBrain.setHome(0, server === 'ai' ? -11.1 : -11.1);
}

function setupServe(second) {
  const m = G.match;
  input.flush();
  input.setActive(true);
  if (m.tiebreak) {
    m.server = tiebreakServer();
  } else if (m.mode !== 'rally') {
    // server stays as tracked
  } else {
    m.server = G.rallyServer || 'user';
  }
  G.server = m.server;
  const g = serveGeometry();
  placeForServe(m.server);

  G.phase = 'serve';
  G.phaseTimer = 0;
  G.pointLive = false;
  G.pointResolved = false;
  G.rallyHits = 0;
  G.pendingUserShot = null;
  G.serve = {
    second: !!second,
    server: m.server,
    swingPlayer: null,
    activeSwing: false,
    autoTimer: m.server === 'ai' ? (second ? 1.15 : 1.35) : 999,
    plan: null,
    box: g.box,
    bouncedIn: false,
    in: false,
  };
  hud.setRally(0, G.bestRally);
  hud.setPower(0, false);
  hud.setTiming(false);
  hud.setAimHint(false);
  hud.setShotSpeed(null);
  ball.setVisible(true);
  holdServeBall();

  // service box
  showServeBox(g.box, m.server);
  aimGroup.visible = true;
  // default aim into the service box
  if (m.server === 'user' && !input.aimManual) {
    input.aim.set((g.box.xMin + g.box.xMax) / 2, 0, (g.box.zMin + g.box.zMax) / 2);
  }
  if (m.server === 'ai') {
    // when receiving, return aim points into the open court by default
    input.aimManual = input.aimManual && input.aim.z < -0.8;
  }
  syncHud();

  if (m.mode !== 'rally') {
    const sit = situationLabel();
    if (sit) hud.message(sit, m.server === 'user' ? 'YOUR SERVE' : 'RIVAL SERVES', 'info');
    if (m.server === 'user') {
      hud.setAimHint(true, 'HOLD & RELEASE TO SERVE · AIM INSIDE THE BOX');
    }
  }
}

function tiebreakServer() {
  const m = G.match;
  const total = m.tb.user + m.tb.ai;
  const base = m.tbStartServer || m.server;
  if (total === 0) return base;
  const flips = 1 + Math.floor((total - 1) / 2);
  return flips % 2 === 1 ? other(base) : base;
}

function holdServeBall() {
  const p = G.players[G.serve.server === 'user' ? 'user' : 'ai'];
  const f = fwdOf(p);
  ball.holdAt(p.pos.x + f.x * 0.3, 1.12, p.pos.z + f.z * 0.3);
}

function showServeBox(box, server) {
  const w = box.xMax - box.xMin;
  const d = box.zMax - box.zMin;
  serveBoxGroup.position.set((box.xMin + box.xMax) / 2, 0, (box.zMin + box.zMax) / 2);
  serveBoxGroup.scale.set(w, 1, d);
  const col = server === 'user' ? 0xd8ff4c : 0x61d4ff;
  serveBoxGroup.userData.fill.material.color.setHex(col);
  serveBoxGroup.userData.line.material.color.setHex(col);
  if (serveBoxGroup.userData.edges) serveBoxGroup.userData.edges.color.setHex(col);
  serveBoxGroup.visible = true;
}

// ---------------------------------------------------------------------------
// input -> swings
// ---------------------------------------------------------------------------
function startUserServe(power) {
  const p = G.players.user;
  if (p.isSwinging || G.phase !== 'serve') return;
  const box = G.serve.box;
  const centerX = (box.xMin + box.xMax) / 2;
  const centerZ = (box.zMin + box.zMax) / 2;
  const assist = clamp(G.diff.assist * 1.9, 0, 0.9);
  const target = input.aimManual
    ? new THREE.Vector3(
        lerp(input.aim.x, centerX, assist),
        0,
        lerp(input.aim.z, centerZ, assist)
      )
    : new THREE.Vector3(centerX, 0, centerZ);

  // Keep the serve target inside the highlighted box: the challenge is
  // power, placement and the small error, not accidentally aiming at the
  // baseline and donating a fault.
  const ix0 = Math.min(box.xMin, box.xMax) + 0.28;
  const ix1 = Math.max(box.xMin, box.xMax) - 0.28;
  const iz0 = Math.min(box.zMin, box.zMax) + 0.28;
  const iz1 = Math.max(box.zMin, box.zMax) - 0.28;
  target.x = clamp(target.x, ix0, ix1);
  target.z = clamp(target.z, iz0, iz1);

  const control = p.athlete.stats.control;
  const serveErr = ((1 - control) * 0.9 + 0.14) * (G.serve.second ? 0.62 : 1)
    * (0.65 + power * 0.6) * (G.selection.diff === 'easy' ? 0.6 : 1);
  target.x += rand(-serveErr, serveErr);
  target.z += rand(-serveErr, serveErr);

  const speed = (33 + power * 14) * (0.92 + p.athlete.stats.power * 0.16) * (G.serve.second ? 0.9 : 1);
  G.serve.plan = { target, speed };
  G.serve.swingPlayer = 'user';
  G.serve.activeSwing = true;
  G.serve.power = power;
  p.startSwing('serve', PLAY.serveSwingTime);
  hud.setPower(0, false);
  hud.setAimHint(false);
}

function startAIServe() {
  const p = G.players.ai;
  if (p.isSwinging || G.phase !== 'serve') return;
  const boxSign = G.serve.box.xSign;
  const plan = G.aiBrain.planServe(G.serve.second, boxSign);
  G.serve.plan = { target: plan.target, speed: plan.speed };
  G.serve.swingPlayer = 'ai';
  G.serve.activeSwing = true;
  G.serve.power = 0.85;
  p.startSwing('serve', PLAY.serveSwingTime);
}

function updateServeToss(dt) {
  if (!G.serve || !G.serve.activeSwing) return;
  if (G.phase !== 'serve') return;
  const p = G.players[G.serve.swingPlayer];
  const sw = p.swing;
  if (!sw) return;
  const f = fwdOf(p);
  const t = sw.t;
  const x = p.pos.x + f.x * (0.3 + 0.3 * t);
  const z = p.pos.z + f.z * (0.3 + 0.3 * t);
  const y = 1.12 + 2.15 * t;
  ball.holdAt(x, y, z);
}

function launchServe(who) {
  if (!G.serve || !G.serve.plan) return;
  const target = G.serve.plan.target;
  const speed = G.serve.plan.speed;
  ball.serveTo(target, { speed, player: who });
  G.phase = 'rally';
  G.pointLive = true;
  G.pointResolved = false;
  G.rallyHits = 1;
  hud.setRally(1, G.bestRally);
  hud.setShotSpeed(ball.vel.length() * 3.6);
  hud.setAimHint(false);
  hud.setPower(0, false);
  serveBoxGroup.visible = false;
  G.serve.activeSwing = false;
  G.serve.plan = null;
  audio.hit(1, true);
  G.shake = Math.max(G.shake, 0.11);
  syncHud();
}

// Buffer a rally swing.  The input only says "hit"; the athlete winds up at
// the right moment by itself, so a single click/tap reliably connects.
function queueUserSwing(power) {
  const p = G.players.user;
  if (p.isSwinging || G.userSwingCd > 0) return;
  G.pendingUserShot = {
    power: Math.max(power, 0.55),
    aim: input.aimTarget(p.pos.x, new THREE.Vector3()),
    assisted: true,
  };
  G.userHitTimer = 1.4;
  audio.ui();
}

// Start the wind-up once the incoming ball is about a swing's contact time
// away (or already in reach), so the racket meets the ball automatically.
function updateUserSwingQueue(dt) {
  if (!G.pendingUserShot) return;
  const p = G.players.user;
  G.userHitTimer -= dt;
  if (G.phase !== 'rally' || G.userHitTimer <= 0) {
    G.pendingUserShot = null;
    return;
  }
  if (p.isSwinging || G.userSwingCd > 0) return;
  if (!ball.inPlay || ball.dead || ball.lastHitter === 'user') return;
  if (ball.serve && ball.bounces === 0) return; // must let the serve bounce

  const reach = PLAY.reach * (p.athlete.stats.reach || 1) * G.diff.userReach;
  const idealZ = p.pos.z - PLAY.idealContactFwd;
  const dNow = Math.hypot(ball.pos.x - p.pos.x, ball.pos.z - idealZ);
  const strike = ball.predictStrike();
  const strikeIn = strike ? strike.time : 0.2;
  if (dNow > reach * 1.6 && strikeIn > 0.18) return;

  // Still holding?  Take the live charge as the shot power and refresh the aim.
  if (input.charging) {
    G.pendingUserShot.power = Math.max(input.chargePower(), 0.55);
    G.pendingUserShot.aim = input.aimTarget(p.pos.x, new THREE.Vector3());
  }
  const bx = ball.pos.x + ball.vel.x * PLAY.swingContact;
  const kind = bx - p.pos.x >= 0 ? 'forehand' : 'backhand';
  if (!p.startSwing(kind, PLAY.swingTime)) return;
  G.userSwingCd = 0.28;
}

// ---------------------------------------------------------------------------
// hit resolution
// ---------------------------------------------------------------------------
const QUALITY = [
  { d: 0.5, label: 'PERFECT', score: 1.0, cls: '' },
  { d: 0.95, label: 'GREAT', score: 0.9, cls: '' },
  { d: 1.55, label: 'GOOD', score: 0.75, cls: 'cool' },
  { d: 99, label: 'RUSHED', score: 0.52, cls: 'bad' },
];

function contactQuality(player, isUser) {
  const ideal = new THREE.Vector3(player.pos.x, PLAY.idealContactHeight, player.pos.z + (isUser ? -PLAY.idealContactFwd : PLAY.idealContactFwd));
  const d = Math.hypot(ball.pos.x - ideal.x, ball.pos.z - ideal.z);
  let q = QUALITY.find((x) => d <= x.d);
  let score = q.score;
  let label = q.label;
  if (ball.pos.y > 1.9 || ball.pos.y < 0.22) { score *= 0.75; label = 'STRETCH'; }
  const early = ball.pos.z > ideal.z + 0.12;
  if (score <= 0.6) label = early ? 'EARLY' : 'LATE';
  return { d, score, label, cls: q.cls, early };
}

function resolveUserHit(event) {
  if (G.phase !== 'rally' || !ball.inPlay || ball.dead) return;
  if (ball.lastHitter === 'user') return;
  const p = G.players.user;
  if (ball.pos.z < 0.15) return;
  if (ball.serve && ball.bounces === 0) return; // must let the serve bounce
  const assisted = !!(G.pendingUserShot && G.pendingUserShot.assisted);
  // Do not reach behind the body: late balls should be a miss, not a twist.
  // The athlete stays inside the last line, so the assisted buffered swing is
  // allowed a little more room behind the contact point to keep deep balls
  // in play.
  if (ball.pos.z > p.pos.z + (assisted ? 1.5 : 0.75)) {
    if (!assisted) G.pendingUserShot = null;
    return;
  }
  const reach = PLAY.reach * (p.athlete.stats.reach || 1) * G.diff.userReach;
  const quality = contactQuality(p, true);
  const reachMul = assisted ? 1.6 : 1;
  if (quality.d > reach * reachMul || ball.pos.y > (assisted ? 2.75 : 2.5) || ball.pos.y < 0.1) {
    // Assisted shots stay buffered: the timed wind-up gets another attempt.
    if (assisted) return;
    if (quality.d < reach + 2.2) hud.feedback('MISS', 'bad');
    G.pendingUserShot = null;
    return;
  }
  const shot = G.pendingUserShot || { power: 0.6, aim: input.aimTarget(p.pos.x, new THREE.Vector3()) };
  const control = p.athlete.stats.control;
  const power = assisted ? Math.max(shot.power, 0.62) : shot.power;
  // Assistance floors the contact quality and tightens the error cone, so a
  // click that connects produces a clean, playable return.
  const score = assisted ? Math.max(quality.score, 0.88) : quality.score;
  let err = ((1 - score) * 1.25 + (1 - control) * 0.55) * (G.selection.diff === 'easy' ? 0.62 : 1);
  if (assisted) err *= 0.45;
  const target = shot.aim.clone();
  target.x += rand(-err, err);
  target.z += rand(-err, err);
  if (!assisted && quality.score < 0.6 && Math.random() < 0.3) {
    target.z += Math.random() < 0.5 ? rand(1.2, 3.0) : rand(-2.4, -0.6);
  }
  // Keep returns inside the singles court and over the net.
  target.x = clamp(target.x, -COURT.halfSingles + 0.35, COURT.halfSingles - 0.35);
  target.z = clamp(target.z, -COURT.halfL + 0.9, -1.35);
  const speed = (17 + power * 18) * (0.9 + p.athlete.stats.power * 0.18) * (0.92 + score * 0.16);
  const spin = clamp(0.32 + score * 0.35 + rand(-0.08, 0.12), 0.1, 0.95);
  ball.hitToward(target, { power, speed, spin, player: 'user' });
  G.pendingUserShot = null;
  G.rallyHits++;
  G.bestRally = Math.max(G.bestRally, G.rallyHits);
  G.stats.longest = Math.max(G.stats.longest, G.rallyHits);
  hud.setRally(G.rallyHits, G.bestRally);
  hud.setShotSpeed(ball.vel.length() * 3.6);
  hud.feedback(assisted && quality.score < 0.88 ? 'GREAT' : quality.label, quality.cls);
  audio.hit(power * (0.7 + quality.score * 0.4), false);
  G.shake = Math.max(G.shake, 0.04 + power * 0.09);
  ball.burst();
}

function resolveAIHit(event) {
  if (G.phase !== 'rally' || !ball.inPlay || ball.dead) return;
  if (ball.lastHitter === 'ai') return;
  const p = G.players.ai;
  if (ball.pos.z > -0.15) return;
  if (ball.serve && ball.bounces === 0) return;
  if (ball.pos.z < p.pos.z - 0.75) return;
  const reach = PLAY.reach * G.diff.aiReach * (p.athlete.stats.reach || 1);
  const quality = contactQuality(p, false);
  if (quality.d > reach * 1.1 || ball.pos.y > 2.6 || ball.pos.y < 0.12) return;
  const plan = G.aiBrain.pendingShot || {
    target: new THREE.Vector3(0, 0, 8.5), power: 0.6, spin: 0.4, quality: 0.7,
  };
  const target = plan.target.clone();
  const err = G.diff.aimErr * (1.35 - (plan.quality ?? 0.7)) * 0.8;
  target.x += rand(-err, err);
  target.z += rand(-err, err);
  const speed = (17 + plan.power * 18) * (0.9 + p.athlete.stats.power * 0.16) * (0.92 + (plan.quality ?? 0.7) * 0.14);
  ball.hitToward(target, { power: plan.power, speed, spin: plan.spin, player: 'ai' });
  G.aiBrain.pendingShot = null;
  G.rallyHits++;
  G.bestRally = Math.max(G.bestRally, G.rallyHits);
  G.stats.longest = Math.max(G.stats.longest, G.rallyHits);
  hud.setRally(G.rallyHits, G.bestRally);
  hud.setShotSpeed(ball.vel.length() * 3.6);
  audio.hit(plan.power, false);
  G.shake = Math.max(G.shake, 0.03 + plan.power * 0.06);
  ball.burst();
}

// ---------------------------------------------------------------------------
// ball events and scoring
// ---------------------------------------------------------------------------
function processBallEvents() {
  const events = ball.consumeEvents();
  for (const e of events) {
    if (e.type === 'net') {
      audio.net();
      G.shake = Math.max(G.shake, 0.05);
    } else if (e.type === 'bounce') {
      handleBounce(e);
    } else if (e.type === 'lost') {
      handleLost();
    }
    if (G.phase === 'wait' || G.phase === 'over') break;
  }
}

function handleBounce(e) {
  if (G.phase !== 'rally') return;
  if (G.serve && ball.serve) {
    // serve bounce
    if (e.bounceIndex === 1) {
      const box = G.serve.box;
      const tol = 0.1;
      const inBox = e.x >= box.xMin - tol && e.x <= box.xMax + tol && e.z >= box.zMin - tol && e.z <= box.zMax + tol;
      const rightSide = (box.zSign < 0 && e.z < 0) || (box.zSign > 0 && e.z > 0);
      if (inBox && rightSide) {
        if (ball.netTouched) {
          // let: the serve clipped the cord but landed in
          replayServe('LET');
          return;
        }
        G.serve.in = true;
        G.serve.bouncedIn = true;
        serveBoxGroup.visible = false;
        audio.bounce(0.8);
        return;
      }
      // fault
      serveFault(ball.netTouched ? 'NET' : (rightSide ? 'OUT' : 'SHORT'));
      return;
    }
    if (e.bounceIndex >= 2 && G.serve?.bouncedIn) {
      statsAce(G.serve.server);
      return;
    }
  }

  const hitter = ball.lastHitter;
  if (!hitter) return;
  const receiver = other(hitter);
  if (e.bounceIndex === 1) {
    audio.bounce(clamp(e.impactSpeed / 12, 0.2, 1));
    const expected = receiver === 'user' ? 1 : -1;
    const sideOk = expected > 0 ? e.z > 0 : e.z < 0;
    const inCourt = Math.abs(e.x) <= COURT.halfSingles + 0.09 && Math.abs(e.z) <= COURT.halfL + 0.09;
    if (!sideOk) {
      awardPoint(receiver, 'INTO THE NET', { winner: false });
      return;
    }
    if (!inCourt) {
      awardPoint(receiver, 'OUT', { error: true });
      return;
    }
    // good bounce; receiver must play it
  } else if (e.bounceIndex >= 2) {
    // second bounce: last hitter wins the point
    statsWinner(hitter);
    awardPoint(hitter, 'WINNER', { winner: true });
  }
}

function handleLost() {
  if (G.phase !== 'rally') return;
  if (ball.serve && G.serve) {
    if (G.serve.bouncedIn) { statsAce(G.serve.server); return; }
    serveFault('OUT');
    return;
  }
  const hitter = ball.lastHitter;
  if (!hitter) return;
  awardPoint(other(hitter), 'OUT', { error: true });
}

function statsAce(server) {
  G.stats.aces[server]++;
  audio.ace();
  awardPoint(server, 'ACE', { ace: true });
}

function statsWinner(who) {
  G.stats.winners[who]++;
}

function replayServe(reason) {
  G.pointLive = false;
  ball.inPlay = false;
  ball.dead = true;
  audio.beep(false);
  hud.message(reason, 'REPLAY THE SERVE', 'info');
  G.phase = 'wait';
  G.phaseTimer = 1.1;
  G.nextAction = G.serve.second ? 'serveSecond' : 'serve';
  serveBoxGroup.visible = false;
  aimGroup.visible = false;
  hud.setTiming(false);
  hud.setPower(0, false);
}

function serveFault(reason) {
  if (G.phase !== 'rally' && G.phase !== 'serve') return;
  G.pointLive = false;
  ball.inPlay = false;
  ball.dead = true;
  serveBoxGroup.visible = false;
  aimGroup.visible = false;
  hud.setTiming(false);
  hud.setPower(0, false);
  hud.setAimHint(false);
  if (!G.serve || !G.serve.second) {
    if (G.serve) G.serve.second = true;
    audio.beep(true);
    hud.message('FAULT', (reason || 'OUT') + ' · SECOND SERVE', 'bad');
    G.phase = 'wait';
    G.phaseTimer = 1.35;
    G.nextAction = 'serveSecond';
    syncHud();
  } else {
    G.stats.doubles[G.serve.server]++;
    audio.beep(true);
    awardPoint(other(G.serve.server), 'DOUBLE FAULT', { double: true });
  }
}

function awardPoint(winner, reason, opts = {}) {
  if (G.pointResolved) return;
  if (G.phase === 'menu' || G.phase === 'over' || G.phase === 'paused') return;
  G.pointResolved = true;
  G.pointLive = false;
  G.phase = 'point';
  ball.inPlay = false;
  ball.dead = true;
  serveBoxGroup.visible = false;
  aimGroup.visible = false;
  trajLine.visible = false; trajPoints.visible = false;
  landingGroup.visible = false;
  hud.setTiming(false);
  hud.setPower(0, false);
  hud.setAimHint(false);
  hud.setShotSpeed(null);
  G.players.user.vel.set(0, 0, 0);
  G.players.ai.vel.set(0, 0, 0);
  G.players.user.speed = 0;
  G.players.ai.speed = 0;
  input.setActive(false);
  input.flush();
  G.stats.longest = Math.max(G.stats.longest, G.rallyHits);

  const userWon = winner === 'user';
  const cls = userWon ? 'good' : 'bad';
  const loser = other(winner);
  if (G.match.mode === 'rally') {
    if (G.rallyHits >= G.bestRally) G.bestRally = G.rallyHits;
    G.stats.longest = Math.max(G.stats.longest, G.rallyHits);
    if (userWon) audio.pointWin(); else audio.cheer(0.4);
    hud.message(reason, `${G.rallyHits} SHOT RALLY · BEST ${G.bestRally}`, cls);
    G.phase = 'wait';
    G.phaseTimer = 1.6;
    G.nextAction = 'rallyRestart';
    hud.setRally(0, G.bestRally);
    return;
  }

  const before = { points: { ...G.match.points }, games: { ...G.match.games }, tiebreak: G.match.tiebreak, tb: { ...G.match.tb } };
  const result = applyPoint(winner);

  if (G.match.mode === 'rally') return;
  syncHud();

  if (result.matchOver) {
    G.phase = 'wait';
    G.phaseTimer = 2.4;
    G.nextAction = 'result';
    G.timeScale = 0.7;
    audio.gameWin();
    hud.message(userWon ? 'MATCH WON' : 'MATCH LOST', `${G.match.setsWon.user} – ${G.match.setsWon.ai} SETS`, cls);
    return;
  }

  if (result.setWon) {
    audio.gameWin();
    hud.message('SET', `${nameOf(winner)} TAKES THE SET · ${result.setScore}`, cls);
    G.phase = 'wait';
    G.phaseTimer = 2.8;
    G.nextAction = 'serve';
    return;
  }

  if (result.gameWon) {
    audio.gameWin();
    hud.message('GAME', `${nameOf(winner)} · ${G.match.games.user}–${G.match.games.ai}`, cls);
    G.phase = 'wait';
    G.phaseTimer = 2.2;
    G.nextAction = 'serve';
    return;
  }

  if (opts.ace) audio.ace();
  else if (userWon) audio.pointWin();
  else audio.cheer(0.35);
  const pt = G.match.tiebreak ? `${G.match.tb.user}–${G.match.tb.ai}` : scoreText();
  hud.message(reason, `${nameOf(winner)} · ${pt}`, cls);
  G.phase = 'wait';
  G.phaseTimer = 1.7;
  G.nextAction = 'serve';
}

function scoreText() {
  const m = G.match;
  return `${pointLabel(m.points.user, m.points.ai, m.noAd)}–${pointLabel(m.points.ai, m.points.user, m.noAd)}`;
}

function applyPoint(winner) {
  const m = G.match;
  const out = { gameWon: false, setWon: false, matchOver: false, setScore: '' };
  if (m.tiebreak) {
    m.tb[winner]++;
    const a = m.tb.user, b = m.tb.ai;
    if ((a >= 7 || b >= 7) && Math.abs(a - b) >= 2) {
      // tiebreak won -> set won
      const wg = m.games[winner] + 1;
      const lg = m.games[other(winner)];
      m.sets.push({ user: winner === 'user' ? wg : lg, ai: winner === 'ai' ? wg : lg });
      m.setsWon[winner]++;
      out.setWon = true;
      out.setScore = `${m.sets[m.sets.length - 1].user}–${m.sets[m.sets.length - 1].ai}`;
      m.games = { user: 0, ai: 0 };
      m.points = { user: 0, ai: 0 };
      m.tiebreak = false;
      m.tb = { user: 0, ai: 0 };
      m.setIndex++;
      m.server = other(m.tbStartServer || m.server);
      if (m.setsWon[winner] >= m.setsToWin) {
        m.over = true;
        out.matchOver = true;
      }
    } else {
      m.server = tiebreakServer();
    }
    return out;
  }

  m.points[winner]++;
  const p = m.points[winner], o = m.points[other(winner)];
  const gameWon = p >= 4 && (m.noAd ? p > o : p - o >= 2);
  if (!gameWon) return out;

  out.gameWon = true;
  m.games[winner]++;
  m.points = { user: 0, ai: 0 };
  m.server = other(m.server);

  const g = m.games[winner], gl = m.games[other(winner)];
  if (g >= m.gamesToSet && g - gl >= 2) {
    m.sets.push({ user: m.games.user, ai: m.games.ai });
    m.setsWon[winner]++;
    out.setWon = true;
    out.setScore = `${m.sets[m.sets.length - 1].user}–${m.sets[m.sets.length - 1].ai}`;
    m.games = { user: 0, ai: 0 };
    m.points = { user: 0, ai: 0 };
    m.setIndex++;
    if (m.setsWon[winner] >= m.setsToWin) {
      m.over = true;
      out.matchOver = true;
    }
  } else if (g === gl && g >= m.tiebreakAt) {
    m.tiebreak = true;
    m.tb = { user: 0, ai: 0 };
    m.tbStartServer = m.server;
  }
  return out;
}

// ---------------------------------------------------------------------------
// points lifecycle
// ---------------------------------------------------------------------------
function beginPoint() {
  if (G.match.over) { showResult(); return; }
  if (G.match.mode === 'rally') {
    G.rallyServer = G.rallyServer === 'user' ? 'ai' : 'user';
    G.match.server = G.rallyServer;
  }
  setupServe(false);
}

function beginRallyRestart() {
  G.rallyServer = G.rallyServer === 'user' ? 'ai' : 'user';
  G.match.server = G.rallyServer;
  setupServe(false);
}

function showResult() {
  const m = G.match;
  G.phase = 'over';
  input.setActive(false);
  aimGroup.visible = false;
  serveBoxGroup.visible = false;
  trajLine.visible = false; trajPoints.visible = false;
  landingGroup.visible = false;
  hud.setTiming(false);
  hud.setPower(0, false);
  const won = m.setsWon.user > m.setsWon.ai;
  const setLine = m.sets.map((s) => `${s.user}–${s.ai}`).join(' · ');
  hud.showResult({
    title: won ? 'VICTORY' : 'DEFEAT',
    setsScore: `${m.setsWon.user} – ${m.setsWon.ai}`,
    line: setLine ? `SETS  ${setLine}` : '',
    aces: `${G.stats.aces.user} · ${G.stats.aces.ai}`,
    doubles: `${G.stats.doubles.user} · ${G.stats.doubles.ai}`,
    winners: `${G.stats.winners.user} · ${G.stats.winners.ai}`,
    longestRally: `${G.stats.longest} shots`,
  });
  if (won) audio.gameWin(); else audio.cheer(0.4);
}

function quitToMenu() {
  releaseWakeLock();
  if (G.players) {
    G.players.user.dispose();
    G.players.ai.dispose();
    G.players = null;
    G.aiBrain = null;
  }
  G.phase = 'menu';
  G.match = null;
  G.serve = null;
  G.pointLive = false;
  G.timeScale = 1;
  input.setActive(false);
  input.flush();
  ball.setVisible(false);
  aimGroup.visible = false;
  serveBoxGroup.visible = false;
  trajLine.visible = false; trajPoints.visible = false;
  landingGroup.visible = false;
  hud.setTiming(false);
  hud.setPower(0, false);
  hud.showMenu();
  setTheme(world, G.selection.surface, G.selection.time);
}

function pauseGame() {
  if (G.phase === 'menu' || G.phase === 'paused' || G.phase === 'over') return;
  G.pausedFrom = G.phase;
  G.phase = 'paused';
  input.setActive(false);
  input.flush();
  const line = G.match.mode === 'rally'
    ? `${nameOf('user')} · BEST RALLY ${G.bestRally}`
    : `${nameOf('user')} ${G.match.setsWon.user} – ${G.match.setsWon.ai} ${nameOf('ai')} · ${G.match.tiebreak ? `TB ${G.match.tb.user}–${G.match.tb.ai}` : scoreText()}`;
  hud.pause(true, line);
}

function resumeGame() {
  if (G.phase !== 'paused') return;
  G.phase = G.pausedFrom || 'rally';
  input.setActive(true);
  hud.pause(false);
}

function togglePause() {
  if (G.phase === 'paused') resumeGame();
  else pauseGame();
}

// ---------------------------------------------------------------------------
// per-frame update
// ---------------------------------------------------------------------------
function update(dt) {
  G.elapsed += dt;
  updateWorld(world, dt, G.elapsed);

  if (G.phase === 'menu') {
    const a = G.elapsed * 0.075;
    camera.position.set(Math.sin(a) * 27.5, 10.8 + Math.sin(G.elapsed * 0.4) * 0.5, Math.cos(a) * 27.5);
    camera.lookAt(0, 1.2, 0);
    return;
  }

  if (G.phase === 'paused') return;
  if (G.phase === 'over') {
    const a = G.elapsed * 0.06;
    camera.position.set(Math.sin(a) * 24, 11 + Math.sin(G.elapsed * 0.35) * 0.6, Math.cos(a) * 24);
    camera.lookAt(0, 1.2, 0);
    return;
  }

  const simDt = Math.min(dt, 0.05) * G.timeScale * TIME_SCALE;

  if (G.phase === 'wait' || G.phase === 'intro') {
    stepTimers(simDt);
  }

  input.update(simDt);

  if (G.phase === 'serve' || G.phase === 'rally') {
    handlePresses();
    handleReleases();
    handleServeTimers(simDt);
  }

  updateMovement(simDt);
  updateUserSwingQueue(simDt);
  updateAI(simDt);

  if (G.players) {
    G.players.user.updateVisual(simDt, ball);
    G.players.ai.updateVisual(simDt, ball);
  }
  updateServeToss(simDt);

  if (G.phase === 'serve' || G.phase === 'rally') {
    resolveContactEvents();
  } else if (G.players) {
    G.players.user.takeContactEvent();
    G.players.ai.takeContactEvent();
  }

  ball.update(simDt, (SURFACES[G.surface] || SURFACES.hard).bounce);
  processBallEvents();

  if (G.phase === 'serve' || G.phase === 'rally') {
    updateAimAndMeters(simDt);
  }

  updateCamera(dt);
}

function stepTimers(dt) {
  if (G.phase === 'intro' || G.phase === 'wait') {
    G.phaseTimer -= dt;
    if (G.phaseTimer <= 0) {
      const action = G.nextAction;
      G.nextAction = null;
      if (action === 'serve') beginPoint();
      else if (action === 'serveSecond') setupServe(true);
      else if (action === 'rallyRestart') beginRallyRestart();
      else if (action === 'result') showResult();
      else beginPoint();
    }
  }
}

function handleServeTimers(dt) {
  if (G.phase !== 'serve' || !G.serve) return;
  if (G.serve.server === 'ai' && !G.serve.activeSwing) {
    G.serve.autoTimer -= dt;
    if (G.serve.autoTimer <= 0) startAIServe();
  }
}

// A press already asks for a hit — waiting for the release would let a held
// button miss the ball.  The release (if it comes) just updates the power.
function handlePresses() {
  let press;
  while ((press = input.takePress())) {
    if (G.phase === 'rally') queueUserSwing(0.55);
  }
}

function handleReleases() {
  let rel;
  while ((rel = input.takeRelease())) {
    if (G.phase === 'serve' && G.serve && G.serve.server === 'user' && !G.serve.activeSwing) {
      startUserServe(rel.power);
    }
  }
}

// Auto-pilot target for the user's athlete.  The body runs by itself into the
// path of the incoming ball and recovers to the middle between shots; swinging
// stays fully manual (hold / drag / release), exactly as before.
const AUTO_HOME = { x: 0, z: PLAY.backStopZ - 0.7 };
function autoMoveTarget() {
  if (!ball.inPlay || ball.dead) return null;
  if (ball.lastHitter === 'ai') {
    // Stand exactly where the ball will pass through the strike zone: the
    // contact point sits idealContactFwd in front of the athlete.
    const strike = ball.predictStrike();
    if (strike) {
      return {
        x: clamp(strike.x, -PLAY.sideStopX, PLAY.sideStopX),
        z: clamp(strike.z + PLAY.idealContactFwd, 1.1, PLAY.backStopZ - 0.35),
      };
    }
    const landing = ball.predictLanding();
    if (landing && landing.z > 0.3) {
      return {
        x: clamp(landing.x, -PLAY.sideStopX, PLAY.sideStopX),
        z: clamp(landing.z + 0.9, 1.1, PLAY.backStopZ - 0.4),
      };
    }
    return {
      x: clamp(ball.pos.x + ball.vel.x * 0.12, -PLAY.sideStopX, PLAY.sideStopX),
      z: clamp(ball.pos.z + ball.vel.z * 0.12, 1.1, PLAY.backStopZ - 0.3),
    };
  }
  if (ball.lastHitter === 'user') {
    // jog back to the middle of the baseline while the shot travels
    return AUTO_HOME;
  }
  return null;
}

function updateMovement(dt) {
  if (!G.players) return;
  const user = G.players.user;
  const ai = G.players.ai;
  G.userSwingCd = Math.max(0, G.userSwingCd - dt);

  const userCanMove =
    G.phase === 'rally' ||
    (G.phase === 'serve' && G.serve && G.serve.server === 'ai');

  let mx = 0, mz = 0, autoDriving = false;
  if (userCanMove) {
    const manual = Math.hypot(input.move.x, input.move.z);
    if (manual > 0.15) {
      // a held direction (keys / joystick) takes over from the auto-pilot
      mx = input.move.x;
      mz = input.move.z;
    } else {
      const target = autoMoveTarget();
      if (target) {
        const dx = target.x - user.pos.x;
        const dz = target.z - user.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.22) {
          const drive = Math.min(1, d / 0.85 + 0.2);
          mx = (dx / d) * drive;
          mz = (dz / d) * drive;
          autoDriving = true;
        }
      }
    }
    const l = Math.hypot(mx, mz);
    if (l > 1) { mx /= l; mz /= l; }
    // The auto-pilot moves at a brisk tennis-run pace so no ball gets past it.
    const scale = (user.athlete.stats.speed || 1)
      * (user.isSwinging ? 0.7 : 1)
      * (autoDriving ? 1.55 : 1);
    user.move(dt, mx, mz, scale);
  } else {
    user.move(dt, 0, 0, 1);
  }

  // AI movement (the brain only drives when the ball is live / returning)
  const aiCanMove =
    G.phase === 'rally' ||
    (G.phase === 'serve' && G.serve && G.serve.server === 'user' && ball.inPlay);
  if (aiCanMove) {
    const v = G.aiBrain.update(dt, ball, user, G.elapsed);
    const scale = v.speedScale * (ai.athlete.stats.speed || 1) * (ai.isSwinging ? 0.5 : 1);
    ai.move(dt, v.x, v.z, scale);
  } else {
    ai.move(dt, 0, 0, 1);
  }
}

function updateAI(dt) {
  // brain swing decisions are made in updateMovement; nothing else needed
}

function resolveContactEvents() {
  if (!G.players) return;
  const ue = G.players.user.takeContactEvent();
  const ae = G.players.ai.takeContactEvent();
  if (ue) {
    if (G.phase === 'serve' && G.serve && G.serve.activeSwing && G.serve.swingPlayer === 'user') launchServe('user');
    else resolveUserHit(ue);
  }
  if (ae) {
    if (G.phase === 'serve' && G.serve && G.serve.activeSwing && G.serve.swingPlayer === 'ai') launchServe('ai');
    else resolveAIHit(ae);
  }
}

const aimColor = new THREE.Color();
function updateAimAndMeters(dt) {
  if (!G.players) return;
  const user = G.players.user;
  const serving = G.phase === 'serve';
  const target = serving
    ? (G.serve?.server === 'user' && G.serve.plan ? G.serve.plan.target : input.aim)
    : input.aimTarget(user.pos.x, G.aimTmp);

  // service box pulse
  if (serveBoxGroup.visible) {
    const s = 1 + Math.sin(G.elapsed * 5) * 0.006;
    serveBoxGroup.userData.fill.material.opacity = 0.13 + Math.sin(G.elapsed * 4) * 0.03;
    serveBoxGroup.userData.line.material.opacity = 0.5 + Math.sin(G.elapsed * 4) * 0.2;
    if (serveBoxGroup.userData.edges) serveBoxGroup.userData.edges.opacity = 0.8 + Math.sin(G.elapsed * 4) * 0.18;
  }

  if (serving && G.serve?.server === 'user' && G.serve.box && !G.serve.plan) {
    const b = G.serve.box;
    target.x = clamp(target.x, Math.min(b.xMin, b.xMax) + 0.28, Math.max(b.xMin, b.xMax) - 0.28);
    target.z = clamp(target.z, Math.min(b.zMin, b.zMax) + 0.28, Math.max(b.zMin, b.zMax) - 0.28);
    input.aim.copy(target);
  }
  aimGroup.visible = !(G.phase === 'point');
  if (input.charging) {
    aimColor.setHex(0xd8ff4c);
  } else {
    aimColor.setHex(0x61d4ff);
  }
  aimGroup.position.set(target.x, 0, target.z);
  aimGroup.children[0].material.color.copy(aimColor);
  aimGroup.children[2].material.color.copy(aimColor);
  aimGroup.children[3].material.color.copy(aimColor);
  const pulse = 1 + Math.sin(G.elapsed * 7) * (input.charging ? 0.14 : 0.06);
  aimGroup.scale.setScalar(pulse);
  aimGroup.children[0].rotation.z += dt * 0.45;

  // power meter
  if (input.charging && (G.phase === 'rally' || (serving && G.serve?.server === 'user'))) {
    hud.setPower(input.chargePower(), true);
    hud.setAimHint(true, serving ? 'RELEASE TO SERVE · AIM INSIDE THE BOX' : 'DRAG TO AIM · HOLD FOR MORE POWER');
    updateTrajectory(target);
  } else if (serving && G.serve?.server === 'user' && !G.serve.activeSwing) {
    hud.setPower(0, false);
    hud.setAimHint(true, 'HOLD & RELEASE TO SERVE · AIM INSIDE THE BOX');
    trajLine.visible = false; trajPoints.visible = false;
  } else if (serving && G.serve?.server === 'ai' && !G.serve.activeSwing) {
    hud.setPower(0, false);
    hud.setAimHint(true, 'RIVAL SERVES · GET READY TO RETURN');
    trajLine.visible = false; trajPoints.visible = false;
  } else {
    hud.setPower(0, false);
    hud.setAimHint(false);
    trajLine.visible = false; trajPoints.visible = false;
  }

  // The swing is auto-timed now, so the old release-timing meter is retired.
  hud.setTiming(false);

  // incoming-bounce marker
  landingTimer -= dt;
  if (landingTimer <= 0) {
    landingTimer = 0.12;
    landingPoint = null;
    if (ball.inPlay && !ball.dead && ball.lastHitter === 'ai' && ball.bounces === 0) {
      const L = ball.predictLanding();
      if (L && L.z > 0.4) landingPoint = L;
    }
  }
  if (landingPoint) {
    landingGroup.visible = true;
    landingGroup.position.set(landingPoint.x, 0, landingPoint.z);
    const pulse = 1 + Math.sin(G.elapsed * 8) * 0.08;
    landingGroup.scale.setScalar(pulse);
    landingGroup.children[0].material.opacity = 0.45 + Math.sin(G.elapsed * 8) * 0.18;
  } else {
    landingGroup.visible = false;
  }
}

function updateTrajectory(target) {
  const p = G.players.user;
  const serving = G.phase === 'serve';
  const start = serving
    ? new THREE.Vector3(p.pos.x, 2.5, p.pos.z)
    : new THREE.Vector3(p.pos.x, PLAY.idealContactHeight, p.pos.z - PLAY.idealContactFwd);
  const dist = Math.hypot(target.x - start.x, target.z - start.z);
  const power = input.chargePower();
  const speed = serving ? 34 + power * 14 : 17 + power * 18;
  const T = clamp(dist / Math.max(10, speed), 0.45, 1.6);
  const vy = (0 - start.y + 0.5 * 11.4 * T * T) / T;
  const pos = trajGeo.attributes.position;
  for (let i = 0; i < 30; i++) {
    const u = (i / 29) * T;
    pos.setXYZ(i, start.x + (target.x - start.x) * (u / T), start.y + vy * u - 0.5 * 11.4 * u * u, start.z + (target.z - start.z) * (u / T));
  }
  pos.needsUpdate = true;
  trajGeo.computeBoundingSphere();
  trajLine.visible = true; trajPoints.visible = true;
}

function updateCamera(dt) {
  if (!G.players) {
    const a = G.elapsed * 0.075;
    camera.position.lerp(new THREE.Vector3(Math.sin(a) * 27.5, 10.8, Math.cos(a) * 27.5), 1 - Math.exp(-dt * 2));
    camera.lookAt(0, 1.2, 0);
    return;
  }
  const u = G.players.user;
  const serving = G.phase === 'serve' || G.phase === 'intro';
  const baseX = clamp(u.pos.x * 0.3 + (ball.inPlay ? ball.pos.x * 0.05 : 0), -5.2, 5.2);
  const deep = Math.max(0, u.pos.z - 12.5);
  const baseY = (serving ? 5.2 : 5.95) + deep * 0.12;
  const baseZ = (serving ? 21.0 : 21.8) + deep * 1.15;
  const lookX = clamp(u.pos.x * 0.1 + (ball.inPlay ? ball.pos.x * 0.1 : 0), -2.4, 2.4);
  const lookY = 1.05;
  const lookZ = (serving ? 2.1 : (ball.pos.z > 2 ? 2.9 : 1.7)) + deep * 0.25;

  const k = 1 - Math.exp(-dt * 3.2);
  camera.position.x += (baseX - camera.position.x) * k;
  camera.position.y += (baseY - camera.position.y) * k;
  camera.position.z += (baseZ - camera.position.z) * k;

  const shake = G.shake;
  if (shake > 0.001) {
    camera.position.x += rand(-shake, shake);
    camera.position.y += rand(-shake, shake) * 0.6;
    G.shake *= Math.exp(-dt * 9);
  }
  camera.lookAt(lookX, lookY, lookZ);
  camera.fov += ((serving ? 56 : 58) - camera.fov) * k;
  camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------------------
// loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (G.phase !== 'menu') togglePause();
  }
});

function checkOrientationPause() {
  const portrait = window.innerHeight > window.innerWidth;
  const coarse = matchMedia('(pointer: coarse)').matches;
  if (portrait && coarse && G.phase !== 'menu' && G.phase !== 'over') {
    if (G.phase !== 'paused' && !G.autoPaused) {
      G.autoPaused = true;
      pauseGame();
    }
  } else if (G.autoPaused && G.phase === 'paused') {
    G.autoPaused = false;
    resumeGame();
  }
}
window.addEventListener('resize', checkOrientationPause);
window.addEventListener('orientationchange', () => setTimeout(checkOrientationPause, 250));

// Backgrounding the tab/app pauses the match so nobody loses a point while
// taking a call.  Returning keeps the pause card up until RESUMED.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (G.phase !== 'menu' && G.phase !== 'over' && G.phase !== 'paused') {
      G.autoPaused = false;
      pauseGame();
    }
  } else if (IS_TOUCH && G.phase !== 'menu' && G.phase !== 'over') {
    requestWakeLock();
  }
});

// expose a compact debug surface for tuning and screenshots
window.__tennis = {
  get state() { return G; },
  start(sel = {}) {
    hud.hideMenu();
    startMatch({ ...G.selection, ...sel });
  },
  quit() { quitToMenu(); },
  pause() { pauseGame(); },
  resume() { resumeGame(); },
  serveNow() {
    if (G.phase === 'serve' && G.serve?.server === 'user') startUserServe(0.7);
  },
  forcePoint(winner) { awardPoint(winner, 'DEBUG', { winner: true }); },
  skip() { if (G.phase === 'wait') { G.phaseTimer = 0.01; } },
  aimAt(x, z) { input.aim.set(x, 0, z); input.aimManual = true; },
  _applyPoint(w) { return applyPoint(w); },
  _sync() { syncHud(); },
  get ball() { return ball; },
  get players() { return G.players; },
  get ai() { return G.aiBrain; },
  camera, scene, renderer, world, input,
};

// boot
hud.setPlayers(ATHLETES[0], ATHLETES[2]);
setTheme(world, G.selection.surface, G.selection.time);
hud.showMenu();
tick();

// flag for the boot guard
window.__tennis.ready = true;
console.info('[ace-arena] ready');
