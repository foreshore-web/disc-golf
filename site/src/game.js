// The 3D course. One scene serves as the page's hero and as the playable game. Units are metres.
import * as T from 'three';
import { SHAPES } from '../public/shapes.js';

const LOOK = {
  summer: { top: 0x2f8f9d, mid: 0xffd27a, low: 0xffe9b0, sun: 0xfff3c4, fair: 0x9ccf6b, rough: 0x5fa04a, floor: 0x4a7d3c, pine: [0x1f5a48, 0x276b52, 0x1a4d42], leaf: [0x5fae4b, 0x7cc058, 0x4c9a48], light: 0xffe2ad, sky: 0xbfe6e6, dirt: 0xb4532f },
  fall: { top: 0x24606b, mid: 0xf6933f, low: 0xffcf5c, sun: 0xffe89a, fair: 0xa8b45a, rough: 0xa08a44, floor: 0x8f5a35, pine: [0x1b4a42, 0x23594b, 0x163f3b], leaf: [0xf2a52b, 0xe8622c, 0xc93a26, 0xffc043], light: 0xffc27a, sky: 0xf6c79a, dirt: 0xb4532f },
  winter: { top: 0x31577c, mid: 0xe99a86, low: 0xffd9b8, sun: 0xfff0d2, fair: 0xf4f8fb, rough: 0xdfe9f1, floor: 0xcddbe7, pine: [0x2b5a55, 0x9fbfc4, 0x1f4a4a], leaf: [0x8a7468, 0x9b8577], light: 0xffd2b0, sky: 0xb9cfe8, dirt: 0xd9c2b8 },
};
const FT = 3.2808, SIZE = 1.35; // baskets are drawn a little oversize so they read at distance
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function distTo(line, x, z) {
  let m = 1e9;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1], dx = b.x - a.x, dz = b.z - a.z;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const ex = x - a.x - dx * t, ez = z - a.z - dz * t, d = ex * ex + ez * ez;
    if (d < m) m = d;
  }
  return Math.sqrt(m);
}

// Tee sign pixels to metres, scaled so the fairway is as long as the real hole.
export function layout(n, feet) {
  const s = SHAPES[n], [tx, ty] = s.p[0];
  const raw = (pts, count = 36) => new T.CatmullRomCurve3(pts.map(([x, y]) => new T.Vector3(x - tx, 0, y - ty))).getPoints(count);
  const main = raw(s.p);
  let len = 0; for (let i = 1; i < main.length; i++) len += main[i].distanceTo(main[i - 1]);
  const k = feet / FT / len, scale = (l) => l.map((p) => p.multiplyScalar(k));
  return {
    main: scale(main), alt: s.p2 && scale(raw(s.p2)), stream: s.s && scale(raw(s.s, 20)),
    island: s.i && { x: (s.i[0] - tx) * k, z: (s.i[1] - ty) * k, rx: Math.max(3, s.i[2] * k * .8), rz: s.i[3] * k },
    rock: s.r && { x: (s.r[0] - tx) * k, z: (s.r[1] - ty) * k }, half: s.tight ? 5 : 8,
  };
}

// Where a throw goes: u runs 0 to 1. Right is positive curve.
export const flight = (range, curve, u) => ({ fwd: range * (1 - (1 - u) ** 1.5), side: range * curve * .3 * u * u, lift: (range * .07 + .5) * 4 * u * (1 - u) });

