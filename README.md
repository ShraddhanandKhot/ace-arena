# Ace Arena — 3D browser tennis

An original, arcade-first 3D tennis game built with three.js. No build step, no backend, no external art downloads. It is the tennis follow-up to the Reel-Cricket and Striker Arena builds: a procedural stadium, broadcast presentation, quick-to-learn controls, rigged athletes with real rackets, and a complete tennis match loop you can play in a browser tab.

## Run it

From this folder:

```bash
python -m http.server 8123
```

Then open <http://localhost:8123>.

On Windows you can also double-click `serve.bat`.

> The game uses ES modules, so it must be served over HTTP. Opening `index.html` directly from disk (`file://`) will not work in most browsers.
>
> After an update, hard-refresh with **Ctrl + F5**. Module and asset URLs carry a `?v=` cache-buster; if you edit the code, bump that version in `index.html`, `js/character.js` and the imports.

## Modes

| Mode | Rules |
| --- | --- |
| **QUICK** (default) | One fast set. First to 4 games with a two-game lead; tiebreak at 4–4. Golden point at deuce (next point wins the game). |
| **FULL MATCH** | Best of three sets. First to 6 games with a two-game lead; tiebreak at 6–6. Standard advantage scoring at deuce. |
| **RALLY** | Endless rally practice. No score; chase your longest rally. The server alternates each restart. |

Choose one of four original athletes (each with power, speed and control ratings), a surface (**HARD / CLAY / GRASS**) and **DAY / NIGHT** before the match. The last choices are remembered in `localStorage`.

## Controls

### Desktop

| Action | Input |
| --- | --- |
| Move | Auto — the athlete sprints to the ball's strike point; `W A S D` / arrows take over while held |
| Aim | Move the mouse over the opponent's court |
| Hit | **Click** or press **Space** — the swing times itself to the ball; hold longer for more power |
| Serve | Aim inside the highlighted service box, hold, release |
| Pause | `Esc` or `P` |
| Mute | Speaker button, top right |

### Mobile / touch

