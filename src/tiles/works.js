// Production buildings: what turns a tile's raw nature into its product.
//   forest — sawmill (timber)      hills     — pottery with a bottle kiln (pottery)
//   pasture — dairy (cheese)       field     — windmill & bakery (bread)
//   mountains — mine (crystal)
// A tile is untouched nature until a town or castle touches it (setWorked). The building is shared by
// everybody around the tile, so it carries no player colours. In bad weather it stands still (setStopped):
// no smoke, no lights, nothing turns. (No three.js lights here: glowing materials and sprites only.)
//
// Everything follows from the game state (settlements + weather); nothing extra has to be saved or sent.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, clamp } from '../core/noise.js';
import { hexNorm } from './hexGeometry.js';
import { windUniforms } from './wind.js';
import { getMaterials } from './materials.js';
import { logPileGeometry, mineEntranceGeometry, kilnGeometry, brickStackGeometry, rockGeometry } from './props.js';

const SCALE = 0.235;   // size of one building unit on the tile
const SITE_R = 0.215; // radius of the building plot
const GROW = 0.7;     // seconds the building takes to pop up

// ---------- building kit: coloured parts merged into one geometry ----------
function kit(seed) {
  const rand = mulberry32(seed);
  const solid = [], lights = [], gems = [];
  const stack = [new THREE.Matrix4()];
  const _c = new THREE.Color(), _e = new THREE.Euler(), _q = new THREE.Quaternion();
  const matrix = (x, y, z, rx, ry, rz, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), new THREE.Vector3(s, s, s));
  const K = {
    rand, solid, lights, gems,
    /** Run fn with everything it adds moved to (x, y, z) and turned by ry. */
    at(x, y, z, ry, fn) { stack.push(stack.at(-1).clone().multiply(matrix(x, y, z, 0, ry, 0))); fn(); stack.pop(); },
    add(geo, color, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, s = 1, to = solid, jitter = 0.16 } = {}) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (g.attributes.uv) g.deleteAttribute('uv');
      if (color) { // (null keeps the colours the geometry already has)
        const n = g.attributes.position.count, arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i += 3) { // one shade per facet
          _c.set(color).multiplyScalar(1 - jitter / 2 + rand() * jitter);
          for (let k = 0; k < 3; k++) arr.set([_c.r, _c.g, _c.b], (i + k) * 3);
        }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      }
      g.applyMatrix4(matrix(x, y, z, rx, ry, rz, s).premultiply(stack.at(-1)));
      to.push(g);
    },
    box(w, h, d, color, x, y, z, o) { K.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, o); },
    cyl(r0, r1, h, color, x, y, z, o = {}) { K.add(new THREE.CylinderGeometry(r0, r1, h, o.seg ?? 12), color, x, y, z, o); },
    window(w, h, x, y, z, ry = 0) { K.add(new THREE.BoxGeometry(w, h, 0.03), null, x, y, z, { ry, to: lights }); },
    /** Gabled house, ridge along X, door on +Z, base at y = 0. */
    house({ w, d, h, rise, wall, roof, beam = '#4a3220', door = 0, windows = [] }) {
      K.add(new THREE.BoxGeometry(w, h, d, 8, 4, 6), wall, 0, h / 2, 0);
      const gable = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise)]), { depth: w - 0.01, bevelEnabled: false });
      K.add(gable, wall, -(w - 0.01) / 2, h, 0, { ry: Math.PI / 2 });
      const a = Math.atan2(rise, d / 2), len = Math.hypot(rise, d / 2) + 0.09;
      for (const s of [-1, 1]) {
        K.add(new THREE.BoxGeometry(w + 0.14, 0.045, len, 9, 1, 6), roof, 0, h + rise - Math.sin(a) * len / 2 + 0.025, s * Math.cos(a) * len / 2, { rx: s * a, jitter: 0.34 });
      }
      for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) K.box(0.05, h, 0.05, beam, x, h / 2, z);
      K.box(0.17, 0.3, 0.03, '#33231a', door, 0.15, d / 2 + 0.01);
      for (const x of windows) { K.box(0.17, 0.17, 0.02, beam, x, h * 0.6, d / 2 + 0.005); K.window(0.12, 0.12, x, h * 0.6, d / 2 + 0.012); }
      K.window(0.12, 0.12, w / 2 + 0.005, h * 0.6, 0, Math.PI / 2);
      K.window(0.12, 0.12, -w / 2 - 0.005, h * 0.6, 0, Math.PI / 2);
    },
    chimney(x, y, z, h, color = '#77706a') { K.box(0.13, h, 0.13, color, x, y + h / 2, z); K.box(0.17, 0.04, 0.17, '#4b4641', x, y + h, z); return [x, y + h + 0.03, z]; },
  };
  return K;
}

