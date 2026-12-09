// ---------------------------------------------------------------------------
// ACE ARENA — shared configuration
// Court is centred at the origin, long axis on Z.  The user defends +Z and
// attacks toward -Z.  All distances are metres.
// ---------------------------------------------------------------------------

export const COURT = {
  length: 23.77,
  halfL: 11.885,
  // Slightly wider than a regulation court: reads much larger in the chase
  // camera while keeping every derived line, net and bound consistent.
  widthSingles: 9.0,
  widthDoubles: 12.2,
  halfSingles: 4.5,
  halfDoubles: 6.1,
  serviceLine: 6.4,       // |z| of the service line
  netH: 0.914,            // centre strap
  netPostH: 1.07,         // at the posts
  netWidth: 14.0,         // posts a little outside the doubles lines
  netPostX: 7.0,
  runW: 26.8,
  runL: 38.0,
};

// Stands ring the run-off.  Fewer, lower tiers keep the bowl modest so the
// court itself stays the hero of the shot.
export const ARENA = {
  standRows: 7,
  standRise: 0.52,        // height of each tier
  standDepth: 1.05,       // outward depth of each tier
  standBase: 1.15,        // height of the front tier
};

// Global game speed.  Every ball flight, swing, run and timer is multiplied by
// this, so lowering it slows the whole match down without changing how the
// timings relate to one another.
export const TIME_SCALE = 0.8;

export const PHYS = {
  gravity: 11.4,          // slightly heavier than real life: faster, punchier arcs
  drag: 0.0054,           // quadratic air drag coefficient
  ballR: 0.105,           // arcade-readable ball (real is 0.034)
  bounceY: 0.74,
  bounceXZ: 0.78,
  bounceBoost: 0.16,      // forward kick from topspin on a good contact
  netDamp: 0.26,
  maxSpeed: 58,
};

export const PLAY = {
  playerSpeed: 6.0,
  accel: 22,
  decel: 26,
  reach: 2.05,            // centre-to-ball reach at contact
  netStopZ: 0.9,          // players cannot cross this line
  // Both athletes are kept inside the playing court: no running behind the
  // baseline or outside the sidelines to chase a shot.
  backStopZ: COURT.halfL,
  sideStopX: COURT.halfSingles,
  swingTime: 0.56,
  swingContact: 0.14,     // seconds from swing start to racket contact
  swingCooldown: 0.34,
  serveSwingTime: 0.98,
  serveContact: 0.62,
  tossHeight: 1.25,
  chargeMin: 0.05,
  chargeMax: 0.9,
  idealContactHeight: 1.02,
  idealContactFwd: 0.55,
  ballTrail: 26,
};

export const DIFF = {
  easy: {
    label: 'EASY',
    aiSpeed: 0.82, aiReact: 0.52, aiReach: 0.86,
    aimErr: 1.55, aiPower: 0.72, aiServe: 0.80, serveErr: 1.6,
    serveFault: 0.24, aiSwingQ: 0.7, userReach: 1.12,
    assist: 0.42,            // gentle auto-positioning toward the ball
    aiDouble: 0.10,
  },
  normal: {
    label: 'NORMAL',
    aiSpeed: 1.0, aiReact: 0.72, aiReach: 0.96,
    aimErr: 0.92, aiPower: 0.9, aiServe: 0.93, serveErr: 0.95,
    serveFault: 0.14, aiSwingQ: 0.86, userReach: 1.0,
    assist: 0.18,
    aiDouble: 0.05,
  },
  hard: {
    label: 'HARD',
    aiSpeed: 1.09, aiReact: 0.9, aiReach: 1.06,
    aimErr: 0.58, aiPower: 1.02, aiServe: 1.04, serveErr: 0.55,
    serveFault: 0.07, aiSwingQ: 0.96, userReach: 0.94,
    assist: 0.06,
    aiDouble: 0.02,
  },
};

