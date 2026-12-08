// ---------------------------------------------------------------------------
// ACE ARENA — HUD, menu, pause, result and mobile chrome
// ---------------------------------------------------------------------------
import { ATHLETES, SURFACES, DIFF, MODES } from './config.js';

const $ = (id) => document.getElementById(id);
const STORE = 'aceArena.v1';

const isTouchUI = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

// Ask a phone/tablet browser for an immersive landscape session.  Must run
// inside a tap handler.  Silently no-ops where unsupported (e.g. iOS Safari).
function goImmersive() {
  if (!isTouchUI()) return;
  const el = document.documentElement;
  const lockLandscape = () => {
    try { screen.orientation?.lock?.('landscape')?.catch?.(() => {}); } catch { /* unsupported */ }
  };
  try {
    if (typeof el.requestFullscreen === 'function') {
      const p = el.requestFullscreen({ navigationUI: 'hide' });
      if (p && typeof p.then === 'function') p.then(lockLandscape).catch(() => {});
      else lockLandscape();
    } else {
      lockLandscape();
    }
  } catch { /* not allowed */ }
}

function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; }
}
function savePrefs(p) {
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
}

export class HUD {
  constructor(cb = {}) {
    this.cb = cb;
    this.selection = {
      player: 'kai', mode: 'quick', diff: 'normal', surface: 'hard', time: 'day',
    };
    const prefs = loadPrefs();
    for (const k of Object.keys(this.selection)) {
      if (prefs[k] && (k === 'player' ? ATHLETES.some((a) => a.id === prefs[k])
        : k === 'mode' ? !!MODES[prefs[k]]
        : k === 'diff' ? !!DIFF[prefs[k]]
        : k === 'surface' ? !!SURFACES[prefs[k]]
        : prefs[k] === 'day' || prefs[k] === 'night')) this.selection[k] = prefs[k];
    }

    this.el = {
      hud: $('hud'), menu: $('menu'), pause: $('pause'), result: $('result'),
      scoreboard: $('scoreboard'),
      userName: $('userName'), aiName: $('aiName'),
      userSet1: $('userSet1'), userSet2: $('userSet2'), userSet3: $('userSet3'),
      aiSet1: $('aiSet1'), aiSet2: $('aiSet2'), aiSet3: $('aiSet3'),
      userGame: $('userGame'), aiGame: $('aiGame'),
      userPts: $('userPts'), aiPts: $('aiPts'),
      serveUser: $('serveUser'), serveAi: $('serveAi'),
      sbMode: $('sbMode'), sbInfo: $('sbInfo'),
      msgMain: $('msgMain'), msgSub: $('msgSub'),
      powerWrap: $('powerWrap'), powerFill: $('powerFill'),
      timingWrap: $('timingWrap'), timingNeedle: $('timingNeedle'), timingZone: $('timingZone'),
      aimHint: $('aimHint'), rallyCount: $('rallyCount'), bestRally: $('bestRally'),
      shotSpeed: $('shotSpeed'), quickStats: $('quickStats'),
      shotFeedback: $('shotFeedback'),
      btnMute: $('btnMute'), btnPause: $('btnPause'),
      resultTitle: $('resultTitle'), resultSets: $('resultSets'),
      resUser: $('resUser'), resAi: $('resAi'),
      statAces: $('statAces'), statDoubles: $('statDoubles'),
      statWinners: $('statWinners'), statRally: $('statRally'),
      resultLine: $('resultLine'), pauseLine: $('pauseLine'),
      btnStart: $('btnStart'), playerGrid: $('playerGrid'), modeBlurb: $('modeBlurb'),
    };

    this._buildMenu();
    this._wire();
    this._refreshSelection();
    document.body.classList.add('inmenu');
  }