/** Bare, trodden ground with a skirt, so that the plot also sits well on a slope. */
function plot(K, color) {
  const g = new THREE.CylinderGeometry(0.88, 1.0, 1, 26, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), f = 1 + Math.sin(a * 3 + 1) * 0.05 + Math.sin(a * 5) * 0.035;
    p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f);
  }
  g.computeVertexNormals();
  K.add(g, color, 0, -0.5, 0, { jitter: 0.1 });
}

const lathe = (pts, seg = 10) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

const BUILD = {
  // Sawmill: timber hut, open saw bench with a big blade, logs on one side, fresh planks on the other
  forest(K) {
    plot(K, '#6d5738');
    let smoke;
    K.at(-0.36, 0, -0.18, 0, () => {
      K.house({ w: 0.72, d: 0.56, h: 0.4, rise: 0.3, wall: '#8a6038', roof: '#5a4129', door: 0.14, windows: [-0.16] });
      smoke = K.chimney(-0.22, 0.45, -0.1, 0.42);
    });
    // saw bench with a half-cut log
    K.box(0.74, 0.05, 0.2, '#a17a4a', 0.42, 0.17, -0.1);
    for (const x of [0.1, 0.42, 0.74]) K.box(0.05, 0.17, 0.18, '#5a4129', x, 0.085, -0.1);
    K.cyl(0.075, 0.075, 0.52, '#7a5632', 0.55, 0.265, -0.1, { rz: Math.PI / 2 });
    K.cyl(0.078, 0.078, 0.01, '#e0bd84', 0.815, 0.265, -0.1, { rz: Math.PI / 2 });
    // logs waiting behind, planks stacked in front
    K.add(logPileGeometry(), null, 0.4, 0, -0.52, { s: 1.15 });
    K.at(0.38, 0, 0.42, 0.25, () => {
      for (let r = 0; r < 5; r++) for (let i = 0; i < 3; i++) K.box(0.56 - (i + r) % 2 * 0.03, 0.035, 0.09, '#c99a55', 0, 0.03 + r * 0.045, (i - 1) * 0.105, { jitter: 0.22 });
    });
    K.at(-0.3, 0, 0.55, -0.35, () => { for (let r = 0; r < 3; r++) for (let i = 0; i < 2; i++) K.box(0.44, 0.035, 0.09, '#bd8c49', 0, 0.03 + r * 0.045, (i - 0.5) * 0.105, { jitter: 0.22 }); });
    const blade = kit(5);
    blade.cyl(0.19, 0.19, 0.014, '#c9ced3', 0, 0, 0, { rx: Math.PI / 2, seg: 20, jitter: 0.3 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; blade.box(0.045, 0.045, 0.012, '#9aa1a8', Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0, { rz: a + 0.8 }); }
    return { smoke, glow: [-0.5, 0.25, 0.3], spin: { kit: blade, at: [0.24, 0.27, -0.1], axis: 'z', speed: 9 } };
  },

  // Pottery: whitewashed workshop, bottle kiln, tables full of pots
  hills(K) {
    plot(K, '#94593a');
    K.at(-0.38, 0, -0.26, 0.1, () => K.house({ w: 0.68, d: 0.5, h: 0.36, rise: 0.26, wall: '#dccfb4', roof: '#8d5a3a', door: -0.12, windows: [0.16] }));
    K.add(kilnGeometry(), null, 0.42, 0, -0.26, { s: 0.68 });
    K.add(new THREE.BoxGeometry(0.13, 0.17, 0.05), null, 0.42, 0.09, 0.1, { to: K.lights }); // the fire inside
    const pot = lathe([[0.001, 0], [0.05, 0], [0.085, 0.06], [0.08, 0.11], [0.045, 0.15], [0.06, 0.18]]);
    const bowl = lathe([[0.001, 0], [0.04, 0], [0.09, 0.06], [0.08, 0.06], [0.03, 0.015]]);
    const COL = ['#c8673c', '#b9552f', '#3f8f9a', '#d98a52', '#e6d3ae'];
    for (const [tx, tz, ry] of [[0.02, 0.4, 0.12], [0.58, 0.38, -0.3]]) K.at(tx, 0, tz, ry, () => {
      K.box(0.54, 0.03, 0.26, '#8a6540', 0, 0.12, 0);
      for (const x of [-0.23, 0.23]) K.box(0.04, 0.12, 0.22, '#5a4129', x, 0.06, 0);
      for (let i = 0; i < 6; i++) K.add(i % 4 === 3 ? bowl : pot, COL[Math.floor(K.rand() * COL.length)], -0.18 + (i % 3) * 0.18, 0.135, i < 3 ? -0.065 : 0.065, { s: 0.85 + K.rand() * 0.25, jitter: 0.08 });
    });
    for (const [x, z, s, c] of [[-0.42, 0.42, 1.7, 0], [-0.62, 0.3, 1.35, 3], [-0.52, 0.62, 1.2, 2]]) K.add(pot, COL[c], x, 0, z, { s, jitter: 0.08 });
    K.add(brickStackGeometry(), null, 0.02, 0, -0.66, { s: 0.26 });
    return { smoke: [0.42, 0.9, -0.26], dark: true, glow: [0.42, 0.14, 0.2] };
  },

  // Dairy: white farmhouse with a thatched roof, racks of golden cheese wheels, milk churns
  pasture(K) {
    plot(K, '#7d7448');
    let smoke;
    K.at(-0.12, 0, -0.26, 0, () => {
      K.house({ w: 0.95, d: 0.56, h: 0.36, rise: 0.32, wall: '#ebe4d2', roof: '#b3924f', beam: '#6a4a2e', door: 0.05, windows: [-0.28, 0.32] });
      smoke = K.chimney(0.3, 0.45, -0.08, 0.4);
    });
    const wheel = (x, y, z, r, o = {}) => { K.cyl(r, r, r * 0.55, '#f0bd3f', x, y, z, { seg: 16, jitter: 0.08, ...o }); };
    // two racks with cheese wheels standing side by side, and one big one on a table with a piece cut out
    K.at(-0.42, 0, 0.36, 0.15, () => {
      K.box(0.62, 0.03, 0.2, '#8a6540', 0, 0.1, 0); K.box(0.62, 0.03, 0.2, '#8a6540', 0, 0.32, 0);
      for (const x of [-0.3, 0.3]) K.box(0.035, 0.44, 0.2, '#6a4a2e', x, 0.22, 0);
      for (let i = 0; i < 4; i++) { wheel(-0.2 + i * 0.135, 0.2, 0, 0.085, { rz: Math.PI / 2 }); wheel(-0.2 + i * 0.135, 0.42, 0, 0.085, { rz: Math.PI / 2 }); }
    });
    K.cyl(0.21, 0.21, 0.04, '#8a6540', 0.3, 0.16, 0.42); K.cyl(0.05, 0.07, 0.16, '#6a4a2e', 0.3, 0.08, 0.42);
    K.add(new THREE.CylinderGeometry(0.17, 0.17, 0.11, 22, 1, false, 0.4, Math.PI * 1.7), '#f3c64c', 0.3, 0.235, 0.42, { jitter: 0.06 });
    for (const [x, z] of [[0.62, 0.12], [0.7, 0.3], [0.6, 0.62]]) { K.cyl(0.06, 0.075, 0.17, '#b9bec2', x, 0.085, z); K.cyl(0.04, 0.045, 0.06, '#cfd4d7', x, 0.2, z); }
    return { smoke, glow: [-0.07, 0.2, 0.18] };
  },

  // Windmill and bakery: stone mill with turning sails, clay oven, loaves on a table, flour sacks
  field(K) {
    plot(K, '#86703f');
    K.at(-0.42, 0, -0.22, 0.35, () => {
      K.add(new THREE.CylinderGeometry(0.2, 0.29, 0.86, 12, 7), '#c9bda3', 0, 0.43, 0, { jitter: 0.24 });
      K.cyl(0.03, 0.27, 0.26, '#6a4a2e', 0, 0.99, 0, { jitter: 0.3 });
      K.box(0.14, 0.26, 0.05, '#33231a', 0, 0.13, 0.27);
      K.window(0.1, 0.12, 0, 0.5, 0.235);
      K.cyl(0.025, 0.025, 0.2, '#4a3220', 0, 0.84, 0.27, { rx: Math.PI / 2 });
    });
    let smoke;
    K.at(0.4, 0, -0.26, -0.1, () => {
      K.house({ w: 0.64, d: 0.5, h: 0.34, rise: 0.28, wall: '#d9b98a', roof: '#7a5535', door: 0.15, windows: [-0.14] });
      smoke = K.chimney(-0.18, 0.42, -0.08, 0.4, '#8f6a52');
    });
    // clay oven with embers
    K.add(new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#b9805a', 0.66, 0, 0.26, { jitter: 0.1 });
    K.add(new THREE.BoxGeometry(0.13, 0.1, 0.06), null, 0.66, 0.06, 0.44, { to: K.lights });
    // table with bread
    K.box(0.6, 0.03, 0.28, '#8a6540', 0.1, 0.13, 0.46);
    for (const x of [-0.14, 0.34]) K.box(0.04, 0.13, 0.24, '#5a4129', x, 0.065, 0.46);
    const loaf = new THREE.SphereGeometry(0.065, 10, 6); loaf.scale(1.5, 0.8, 0.85);
    for (let i = 0; i < 6; i++) K.add(loaf, i % 2 ? '#c98a45' : '#b87333', -0.1 + (i % 3) * 0.2, 0.185, i < 3 ? 0.39 : 0.53, { ry: K.rand() * 0.6 });
    const sack = lathe([[0.001, 0], [0.085, 0], [0.095, 0.08], [0.07, 0.15], [0.03, 0.17], [0.05, 0.2]]);
    for (const [x, z] of [[-0.5, 0.34], [-0.36, 0.46], [-0.6, 0.5]]) K.add(sack, '#e9dfc6', x, 0, z, { jitter: 0.08 });
    const sails = kit(9);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      sails.box(0.56, 0.028, 0.02, '#4a3220', c * 0.28, s * 0.28, 0, { rz: a });
      sails.box(0.38, 0.13, 0.012, '#f1e8d2', c * 0.35 - s * 0.075, s * 0.35 + c * 0.075, 0, { rz: a, jitter: 0.08 });
    }
    const m = new THREE.Vector3(0, 0.84, 0.38).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.35);
    return { smoke, glow: [0.66, 0.12, 0.52], spin: { kit: sails, at: [-0.42 + m.x, m.y, -0.22 + m.z], ry: 0.35, axis: 'z', speed: 0.9 } };
  },

  // Crystal mine: a timbered tunnel in the rock, winding wheel, miners' hut, a cart full of crystals
  mountains(K) {
    plot(K, '#6f675c');
    for (const [x, y, z, s] of [[-0.28, 0.06, -0.62, 0.36], [0.24, 0.04, -0.66, 0.38], [0, 0.3, -0.62, 0.34], [-0.5, 0, -0.4, 0.24], [0.46, 0, -0.42, 0.22]]) {
      K.add(rockGeometry(70 + Math.round(s * 100) % 3, { moss: false }), null, x, y, z, { s, ry: K.rand() * 6 });
    }
    K.add(mineEntranceGeometry(), null, 0, 0, -0.2, { s: 0.52 });
    // rails and a cart
    for (const s of [-1, 1]) K.box(0.025, 0.02, 0.8, '#4a4744', s * 0.095, 0.015, 0.42);
    for (let i = 0; i < 6; i++) K.box(0.3, 0.015, 0.05, '#5b4128', 0, 0.008, 0.08 + i * 0.14);
    K.box(0.27, 0.15, 0.34, '#6a4a2e', 0, 0.14, 0.46);
    for (const x of [-0.13, 0.13]) for (const z of [0.36, 0.56]) K.cyl(0.05, 0.05, 0.03, '#2f2d2b', x, 0.05, z, { rz: Math.PI / 2 });
    // miners' hut
    let smoke;
    K.at(-0.58, 0, 0.14, 0.7, () => {
      K.house({ w: 0.46, d: 0.38, h: 0.28, rise: 0.22, wall: '#8d867a', roof: '#4a4038', door: -0.08, windows: [0.12] });
      smoke = K.chimney(0.12, 0.34, -0.06, 0.32);
    });
    // headframe of the winding wheel
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box(0.04, 0.72, 0.04, '#5b4128', 0.56 + sx * 0.12, 0.35, 0.02 + sz * 0.1, { rz: sx * 0.12 });
    K.box(0.36, 0.04, 0.26, '#5b4128', 0.56, 0.44, 0.02);
    // crystals: on the cart, by the tunnel and in heaps
    const crystal = (x, y, z, s) => {
      for (let i = 0; i < 5; i++) {
        const h = (0.6 + K.rand() * 0.6) * s, g = new THREE.CylinderGeometry(0.001, h * 0.19, h * 0.35, 6);
        g.translate(0, h * 0.82, 0);
        const body = new THREE.CylinderGeometry(h * 0.19, h * 0.15, h * 0.65, 6); body.translate(0, h * 0.325, 0);
        const o = { rx: (K.rand() - 0.5) * 1.1, ry: K.rand() * 6, rz: (K.rand() - 0.5) * 1.1, to: K.gems, jitter: 0.35 };
        const c = i % 3 ? '#8fe6f5' : '#b9a6f2', dx = (K.rand() - 0.5) * s * 0.5, dz = (K.rand() - 0.5) * s * 0.5;
        K.add(body, c, x + dx, y, z + dz, o); K.add(g, c, x + dx, y, z + dz, o);
      }
    };
    crystal(0, 0.19, 0.46, 0.2); crystal(0.36, 0, 0.5, 0.36); crystal(-0.26, 0, 0.62, 0.24); crystal(0.42, 0.16, -0.36, 0.3); crystal(-0.36, 0.18, -0.36, 0.26);
    for (const s of [-1, 1]) K.window(0.05, 0.07, s * 0.33, 0.42, -0.12); // lanterns
    const wheel = kit(7);
    wheel.add(new THREE.TorusGeometry(0.17, 0.022, 6, 20), '#3f3b38');
    for (let i = 0; i < 3; i++) wheel.box(0.33, 0.022, 0.022, '#6a4a2e', 0, 0, 0, { rz: (i / 3) * Math.PI });
    return { smoke, glow: [0, 0.25, 0.02], glowColor: 0x8fdcff, spin: { kit: wheel, at: [0.56, 0.74, 0.02], axis: 'z', speed: 2.2 } };
  },
};