// ---------------------------------------------------------------------------
// Original athletes — no real tour names or marks.
// ---------------------------------------------------------------------------
export const ATHLETES = [
  {
    id: 'kai', name: 'KAI MERCER', short: 'MERCER', city: 'NORTHPORT',
    skin: 0x8d5a3b, hair: 0x241812, hairVariant: 2, scale: 1.02,
    shirt: 0xf5f7fb, shorts: 0x1b2b45, socks: 0xf5f7fb, trim: 0xffd23f,
    boot: 0x1b2b45, racket: 0xffd23f,
    stats: { power: 0.92, speed: 0.82, control: 0.72, reach: 1.02 },
    tag: 'HEAVY SERVE',
  },
  {
    id: 'diego', name: 'DIEGO VELA', short: 'VELA', city: 'COSTA AZUL',
    skin: 0xc98a5c, hair: 0x1a1512, hairVariant: 5, scale: 0.97,
    shirt: 0x1f8f6a, shorts: 0xf4f6f2, socks: 0xf4f6f2, trim: 0x0d3c2d,
    boot: 0x0d3c2d, racket: 0x0d3c2d,
    stats: { power: 0.72, speed: 0.96, control: 0.8, reach: 1.08 },
    tag: 'COURT SPEED',
  },
  {
    id: 'noah', name: 'NOAH LIND', short: 'LIND', city: 'FJORDVIK',
    skin: 0xf0c8a8, hair: 0xd9b46a, hairVariant: 6, scale: 1.0,
    shirt: 0x2b5fbf, shorts: 0xf3f5fa, socks: 0xf3f5fa, trim: 0xf5d24a,
    boot: 0xf3f5fa, racket: 0x2b5fbf,
    stats: { power: 0.7, speed: 0.8, control: 0.97, reach: 0.98 },
    tag: 'RAZOR CONTROL',
  },
  {
    id: 'ravi', name: 'RAVI ANAND', short: 'ANAND', city: 'SUNPUR',
    skin: 0x9a6438, hair: 0x15100c, hairVariant: 3, scale: 0.99,
    shirt: 0xd4562f, shorts: 0x151f2b, socks: 0xf2f4f7, trim: 0xf2f4f7,
    boot: 0xf2f4f7, racket: 0xd4562f,
    stats: { power: 0.82, speed: 0.86, control: 0.84, reach: 1.0 },
    tag: 'ALL-COURT',
  },
];

// Surface themes.  bounce scales vertical restitution, pace scales the
// solver's flight speed.
export const SURFACES = {
  hard: {
    id: 'hard', label: 'HARD', court: 0x2c6aa8, court2: 0x235d98,
    surround: 0x1d7a63, outer: 0x145c4b, line: 0xf2f6fb,
    accent: 0x35e08a, crowd: 0xffffff,
    bounce: 1.0, pace: 1.0,
    sky: ['#2f6fb5', '#6aa6d8', '#a9cbe2'],
    adBg: '#0d2f4d', adInk: '#eaf6ff',
  },
  clay: {
    id: 'clay', label: 'CLAY', court: 0xbf5d34, court2: 0xad512c,
    surround: 0xc47148, outer: 0x9e4b28, line: 0xf6efe4,
    accent: 0xffb24d, crowd: 0xfff1e2,
    bounce: 1.14, pace: 0.93,
    sky: ['#3f7fb0', '#8db8d6', '#d8c9b4'],
    adBg: '#4a1d10', adInk: '#ffe9d4',
  },
  grass: {
    id: 'grass', label: 'GRASS', court: 0x4c8538, court2: 0x3f7330,
    surround: 0x376a2b, outer: 0x2a5522, line: 0xf3f7ee,
    accent: 0xd8ff5c, crowd: 0xf4f7ee,
    bounce: 0.82, pace: 1.08,
    sky: ['#3a7cb0', '#7fb0ce', '#c9d8ba'],
    adBg: '#173d1b', adInk: '#ecffdf',
  },
};

export const MODES = {
  quick: {
    id: 'quick', label: 'QUICK MATCH',
    setsToWin: 1, gamesToSet: 4, tiebreakAt: 4, noAd: true,
    blurb: 'ONE FAST SET · FIRST TO 4 GAMES · GOLDEN POINT',
  },
  full: {
    id: 'full', label: 'FULL MATCH',
    setsToWin: 2, gamesToSet: 6, tiebreakAt: 6, noAd: false,
    blurb: 'BEST OF 3 SETS · FULL SCORING · TIEBREAK AT 6-6',
  },
  rally: {
    id: 'rally', label: 'RALLY',
    setsToWin: 99, gamesToSet: 99, tiebreakAt: 99, noAd: true,
    blurb: 'ENDLESS RALLY · CHASE YOUR BEST STREAK',
  },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const dist2D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const smoothstep = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
export const angleLerp = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
export const fmtSpeed = (ms) => `${Math.round(ms * 3.6)} KM/H`;

// Human-readable point label for the scoreboard.
export function pointLabel(a, b, noAd) {
  if (a >= 3 && b >= 3) {
    if (a === b) return '40';
    if (a > b) return noAd ? '40' : 'AD';
    return '40';
  }
  return ['0', '15', '30', '40'][Math.min(a, 3)] ?? '40';
}

// True when the given player is one point from winning the game.
export function isGamePoint(pts, opp, noAd) {
  if (noAd) return pts >= 3 && pts >= opp;
  return pts >= 3 && pts > opp;
}

// True when the given player is one point from winning the match/set context.
export function isBreakPoint(pts, opp, noAd) {
  return isGamePoint(pts, opp, noAd) && pts >= 3;
}

export function serveSideFor(totalPoints) {
  return totalPoints % 2 === 0 ? 1 : -1; // +1 right court, -1 left court
}
