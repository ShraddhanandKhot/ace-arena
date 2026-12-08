// ---------------------------------------------------------------------------
// ACE ARENA — procedural tennis stadium
// Court, net, run-off, advertising, tiered stands, floodlights, sky.
// ---------------------------------------------------------------------------
import * as THREE from '../vendor/three.module.js';
import { ARENA, COURT, SURFACES, clamp, rand } from './config.js';

const css = (hex) => '#' + (hex >>> 0).toString(16).padStart(6, '0');

// ---------------------------------------------------------------------------
// Court texture: doubles court with every line, surface grain and scuffs.
// The canvas top maps to the opponent (-Z) end.
// ---------------------------------------------------------------------------
function makeCourtTexture(surface) {
  const W = 1024, H = 2048;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const px = (m) => (m / COURT.widthDoubles) * W;
  const pz = (m) => (m / COURT.length) * H;
  const x0 = W / 2, z0 = H / 2;

  ctx.fillStyle = css(surface.court);
  ctx.fillRect(0, 0, W, H);

  // soft vertical mowing / wear bands
  for (let i = 0; i < 9; i++) {
    ctx.globalAlpha = 0.05 + (i % 3) * 0.015;
    ctx.fillStyle = i % 2 ? css(surface.court2) : '#ffffff';
    ctx.fillRect((i / 9) * W, 0, W / 18, H);
  }
  ctx.globalAlpha = 1;

  // grain speckle
  for (let i = 0; i < 9000; i++) {
    const a = Math.random() * 0.1;
    ctx.fillStyle = Math.random() > 0.5
      ? `rgba(255,255,255,${a * 0.55})`
      : `rgba(0,0,0,${a * 0.5})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 4, 2 + Math.random() * 4);
  }

  const lineW = Math.max(4, px(0.055));
  ctx.strokeStyle = css(surface.line);
  ctx.lineWidth = lineW;
  ctx.lineCap = 'butt';

  const rect = (ax, az, bx, bz) => {
    ctx.strokeRect(x0 + px(ax), z0 + pz(az), px(bx - ax), pz(bz - az));
  };

  // doubles outer box, singles sidelines, baselines are shared
  rect(-COURT.halfDoubles, -COURT.halfL, COURT.halfDoubles, COURT.halfL);
  ctx.beginPath();
  ctx.moveTo(x0 + px(-COURT.halfSingles), z0 - pz(COURT.halfL));
  ctx.lineTo(x0 + px(-COURT.halfSingles), z0 + pz(COURT.halfL));
  ctx.moveTo(x0 + px(COURT.halfSingles), z0 - pz(COURT.halfL));
  ctx.lineTo(x0 + px(COURT.halfSingles), z0 + pz(COURT.halfL));
  ctx.stroke();

  // service lines + centre service line
  ctx.beginPath();
  ctx.moveTo(x0 + px(-COURT.halfSingles), z0 - pz(COURT.serviceLine));
  ctx.lineTo(x0 + px(COURT.halfSingles), z0 - pz(COURT.serviceLine));
  ctx.moveTo(x0 + px(-COURT.halfSingles), z0 + pz(COURT.serviceLine));
  ctx.lineTo(x0 + px(COURT.halfSingles), z0 + pz(COURT.serviceLine));
  ctx.moveTo(x0, z0 - pz(COURT.serviceLine));
  ctx.lineTo(x0, z0 + pz(COURT.serviceLine));
  ctx.stroke();

  // centre marks on both baselines
  ctx.beginPath();
  ctx.moveTo(x0, z0 - pz(COURT.halfL));
  ctx.lineTo(x0, z0 - pz(COURT.halfL - 0.35));
  ctx.moveTo(x0, z0 + pz(COURT.halfL));
  ctx.lineTo(x0, z0 + pz(COURT.halfL - 0.35));
  ctx.stroke();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function makeSurroundTexture(surface) {
  const W = 512, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = css(surface.surround);
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.07})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 3, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 10);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeCrowdTexture() {
  const W = 512, H = 64;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const palette = ['#e8dcc8', '#d6a77a', '#8b5a3c', '#f2c88e', '#5e3b2a', '#c9d4e0', '#e05a4f',
    '#3c6fb0', '#f2cf4a', '#7fb36b', '#b45fa2', '#f0f0f0', '#2e3d55', '#d97b3f'];
  for (let row = 0; row < 3; row++) {
    const y = 14 + row * 17;
    for (let x = 4; x < W; x += 9) {
      const jx = x + (Math.random() * 3 - 1.5);
      // shoulders
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
      ctx.beginPath();
      ctx.ellipse(jx, y + 8, 4.4, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      // head
      const skin = ['#e8c39e', '#c98a5c', '#8d5a3b', '#f0cba6', '#5e3b2a'][Math.floor(Math.random() * 5)];
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.arc(jx, y, 2.7, 0, Math.PI * 2);
      ctx.fill();
      // hair
      if (Math.random() > 0.25) {
        ctx.fillStyle = ['#241812', '#5a3a22', '#c9a45a', '#15100c', '#7a7a7a'][Math.floor(Math.random() * 5)];
        ctx.beginPath();
        ctx.arc(jx, y - 1.1, 2.6, Math.PI, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeAdTexture(bg, ink, text, sub) {
  const W = 512, H = 96;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(66, H / 2, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(66, H / 2, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(66, H / 2, 26, -0.6, 0.6);
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = '900 34px Arial';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 118, H / 2 - 9);
  ctx.globalAlpha = 0.7;
  ctx.font = '700 13px Arial';
  ctx.letterSpacing = '4px';
  ctx.fillText(sub, 120, H / 2 + 22);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeBowlTexture() {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#22384c');
  g.addColorStop(0.55, '#182b3c');
  g.addColorStop(1, '#101e2b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // panel seams
  ctx.strokeStyle = 'rgba(255,255,255,.07)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= W; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y <= H; y += 48) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  // advertising band
  ctx.fillStyle = 'rgba(6,16,26,.72)';
  ctx.fillRect(0, H * 0.34, W, H * 0.2);
  ctx.fillStyle = 'rgba(216,255,76,.72)';
  ctx.font = '900 22px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = ['ACE ARENA', 'TOPSPIN', 'GRAND SLAM', 'BASELINE'];
  for (let i = 0; i < 4; i++) {
    ctx.globalAlpha = 0.55 + (i % 2) * 0.2;
    ctx.fillText(words[i], W * (0.125 + i * 0.25), H * 0.44);
    ctx.fillStyle = 'rgba(216,255,76,.72)';
  }
  ctx.globalAlpha = 1;
  // top light strip
  ctx.fillStyle = 'rgba(255,236,180,.35)';
  ctx.fillRect(0, 0, W, 4);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSkyTexture(kind, surface) {
  const W = 256, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  if (kind === 'night') {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#050b18');
    grad.addColorStop(0.5, '#0a1830');
    grad.addColorStop(0.82, '#17324e');
    grad.addColorStop(1, '#23506a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 240; i++) {
      const a = 0.25 + Math.random() * 0.7;
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      const r = Math.random() > 0.9 ? 1.6 : 0.8;
      ctx.beginPath();
      ctx.arc(Math.random() * W, Math.random() * H * 0.7, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const glow = ctx.createRadialGradient(W * 0.5, H * 0.88, 10, W * 0.5, H * 0.88, 180);
    glow.addColorStop(0, 'rgba(120,200,255,.35)');
    glow.addColorStop(1, 'rgba(120,200,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, H * 0.5, W, H * 0.5);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, surface.sky[0]);
    grad.addColorStop(0.4, surface.sky[1]);
    grad.addColorStop(0.72, surface.sky[2]);
    grad.addColorStop(1, '#e7ddc6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // soft clouds
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * W, y = Math.random() * H * 0.55;
      const rx = 20 + Math.random() * 50, ry = 5 + Math.random() * 12;
      const g = ctx.createRadialGradient(x, y, 1, x, y, rx);
      g.addColorStop(0, 'rgba(255,255,255,.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------
// Net: ruled grid surface with the real centre sag, top tape, posts/sticks.
// ---------------------------------------------------------------------------
function netHeightAt(x) {
  const t = clamp(Math.abs(x) / COURT.netPostX, 0, 1);
  return COURT.netH + (COURT.netPostH - COURT.netH) * t * t;
}

function makeNet() {
  const grp = new THREE.Group();
  const halfW = COURT.netPostX;
  const nx = 90, ny = 12;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nx; i++) {
    const x = -halfW + (i / nx) * halfW * 2;
    const h = netHeightAt(x);
    for (let j = 0; j <= ny; j++) {
      const y = (j / ny) * h;
      pos.push(x, y, 0);
      uv.push(i / nx * 8, j / ny * 2);
    }
  }
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const a = i * (ny + 1) + j;
      const b = (i + 1) * (ny + 1) + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  // net grid texture
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 64);
  ctx.strokeStyle = 'rgba(255,255,255,.72)';
  ctx.lineWidth = 1.4;
  for (let x = 0; x <= 128; x += 8) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 64); ctx.stroke();
  }
  for (let y = 0; y <= 64; y += 8) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(128, y); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  grp.add(mesh);

  // white top tape
  const tapePts = [];
  for (let i = 0; i <= 60; i++) {
    const x = -halfW + (i / 60) * halfW * 2;
    tapePts.push(new THREE.Vector3(x, netHeightAt(x), 0));
  }
  const tapeCurve = new THREE.CatmullRomCurve3(tapePts);
  const tape = new THREE.Mesh(
    new THREE.TubeGeometry(tapeCurve, 80, 0.032, 6, false),
    new THREE.MeshStandardMaterial({ color: 0xf7fafc, roughness: 0.6 })
  );
  grp.add(tape);

  // posts
  const postMat = new THREE.MeshStandardMaterial({ color: 0x16212e, roughness: 0.5, metalness: 0.3 });
  const postGeo = new THREE.CylinderGeometry(0.055, 0.07, COURT.netPostH + 0.06, 10);
  for (const x of [-halfW, halfW]) {
    const p = new THREE.Mesh(postGeo, postMat);
    p.position.set(x, (COURT.netPostH + 0.06) / 2, 0);
    grp.add(p);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), postMat);
    knob.position.set(x, COURT.netPostH + 0.06, 0);
    grp.add(knob);
  }
  // singles sticks
  for (const x of [-COURT.halfSingles - 0.18, COURT.halfSingles + 0.18]) {
    const s = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.045, COURT.netPostH + 0.12, 8),
      new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.55 })
    );
    s.position.set(x, (COURT.netPostH + 0.12) / 2, 0);
    grp.add(s);
  }
  // centre strap
  const strap = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 1.02, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xeef3f7, roughness: 0.8 })
  );
  strap.position.set(0, 0.51, 0.01);
  grp.add(strap);

  grp.userData.heightAt = netHeightAt;
  return grp;
}

// ---------------------------------------------------------------------------
function boardMesh(frontMat, width) {
  const back = new THREE.MeshStandardMaterial({ color: 0x0a101a, roughness: 0.9 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.85, 0.12), frontMat);
  mesh.material = [back, back, back, back, frontMat, back];
  return mesh;
}

function makeAdBoard(text, sub, bg, ink, width = 5.6) {
  const tex = makeAdTexture(bg, ink, text, sub);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 });
  return boardMesh(mat, width);
}

// Real sponsor boards supplied by the project (BMW / Rolex).  The source art
// is composed onto wide, lit LED-board canvases so the logos keep their
// aspect ratio and stay readable around the court.
function imageContentBox(img) {
  try {
    const oc = document.createElement('canvas');
    oc.width = img.width; oc.height = img.height;
    const octx = oc.getContext('2d', { willReadFrequently: true });
    octx.drawImage(img, 0, 0);
    const d = octx.getImageData(0, 0, oc.width, oc.height).data;
    let minX = oc.width, minY = oc.height, maxX = -1, maxY = -1;
    const step = 2;
    for (let y = 0; y < oc.height; y += step) {
      for (let x = 0; x < oc.width; x += step) {
        const i = (y * oc.width + x) * 4;
        if (d[i + 3] > 16 && (d[i] < 242 || d[i + 1] < 242 || d[i + 2] < 242)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    const pad = 8;
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(oc.width - 1, maxX + pad); maxY = Math.min(oc.height - 1, maxY + pad);
    return { sx: minX, sy: minY, sw: maxX - minX + 1, sh: maxY - minY + 1 };
  } catch {
    return null;
  }
}

function makeSponsorMaterial(brand) {
  const W = 1024, H = 160;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const paint = (img) => {
    ctx.clearRect(0, 0, W, H);
    if (brand === 'bmw') {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#04101d');
      g.addColorStop(0.52, '#0b2b49');
      g.addColorStop(1, '#061423');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.globalAlpha = 0.075;
      ctx.strokeStyle = '#8fd4ff';
      ctx.lineWidth = 3;
      for (let x = -H; x < W + H; x += 66) {
        ctx.beginPath();
        ctx.moveTo(x, H);
        ctx.lineTo(x + H, 0);
        ctx.stroke();
      }
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = '#bfe6ff';
      ctx.font = '900 italic 120px Arial';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('BMW', W - 26, H / 2 + 4);
      ctx.restore();
      ctx.fillStyle = '#2e8fd6';
      ctx.fillRect(0, 0, W, 5);
      ctx.fillStyle = '#c8e6ff';
      ctx.fillRect(0, H - 4, W, 2);
      if (img) {
        const s = H - 8;
        ctx.drawImage(img, 6, 4, s, s);
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f2f8ff';
      ctx.font = '900 64px Arial';
      ctx.fillText('BMW', 174, 66);
      ctx.fillStyle = '#9fd4ff';
      ctx.font = '800 15px Arial';
      ctx.fillText('SHEER DRIVING PLEASURE', 178, 112);
    } else {
      // Rolex: green perimeter board with a white logo panel and gold trim.
      const g = ctx.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, '#041f17');
      g.addColorStop(0.5, '#0a4a34');
      g.addColorStop(1, '#041f17');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#b08a3e';
      ctx.fillRect(0, 0, W, 4);
      ctx.fillRect(0, H - 4, W, 3);
      // faint crown watermark at both sides
      ctx.save();
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = '#f0d79a';
      ctx.beginPath();
      ctx.arc(96, H / 2, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(W - 96, H / 2, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // white panel
      const px = 232, py = 8, pw = W - 464, ph = H - 16, r = 12;
      ctx.beginPath();
      ctx.moveTo(px + r, py);
      ctx.arcTo(px + pw, py, px + pw, py + ph, r);
      ctx.arcTo(px + pw, py + ph, px, py + ph, r);
      ctx.arcTo(px, py + ph, px, py, r);
      ctx.arcTo(px, py, px + pw, py, r);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#b08a3e';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (img) {
        const box = imageContentBox(img);
        if (box) {
          const ih = ph - 22;
          const iw = (box.sw / box.sh) * ih;
          const ix = px + (pw - iw) / 2;
          const iy = py + (ph - ih) / 2;
          ctx.drawImage(img, box.sx, box.sy, box.sw, box.sh, ix, iy, iw, ih);
        }
      } else {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0b4a34';
        ctx.font = '900 54px Georgia';
        ctx.fillText('ROLEX', W / 2, H / 2);
      }
    }
  };

  paint(null);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });

  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    paint(img);
    tex.needsUpdate = true;
  };
  img.onerror = () => {
    console.warn(`[ads] could not load ${brand} image`);
  };
  img.src = brand === 'bmw' ? './BMW.svg.webp?v=1' : './Rolex.jpg?v=1';
  return mat;
}

function addStand(root, opts, mats) {
  const { x, z, rotY, length, rows } = opts;
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  const depth = ARENA.standDepth;
  for (let r = 0; r < rows; r++) {
    const y = ARENA.standBase + r * ARENA.standRise;
    const zz = -1.2 - r * depth;
    // riser / platform
    const platform = new THREE.Mesh(new THREE.BoxGeometry(length, ARENA.standRise, depth * 1.02), mats.stand);
    platform.position.set(0, y - ARENA.standRise / 2, zz);
    platform.receiveShadow = true;
    grp.add(platform);
    // crowd strip on the row in front
    const crowd = new THREE.Mesh(new THREE.PlaneGeometry(length, 0.56), mats.crowd[r % mats.crowd.length]);
    crowd.position.set(0, y + 0.22, zz);
    grp.add(crowd);
  }
  // front retaining wall
  const wall = new THREE.Mesh(new THREE.BoxGeometry(length, 1.1, 0.55), mats.wall);
  wall.position.set(0, 0.55, -0.62);
  grp.add(wall);
  root.add(grp);
  return grp;
}

function makeFloodlight(x, z, rotY) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x263242, roughness: 0.6, metalness: 0.35 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 18, 10), poleMat);
  pole.position.y = 9;
  grp.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 0.16), poleMat);
  arm.position.y = 17.7;
  grp.add(arm);
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d6, emissive: 0xffe9b8, emissiveIntensity: 1.6, roughness: 0.3,
  });
  for (let i = -2; i <= 2; i++) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.2), lampMat);
    lamp.position.set(i * 0.62, 17.95, 0.05);
    grp.add(lamp);
  }
  return grp;
}

function makeBigScreen() {
  const grp = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 512; c.height = 288;
  const ctx = c.getContext('2d');
  const paint = (line1, line2) => {
    ctx.fillStyle = '#07131f';
    ctx.fillRect(0, 0, 512, 288);
    ctx.strokeStyle = 'rgba(120,220,255,.35)';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 276);
    ctx.fillStyle = '#d6ff4f';
    ctx.font = '900 72px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(line1, 256, 118);
    ctx.fillStyle = '#e8f4ff';
    ctx.font = '700 26px Arial';
    ctx.fillText(line2, 256, 178);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.font = '600 16px Arial';
    ctx.fillText('LIVE  ·  CENTRE COURT', 256, 240);
  };
  paint('ACE ARENA', 'CENTRE COURT');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(8.4, 4.72),
    new THREE.MeshBasicMaterial({ map: tex })
  );
  screen.position.set(0, 0, 0.16);
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 5.5, 0.3),
    new THREE.MeshStandardMaterial({ color: 0x0b1520, roughness: 0.7 })
  );
  grp.add(frame, screen);
  grp.userData.paint = paint;
  grp.userData.tex = tex;
  return grp;
}

// ---------------------------------------------------------------------------
export function createWorld(scene, renderer) {
  const root = new THREE.Group();
  scene.add(root);

  const crowdTex = makeCrowdTexture();
  const crowdMats = [0xffffff, 0xf7d6c0, 0xd6e8ff, 0xfff0b8].map((col) =>
    new THREE.MeshBasicMaterial({ map: crowdTex, color: col })
  );
  const mats = {
    stand: new THREE.MeshStandardMaterial({ color: 0x1a2633, roughness: 0.92 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x121c28, roughness: 0.85 }),
    crowd: crowdMats,
  };

  // full-floor apron under the run-off and stands (no sky voids at floor level)
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    new THREE.MeshStandardMaterial({ roughness: 0.98 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  root.add(apron);

  // surfaces
  const surround = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT.runW, COURT.runL),
    new THREE.MeshStandardMaterial({ roughness: 0.96 })
  );
  surround.rotation.x = -Math.PI / 2;
  surround.position.y = 0;
  surround.receiveShadow = true;
  root.add(surround);

  const courtMat = new THREE.MeshStandardMaterial({ roughness: 0.88 });
  const court = new THREE.Mesh(new THREE.PlaneGeometry(COURT.widthDoubles, COURT.length), courtMat);
  court.rotation.x = -Math.PI / 2;
  court.position.y = 0.012;
  court.receiveShadow = true;
  root.add(court);

  const net = makeNet();
  root.add(net);

  // advertising boards
  const adTexts = [
    ['TOPSPIN', 'RACKETS'], ['BASELINE', 'APPAREL'], ['SPINLAB', 'ENGINEERED'],
    ['GRAND SLAM', 'TOUR'], ['ACE ARENA', 'TENNIS'],
  ];
  const ads = [];
  const adMatColors = { bg: '#0d2f4d', ink: '#eaf6ff' };
  const sponsorMats = {
    bmw: makeSponsorMaterial('bmw'),
    rolex: makeSponsorMaterial('rolex'),
  };
  const adSpecs = [
    { x: 0, z: -16.2, rotY: 0, w: 6.4, text: ['TOPSPIN', 'RACKETS'] },
    { x: -12.3, z: -6.8, rotY: Math.PI / 2, w: 5.4, brand: 'bmw' },
    { x: -12.3, z: 6.8, rotY: Math.PI / 2, w: 5.4, brand: 'rolex' },
    { x: 12.3, z: -6.8, rotY: -Math.PI / 2, w: 5.4, brand: 'rolex' },
    { x: 12.3, z: 6.8, rotY: -Math.PI / 2, w: 5.4, brand: 'bmw' },
  ];
  adSpecs.forEach((s) => {
    let ad;
    if (s.brand) {
      ad = boardMesh(sponsorMats[s.brand], s.w);
    } else {
      const [t, sub] = s.text || adTexts[0];
      ad = makeAdBoard(t, sub, adMatColors.bg, adMatColors.ink, s.w);
    }
    ad.position.set(s.x, 0.48, s.z);
    ad.rotation.y = s.rotY;
    ads.push(ad);
    root.add(ad);
  });

  // stands — set well back from the run-off so the playing area breathes
  addStand(root, { x: 0, z: -23.6, rotY: 0, length: 40, rows: ARENA.standRows }, mats);
  addStand(root, { x: 0, z: 23.6, rotY: Math.PI, length: 40, rows: ARENA.standRows }, mats);
  addStand(root, { x: -20.5, z: 0, rotY: Math.PI / 2, length: 40, rows: ARENA.standRows }, mats);
  addStand(root, { x: 20.5, z: 0, rotY: -Math.PI / 2, length: 40, rows: ARENA.standRows }, mats);

  // perimeter walls close the bowl so the stands never float over sky
  const bowlTex = makeBowlTexture();
  const bowlMat = new THREE.MeshStandardMaterial({
    map: bowlTex, roughness: 0.9, emissive: 0x0a1824, emissiveIntensity: 0.55,
  });
  for (const [x, z, w, d] of [[-30.0, 0, 1.2, 71], [30.0, 0, 1.2, 71], [0, -35.6, 62, 1.2], [0, 35.6, 62, 1.2]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 6.4, d), bowlMat);
    wall.position.set(x, 3.2, z);
    wall.receiveShadow = true;
    root.add(wall);
  }

  // big screen above the far-right stand
  const bigScreen = makeBigScreen();
  bigScreen.position.set(17.2, 8.7, -28.6);
  bigScreen.rotation.y = -0.42;
  bigScreen.scale.setScalar(0.78);
  root.add(bigScreen);

  // floodlights
  const floods = [
    makeFloodlight(-22.5, -27.5, 0.7), makeFloodlight(22.5, -27.5, -0.7),
    makeFloodlight(-22.5, 27.5, 2.4), makeFloodlight(22.5, 27.5, -2.4),
  ];
  for (const f of floods) root.add(f);

  // sky dome
  const skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 20), skyMat);
  sky.position.y = 20;
  root.add(sky);

  // lights
  const hemi = new THREE.HemisphereLight(0xddeeff, 0x2a3a2a, 1.05);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4dd, 2.3);
  sun.position.set(-18, 30, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -31;
  sun.shadow.camera.right = 31;
  sun.shadow.camera.top = 32;
  sun.shadow.camera.bottom = -32;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 100;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x9fd0ff, 0.45);
  rim.position.set(18, 16, -22);
  scene.add(rim);
  const nightGlow = new THREE.PointLight(0xbfe6ff, 0, 90, 2);
  nightGlow.position.set(0, 16, 0);
  scene.add(nightGlow);
  const sideL = new THREE.PointLight(0xcfe6ff, 0, 55, 2);
  sideL.position.set(-15, 13, 0);
  scene.add(sideL);
  const sideR = new THREE.PointLight(0xcfe6ff, 0, 55, 2);
  sideR.position.set(15, 13, 0);
  scene.add(sideR);

  scene.fog = new THREE.Fog(0xbfd7e8, 65, 240);

  const world = {
    root, apron, court, courtMat, surround, net, ads, bigScreen, floods, sky, skyMat,
    sun, hemi, rim, nightGlow, sideL, sideR, crowdMats, scene, renderer,
    time: 'day', surface: 'hard',
    courtTextures: {},
  };

  setTheme(world, 'hard', 'day');
  return world;
}

export function setTheme(world, surfaceId, timeId) {
  const surface = SURFACES[surfaceId] || SURFACES.hard;
  world.surface = surfaceId;
  world.time = timeId;

  if (!world.courtTextures[surfaceId]) {
    world.courtTextures[surfaceId] = {
      court: makeCourtTexture(surface),
      surround: makeSurroundTexture(surface),
    };
  }
  const tex = world.courtTextures[surfaceId];
  world.courtMat.map = tex.court;
  world.courtMat.color.setHex(0xffffff);
  world.courtMat.needsUpdate = true;
  world.surround.material.map = tex.surround;
  world.surround.material.color.setHex(0xffffff);
  world.surround.material.needsUpdate = true;
  if (world.apron) world.apron.material.color.setHex(surface.outer);

  // sky
  if (world.skyMat.map) world.skyMat.map.dispose();
  world.skyMat.map = makeSkyTexture(timeId, surface);
  world.skyMat.needsUpdate = true;

  const night = timeId === 'night';
  if (world.renderer) world.renderer.toneMappingExposure = night ? 1.18 : 1.04;
  world.sun.intensity = night ? 0.55 : 2.3;
  world.sun.color.setHex(night ? 0xa8c4ea : 0xfff4dd);
  world.hemi.intensity = night ? 0.88 : 1.05;
  world.hemi.color.setHex(night ? 0x6d8dbe : 0xddeeff);
  world.rim.intensity = night ? 0.95 : 0.45;
  world.nightGlow.intensity = night ? 270 : 0;
  if (world.sideL) world.sideL.intensity = night ? 130 : 0;
  if (world.sideR) world.sideR.intensity = night ? 130 : 0;
  if (world.scene.fog) {
    world.scene.fog.color.setHex(night ? 0x0a1424 : 0xc7dceb);
    world.scene.fog.near = night ? 55 : 65;
    world.scene.fog.far = night ? 220 : 240;
  }
  if (world.scene) world.scene.background = null;

  for (const m of world.crowdMats) {
    m.color.setHex(night ? 0x9fb6d4 : 0xffffff);
  }

  // re-tint advertising to match the surface palette
  world.ads.forEach((ad, i) => {
    const mats = Array.isArray(ad.material) ? ad.material : [ad.material];
    const front = mats[4];
    if (front && front.map) {
      front.color.setHex(0xffffff);
      front.needsUpdate = true;
    }
  });
}

export function updateWorld(world, dt, elapsed) {
  // tiny floodlight flicker and screen glow breathe at night
  if (world.time === 'night') {
    world.nightGlow.intensity = 268 + Math.sin(elapsed * 1.7) * 6;
  }
}

// Net collision height used by the ball.
export { netHeightAt };