// ---------- shared geometries & materials ----------
const models = new Map();
function model(type) {
  if (!models.has(type)) {
    const K = kit(type.length * 31 + 7);
    const info = BUILD[type](K);
    const merge = (list) => { if (!list.length) return null; for (const g of list) for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(a)) g.deleteAttribute(a); const g = mergeGeometries(list); g.userData.shared = true; return g; };
    for (const g of K.lights) g.deleteAttribute('color');
    models.set(type, { ...info, solid: merge(K.solid), lights: merge(K.lights), gems: merge(K.gems), spinGeo: info.spin ? merge(info.spin.kit.solid) : null });
  }
  return models.get(type);
}

let _mats = null;
function mats() {
  if (_mats) return _mats;
  const dot = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const solidOff = getMaterials().solid.clone(); solidOff.color.set('#9a9ca6'); // overcast, nobody at work
  const smoke = (color) => new THREE.PointsMaterial({ size: 0.13, map: dot, color, vertexColors: true, transparent: true, depthWrite: false });
  const glows = new Map();
  _mats = {
    solid: getMaterials().solid, solidOff,
    light: new THREE.MeshBasicMaterial({ color: '#ffc05a' }), lightOff: new THREE.MeshBasicMaterial({ color: '#17130f' }),
    gem: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, emissive: '#2f9fc4', emissiveIntensity: 0.75, flatShading: true }),
    gemOff: new THREE.MeshStandardMaterial({ vertexColors: true, color: '#7f8a94', roughness: 0.35, emissive: '#000000', flatShading: true }),
    smoke: smoke('#efeae2'), smokeDark: smoke('#8b8580'),
    glow(color) {
      if (!glows.has(color)) glows.set(color, new THREE.SpriteMaterial({ map: dot, color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
      return glows.get(color);
    },
  };
  return _mats;
}

const PUFFS = 14;
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _v = new THREE.Vector3();

/**
 * A free, fairly flat plot. It keeps clear of the corners and edges, where castles and roads may come,
 * and of the tile centre under the number. `avoid`: [{x, z, r, hard}] (hard = water, pits).
 */
function findSite(type, { heightFn, radius, rand, avoid }) {
  let best = null, bs = Infinity;
  const off = rand() * Math.PI;
  for (let i = 0; i < 48; i++) for (const d of [0.4, 0.44, 0.48, 0.52, 0.56]) {
    const a = off + (i / 48) * Math.PI * 2, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (hexNorm(x, z, radius) > 0.66) continue;
    let corner = 9;
    for (let k = 0; k < 6; k++) { const c = Math.PI / 6 + (k * Math.PI) / 3; corner = Math.min(corner, Math.hypot(x - Math.cos(c), z - Math.sin(c))); }
    if (corner < 0.57) continue;
    let lo = Infinity, hi = -Infinity, sum = 0;
    for (let k = 0; k < 13; k++) {
      const r = k === 0 ? 0 : k < 7 ? SITE_R * 0.5 : SITE_R * 0.9, h = heightFn(x + Math.cos(k * 1.047) * r, z + Math.sin(k * 1.047) * r);
      lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h;
    }
    let s = (hi - lo) * 6 + rand() * 0.05 + (type === 'mountains' ? sum / 13 * 2 : 0);
    for (const o of avoid) s += clamp(o.r + SITE_R - Math.hypot(o.x - x, o.z - z), 0, 1) * (o.hard ? 40 : 6);
    if (s < bs) { bs = s; best = { x, z, lo, hi, mean: sum / 13 }; }
  }
  return best;
}

/**
 * @param type    land type
 * @param group   the tile's group
 * @param avoid   things already on the tile that the building should not cover
 * @param manMade (object) => true for parts of the tile that people have made; they show only on worked land
 * @param onWorked optional extra switch (e.g. the flock, wheat instead of wild grass)
 */
export function createWorks(type, { group, heightFn, radius, seed, avoid = [], manMade = () => false, onWorked = null }) {
  const rand = mulberry32(seed * 131 + 17); // (its own numbers: the look of the tile itself doesn't change)
  const site = findSite(type, { heightFn, radius, rand, avoid });
  const y = site.mean + (site.hi - site.mean) * (type === 'mountains' ? 0.15 : 0.6) + 0.004;
  let face = Math.atan2(-site.x, -site.z) + (rand() - 0.5) * 0.7; // front toward the middle of the tile
  if (type === 'mountains') { // the tunnel leads into the slope
    const e = 0.12;
    const gx = heightFn(site.x + e, site.z) - heightFn(site.x - e, site.z), gz = heightFn(site.x, site.z + e) - heightFn(site.x, site.z - e);
    face = Math.hypot(gx, gz) > 0.01 ? Math.atan2(-gx, -gz) : Math.atan2(site.x, site.z);
  }
  let worked = false, stopped = false, grow = 1;
  let root = null, parts = null, puffs = null, hidden = [];

  /** Built only when it is needed: most tiles of a big world never are. */
  function build() {
    const M = model(type), X = mats();
    root = new THREE.Group();
    root.name = 'works';
    root.position.set(site.x, y, site.z);
    root.rotation.y = face;
    root.scale.setScalar(SCALE);
    const mesh = (geo, mat, parent = root, shadow = true) => {
      if (!geo) return null;
      const o = new THREE.Mesh(geo, mat);
      o.castShadow = o.receiveShadow = shadow;
      parent.add(o);
      return o;
    };
    parts = { solid: mesh(M.solid, X.solid), lights: mesh(M.lights, X.light, root, false), gems: mesh(M.gems, X.gem) };
    if (M.spin) {
      const hub = new THREE.Group();
      hub.position.set(...M.spin.at);
      hub.rotation.y = M.spin.ry ?? 0;
      root.add(hub);
      parts.spin = mesh(M.spinGeo, X.solid, hub);
      parts.speed = M.spin.speed;
      parts.axis = M.spin.axis;
    }
    parts.glow = new THREE.Sprite(X.glow(M.glowColor ?? 0xff9a3c));
    parts.glow.position.set(...M.glow);
    parts.glow.scale.setScalar(0.75);
    root.add(parts.glow);
    group.add(root);
    // smoke: a few soft puffs per chimney, drawn as one set of points in the tile's own space
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PUFFS * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(PUFFS * 4).fill(1), 4)); // 4th value = opacity
    const pts = new THREE.Points(geo, M.dark ? X.smokeDark : X.smoke);
    const top = new THREE.Vector3(...M.smoke).multiplyScalar(SCALE).applyAxisAngle(THREE.Object3D.DEFAULT_UP, face).add(root.position);
    geo.boundingSphere = new THREE.Sphere(top.clone(), 0.7);
    pts.name = 'smoke';
    group.add(pts);
    puffs = { pts, geo, top, list: Array.from({ length: PUFFS }, () => ({ age: 9, dx: 0, dz: 0 })), next: 0, i: 0 };
    writePuffs();
  }

  function writePuffs() {
    const p = puffs.geo.attributes.position, c = puffs.geo.attributes.color;
    const w = windUniforms.uWindDir.value, k = 0.09 * windUniforms.uWindStrength.value;
    const co = Math.cos(group.rotation.y), si = Math.sin(group.rotation.y);
    const wx = (co * w.x - si * w.y) * k, wz = (si * w.x + co * w.y) * k; // the wind as seen from the turned tile
    puffs.list.forEach((f, i) => {
      const t = Math.min(1, f.age / 3.2);
      p.setXYZ(i, puffs.top.x + f.dx * t + wx * t * t * 2.4, puffs.top.y + t * 0.3, puffs.top.z + f.dz * t + wz * t * t * 2.4);
      c.setW(i, t >= 1 ? 0 : Math.min(1, t * 8) * (1 - t) * 0.95);
    });
    p.needsUpdate = c.needsUpdate = true;
  }

  /** Trees, grass and old huts make room for the building; an undone town gives them back. */
  function clearPlot() {
    for (const o of group.children) {
      if (o.isInstancedMesh) {
        let any = false;
        for (let i = 0; i < o.instanceMatrix.count; i++) {
          o.getMatrixAt(i, _m);
          if (_m.elements[0] === 0 && _m.elements[5] === 0) continue; // already cleared
          _v.setFromMatrixPosition(_m);
          if (Math.hypot(_v.x - site.x, _v.z - site.z) > SITE_R) continue;
          hidden.push({ o, i, m: _m.clone() });
          o.setMatrixAt(i, ZERO);
          any = true;
        }
        if (any) o.instanceMatrix.needsUpdate = true;
      } else if (o.isMesh && (o.position.x !== 0 || o.position.z !== 0) && Math.hypot(o.position.x - site.x, o.position.z - site.z) < SITE_R + 0.06) {
        o.userData.covered = true;
      }
    }
  }
  function restorePlot() {
    for (const { o, i, m } of hidden) { o.setMatrixAt(i, m); o.instanceMatrix.needsUpdate = true; }
    hidden = [];
  }

  function show() {
    for (const o of group.children) if (manMade(o)) o.visible = worked && !o.userData.covered && !o.userData.cleared;
    onWorked?.(worked);
    if (root) root.visible = puffs.pts.visible = worked;
  }
  function light() {
    if (!root) return;
    const X = mats();
    parts.solid.material = stopped ? X.solidOff : X.solid;
    if (parts.spin) parts.spin.material = stopped ? X.solidOff : X.solid;
    if (parts.lights) parts.lights.material = stopped ? X.lightOff : X.light;
    if (parts.gems) parts.gems.material = stopped ? X.gemOff : X.gem;
    parts.glow.visible = !stopped;
  }

  show();
  return {
    site: { x: site.x, z: site.z, r: SITE_R },
    get worked() { return worked; },
    get stopped() { return stopped; },
    /** A town or castle touches the tile (or no longer does: undo). */
    setWorked(on, { instant = false } = {}) {
      if (on === worked) return;
      worked = on;
      if (on) { if (!root) build(); clearPlot(); grow = instant ? 1 : 0; root.scale.setScalar(SCALE * Math.max(0.01, grow)); } else restorePlot();
      show();
      light();
    },
    /** Bad weather: everything stands still until the tile produces again. */
    setStopped(on) {
      if (on === stopped) return;
      stopped = on;
      light();
    },
    update(dt) {
      if (!worked) return;
      if (grow < 1) { // pops up with a little bounce
        grow = Math.min(1, grow + dt / GROW);
        const k = grow - 1;
        root.scale.setScalar(SCALE * Math.max(0.01, 1 + 2.7 * k * k * k + 1.7 * k * k));
      }
      if (parts.spin && !stopped) parts.spin.rotation[parts.axis] -= parts.speed * dt;
      if (!stopped && (puffs.next -= dt) <= 0) {
        puffs.next = 0.26;
        const f = puffs.list[puffs.i++ % PUFFS];
        f.age = 0; f.dx = (Math.random() - 0.5) * 0.09; f.dz = (Math.random() - 0.5) * 0.09;
      }
      for (const f of puffs.list) f.age += dt; // (the last puffs still drift away after a stop)
      writePuffs();
    },
    dispose() { puffs?.geo.dispose(); },
  };
}