  _buildMenu() {
    const grid = this.el.playerGrid;
    grid.innerHTML = ATHLETES.map((a) => {
      const pc = '#' + (a.shirt >>> 0).toString(16).padStart(6, '0');
      const bars = [a.stats.power, a.stats.speed, a.stats.control]
        .map((v) => `<span class="bar"><i style="width:${Math.round(v * 100)}%"></i></span>`).join('');
      return `<button type="button" class="player-card" data-player="${a.id}" style="--pc:${pc}">
        <span class="stripe"></span>
        <div class="pc-top">
          <span class="avatar"></span>
          <div><div class="pc-name">${a.name}</div><div class="pc-tag">${a.tag}</div></div>
        </div>
        <div class="pc-stats">${bars}</div>
      </button>`;
    }).join('');

    grid.querySelectorAll('.player-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selection.player = btn.dataset.player;
        this._refreshSelection();
        savePrefs(this.selection);
        this.cb.audio?.ui();
      });
    });

    const group = (rowId, key, attr) => {
      const row = $(rowId);
      row.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selection[key] = btn.dataset[attr];
          this._refreshSelection();
          savePrefs(this.selection);
          this.cb.audio?.ui();
          if (key === 'surface' || key === 'time') this.cb.onTheme?.(this.selection);
        });
      });
    };
    group('modeRow', 'mode', 'mode');
    group('diffRow', 'diff', 'diff');
    group('surfaceRow', 'surface', 'surface');
    group('timeRow', 'time', 'time');
  }

  _refreshSelection() {
    const s = this.selection;
    this.el.playerGrid.querySelectorAll('.player-card').forEach((b) => {
      b.classList.toggle('on', b.dataset.player === s.player);
    });
    const mark = (rowId, attr, val) => {
      $(rowId).querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset[attr] === val));
    };
    mark('modeRow', 'mode', s.mode);
    mark('diffRow', 'diff', s.diff);
    mark('surfaceRow', 'surface', s.surface);
    mark('timeRow', 'time', s.time);

    this.el.modeBlurb.textContent = MODES[s.mode]?.blurb || '';
    this.el.btnStart.textContent = s.mode === 'rally' ? 'START RALLY' : 'PLAY MATCH';
    this.el.scoreboard.classList.toggle('quick', s.mode !== 'full');
    this.el.scoreboard.classList.toggle('full3', s.mode === 'full');
    this.el.quickStats.classList.toggle('rallymode', s.mode === 'rally');
    this.el.sbMode.textContent = MODES[s.mode]?.label || 'QUICK MATCH';
  }

  _wire() {
    this.el.btnStart.addEventListener('click', () => {
      goImmersive();
      this.el.menu.classList.add('hidden');
      document.body.classList.remove('inmenu');
      this.hideResult();
      this.hidePause();
      this.el.hud.classList.remove('hidden');
      this.cb.audio?.unlock();
      this.cb.audio?.ui();
      this.cb.onStart?.({ ...this.selection });
    });
    this.el.btnPause.addEventListener('click', () => this.cb.onPause?.());
    this.el.btnMute.addEventListener('click', () => {
      const muted = this.cb.audio?.toggleMute();
      this.el.btnMute.textContent = muted ? '×' : '♪';
      this.el.btnMute.style.opacity = muted ? '.55' : '1';
    });
    $('btnResume').addEventListener('click', () => this.cb.onResume?.());
    $('btnRestart').addEventListener('click', () => this.cb.onRestart?.());
    $('btnQuit').addEventListener('click', () => this.cb.onQuit?.());
    $('btnAgain').addEventListener('click', () => this.cb.onAgain?.());
    $('btnResultMenu').addEventListener('click', () => this.cb.onQuit?.());
    $('rotGo').addEventListener('click', () => {
      goImmersive();
      $('rotate').style.display = 'none';
    });
    window.addEventListener('orientationchange', () => {
      if (window.innerHeight > window.innerWidth) $('rotate').style.display = '';
      else $('rotate').style.display = 'none';
    });
  }

  setPlayers(user, ai) {
    this.el.userName.textContent = user.name;
    this.el.aiName.textContent = ai.name;
    this.el.resUser.textContent = user.short;
    this.el.resAi.textContent = ai.short;
  }

  setScore(v) {
    const sb = this.el.scoreboard;
    sb.classList.toggle('quick', v.mode !== 'full');
    sb.classList.toggle('full3', v.mode === 'full');
    this.el.sbMode.textContent = v.modeLabel || '';

    this.el.userGame.textContent = v.gamesUser;
    this.el.aiGame.textContent = v.gamesAi;
    this.el.userPts.textContent = v.pointsUser;
    this.el.aiPts.textContent = v.pointsAi;
    this.el.serveUser.classList.toggle('on', v.server === 'user');
    this.el.serveAi.classList.toggle('on', v.server === 'ai');
    this.el.sbInfo.textContent = v.info || '';
    const setsU = v.setsUser || [];
    const setsA = v.setsAi || [];
    const fill = (id, val, active) => {
      const el = $(id);
      el.textContent = val ?? '–';
      el.classList.toggle('sel', !!active);
    };
    fill('userSet1', setsU[0], setsU[0] != null);
    fill('userSet2', setsU[1], setsU[1] != null);
    fill('userSet3', setsU[2], setsU[2] != null);
    fill('aiSet1', setsA[0], setsA[0] != null);
    fill('aiSet2', setsA[1], setsA[1] != null);
    fill('aiSet3', setsA[2], setsA[2] != null);
  }

  setRally(n, best) {
    this.el.rallyCount.textContent = n;
    this.el.bestRally.textContent = best;
  }

  setShotSpeed(kmh) {
    this.el.shotSpeed.textContent = kmh ? `${Math.round(kmh)} KM/H` : '–';
  }

  setPower(v, show) {
    this.el.powerWrap.classList.toggle('show', !!show);
    this.el.powerFill.style.width = `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
  }

  setTiming(show, needle = 0) {
    this.el.timingWrap.classList.toggle('show', !!show);
    this.el.timingNeedle.style.left = `${Math.round(Math.max(0, Math.min(1, needle)) * 100)}%`;
  }

  setAimHint(show, text) {
    this.el.aimHint.classList.toggle('show', !!show);
    if (text) this.el.aimHint.textContent = text;
  }

  feedback(text, cls = '') {
    const el = this.el.shotFeedback;
    if (!el) return;
    el.classList.remove('show', 'bad', 'cool');
    void el.offsetWidth;
    el.textContent = text;
    if (cls) el.classList.add(cls);
    el.classList.add('show');
  }

  message(main, sub = '', cls = 'good') {
    const m = this.el.msgMain;
    const s = this.el.msgSub;
    m.classList.remove('show', 'good', 'bad', 'info');
    s.classList.remove('show');
    // force restart of the animation
    void m.offsetWidth;
    m.textContent = main;
    m.classList.add('show', cls);
    if (sub) {
      s.textContent = sub;
      s.classList.add('show');
    } else {
      s.textContent = '';
    }
  }

  pause(open, line) {
    this.el.pause.classList.toggle('hidden', !open);
    if (line) this.el.pauseLine.textContent = line;
    if (open) document.body.classList.add('paused', 'pauseopen');
    else document.body.classList.remove('paused', 'pauseopen');
  }

  showResult(data) {
    this.el.result.classList.remove('hidden');
    document.body.classList.add('resultopen');
    this.el.resultTitle.textContent = data.title || 'MATCH OVER';
    this.el.resultSets.textContent = data.setsScore || '0 – 0';
    this.el.statAces.textContent = data.aces || '0 · 0';
    this.el.statDoubles.textContent = data.doubles || '0 · 0';
    this.el.statWinners.textContent = data.winners || '0 · 0';
    this.el.statRally.textContent = data.longestRally || '0 shots';
    this.el.resultLine.textContent = data.line || '';
  }

  hideResult() { this.el.result.classList.add('hidden'); document.body.classList.remove('resultopen'); }
  hidePause() { this.el.pause.classList.add('hidden'); document.body.classList.remove('paused', 'pauseopen'); }

  showMenu() {
    this.el.menu.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.hidePause();
    this.hideResult();
    document.body.classList.remove('pauseopen', 'resultopen');
    document.body.classList.add('inmenu');
  }

  hideMenu() {
    this.el.menu.classList.add('hidden');
    document.body.classList.remove('inmenu');
  }

  toMenuPreview() { this.el.hud.classList.add('hidden'); }

  showHud() { this.el.hud.classList.remove('hidden'); }

  countdown(n, sub) {
    this.message(String(n), sub, 'info');
  }
}