| Action | Input |
| --- | --- |
| Move | Auto — the athlete sprints to the ball's strike point; the left-thumb joystick overrides while dragged |
| Aim | Drag on the court while pressing (auto cross-court aim if you don't drag) |
| Hit | Tap on the right side — the swing times itself; hold longer for more power |
| Serve | Hold on the right side, drag to aim, release |
| Pause | Pause button |

Landscape is required; a rotate gate appears on portrait phones. Tapping **PLAY MATCH** asks the browser for fullscreen plus landscape lock automatically (where supported), and a rotate gate covers unsupported portrait play. The match pauses itself when the app is backgrounded, the screen is kept awake during play, the HUD respects notches/safe areas, and phones render with a capped pixel ratio and lighter shadows to hold frame rate. Add the page to your home screen for a chrome-free full-screen session.

## How a point works

- **Serves** must land in the diagonally opposite service box. A miss is a **FAULT**; two in a row is a **DOUBLE FAULT** and the receiver wins the point. A serve that clips the net and lands in is a **LET** and is replayed. A serve the receiver cannot touch is an **ACE**.
- The receiver must let the serve bounce before returning it. After the serve, either player may volley.
- A ball is **out** as soon as it first bounces outside the singles court (the ball touching a line is in). A second bounce on the receiver's side loses the point.
- If the ball hits the net and falls back, the point goes to the other player.
- Scoring follows real tennis: 0 / 15 / 30 / 40, deuce and advantage, games, sets and tiebreaks.
- **The timing bar is the key read.** The needle is green exactly when releasing now would put the racket on the ball at contact. Release while it is green. The bar accounts for the swing delay and the ball's speed, so it is more reliable than guessing from the ball's distance.
- Aim with the reticle; shot error grows when you are late, rushed, stretched or using a low-control player. Power comes from how long you hold.
- A **PERFECT / GREAT / GOOD** contact is accurate and fast. **RUSHED / EARLY / LATE / STRETCH** still gets the ball back but with less pace and more spread.
- The **FAILED**, **OUT**, **NET**, **WINNER**, **ACE**, **GAME**, **SET** and **MATCH** messages are all driven by the ball's real trajectory — no scripted outcomes.

## What is in the game

- **Singles tennis** on a full 23.77 × 8.23 m court inside a doubles surround, with a correctly sagging net, singles sticks, service boxes and line-accurate bounce calls.
- **Real scoring engine**: points, deuce/advantage or golden point, games, sets, tiebreak rotation and best-of-three matches, plus an endless rally mode.
- **Two rigged athletes on court**, built from the shared 74-bone skinned character: per-player skin tone, hairstyle, hair colour, body scale, shirt/shorts/socks/shoe colours, a runtime racket in the hitting hand and a two-bone IK swing. Both athletes are kept inside the baseline and the singles sidelines while the point is live.
- **Forehand, backhand and serve animations** authored procedurally in code, layered over the authored Idle/Run clips. The racket follows the hand; the torso coils into the shot; the ball leaves at the racket-contact frame.
- **A real tennis AI**: predicts the first bounce, runs a court-coverage pattern, chooses open-court targets, changes the angle, serves with a difficulty-scaled fault rate, and can be beaten by moving it wide.
- **Three difficulty levels** tune AI speed, reaction, reach, aim error, serve speed and double-fault rate, and give the user a gentle auto-position assist on Easy and Normal.
- **Three surfaces** change court/surround colours, crowd tint, sky and bounce (hard = true bounce, clay = higher/slower, grass = lower/faster).
- **Day and night**: floodlit night with warm lamps, a star field, a brighter exposure and a cool key light.
- **Procedural stadium**: tiered stands with individually varied seated supporters, advertising boards (including the supplied BMW and Rolex boards), a live big screen, floodlight towers, a closed perimeter bowl and a sky dome.
- **Broadcast HUD**: serve indicator, set/game/point columns, rally and best-rally counters, speed gun, power meter, release-when-green timing bar, shot-quality feedback and point/game/set banners.
- **Effects**: ball trail and glow, bounce marks, racket-impact bursts, camera shake on hard contact, point cheers and the final result card with aces, double faults, winners and longest rally.
- **Synthesized audio** via WebAudio: racket thwack, court bounce, net cord, line beeps, applause, crowd bed, ace fanfare and game/set jingles.
- **Saved preferences**: last athlete, mode, difficulty, surface and time are remembered.
- **Debug hook**: `window.__tennis` exposes the state, ball, players, camera and helpers for tuning and screenshot tests.

## Project layout

```
index.html              HUD, menu, pause, result, rotate gate
css/style.css           Broadcast theme, menu, responsive and touch layout
js/config.js            Court, physics, player swing, difficulty, athletes, surfaces, modes
js/world.js             Procedural court, net, stadium, ads, crowd, sky, lights, themes
js/character.js         Shared GLB loader, tennis kit tint, racket, bone IK swings, movement
js/ball.js              Ball physics, drag, topspin kick, net cord, shot solver, trail
js/ai.js                Opponent court coverage, shot selection, serve planning
js/input.js             Mouse/keyboard/touch, aiming, joystick, charge/release
js/hud.js               Menu, scoreboard, banners, result, pause, mobile chrome
js/audio.js             Synthesized WebAudio SFX and crowd
js/main.js              Boot, match state machine, tennis scoring, camera, loop
public/models/          tennis-player.glb (rigged, skinned, eight hair variants)
BMW.svg.webp            supplied BMW advertising artwork (used on the side boards)
Rolex.jpg               supplied Rolex advertising artwork (used on the side boards)
vendor/                 three.js r160, GLTFLoader, SkeletonUtils, BufferGeometryUtils (MIT)
serve.bat               One-click local server on Windows
```

## Tuning knobs

| Want | Change |
| --- | --- |
| Faster/slower players | `PLAY.playerSpeed` in `js/config.js` |
| Whole game speed (ball, swings, running, timers together) | `TIME_SCALE` in `js/config.js` (currently `0.8` = 20% slower) |
| Where athletes may stand | `PLAY.backStopZ` / `PLAY.sideStopX` in `js/config.js` (both default to the court's own last line and sideline) |
| More/less forgiving swing | `PLAY.reach`, `PLAY.swingContact`, and the green zone in `css/style.css` (`#timingZone`) |
| Faster/slower ball | `PLAY` shot formula in `resolveUserHit()` / the `speed` values in `js/main.js` |
| Bouncier surface | `SURFACES.*.bounce` in `js/config.js` |
| Harder/easier AI | `DIFF.easy/normal/hard` (speed, react, reach, aimErr, serve, aiDouble) |
| More/less serve error | the `serveErr` formula in `startUserServe()` |
| Bigger/smaller court | `COURT` dimensions in `js/config.js` |
| Camera closer/further | `updateCamera()` in `js/main.js` |
| Night brightness | light values and `toneMappingExposure` in `setTheme()` in `js/world.js` |
| Ball trail / glow | `js/ball.js` (`makeBallTexture`, trail pool, glow shell) |
| Match length | `MODES` in `js/config.js` |
| UI colours / type | the `:root` variables in `css/style.css` |

## Debug hook

Open the console and use:

```js
__tennis.start({ player: 'diego', mode: 'full', diff: 'hard', surface: 'clay', time: 'night' });
__tennis.state;          // live game state
__tennis.ball;           // ball position/velocity
__tennis.players;        // { user, ai }
__tennis.ai;             // AI brain target and plan
__tennis.serveNow();     // serve immediately (user server)
__tennis.aimAt(x, z);    // set a manual aim target
__tennis.forcePoint('user');
__tennis._applyPoint('ai'); // scoring-only simulation helper
```

## Design notes

- **Arcade, not simulation.** Ball arcs, reach and timing windows are tuned for readable outcomes and long rallies, not literal tennis physics.
- **The press is the skill, not the animation.** The racket is animated, but contact quality is judged from the ball's position at the authored contact frame.
- **Fixed small ball substeps** (`≤ 8 ms`) so 180 km/h serves do not tunnel through the net or bounce points.
- **The green timing window is honest.** It previews the ball position at racket contact, not the current distance, so it already accounts for the 140 ms swing delay.
- **No real tour marks.** All four athletes, the venue, sponsors and the "Ace Arena" branding are fictional and original.

## Credits / license

The game code and all procedural art in this folder are original work for this project, except the user-supplied BMW and Rolex advertising artwork; those trademarks and logos remain the property of their respective owners. three.js and its loaders are MIT-licensed and vendored in `vendor/`. The rigged athlete base is **Gorgehold Scout** by [3dassets.dev](https://3dassets.dev), dedicated to **CC0 1.0 Universal**, with anatomy deriving from MakeHuman's CC0 foundation; the mesh, hair variants and Idle/Run clips are reused from the Striker Arena build, and this project re-dresses, re-rigs the racket and authors the tennis swings and match game around it.

## Next steps for a commercial release

1. **Presentation**: commentary lines, slow-motion reruns, hawkeye-style shot markers, crowd reactions, menu music.
2. **Modes**: local 2-player split keyboard, online 1v1, career/tournament ladder, training drills.
3. **Content**: more athletes and outfits, stadium variants, different court speeds, weather.
4. **Meta**: progression, unlockable rackets, daily challenge, leaderboards.
5. **Platform**: Vite production bundle, PWA support, mobile performance passes, analytics/privacy policy.