function merge(parts) {
  const pos = [], col = [];
  for (const [g, color] of parts) {
    const f = g.index ? g.toNonIndexed() : g, p = f.attributes.position.array, c = new T.Color(color);
    for (let i = 0; i < p.length; i += 3) { pos.push(p[i], p[i + 1], p[i + 2]); col.push(c.r, c.g, c.b); }
    g.dispose(); f.dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}
const at = (g, x, y, z) => g.translate(x, y, z);

export function createGame(canvas, { holes, season, calm, onLie, onPower, onThrow, onDone, onSay }) {
  let gl;
  try { gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { return null; }
  gl.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  gl.shadowMap.enabled = true;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(58, 1, .1, 900);
  const sun = new T.DirectionalLight(0xffffff, 2.6), hemi = new T.HemisphereLight(0xffffff, 0x7a5a40, 1.7);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.002; sun.shadow.normalBias = .05;
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 160 });
  scene.add(sun, sun.target, hemi);
  const mat = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const plain = new T.MeshLambertMaterial({ color: 0xffffff, flatShading: true });

  // Sky borrows the banded sunset from the logo.
  const sky = new T.Mesh(new T.SphereGeometry(600, 32, 20), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new T.Color() }, mid: { value: new T.Color() }, low: { value: new T.Color() }, sunC: { value: new T.Color() }, dir: { value: new T.Vector3(0, .1, -1) } },
    vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 v; uniform vec3 top, mid, low, sunC, dir;
      void main(){ vec3 d = normalize(v); float h = max(d.y, 0.); float a = acos(clamp(dot(d, dir), -1., 1.));
        float band = floor(clamp(a / .13, 0., 7.)) / 7.;
        vec3 c = mix(low, mid, smoothstep(0., .5, band)); c = mix(c, top, smoothstep(.35, 1., max(band, h * 1.5)));
        c = mix(c, low, (1. - smoothstep(0., .13, h)) * .75);
        c = mix(sunC, c, smoothstep(.096, .1, a));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  scene.add(sky);

  // Disc
  const disc = new T.Group();
  const discPaint = new T.MeshLambertMaterial({ color: 0xff5a2a, emissive: 0xff5a2a, emissiveIntensity: .35 });
  const plate = new T.Mesh(new T.LatheGeometry([[0, .05], [.3, .045], [.4, .02], [.42, -.02], [.4, -.05], [.36, -.03]].map(([x, y]) => new T.Vector2(x, y)), 24), discPaint);
  discPaint.side = T.DoubleSide;
  const ring = new T.Mesh(new T.TorusGeometry(.2, .018, 6, 24).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffe08a }));
  ring.position.y = .055; plate.castShadow = true; disc.add(plate, ring); scene.add(disc);

  // Aim preview
  const dots = new T.InstancedMesh(new T.SphereGeometry(.09, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff, fog: false }), 26);
  dots.frustumCulled = false; scene.add(dots);

  // Snow or leaves in the air, following the camera
  const airN = 260, airPos = new Float32Array(airN * 3), r0 = random(99);
  for (let i = 0; i < airN * 3; i++) airPos[i] = (r0() - .5) * 40;
  const flake = document.createElement('canvas'); flake.width = flake.height = 32; { const f = flake.getContext('2d'); f.fillStyle = '#fff'; f.arc(16, 16, 15, 0, 7); f.fill(); }
  const air = new T.Points(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(airPos, 3)), new T.PointsMaterial({ size: .14, map: new T.CanvasTexture(flake), transparent: true, depthWrite: false, opacity: .9 }));
  air.frustumCulled = false; scene.add(air);

  const chainMat = new T.LineBasicMaterial({ color: 0xe8f0f0 }), chains = [];
  const basket = new T.Group();
  {
    const steel = new T.MeshLambertMaterial({ color: 0xd9e2e2 }), yellow = new T.MeshLambertMaterial({ color: 0xffc043, emissive: 0xffc043, emissiveIntensity: .25 });
    const add = (g, m, y) => { const o = new T.Mesh(g, m); o.position.y = y; o.castShadow = true; basket.add(o); };
    add(new T.CylinderGeometry(.03, .03, 1.5, 8), steel, .75);
    add(new T.CylinderGeometry(.29, .29, .1, 20, 1, true), yellow, 1.42); yellow.side = T.DoubleSide;
    add(new T.TorusGeometry(.33, .014, 6, 24).rotateX(Math.PI / 2), steel, .82);
    add(new T.TorusGeometry(.33, .014, 6, 24).rotateX(Math.PI / 2), steel, .62);
    add(new T.CylinderGeometry(.33, .33, .012, 20), steel, .61);
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, b = new T.Mesh(new T.CylinderGeometry(.007, .007, .2, 4), steel); b.position.set(Math.cos(a) * .33, .72, Math.sin(a) * .33); basket.add(b); }
    for (let i = 0; i < 12; i++) {
      const g = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(27), 3)), l = new T.Line(g, chainMat);
      l.userData.a = i / 12 * 6.283; chains.push(l); basket.add(l);
    }
    basket.scale.setScalar(SIZE);
  }
  let rattle = 0;
  const swing = (t) => chains.forEach((l, i) => {
    const p = l.geometry.attributes.position, { a } = l.userData;
    for (let j = 0; j < 9; j++) {
      const v = j / 8, r = lerp(.26, .045, 1 - (1 - v) ** 2), w = Math.sin(v * 3.14) * rattle * .13;
      p.setXYZ(j, Math.cos(a) * r + Math.sin(t * 27 + i * 1.7) * w, 1.38 - v * .56, Math.sin(a) * r + Math.cos(t * 23 + i * 2.3) * w);
    }
    p.needsUpdate = true;
  });
  swing(0); scene.add(basket);
  const pin = new T.Mesh(new T.ConeGeometry(.5, 1, 4).rotateX(Math.PI), new T.MeshBasicMaterial({ color: 0xffc043, fog: false }));
  scene.add(pin);

  // One hole's land
  let world, holeN = 0, teeN = 'red', trees = [], H = () => 0, L, look = LOOK[season];
  function build(n, color = 'red') {
    if (world) { world.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.userData.own) { o.material.map?.dispose(); o.material.dispose(); } }); scene.remove(world); }
    holeN = n; teeN = color; world = new T.Group(); trees = []; L = layout(n, color === 'blue' ? holes[n - 1].blueMetres * FT : holes[n - 1].feet);
    const rnd = random(n * 7919), s = n * 1.7, tee = L.main[0], end = L.main.at(-1);
    const lanes = [L.main, L.alt].filter(Boolean), off = (x, z) => Math.min(...lanes.map((l) => distTo(l, x, z)));
    const hills = (x, z) => 2.6 * Math.sin(x * .03 + s) + 2.2 * Math.sin(z * .026 + s * 2) + 1.1 * Math.sin((x + z) * .055 + s) + .35 * Math.sin(x * .19) * Math.cos(z * .17);
    const flat = [[tee, hills(tee.x, tee.z)], [end, hills(end.x, end.z)]];
    const land = (x, z) => { let h = hills(x, z); for (const [p, y] of flat) h = lerp(y, h, smooth(3, 13, Math.hypot(x - p.x, z - p.z))); return h; };
    H = (x, z) => land(x, z) - (L.stream ? 1.3 * Math.exp(-((distTo(L.stream, x, z) / 2.6) ** 2)) : 0);

    const xs = lanes.flat().map((p) => p.x), zs = lanes.flat().map((p) => p.z), M = 62;
    const x0 = Math.min(...xs) - M, x1 = Math.max(...xs) + M, z0 = Math.min(...zs) - M, z1 = Math.max(...zs) + M;
    const g0 = new T.PlaneGeometry(x1 - x0, z1 - z0, Math.ceil((x1 - x0) / 1.7), Math.ceil((z1 - z0) / 1.7)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const gp = g0.attributes.position;
    for (let i = 0; i < gp.count; i++) gp.setY(i, H(gp.getX(i), gp.getZ(i)));
    const g = g0.toNonIndexed(); g0.dispose();
    const p = g.attributes.position, colors = new Float32Array(p.count * 3), c = new T.Color(), tone = new T.Color();
    for (let i = 0; i < p.count; i += 3) {
      const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      const d = off(x, z), wet = L.stream && distTo(L.stream, x, z) < 2.6, end_ = Math.hypot(x - end.x, z - end.z);
      c.set(look.fair).lerp(tone.set(look.rough), smooth(L.half - 1.5, L.half + 1.5, d)).lerp(tone.set(look.floor), smooth(L.half + 3, L.half + 9, d)).lerp(tone.set(look.dirt), wet ? 1 : 1 - smooth(1.5, 5.5, end_));
      c.offsetHSL(0, 0, (rnd() - .5) * .035);
      for (let j = 0; j < 3; j++) c.toArray(colors, (i + j) * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(colors, 3)); g.computeVertexNormals();
    const ground = new T.Mesh(g, mat); ground.receiveShadow = true; world.add(ground);

    // Trees
    const pines = [], maples = [];
    const plant = (x, z, forced) => {
      if (L.stream && distTo(L.stream, x, z) < 2.4) return;
      if (Math.hypot(x - end.x, z - end.z) < 5 || Math.hypot(x - tee.x, z - tee.z) < 7) return;
      const leafy = rnd() < (n === 3 || n === 8 ? .04 : .3), k = .75 + rnd() * .6, t = { x, z, k, y: H(x, z), r: leafy ? .5 : .75, top: (leafy ? 8.5 : 11) * k, spin: rnd() * 6 };
      (leafy ? maples : pines).push(t); trees.push(t);
    };
    const area = (x1 - x0) * (z1 - z0), count = Math.min(1500, area / 20);
    for (let i = 0; i < count; i++) {
      const x = lerp(x0, x1, rnd()), z = lerp(z0, z1, rnd()), d = off(x, z);
      if (d > L.half + 1.5 + rnd() * 4 && d < 54) plant(x, z);
    }
    if (L.island) for (let i = 0, m = Math.min(26, L.island.rz); i < m; i++) { const a = rnd() * 6.283, q = Math.sqrt(rnd()); plant(L.island.x + Math.cos(a) * q * L.island.rx, L.island.z + Math.sin(a) * q * L.island.rz); }
    const pineG = merge([[at(new T.CylinderGeometry(.16, .26, 3, 5), 0, 1.5, 0), 0x6b4632], [at(new T.ConeGeometry(2, 4.2, 7), 0, 4, 0), 0xffffff], [at(new T.ConeGeometry(1.55, 3.6, 7), 0, 6.3, 0), 0xffffff], [at(new T.ConeGeometry(1, 3.2, 7), 0, 8.7, 0), 0xffffff]]);
    const mapleG = merge([[at(new T.CylinderGeometry(.14, .24, 4.4, 5), 0, 2.2, 0), 0x6b4632], [at(new T.IcosahedronGeometry(1.9, 0), 0, 5.4, 0), 0xffffff], [at(new T.IcosahedronGeometry(1.4, 0), 1.1, 6.6, .4), 0xffffff], [at(new T.IcosahedronGeometry(1.2, 0), -.9, 6.9, -.5), 0xffffff]]);
    if (look === LOOK.winter) { const a = mapleG.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) > 3.4 && i > 60) a.setXYZ(i, a.getX(i) * .32, a.getY(i), a.getZ(i) * .32); mapleG.computeVertexNormals(); }
    const m4 = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0);
    for (const [geo, list, tint] of [[pineG, pines, look.pine], [mapleG, maples, look.leaf]]) {
      const im = new T.InstancedMesh(geo, mat, Math.max(1, list.length)); im.count = list.length; im.castShadow = true; im.frustumCulled = false;
      list.forEach((t, i) => { im.setMatrixAt(i, m4.compose(new T.Vector3(t.x, t.y - .15, t.z), q.setFromAxisAngle(up, t.spin), new T.Vector3(t.k, t.k, t.k))); im.setColorAt(i, c.set(tint[i % tint.length]).offsetHSL(0, 0, (rnd() - .5) * .06)); });
      world.add(im);
    }

    if (L.stream) {
      const v = [], w = L.stream;
      for (let i = 0; i < w.length - 1; i++) {
        const a = w[i], b = w[i + 1], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * 2, nz = dx / l * 2, ya = land(a.x, a.z) - .85, yb = land(b.x, b.z) - .85;
        v.push(a.x + nx, ya, a.z + nz, b.x + nx, yb, b.z + nz, a.x - nx, ya, a.z - nz, b.x + nx, yb, b.z + nz, b.x - nx, yb, b.z - nz, a.x - nx, ya, a.z - nz);
      }
      const wg = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(v, 3)); wg.computeVertexNormals();
      const water = new T.Mesh(wg, new T.MeshBasicMaterial({ color: look === LOOK.winter ? 0xb5dcea : 0x3f9fb0, side: T.DoubleSide })); water.userData.own = true; world.add(water);
    }

    // Tee deck, sign and the sandstone under the basket
    const aim = Math.atan2(L.main[4].x - tee.x, L.main[4].z - tee.z), deck = new T.Group();
    const wood = []; for (let i = 0; i < 6; i++) wood.push([at(new T.BoxGeometry(.33, .1, 4.6), (i - 2.5) * .35, .22, 0), color === 'blue' ? (i % 2 ? 0x3a78c9 : 0x2f68b4) : i % 2 ? 0xb8502f : 0xa8442a]);
    wood.push([at(new T.BoxGeometry(2.1, .2, 4.5), 0, .08, 0), 0xc99a5b], [at(new T.CylinderGeometry(.09, .1, 2.4, 6), -1.9, 1.1, .6), 0x9a6a3e], [at(new T.CylinderGeometry(.24, .2, .5, 10), -2.4, .25, 1.1), 0xf4f4f0]);
    const deckM = new T.Mesh(merge(wood), mat); deckM.castShadow = deckM.receiveShadow = true; deck.add(deckM);
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 160; const x2 = cv.getContext('2d');
    x2.fillStyle = '#4fb5b8'; x2.fillRect(0, 0, 128, 160); x2.fillStyle = '#2c6a2b'; x2.fillRect(34, 48, 84, 102); x2.fillStyle = '#fff'; x2.beginPath(); x2.arc(32, 30, 24, 0, 7); x2.fill(); x2.fillStyle = '#2c6a2b'; x2.font = '800 30px sans-serif'; x2.textAlign = 'center'; x2.fillText(n, 32, 41); x2.strokeStyle = '#a9d18a'; x2.lineWidth = 22; x2.lineCap = 'round'; x2.beginPath(); x2.moveTo(76, 136); x2.quadraticCurveTo(100, 100, 72, 64); x2.stroke();
    const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace;
    const face = new T.Mesh(new T.PlaneGeometry(.72, .9), new T.MeshLambertMaterial({ map: tx, side: T.DoubleSide, emissive: 0x333333 })); face.userData.own = true; face.position.set(-1.9, 2, .48); face.rotation.y = Math.PI; deck.add(face);
    deck.position.set(tee.x, H(tee.x, tee.z), tee.z); deck.rotation.y = aim; world.add(deck);

    const rockAt = (x, z, r, sink) => { const o = new T.Mesh(new T.DodecahedronGeometry(r, 0).scale(1, .45, .8), new T.MeshLambertMaterial({ color: 0xa9563c, flatShading: true })); o.userData.own = true; o.position.set(x, H(x, z) - sink, z); o.castShadow = o.receiveShadow = true; world.add(o); };
    rockAt(end.x, end.z, 1.5, .28);
    if (L.rock) rockAt(L.rock.x, L.rock.z, 2, 0);
    basket.position.set(end.x, H(end.x, end.z) + .3, end.z);
    scene.add(world);
  }

  function paint() {
    const u = sky.material.uniforms; u.top.value.set(look.top); u.mid.value.set(look.mid); u.low.value.set(look.low); u.sunC.value.set(look.sun);
    scene.fog = new T.Fog(look.low, 45, 330); sun.color.set(look.light); hemi.color.set(look.sky); hemi.groundColor.set(look.floor);
    air.visible = look !== LOOK.summer; air.material.color.set(look === LOOK.winter ? 0xffffff : 0xffa63d);
  }
  const lightFrom = (yaw, focus) => { // sun sits low behind the basket, light is swung round so faces still catch it
    sky.material.uniforms.dir.value.set(Math.sin(yaw + .12), .13, Math.cos(yaw + .12)).normalize();
    sun.target.position.copy(focus); sun.position.set(focus.x + Math.sin(yaw + 1.05) * 50, focus.y + 42, focus.z + Math.cos(yaw + 1.05) * 50);
  };

  // Sound, only after the player starts a game
  let ac, loud = true;
  const noise = (when, len, freq, q, vol) => {
    const b = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; v.gain.value = vol; s.connect(f).connect(v).connect(ac.destination); s.start(ac.currentTime + when);
  };
  const play = (k) => {
    if (!ac || !loud) return;
    if (k === 'throw') noise(0, .45, 900, .8, .25);
    if (k === 'tree') noise(0, .12, 320, 2, 1.2);
    if (k === 'land') noise(0, .1, 180, 1, .7);
    if (k === 'chains') for (let i = 0; i < 16; i++) noise(i * .035 + Math.random() * .03, .16, 2600 + Math.random() * 4200, 14, 1.1 * (1 - i / 20));
  };

  // State
  let mode = 'ambient', phase = 'aim', lie = new T.Vector3(), throws = 0, base = 0, aim = 0, curve = 0, power = 0, maxR = 100, turning = 0, charging = 0, shot = null, wait = 0, aimAt = 0, heroShot = 0;
  const camAt = new T.Vector3(), look2 = new T.Vector3(), camTo = new T.Vector3(), lookTo = new T.Vector3(), v = new T.Vector3();
  const goal = () => L.main.at(-1), left = () => Math.hypot(goal().x - lie.x, goal().z - lie.z);

  function placed() { // aim along the fairway, or at the basket once it is in range
    const d = left();
    maxR = clamp(d * 1.3, 12, 105);
    let t = goal();
    if (d > 60) { // farthest point on the fairway within a comfortable throw
      let near = 0; L.main.forEach((p, i) => { if (p.distanceTo(v.set(lie.x, 0, lie.z)) < L.main[near].distanceTo(v)) near = i; });
      const from = v.clone(), clear = (p) => [.25, .5, .75].every((k) => distTo(L.main, lerp(from.x, p.x, k), lerp(from.z, p.z, k)) < L.half - 1);
      t = L.main[Math.min(near + 5, L.main.length - 1)];
      for (let i = near; i < L.main.length; i++) if (L.main[i].distanceTo(from) < 90 && clear(L.main[i])) t = L.main[i];
    }
    aimAt = Math.hypot(t.x - lie.x, t.z - lie.z); base = Math.atan2(t.x - lie.x, t.z - lie.z); aim = 0; power = 0; phase = 'aim'; onPower(0);
    disc.position.set(lie.x, lie.y + 1.2, lie.z); disc.rotation.set(0, 0, 0);
    onLie({ feet: Math.round(d * FT), throws });
  }
  const along = (yaw, range, crv, from, u, out) => { // right of heading is (-cos, sin) for a yaw measured from +z
    const f = flight(range, crv, u); return out.set(from.x + Math.sin(yaw) * f.fwd - Math.cos(yaw) * f.side, f.lift, from.z + Math.cos(yaw) * f.fwd + Math.sin(yaw) * f.side);
  };
  function fly(yaw, range, crv, from, y0) {
    const e = along(yaw, range, crv, from, 1, new T.Vector3()), y1 = H(e.x, e.z) + .1;
    return { yaw, range, crv, from: from.clone(), y0, y1, u: 0, T: .75 + range / 42, skip: trees.filter((t) => Math.hypot(t.x - from.x, t.z - from.z) < 4) };
  }
  const spot = (s, u, out) => { along(s.yaw, s.range, s.crv, s.from, u, out); out.y += lerp(s.y0, s.y1, u); return out; };
  function release() {
    charging = 0;
    if (phase !== 'aim' || power < .07) { power = 0; onPower(0); return; }
    shot = fly(base + aim, power * maxR, curve, lie, lie.y + 1.2); phase = 'fly'; throws++; power = 0; onPower(0); onThrow(); play('throw');
  }
  // Moves the shot on and reports what stopped it, if anything
  function advance(s, dt) {
    const steps = Math.ceil(s.range / s.T * dt * 2.5 / .35) || 1;
    for (let i = 0; i < steps; i++) {
      s.u = Math.min(1, s.u + dt / s.T / steps); spot(s, s.u, disc.position);
      const d = disc.position, by = basket.position.y, bd = Math.hypot(d.x - basket.position.x, d.z - basket.position.z);
      if (bd < .75 && d.y > by + .5 && d.y < by + 2.3 || s.u >= 1 && bd < .9) return 'in';
      if (s.u > .05 && d.y < H(d.x, d.z) + .05) return 'land';
      const t = trees.find((t) => Math.abs(t.x - d.x) < t.r && Math.abs(t.z - d.z) < t.r && d.y < t.y + t.top && !s.skip.includes(t));
      if (t) { spot(s, Math.max(0, s.u - 1 / Math.max(6, s.range)), d); return 'tree'; }
      if (s.u >= 1) return 'land';
    }
  }
  const sink = () => { disc.position.set(basket.position.x + .06, basket.position.y + .93, basket.position.z + .05); disc.rotation.set(.12, 0, .14); rattle = 1; };

  function step(dt, t) {
    disc.rotation.y += phase === 'fly' || (mode === 'ambient' && shot) ? dt * 22 : 0;
    rattle *= Math.exp(-dt * 2.2); swing(t);
    pin.visible = mode === 'play' && phase !== 'in'; pin.position.set(basket.position.x, basket.position.y + 4.2 + Math.sin(t * 2.4) * .25, basket.position.z); pin.rotation.y = t * 1.2;
    pin.scale.setScalar(clamp(camAt.distanceTo(basket.position) / 34, .5, 3));
    if (air.visible) { for (let i = 0; i < airN; i++) { airPos[i * 3 + 1] -= dt * (.7 + i % 5 * .2); airPos[i * 3] += Math.sin(t + i) * dt * .5; if (airPos[i * 3 + 1] < -20) airPos[i * 3 + 1] += 40; } air.geometry.attributes.position.needsUpdate = true; air.position.copy(camAt); }

    if (mode === 'ambient') {
      const back = Math.atan2(L.main.at(-5).x - goal().x, L.main.at(-5).z - goal().z), b = basket.position, tall = cam.aspect < .9;
      // Basket stays in the upper half on phones and to the right on wide screens, clear of the headline.
      const sway = calm ? 0 : Math.sin(t * .22) * .16, r = tall ? 7 : 6.2, yaw = back + .34 + sway;
      camTo.set(b.x + Math.sin(yaw) * r, 0, b.z + Math.cos(yaw) * r); camTo.y = Math.max(H(camTo.x, camTo.z) + 1, b.y + .75);
      const fx = b.x - camTo.x, fz = b.z - camTo.z, side = tall ? .3 : -2.7;
      lookTo.set(b.x - fz / r * side, b.y + (tall ? -.15 : 1.5), b.z + fx / r * side);
      camAt.copy(camTo); look2.copy(lookTo);
      lightFrom(back + Math.PI + .3, b); dots.visible = false; disc.visible = true;
      if (shot) { if (advance(shot, dt)) { sink(); shot = null; heroShot = t + 5; } }
      else if (t > heroShot && !calm) { const from = new T.Vector3(b.x + Math.sin(back + .55) * 24, 0, b.z + Math.cos(back + .55) * 24), to = Math.atan2(b.x - from.x, b.z - from.z); shot = fly(to + .215, 24.4, .75, from, b.y + 1.6); shot.y1 = b.y + 1.35; shot.T = 1.5; shot.skip = trees; }
    } else {
      const d = left();
      if (phase === 'aim') {
        aim = clamp(aim + turning * dt * .6, -1.6, 1.6);
        if (charging) { power = .5 - .5 * Math.cos((charging += dt) * 2.1); onPower(power); }
        const yaw = base + aim, back = d < 14 ? 3.4 : 5;
        camTo.set(lie.x - Math.sin(yaw) * back, 0, lie.z - Math.cos(yaw) * back); camTo.y = Math.max(H(camTo.x, camTo.z) + 1.3, lie.y + 2.5);
        lookTo.set(lie.x + Math.sin(yaw) * 14, lerp(lie.y, basket.position.y, .5) + 1.2, lie.z + Math.cos(yaw) * 14);
        disc.position.set(lie.x - Math.cos(yaw) * .1, lie.y + 1.2 - power * .15, lie.z + Math.sin(yaw) * .1); disc.rotation.set(0, 0, -curve * .35);
        disc.position.x -= Math.sin(yaw) * power * .8; disc.position.z -= Math.cos(yaw) * power * .8;
        dots.visible = power > .07;
        if (dots.visible) { // long throws show only the start of the line; putts show all of it
          const s = fly(yaw, power * maxR, curve, lie, lie.y + 1.2), m = new T.Matrix4(), show = d < 18 ? 1 : .55;
          for (let i = 0; i < 26; i++) { spot(s, (i + 1) / 26 * show, v); const k = clamp(camAt.distanceTo(v) / 12, .7, 4); m.makeScale(k, k, k).setPosition(v); dots.setMatrixAt(i, m); }
          dots.instanceMatrix.needsUpdate = true;
        }
      } else if (phase === 'fly') {
        dots.visible = false;
        const hit = advance(shot, dt), s = shot;
        camTo.set(disc.position.x - Math.sin(s.yaw) * 6.5, 0, disc.position.z - Math.cos(s.yaw) * 6.5); camTo.y = Math.max(H(camTo.x, camTo.z) + 1.4, disc.position.y + 1.3); lookTo.copy(disc.position);
        if (hit === 'in') { sink(); play('chains'); phase = 'in'; wait = 1.5; }
        else if (hit) {
          const p = disc.position;
          if (hit === 'tree') { // kick back toward the fairway so nobody gets stuck behind a trunk
            const n = [...L.main, ...(L.alt || [])].reduce((a, b) => Math.hypot(a.x - p.x, a.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? a : b), d = Math.hypot(n.x - p.x, n.z - p.z), k = Math.min(1, 3.5 / (d || 1));
            p.x += (n.x - p.x) * k; p.z += (n.z - p.z) * k;
          }
          lie.set(p.x, H(p.x, p.z), p.z); p.y = lie.y + .1; disc.rotation.set(0, 0, 0); phase = 'rest'; wait = hit === 'tree' ? 1.1 : .75; play(hit);
          const wet = L.stream && distTo(L.stream, p.x, p.z) < 2;
          onSay(hit === 'tree' ? 'Tree. It happens a lot here.' : wet ? 'In the stream. Dry it off and carry on.' : left() < 5 ? 'Parked!' : left() < 12 ? 'Nice look at the basket.' : '');
        }
      } else if (phase === 'rest') { if ((wait -= dt) < 0) placed(); }
      else if (phase === 'in') {
        lookTo.copy(basket.position); lookTo.y += 1.1; v.copy(camAt).sub(basket.position).setY(0).normalize().multiplyScalar(5); camTo.copy(basket.position).add(v); camTo.y = Math.max(H(camTo.x, camTo.z) + 1.2, basket.position.y + 2);
        if (wait > 0 && (wait -= dt) <= 0) onDone(throws);
      }
      const e = 1 - Math.exp(-dt * (phase === 'fly' ? 7 : 4.5)); camAt.lerp(camTo, e); look2.lerp(lookTo, e);
      lightFrom(Math.atan2(goal().x - L.main[0].x, goal().z - L.main[0].z), look2);
    }
    cam.position.copy(camAt); cam.lookAt(look2); sky.position.copy(camAt);
  }

  // Loop runs only while the canvas can be seen
  let seen = true, last = 0, raf = 0;
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; gl.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 62 : 46; cam.updateProjectionMatrix(); if (!raf) draw(); };
  const draw = () => { step(0, last / 1000); gl.render(scene, cam); };
  const frame = (now) => { raf = 0; const dt = clamp((now - last) / 1000, 0, .05); last = now; step(dt, now / 1000); gl.render(scene, cam); run(); };
  const run = () => { if (!raf && seen && !document.hidden && !(calm && mode === 'ambient')) raf = requestAnimationFrame(frame); };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }).observe(canvas);
  document.addEventListener('visibilitychange', run);
  new ResizeObserver(size).observe(canvas);

  // Pull back to throw
  let drag;
  canvas.addEventListener('pointerdown', (e) => { if (mode !== 'play' || phase !== 'aim' || drag) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, aim }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (drag?.id !== e.pointerId) return; aim = clamp(drag.aim + (e.clientX - drag.x) / innerWidth * .9, -1.6, 1.6) * 1; power = clamp((e.clientY - drag.y - 8) / Math.min(300, innerHeight * .34), 0, 1); onPower(power); });
  canvas.addEventListener('pointerup', (e) => { if (drag?.id === e.pointerId) { drag = null; release(); } });
  canvas.addEventListener('pointercancel', () => { drag = null; power = 0; onPower(0); });

  const api = {
    play(n, color) { mode = 'play'; ac ??= window.AudioContext && new AudioContext(); ac?.resume(); if (n !== holeN || color !== teeN) build(n, color); throws = 0; curve = 0; shot = null; drag = null; charging = 0; turning = 0; const t = L.main[0]; lie.set(t.x, H(t.x, t.z) + .27, t.z); placed(); step(0, last / 1000); camAt.copy(camTo); look2.copy(lookTo); run(); },
    ambient() { mode = 'ambient'; shot = null; heroShot = last / 1000 + 1; sink(); if (holeN !== 12 || teeN !== 'red') build(12); basket.updateMatrixWorld(); sink(); run(); draw(); },
    season(s) { look = LOOK[s]; paint(); build(holeN, teeN); draw(); },
    curve(c) { curve = c * .8; }, turn(d) { turning = -d; },
    charge(on) { if (on) { if (phase === 'aim') charging = 1e-4; } else if (charging) release(); },
    sound(on) { loud = on; },
    // For the tests: where things are, and a throw with exact numbers
    probe: () => ({ phase, throws, d: left(), maxR, to: aimAt, off: Math.atan2(goal().x - lie.x, goal().z - lie.z) - base }),
    shoot(a, p, c = 0) { aim = a; power = p; curve = c; release(); },
  };
  paint(); build(12); sink(); size(); run();
  return api;
}
