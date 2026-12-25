// 游於藝美術館：方形展廳。操作方式沿用 Prompt Gallery 美術館；走動與鏡頭設計改自 Motionsites-AI/ghost-gallery（MIT，見 THIRD-PARTY.md）。
import * as THREE from './assets/three.module.min.js';

const PG = window.PG, $ = id => document.getElementById(id), TAU = Math.PI * 2, HALF = Math.PI / 2;
const root = $('museum'), canvas = $('museumCanvas'), veil = $('mVeil'), screenBox = $('mScreen');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const esc = PG.esc, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;

/* ---------- 可調整的設定 ---------- */
const ROOM_COLORS = ['#35607c', '#b4694d', '#c08f45', '#3f6f66', '#5d5a86', '#2f4a5c', '#96504c', '#6d7550', '#7d5468', '#4f7f78', '#8a6a4f']; // 各展廳牆色
const LOBBY_COLOR = '#e9e0cd', IVORY = '#f1eadb', INK = '#23322f';
const SIDE = 14.5, WALL = .6, H = 5.8;                 // 方形展廳邊長、牆厚、牆高（公尺）
const DOOR = 3.8, SPRING = 3.05, CROWN = 3.75;       // 門寬、門拱起點、門拱頂點
const TURN_R = 5;                                    // 轉角展廳的走道轉彎半徑
const PITCH = SIDE + WALL, HS = SIDE / 2, MAT = .09, FB = .06;
const CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const cn = n => n <= 10 ? CN[n - 1] : '十' + CN[n - 11], roomNo = n => '第' + cn(n) + '展廳';

let renderer, scene, camera, world = null, lay = null, started = false, active = false, dirty = true, reflect = null;
const resPx = new THREE.Vector2(1, 1);
let W = 1, Ht = 1, solids = [], loadQ = [], loading = 0;
const st = { mode: 'walk', s: 0, target: 0, turn: 0, look: 0, pose: null, glide: null, focus: -1 };

/* ---------- 貼圖 ---------- */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
}
const grad = stops => canvasTex(4, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); stops.forEach(([o, c]) => g.addColorStop(o, c)); x.fillStyle = g; x.fillRect(0, 0, w, h); });
const shared = {};
function noiseCanvas(n, oct, lo, hi, seed) { // 可無縫重複的灰階雜訊：灰泥、石材、木紋的底
  const f = new Float32Array(n * n); let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; let tot = 0;
  for (const [cx, cy, amp] of oct) { const g = Array.from({ length: cx * cy }, rnd); tot += amp;
    for (let y = 0; y < n; y++) { const fy = y / n * cy, y0 = fy | 0, ty = fy - y0, wy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % cy;
      for (let x = 0; x < n; x++) { const fx = x / n * cx, x0 = fx | 0, tx = fx - x0, wx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cx;
        f[y * n + x] += amp * lerp(lerp(g[y0 * cx + x0], g[y0 * cx + x1], wx), lerp(g[y1 * cx + x0], g[y1 * cx + x1], wx), wy); } } }
  const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), d = x.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = lerp(lo, hi, f[i] / tot); d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; } x.putImageData(d, 0, 0); return c;
}
function tile(c, srgb) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
function makeShared() {
  shared.plaster = tile(noiseCanvas(512, [[4, 4, 1], [11, 11, .8], [37, 29, .55], [96, 88, .4], [256, 256, .35]], 0, 255, 11));
  shared.plasterMap = tile(noiseCanvas(256, [[3, 3, 1], [9, 9, .6], [128, 128, .4]], 226, 255, 5), true);
  shared.wood = tile(noiseCanvas(256, [[2, 24, 1], [4, 80, .8], [8, 200, .7]], 176, 255, 9), true);
  const c = noiseCanvas(1024, [[3, 3, 1], [8, 8, .7], [24, 24, .35], [256, 256, .25]], 206, 250, 23), x = c.getContext('2d'), w = 1024; // 石材地磚
  x.globalCompositeOperation = 'multiply'; x.fillStyle = '#efe3cd'; x.fillRect(0, 0, w, w); x.globalCompositeOperation = 'source-over';
  let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, cols = ['#b99a80', '#a9745c', '#8b9c90', '#fbf6ea', '#94876f'];
  for (let i = 0; i < 7000; i++) { x.globalAlpha = .12 + rnd() * .38; x.fillStyle = cols[rnd() * cols.length | 0]; const z = .8 + rnd() * 2.8; x.beginPath(); x.ellipse(rnd() * w, rnd() * w, z, z * (.4 + rnd() * .5), rnd() * 6, 0, 7); x.fill(); }
  x.globalAlpha = 1; x.strokeStyle = 'rgba(112,94,70,.5)'; x.lineWidth = 3; x.strokeRect(0, 0, w, w);
  shared.floor = tile(c, true);
  shared.skirt = grad([[0, '#fbf5e8'], [.12, '#e6dcc8'], [.8, '#cfc4ae'], [1, '#8f8672']]);
  shared.well = grad([[0, '#ffffff'], [.6, '#f3ecdc'], [1, '#ddd3bf']]);
  shared.lip = grad([[0, 'rgba(60,44,26,.42)'], [.4, 'rgba(60,44,26,.14)'], [1, 'rgba(60,44,26,0)']]);
  shared.ceil = canvasTex(256, 256, (x, w) => { // 天花板：天窗邊亮，往牆角漸暗
    const d = x.createImageData(w, w), a = new THREE.Color('#f3ecdd'), k = WELL / HS; for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const e = Math.max(Math.abs(i / w * 2 - 1), Math.abs(j / w * 2 - 1)), v = lerp(1, .66, Math.pow(clamp((e - k) / (1 - k), 0, 1), .8)), o = (j * w + i) * 4; const c = a.clone().convertLinearToSRGB(); d.data[o] = c.r * v * 255; d.data[o + 1] = c.g * v * 252; d.data[o + 2] = c.b * v * 246; d.data[o + 3] = 255; } x.putImageData(d, 0, 0); });
  shared.play = canvasTex(256, 256, x => { x.fillStyle = 'rgba(20,24,24,.72)'; x.beginPath(); x.arc(128, 128, 104, 0, 7); x.fill(); x.fillStyle = '#fffdf6'; x.beginPath(); x.moveTo(102, 78); x.lineTo(182, 128); x.lineTo(102, 178); x.closePath(); x.fill(); });
}
const WELL = 3.6; // 天窗半寬
const basic = o => new THREE.MeshBasicMaterial(o);
/* 牆面光影：逐點計算投射燈、畫框陰影、牆角暗部與灰泥起伏 */
function wallMat(color, lights, frames, amb) {
  const m = basic({ color }), n = Math.max(1, lights.length), k = Math.max(1, frames.length);
  const A = Array.from({ length: n }, (_, i) => new THREE.Vector2(lights[i] ? lights[i][0] : -99, lights[i] ? lights[i][1] : 2)), F = Array.from({ length: k }, (_, i) => frames[i] || new THREE.Vector4(-99, 0, .1, .1));
  m.customProgramCacheKey = () => 'wall' + n + '_' + k;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uLight: { value: A }, uFrame: { value: F }, uAmb: { value: amb }, uN: { value: shared.plaster } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position.xy;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vW; uniform vec2 uLight[${n}]; uniform vec4 uFrame[${k}]; uniform float uAmb; uniform sampler2D uN;`)
      .replace('#include <map_fragment>', `
      vec2 p = vW, q = p / 2.1;
      float a0 = texture2D(uN, q).r, a1 = texture2D(uN, q + vec2(.0025, .006)).r, big = texture2D(uN, p / 7.3).r;
      vec3 L = vec3(uAmb + .1 * smoothstep(0., 4.5, p.y));
      for (int i = 0; i < ${n}; i++) { vec3 lp = vec3(uLight[i].x, ${(H - .2).toFixed(2)}, 1.9), d = vec3(p, 0.) - lp, ax = normalize(vec3(uLight[i].x, uLight[i].y, 0.) - lp); float r2 = dot(d, d), k = inversesqrt(r2);
        L += vec3(1., .9, .74) * 7.6 * smoothstep(.74, .97, dot(d * k, ax)) * (1.9 * k) / r2; }
      for (int i = 0; i < ${k}; i++) { vec4 s = uFrame[i]; vec2 e = abs(p - s.xy + vec2(0., .07)) - s.zw; float sd = length(max(e, 0.)) + min(max(e.x, e.y), 0.); L *= 1. - .46 * (1. - smoothstep(-.05, .16, sd)); }
      float edge = ${HS.toFixed(2)} - abs(p.x);
      L *= (1. - .42 * exp(-p.y * 3.2)) * (1. - .34 * exp(-(${H.toFixed(2)} - p.y) * 2.6)) * (1. - .3 * exp(-edge * 2.4));
      L *= 1. + (a1 - a0) * .55 + (big - .5) * .1 + (a0 - .5) * .05;
      diffuseColor.rgb *= L;`);
  }; return m;
}
/* 地板：模糊倒影＋菲涅耳反射（斜看越亮） */
function floorMat() {
  const m = basic({ map: shared.floor });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uR: { value: reflect.texture }, uRes: { value: resPx }, uOff: { value: new THREE.Vector2(...lay.origin) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; uniform sampler2D uR; uniform vec2 uRes; uniform vec2 uOff;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec2 cell = (vP.xz - uOff) / ${PITCH.toFixed(3)}, l = abs(cell - floor(cell + .5)) * ${PITCH.toFixed(3)}; float wall = max(0., ${HS.toFixed(2)} - max(l.x, l.y));
      if (max(l.x, l.y) > ${(HS - .9).toFixed(2)} && min(l.x, l.y) < ${(DOOR / 2).toFixed(2)}) wall = max(wall, .5 * (${(DOOR / 2).toFixed(2)} - min(l.x, l.y)));
      vec3 V = cameraPosition - vP; float dist = length(V), c = V.y / dist;
      diffuseColor.rgb *= (.5 + .34 * smoothstep(0., 2.6, wall)) * (1. - .45 * exp(-wall * 4.5));
      vec2 uv0 = gl_FragCoord.xy / uRes + (diffuseColor.rg - .6) * .006; vec3 R = vec3(0.); float tw = 0.;
      for (int i = -3; i <= 3; i++) for (int j = -1; j <= 1; j++) { float w = exp(-float(i * i) * .16 - float(j * j) * .5); R += w * textureLod(uR, uv0 + vec2(float(j) * .0045, float(i) * .0085), 1.6).rgb; tw += w; }
      R /= tw; float F = .12 + .8 * pow(1. - c, 3.);
      diffuseColor.rgb = mix(diffuseColor.rgb, R, clamp(F, 0., .7));`);
  }; return m;
}

/* ---------- 平面配置：方形展廳排成一圈（大廳＋每個分類一間），走道穿過每一間 ---------- */
const DIRS = [{ x: 0, z: -1, ry: 0 }, { x: 1, z: 0, ry: -HALF }, { x: 0, z: 1, ry: Math.PI }, { x: -1, z: 0, ry: HALF }]; // 北東南西；ry 讓牆的 +z 朝向室內、+x 是面向牆時的右手邊
function layout(items) {
  const cats = [...new Set(items.map(x => x.category))].map(c => ({ name: c, items: items.filter(x => x.category === c) }));
  const need = cats.length + 1; let cols = 3, rows = 2; while (2 * (cols + rows) - 4 < need) cols - rows > 0 ? rows++ : cols++; // 能容納所有展廳的最小環
  const lx = Math.floor((cols - 1) / 2), ring = []; // 從下排中間的大廳出發，順時針
  for (let x = lx; x >= 0; x--) ring.push([x, rows - 1]); for (let z = rows - 2; z >= 0; z--) ring.push([0, z]); for (let x = 1; x < cols; x++) ring.push([x, 0]); for (let z = 1; z < rows; z++) ring.push([cols - 1, z]); for (let x = cols - 2; x > lx; x--) ring.push([x, rows - 1]);
  const ox = -(cols - 1) / 2 * PITCH, oz = -(rows - 1) / 2 * PITCH, n = ring.length;
  const L = { cols, rows, origin: [ox, oz], rooms: [], works: [] };
  ring.forEach(([gx, gz], i) => {
    const c = i && cats[i - 1], p = ring[(i + n - 1) % n], q = ring[(i + 1) % n], dir = ([a, b]) => DIRS.findIndex(d => d.x === a - gx && d.z === b - gz);
    L.rooms.push({ i, no: i, gx, gz, x: ox + gx * PITCH, z: oz + gz * PITCH, name: i ? (c ? c.name : '休息區') : '大廳', items: c ? c.items : [], n: c ? c.items.length : 0, color: i ? ROOM_COLORS[(i - 1) % ROOM_COLORS.length] : LOBBY_COLOR, inD: dir(p), outD: dir(q) });
  });
  makePath(L); L.rooms.forEach(r => hangPlan(L, r)); return L;
}
function hangPlan(L, r) { // 把展品平均分到四面牆；展品多就上下兩排
  if (!r.n) return; const segs = [];
  for (let k = 0; k < 4; k++) { const d = (r.inD + k) % 4, door = d === r.inD || d === r.outD, a = -HS + .75, b = -DOOR / 2 - .6;
    if (!door) segs.push({ d, a, b: -a }); else if (k === 0) segs.push({ d, a: -b, b: -a, first: 1 }); else segs.push({ d, a, b }, { d, a: -b, b: -a }); }
  segs.push({ d: r.inD, a: -HS + .75, b: -DOOR / 2 - .6 }); // 從入口右手邊的牆開始順時針繞一圈
  const cols = two => { const out = []; let hold = null; for (const x of r.items) { if (!two || x.big) { out.push([x]); } else if (hold) { hold.push(x); hold = null; } else out.push(hold = [x]); } return out; };
  const capacity = w => segs.reduce((n, s) => n + Math.floor((s.b - s.a) / w + 1e-6), 0);
  const slotFor = n => { let w = 3.7; while (w > 1.6 && capacity(w) < n) w -= .02; return w; };
  let C = cols(false), slot = slotFor(C.length); const two = slot < 2.9; if (two) { C = cols(true); slot = slotFor(C.length); }
  segs.forEach(s => s.n = Math.floor((s.b - s.a) / slot + 1e-6)); let extra = segs.reduce((n, s) => n + s.n, 0) - C.length;
  while (extra-- > 0) segs.filter(s => s.n).sort((p, q) => (p.b - p.a) / p.n - (q.b - q.a) / q.n)[0].n--;
  let c = 0; for (const s of segs) for (let j = 0; j < s.n; j++) { const u = lerp(s.a, s.b, (j + .5) / s.n), col = C[c], w = Math.min((s.b - s.a) / s.n, 4) - .42;
    col.forEach((x, k) => { const pair = two && !x.big; L.works.push({ i: L.works.length, item: x, room: r.i, d: s.d, u, col: c, row: pair ? k : -1, y: pair ? (k ? 1.42 : 3.36) : 2.1, maxW: Math.min(w, pair ? 2.2 : 3.1), maxH: pair ? 1.32 : 2.2 }); }); c++; }
  r.cols = C.length;
}
/* 走道：穿過各展廳中心的圓角矩形；s = 沿走道前進的公尺數，s=0 在大廳入口 */
function makePath(L) {
  const X = (L.cols - 1) / 2 * PITCH, Z = (L.rows - 1) / 2 * PITCH, R = TURN_R, pts = [], step = .05, line = (x0, z0, x1, z1) => { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(d / step)); for (let i = 0; i < n; i++) pts.push([lerp(x0, x1, i / n), lerp(z0, z1, i / n)]); };
  const arc = (cx, cz, a) => { const n = Math.round(HALF * R / step); for (let i = 0; i < n; i++) { const t = a + HALF * i / n; pts.push([cx + R * Math.cos(t), cz + R * Math.sin(t)]); } };
  const x0 = L.rooms[0].x + PITCH / 2; line(x0, Z, -X + R, Z); arc(-X + R, Z - R, HALF); line(-X, Z - R, -X, -Z + R); arc(-X + R, -Z + R, Math.PI); line(-X + R, -Z, X - R, -Z); arc(X - R, -Z + R, -HALF); line(X, -Z + R, X, Z - R); arc(X - R, Z - R, 0); line(X - R, Z, x0, Z);
  const cum = [0]; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  L.len = cum[pts.length]; L.pts = pts; L.cum = cum;
  L.rooms.forEach((r, i) => { const d = DIRS[r.inD]; r.s0 = i ? sNear(L, r.x + d.x * PITCH / 2, r.z + d.z * PITCH / 2) : 0; r.sc = sNear(L, r.x, r.z); }); L.rooms.forEach((r, i) => r.s1 = i + 1 < L.rooms.length ? L.rooms[i + 1].s0 : L.len);
}
function sNear(L, x, z) { let b = 0, m = 1e9; L.pts.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < m) { m = d; b = i; } }); return L.cum[b]; }
const mod = s => ((s % lay.len) + lay.len) % lay.len;
const nearestS = (s, from) => s + Math.round((from - s) / lay.len) * lay.len;
function pathAt(s) { const L = lay, q = mod(s); let a = 0, b = L.pts.length; while (b - a > 1) { const m = (a + b) >> 1; L.cum[m] <= q ? a = m : b = m; } const p = L.pts[a], n = L.pts[(a + 1) % L.pts.length], t = (q - L.cum[a]) / (L.cum[a + 1] - L.cum[a]); return [lerp(p[0], n[0], t), lerp(p[1], n[1], t)]; }
function heading(s) { const a = pathAt(s - .9), b = pathAt(s + 1.6); return Math.atan2(b[1] - a[1], b[0] - a[0]); } // 往前多看一點，轉彎時視線先轉
const roomAt = (x, z) => lay.rooms.reduce((a, r) => Math.max(Math.abs(r.x - x), Math.abs(r.z - z)) < Math.max(Math.abs(a.x - x), Math.abs(a.z - z)) ? r : a).i;
function wallGroup(r, d, off = 0) { const g = new THREE.Group(), D = DIRS[d]; g.position.set(r.x + D.x * (HS - off), 0, r.z + D.z * (HS - off)); g.rotation.y = D.ry; return g; }
function wpos(w) { const r = lay.rooms[w.room], D = DIRS[w.d], c = Math.cos(D.ry), s = Math.sin(D.ry); return [r.x + D.x * HS + w.u * c, r.z + D.z * HS - w.u * s]; }

/* ---------- 建館 ---------- */
function textPlane(w, h, draw, scale = 220) {
  const t = canvasTex(Math.round(w * scale), Math.round(h * scale), (x, cw, ch) => { x.scale(scale, scale); draw(x, w, h); });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), basic({ map: t, transparent: true, depthWrite: false }));
}
const SCRIPT = "'PG Script','PG Serif',Georgia,serif", SERIF = "'PG Serif','Songti TC','PMingLiU',serif", SANS = "'PG Serif TC',-apple-system,'Noto Sans TC','Microsoft JhengHei',sans-serif";
function fit(x, txt, max, size, font) { do { x.font = `600 ${size}px ${font}`; size *= .95; } while (x.measureText(txt).width > max && size > .02); }
const isDark = hex => { const c = new THREE.Color(hex); return c.r * .3 + c.g * .6 + c.b * .1 < .26; };
function arch(p, hw, sp, cr, back) { // 門洞輪廓
  const rad = (hw * hw + (cr - sp) ** 2) / (2 * (cr - sp)), cy = cr - rad, th = Math.asin(hw / rad);
  if (back) { p.moveTo(hw, 0); p.lineTo(hw, sp); p.absarc(0, cy, rad, HALF - th, HALF + th, false); p.lineTo(-hw, 0); p.closePath(); } else { p.moveTo(-hw, 0); p.lineTo(-hw, sp); p.absarc(0, cy, rad, HALF + th, HALF - th, true); p.lineTo(hw, 0); }
}
function buildWall(r, d) {
  const door = d === r.inD || d === r.outD, sh = new THREE.Shape(), dw = DOOR / 2 + .1; sh.moveTo(-HS, 0);
  if (door) { sh.lineTo(-dw, 0); arch(sh, dw, SPRING, CROWN + .1); } sh.lineTo(HS, 0); sh.lineTo(HS, H); sh.lineTo(-HS, H); sh.closePath();
  const mine = lay.works.filter(w => w.room === r.i && w.d === d), seen = new Set(), lights = []; mine.forEach(w => { if (!seen.has(w.col)) { seen.add(w.col); lights.push([w.u, w.row < 0 ? 2 : 2.3]); } w.shadow = new THREE.Vector4(w.u, w.y, .5, .5); });
  if (r.i === 0 && !door) lights.push([-3.4, 2.1], [0, 2.1], [3.4, 2.1]);
  const g = wallGroup(r, d), m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 24), wallMat(r.color, lights, mine.map(w => w.shadow), r.i ? .8 : .66)); g.add(m); solids.push(m);
  const skirt = (a, b) => { const k = new THREE.Mesh(new THREE.BoxGeometry(b - a, .16, .05), basic({ map: shared.skirt })); k.position.set((a + b) / 2, .08, .02); g.add(k); };
  door ? (skirt(-HS, -DOOR / 2 - .3), skirt(DOOR / 2 + .3, HS)) : skirt(-HS, HS);
  const track = new THREE.Mesh(new THREE.BoxGeometry(SIDE - 2.4, .05, .05), basic({ color: '#2b2d2b' })); if (lights.length) { track.position.set(0, H - .03, 1.9); g.add(track); }
  lights.forEach(([u, y]) => lay.lamps.push([r, d, u, y]));
  if (door) { // 門上標示下一間展廳
    const to = lay.rooms[(r.i + (d === r.outD ? 1 : lay.rooms.length - 1)) % lay.rooms.length], dk = isDark(r.color);
    const t = textPlane(5, .95, (x, w) => { x.fillStyle = dk ? '#fff6e2' : INK; x.textAlign = 'center'; fit(x, to.name, w * .96, .4, SERIF); x.fillText(to.name, w / 2, .46); x.font = `500 .16px ${SANS}`; x.globalAlpha = .82; x.fillText(to.i ? (to.n ? `${roomNo(to.no)}　${to.n} 件展品` : roomNo(to.no)) : '回到入口', w / 2, .76); });
    t.position.set(0, 4.62, .02); g.add(t);
  } return g;
}
function doorFrame(r) { // 每間展廳出口的石造門框，穿過整道牆
  const D = DIRS[r.outD], a = DOOR / 2, o = a + .3, s = new THREE.Shape(); s.moveTo(-o, 0); arch(s, o, SPRING, CROWN + .32); s.lineTo(a, 0); s.lineTo(a, SPRING);
  const rad = (a * a + (CROWN - SPRING) ** 2) / (2 * (CROWN - SPRING)), cy = CROWN - rad, th = Math.asin(a / rad); s.absarc(0, cy, rad, HALF - th, HALF + th, false); s.lineTo(-a, 0); s.closePath();
  const T = WALL + .16, geo = new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 2, curveSegments: 32 }); geo.translate(0, 0, -T / 2);
  const n = geo.attributes.normal, p = geo.attributes.position, uv = geo.attributes.uv, col = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) { const y = p.getY(i), f = Math.abs(n.getZ(i)), k = f > .9 ? lerp(.84, 1, clamp(y / H, 0, 1)) : f > .2 ? 1 : n.getY(i) < -.5 ? .62 : .6 + .16 * clamp(y / H, 0, 1); col.fill(k, i * 3, i * 3 + 3); uv.setXY(i, (p.getX(i) + p.getZ(i)) / 2.4, y / 2.4); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); const m = new THREE.Mesh(geo, basic({ color: IVORY, vertexColors: true, map: shared.plasterMap }));
  m.position.set(r.x + D.x * PITCH / 2, 0, r.z + D.z * PITCH / 2); m.rotation.y = D.ry; solids.push(m); return m;
}
function buildCeiling(r) {
  const g = new THREE.Group(), s = new THREE.Shape([[-HS, -HS], [HS, -HS], [HS, HS], [-HS, HS]].map(p => new THREE.Vector2(...p))); s.holes.push(new THREE.Path([[-WELL, -WELL], [-WELL, WELL], [WELL, WELL], [WELL, -WELL]].map(p => new THREE.Vector2(...p))));
  const geo = new THREE.ShapeGeometry(s), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / SIDE + .5, uv.getY(i) / SIDE + .5);
  const c = new THREE.Mesh(geo, basic({ map: shared.ceil })); c.rotation.x = HALF; c.position.y = H; g.add(c);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(WELL * 2, WELL * 2), basic({ color: '#fffdf6', fog: false })); sky.rotation.x = HALF; sky.position.y = H + .7; g.add(sky);
  DIRS.forEach(D => { const w = new THREE.Mesh(new THREE.PlaneGeometry(WELL * 2, .7), basic({ map: shared.well })); w.position.set(D.x * WELL, H + .35, D.z * WELL); w.rotation.y = D.ry; g.add(w); });
  const ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(WELL * 2, .3, .08), basic({ color: '#d3cbb9' }), 5), o = new THREE.Object3D(); for (let i = 0; i < 5; i++) { o.position.set(0, H + .4, (i - 2) * WELL / 3); o.updateMatrix(); ribs.setMatrixAt(i, o.matrix); } g.add(ribs);
  g.position.set(r.x, 0, r.z); return g;
}
// 有斷面的畫框：四邊依受光方向有明暗（上亮下暗），外高內低
function frameGeo(w, h, prof) {
  const pos = [], col = [], uv = [], ix = [], lit = [1.12, .74, .5, .74]; // 上、右、下、左
  for (let k = 0; k < prof.length - 1; k++) { const [o0, z0] = prof[k], [o1, z1] = prof[k + 1], c = (o, z) => [[-w / 2 + o, h / 2 - o, z], [w / 2 - o, h / 2 - o, z], [w / 2 - o, -h / 2 + o, z], [-w / 2 + o, -h / 2 + o, z]], A = c(o0, z0), B = c(o1, z1), dz = z1 - z0, dO = o1 - o0, L = Math.hypot(dz, dO) || 1, slope = dz / L;
    for (let e = 0; e < 4; e++) { const f = (e + 1) % 4, b = pos.length / 3, q = [A[e], A[f], B[f], B[e]], l = slope >= 0 ? lit[e] : lit[(e + 2) % 4], v = lerp(.92, l, Math.abs(slope)), len = e % 2 ? h : w; q.forEach(P => { pos.push(...P); col.push(v, v, v); }); uv.push(0, k * .31, len, k * .31, len, k * .31 + L * 2, 0, k * .31 + L * 2); ix.push(b, b + 2, b + 1, b, b + 3, b + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
}
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
function hang(w) { // 照片與畫：木框＋襯紙；影片：深色螢幕框＋播放符號
  const x = w.item, ar = x.w / x.h, vid = !!x.video, mat = vid ? 0 : MAT, edge = mat + FB; let pw = w.maxW - edge * 2, ph = pw / ar; if (ph > w.maxH - edge * 2) { ph = w.maxH - edge * 2; pw = ph * ar; }
  const fw = pw + edge * 2, fh = ph + edge * 2, D = .07, g = wallGroup(lay.rooms[w.room], w.d), in_ = new THREE.Group(); in_.position.set(w.u, w.y, 0); g.add(in_);
  const add = (geo, m, z) => { const o = new THREE.Mesh(geo, m); o.position.z = z; in_.add(o); return o; };
  const fr = add(frameGeo(fw, fh, [[0, 0], [0, D - .01], [.01, D], [FB - .015, D - .006], [FB, D - .035]]), basic(vid ? { color: '#2a2c2c', vertexColors: true, side: THREE.DoubleSide } : { color: '#a9784a', map: shared.wood, vertexColors: true, side: THREE.DoubleSide }), 0);
  if (!vid) { add(new THREE.PlaneGeometry(fw - FB * 2, fh - FB * 2), basic({ color: '#f1ede3' }), D - .035); const sh = add(new THREE.PlaneGeometry(fw - FB * 2, .055), basic({ map: shared.lip, transparent: true, depthWrite: false }), D - .032); sh.position.y = fh / 2 - FB - .028; }
  const pr = add(new THREE.PlaneGeometry(pw, ph), basic({ color: vid ? '#15191a' : '#d8d2c2' }), D - .03);
  if (vid) { const k = Math.min(pw, ph) * .3; w.play = add(new THREE.PlaneGeometry(k, k), basic({ map: shared.play, transparent: true, depthWrite: false }), D - .015); }
  const light = isDark(lay.rooms[w.room].color), wd = Math.max(1.3, Math.min(w.maxW, 2)), lb = textPlane(wd, .3, (c, a) => { c.fillStyle = light ? '#fff9ec' : '#1d2a27'; fit(c, x.name, a, .11, SERIF); c.fillText(x.name, 0, .11); c.globalAlpha = .85; c.font = `.066px ${SANS}`; c.fillText(vid ? `影片　${mmss(x.seconds)}` : x.english || x.kind, 0, .225); }, 300);
  lb.position.set(Math.max(-fw / 2, -w.maxW / 2) + wd / 2, -fh / 2 - .24, .02); in_.add(lb);
  Object.assign(w, { group: g, pic: pr, pw, ph, fw, fh, hit: [fr, pr] }); fr.userData.work = pr.userData.work = w.i; w.shadow.set(w.u, w.y, fw / 2, fh / 2); w.xz = wpos(w); return g;
}
function build(items) {
  lay = layout(items); lay.lamps = []; world = new THREE.Group(); const hall = new THREE.Group(), o = new THREE.Object3D();
  for (const r of lay.rooms) {
    r.group = new THREE.Group(); for (let d = 0; d < 4; d++) r.group.add(buildWall(r, d)); r.group.add(buildCeiling(r)); hall.add(r.group, doorFrame(r));
    if (r.i) { // 展廳名稱寫在進門後最顯眼的那面牆
      const opp = (r.inD + 2) % 4, out = [0, 1, 2, 3].filter(d => d !== r.inD && d !== r.outD).sort((a, b) => (r.x * DIRS[b].x + r.z * DIRS[b].z) - (r.x * DIRS[a].x + r.z * DIRS[a].z))[0], g = wallGroup(r, opp === r.outD ? out : opp), dk = isDark(r.color);
      const t = textPlane(7, .95, (x, w) => { x.textAlign = 'center'; x.fillStyle = dk ? '#fff6e2' : '#1d2a27'; x.font = `500 .17px ${SANS}`; x.fillText(roomNo(r.no), w / 2, .2); fit(x, r.name, w, .5, SERIF); x.fillText(r.name, w / 2, .74); }, 200); t.position.set(0, 4.85, .02); g.add(t); r.group.add(g); }
    const ln = Math.hypot(r.x, r.z) || 1, corner = (r.inD + 2) % 4 !== r.outD, bx = corner ? Math.sign(r.x) * 2.2 : Math.abs(DIRS[r.inD].x) ? 0 : Math.sign(r.x) * 3.1, bz = corner ? Math.sign(r.z) * 2.2 : Math.abs(DIRS[r.inD].x) ? Math.sign(r.z) * 3.1 : 0; // 長椅放在走道外側
    if (r.i) { const b = new THREE.Group(), box = (w, h, d, y, x, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [.7, .7, 1.05, .4, .82, .82].map(k => basic({ color: new THREE.Color(c).multiplyScalar(k), map: shared.wood }))); m.position.set(x, y, 0); b.add(m); }; box(2.6, .1, .62, .44, 0, '#b48a5c'); box(.1, .4, .5, .2, -1, '#4d4a42'); box(.1, .4, .5, .2, 1, '#4d4a42'); b.position.set(r.x + bx, 0, r.z + bz); b.rotation.y = corner ? Math.PI / 4 * (Math.sign(r.x) === Math.sign(r.z) ? 1 : -1) : Math.abs(DIRS[r.inD].x) ? 0 : HALF; r.group.add(b); }
  }
  lobby(lay.rooms[0]);
  const lamps = lay.lamps, can = new THREE.InstancedMesh(new THREE.CylinderGeometry(.055, .065, .24, 12), basic({ color: '#2b2d2b' }), lamps.length), bulb = new THREE.InstancedMesh(new THREE.CircleGeometry(.05, 12), basic({ color: '#fff3d4', side: THREE.DoubleSide, fog: false }), lamps.length), up = new THREE.Vector3(0, -1, 0), fz = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3();
  lamps.forEach(([r, d, u, y], i) => { const D = DIRS[d], [x, z] = wposRaw(r, D, u), px = x - D.x * 1.9, pz = z - D.z * 1.9; dir.set(D.x * 1.9, y - H + .2, D.z * 1.9).normalize(); o.position.set(px, H - .2, pz); o.quaternion.setFromUnitVectors(up, dir); o.updateMatrix(); can.setMatrixAt(i, o.matrix); o.position.addScaledVector(dir, .125); o.quaternion.setFromUnitVectors(fz, dir); o.updateMatrix(); bulb.setMatrixAt(i, o.matrix); });
  can.frustumCulled = bulb.frustumCulled = false; hall.add(can, bulb);
  for (const w of lay.works) lay.rooms[w.room].group.add(hang(w));
  world.add(hall);
  const fw = lay.cols * PITCH, fd = lay.rows * PITCH, fl = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), floorMat()), uv = fl.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * fw / 1.8, uv.getY(i) * fd / 1.8);
  fl.rotation.x = -HALF; lay.floor = fl; world.add(fl); scene.add(world); drawPlan(); dirty = true;
}
const wposRaw = (r, D, u) => [r.x + D.x * HS + u * Math.cos(D.ry), r.z + D.z * HS - u * Math.sin(D.ry)];
function lobby(r) { // 大廳：左牆是入口主視覺，右牆是可以點的展廳指南
  const walls = [0, 1, 2, 3].filter(d => d !== r.inD && d !== r.outD).sort((a, b) => DIRS[b].z - DIRS[a].z), panel = (d, w, h, y, col, data) => { const g = wallGroup(r, d, .06), m = new THREE.Mesh(new THREE.BoxGeometry(w, h, .1), basic({ color: col })); m.position.y = y; g.translateX(d === walls[0] ? 1.6 : -1.6); Object.assign(m.userData, data); g.add(m); solids.push(m); r.group.add(g); return g; };
  const A = panel(walls[0], 5.4, 2.7, 2.35, '#3d746a', { enter: true }), t = textPlane(5.4, 2.7, (x, w) => { x.fillStyle = '#fffdf8'; x.textAlign = 'center'; x.font = `400 .62px ${SCRIPT}`; x.fillText('Art Gallery', w / 2, .95); x.font = `600 .3px ${SERIF}`; x.fillText('走進名畫，遇見同學的創作', w / 2, 1.55); x.font = `600 .2px ${SANS}`; x.fillText('點這裡開始 →', w / 2, 2.15); }); t.position.set(0, 2.35, .06); A.add(t);
  const R = lay.rooms.slice(1), h = .36 * R.length + .85, B = panel(walls[1], 5.6, h, 2.45, '#fbf6ea', { guide: h }), g = textPlane(5.6, h, x => { x.fillStyle = INK; x.font = `600 .3px ${SERIF}`; x.fillText('展廳指南', .4, .5); R.forEach((q, i) => { const y = .95 + i * .36; x.fillStyle = q.color; x.fillRect(.4, y - .17, .2, .2); x.fillStyle = INK; x.font = `600 .2px ${SERIF}`; x.fillText(`${q.no}　${q.name}`, .74, y); x.textAlign = 'right'; x.font = `500 .16px ${SANS}`; x.fillText(q.n ? `${q.n} 件` : '', 5.2, y); x.textAlign = 'left'; }); }, 200); g.position.set(0, 2.45, .06); B.add(g);
}
const guideRow = (h, y) => { const i = Math.round((h / 2 - (y - 2.45) - .88) / .36); return i >= 0 && i < lay.rooms.length - 1 ? i + 1 : 0; };

/* ---------- 圖片：只保留目前與相鄰展廳的小圖，靠近看才換成大圖 ---------- */
const here = () => roomAt(st.pose.x, st.pose.z); let aimRoom = null;
const roomGap = (a, b) => { const n = lay.rooms.length, d = Math.abs(a - b); return Math.min(d, n - d); };
function stream() {
  const h = here(), a = aimRoom ?? h; lay.rooms.forEach(r => r.gap = Math.min(roomGap(r.i, h), roomGap(r.i, a)));
  for (const w of lay.works) { const g = lay.rooms[w.room].gap; if (w.tex && g > 2) { w.tex.dispose(); w.tex = null; w.big = w.tried = false; w.pic.material.map = null; w.pic.material.color.set(w.item.video ? '#15191a' : '#d8d2c2'); w.pic.material.needsUpdate = true; } if (!w.tried && g <= 1) { w.tried = true; loadQ.push([w, false]); } }
  const f = lay.works[st.focus]; if (f && !f.big) { f.big = true; loadQ.push([f, true]); } pump();
}
function pump() {
  while (loading < 6 && loadQ.length) {
    const p = ([w, b]) => (b ? -1 : 0) + lay.rooms[w.room].gap + Math.hypot(w.xz[0] - st.pose.x, w.xz[1] - st.pose.z) / 100; loadQ.sort((a, b) => p(b) - p(a)); const [w, big] = loadQ.pop(); if (lay.rooms[w.room].gap > 1) { big ? w.big = false : w.tried = false; continue; } loading++;
    const im = new Image(); im.decoding = 'async'; im.src = big ? w.item.image : w.item.thumb;
    im.decode().then(() => { if (!big && w.big && w.tex) return; const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.needsUpdate = true; w.tex?.dispose(); w.tex = t; const m = w.pic.material; m.map = t; m.color.set('#fff'); m.needsUpdate = true; dirty = true; }).catch(() => {}).finally(() => { loading--; pump(); });
  }
}

/* ---------- 鏡頭：pose = 位置 x,y,z、水平方向 a、俯仰、畫面位移 ---------- */
const SHEET = matchMedia('(max-width:740px),(orientation:portrait) and (max-width:1000px)'), portrait = () => W < Ht;
function walkPose(s, turn = 0) { const [x, z] = pathAt(s); return { x, z, y: 1.72, a: heading(s) + turn, pitch: portrait() ? .03 : .06, oy: 0 }; }
function focusPose(w) {
  const t = Math.tan(camera.fov * Math.PI / 360), sheet = SHEET.matches, vis = Math.max((w.fh + .35) / (sheet ? .55 : .66), w.fw / (W / Ht * (sheet ? .92 : .8))), d = clamp(vis / (2 * t), 1.3, SIDE - 1.5), D = DIRS[w.d];
  return { x: w.xz[0] - D.x * d, z: w.xz[1] - D.z * d, y: w.y, a: Math.atan2(D.z, D.x), pitch: 0, oy: sheet ? .15 : .085 };
}
const look = new THREE.Vector3();
function applyPose(p) { camera.position.set(p.x, p.y, p.z); look.set(p.x + Math.cos(p.a), p.y + p.pitch, p.z + Math.sin(p.a)); camera.lookAt(look); camera.setViewOffset(W, Ht, 0, p.oy * Ht, W, Ht); camera.updateMatrixWorld(); }
const near = (a, from) => a + Math.round((from - a) / TAU) * TAU, io = t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
function glide(to, dur, then) { const from = { ...st.pose }; to.a = near(to.a, from.a); run(t => { const k = io(t), p = {}; for (const q in to) p[q] = lerp(from[q], to[q], k); return p; }, dur, then); st.glide.to = to; }
function run(fn, dur, then) { st.glide = { fn, t0: performance.now(), dur: reduce.matches ? 0 : dur * 1000, then }; st.mode = 'glide'; dirty = true; }
function travel(s, then) { // 沿走道穿過展廳
  const s0 = st.s, far = Math.abs(s - s0); if (far < .3) return then(); st.s = st.target = s; run(t => walkPose(lerp(s0, s, io(t))), Math.min(5, .9 + far * .055), then);
}
const setTurn = v => { st.turn = st.look = v; }, forward = () => Math.cos(st.look) >= -.05 ? 1 : -1; // 轉身後，往前走就是往看的方向走
const toWalk = then => glide(walkPose(st.s), .8, then), walkOn = () => { st.mode = 'walk'; };
const FOV = () => W < Ht ? 72 : 60;
function focusWork(i) {
  const w = lay.works[i]; if (!w || i === st.focus) return; const was = st.focus >= 0 || Math.abs(st.turn) > .05, from = here(); closeScreen(); setTurn(0); aimRoom = w.room; placard(w); st.focus = i; root.classList.add('focus');
  const go = () => { const to = focusPose(w), d = Math.hypot(to.x - st.pose.x, to.z - st.pose.z), a = Math.abs(near(to.a, st.pose.a) - st.pose.a); glide(to, clamp(.6 + d * .1 + a * .25, .8, 2), () => { st.mode = 'focus'; aimRoom = null; openScreen(w); }); st.s = st.target = nearestS(sNear(lay, to.x, to.z), st.s); };
  if (from === w.room) return go(); const r = lay.rooms[w.room], s = nearestS(r.sc, st.s), walk = () => travel(s, go); was ? toWalk(walk) : walk();
}
function stepBack() { if (st.focus < 0) return; closeScreen(); st.focus = -1; root.classList.remove('focus'); st.target = st.s; setTurn(near(st.pose.a - heading(st.s), 0)); glide(walkPose(st.s, st.turn), 1.15, walkOn); canvas.focus({ preventScroll: true }); }
function goRoom(i) { const was = st.focus >= 0 || Math.abs(st.turn) > .05; closeScreen(); st.focus = -1; setTurn(0); root.classList.remove('focus'); aimRoom = i; const r = lay.rooms[i], s = nearestS(i ? r.s0 + 4 : startS(), st.s), done = () => { aimRoom = null; walkOn(); }, go = () => travel(s, done); was ? toWalk(go) : go(); }
const startS = () => 1.4;
function turnAround() { if (st.focus >= 0 || st.mode !== 'walk') return; st.look += HALF; dirty = true; } // 原地右轉 90°，看身後的牆
/* d = 1 往右、-1 往左。近看時沿同一排繞著展廳四面牆走；走動時靠近右邊／左邊前方最近的一幅 */
function neighbour(w, d) { const n = lay.rooms[w.room].cols, all = lay.works.filter(x => x.room === w.room && x.col === (w.col + d + n) % n); return all.find(x => x.row === w.row) || all[all.length - 1]; }
function step(d) {
  if (st.focus >= 0) { const n = neighbour(lay.works[st.focus], d); if (n) focusWork(n.i); return; }
  const h = here(), c = Math.cos(st.pose.a), s = Math.sin(st.pose.a), rel = w => { const x = w.xz[0] - st.pose.x, z = w.xz[1] - st.pose.z; return [x * c + z * s, -x * s + z * c]; };
  const pickIn = R => lay.works.filter(w => R.includes(w.room) && w.row <= 0).map(w => [w, ...rel(w)]).filter(([, f, q]) => f > .5 && q * d > 0).sort((a, b) => Math.hypot(a[1], a[2]) - Math.hypot(b[1], b[2]))[0];
  const w = pickIn([h]) || pickIn([(h + 1) % lay.rooms.length]); if (w) focusWork(w[0].i);
}
function rowStep(up) { const w = lay.works[st.focus], n = lay.works.find(x => x.room === w.room && x.col === w.col && x.i !== w.i); if (n && (n.y > w.y) === up) focusWork(n.i); }

/* ---------- 影片：走近後，雲端播放器剛好蓋在牆上的螢幕位置 ---------- */
let screenOf = null;
function openScreen(w) { if (!w.item.video || st.focus !== w.i) return; screenOf = w; screenBox.innerHTML = PG.player(w.item); screenBox.hidden = false; placeScreen(); }
function closeScreen() { if (screenOf) { screenOf = null; screenBox.hidden = true; screenBox.innerHTML = ''; } }
const v3 = new THREE.Vector3();
function placeScreen() {
  if (!screenOf) return; const w = screenOf, P = [[-1, 1], [1, -1]].map(([a, b]) => { v3.set(a * w.pw / 2, b * w.ph / 2, 0); w.pic.localToWorld(v3); v3.project(camera); return [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * Ht]; });
  const w1 = P[1][0] - P[0][0], h1 = P[1][1] - P[0][1], k = Math.min(1, w1 / 480), f = screenBox.firstElementChild; Object.assign(f.style, { width: w1 / k + 'px', height: h1 / k + 'px', transform: `scale(${k})` }); // 雲端播放器太窄會被切掉，用較大尺寸排版再縮小
  Object.assign(screenBox.style, { left: P[0][0] + 'px', top: P[0][1] + 'px', width: P[1][0] - P[0][0] + 'px', height: P[1][1] - P[0][1] + 'px' });
}

/* ---------- 介面 ---------- */
function placard(w) {
  const x = w.item; $('mPlacard').innerHTML = `<div class="m-text"><h2>${esc(x.name)}</h2><p>${esc(x.description)}</p></div><div class="m-buttons"><button class="primary" data-detail="${x.id}">${x.video ? '放大播放' : '放大看'}</button><button class="secondary" id="mBack">回到展廳</button></div>`; $('mBack').onclick = stepBack;
}
let shownRoom = -1;
const MAPK = 34;
function caption() {
  const i = here(), r = lay.rooms[i], you = $('mYou'), p = st.pose; if (you) you.setAttribute('transform', `translate(${((p.x - lay.origin[0]) / PITCH + .5) * MAPK} ${((p.z - lay.origin[1]) / PITCH + .5) * MAPK}) rotate(${p.a * 180 / Math.PI + 90})`);
  if (i === shownRoom) return; shownRoom = i;
  $('mKicker').textContent = i ? `${roomNo(r.no)}，${r.n} 件展品` : `${lay.works.length} 件展品，${lay.rooms.length - 1} 間展廳`;
  $('mTitle').innerHTML = i ? esc(r.name) : '走進名畫，<br>遇見同學<wbr>的創作。'; $('mActions').hidden = i > 0; $('mRooms').value = i; $('mCaption').classList.toggle('short', i > 0);
  document.querySelectorAll('.m-plan .seg').forEach((e, k) => { e.classList.toggle('on', k === i); k === i ? e.setAttribute('aria-current', 'location') : e.removeAttribute('aria-current'); });
}
function drawPlan() {
  const K = MAPK, svg = $('mPlan'); svg.setAttribute('viewBox', `-5 -5 ${lay.cols * K + 10} ${lay.rows * K + 10}`); svg.style.aspectRatio = `${lay.cols * K + 10}/${lay.rows * K + 10}`;
  svg.innerHTML = lay.rooms.map((r, i) => `<rect class="seg" tabindex="0" role="button" data-room="${i}" aria-label="前往${esc(i ? roomNo(r.no) + ' ' + r.name : '大廳')}" fill="${i ? r.color : '#a99c84'}" x="${r.gx * K + 1}" y="${r.gz * K + 1}" width="${K - 2}" height="${K - 2}" rx="2"><title>${esc(i ? roomNo(r.no) + '：' + r.name : '大廳')}</title></rect>`).join('')
    + lay.rooms.map(r => { const D = DIRS[r.outD]; return `<rect class="gap" x="${(r.gx + .5 + D.x / 2) * K - (D.x ? 2 : 4)}" y="${(r.gz + .5 + D.z / 2) * K - (D.x ? 4 : 2)}" width="${D.x ? 4 : 8}" height="${D.x ? 8 : 4}"/>`; }).join('')
    + lay.rooms.map((r, i) => `<text x="${(r.gx + .5) * K}" y="${(r.gz + .5) * K}">${i ? r.no : '廳'}</text>`).join('') + '<path id="mYou" class="you" d="M0 -7L5 5.5L0 3L-5 5.5Z"/>';
  $('mRooms').innerHTML = lay.rooms.map((r, i) => `<option value="${i}">${esc(i ? r.no + '　' + r.name : '大廳')}</option>`).join(''); shownRoom = -1;
}
$('mPlan').addEventListener('click', e => { const s = e.target.closest('.seg'); if (s) goRoom(+s.dataset.room); });
$('mPlan').addEventListener('keydown', e => { const s = e.target.closest('.seg'); if (s && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); goRoom(+s.dataset.room); } });
$('mRooms').onchange = e => goRoom(+e.target.value);
$('mNext').onclick = () => step(1); $('mPrev').onclick = () => step(-1); $('mTurn').onclick = turnAround; $('mStart').onclick = () => goRoom(1);

/* ---------- 操作 ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(e) {
  const b = canvas.getBoundingClientRect(); ndc.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(ndc, camera);
  const h = ray.intersectObjects([...solids, lay.floor, ...lay.works.flatMap(w => lay.rooms[w.room].gap <= 1 ? w.hit : [])], false)[0]; if (!h) return {};
  if (h.object === lay.floor) return { floor: true }; const u = h.object.userData; return u.guide ? { room: guideRow(u.guide, h.point.y) } : u;
}
canvas.addEventListener('wheel', e => { e.preventDefault(); if (st.mode !== 'walk') return; const k = e.deltaMode === 1 ? 33 : 1; if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) st.look += clamp(e.deltaX * k, -240, 240) * .0025; else st.target += forward() * clamp(e.deltaY * k, -240, 240) * .014; dirty = true; }, { passive: false });
let drag = null;
canvas.addEventListener('pointerdown', e => { if (e.button || !lay) return; drag = { x: e.clientX, y: e.clientY, t: st.target, look: st.look, dir: forward(), id: e.pointerId, moved: false }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (!drag) { if (e.pointerType === 'mouse' && lay && st.mode !== 'glide') { const u = pick(e); canvas.classList.toggle('over', u.work !== undefined || (st.focus < 0 ? !!(u.enter || u.room) : !!u.floor)); } return; }
  if (e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) > 7) { drag.moved = true; canvas.classList.add('dragging'); drag.dead = st.focus >= 0; drag.turn = Math.abs(dx) > Math.abs(dy); }
  if (drag.moved && !drag.dead && st.mode === 'walk') { if (drag.turn) st.look = drag.look - dx * Math.min(.006, 2.4 / W); else st.target = drag.t - drag.dir * dy * (e.pointerType === 'mouse' ? .022 : .038); dirty = true; }
});
const endDrag = e => {
  if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; canvas.classList.remove('dragging');
  if (d.dead && e.type === 'pointerup') { const dx = e.clientX - d.x, dy = e.clientY - d.y; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) step(dx < 0 ? 1 : -1); else if (Math.abs(dy) > 45) rowStep(dy > 0); return; } // 近看時左右滑換隔壁，上下滑換排
  if (d.moved || e.type === 'pointercancel' || st.mode === 'glide') return;
  const u = pick(e); if (st.focus < 0 && u.enter) return goRoom(1); if (st.focus < 0 && u.room) return goRoom(u.room);
  if (u.work === undefined) { if (u.floor && st.focus >= 0) stepBack(); } else if (u.work === st.focus) PG.detail(lay.works[u.work].item); else focusWork(u.work);
};
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
addEventListener('keydown', e => {
  if (!active || !lay || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') return stepBack(); if (e.target.closest('.m-placard,input,textarea,select')) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); if (st.mode !== 'glide') step(e.key === 'ArrowRight' ? 1 : -1); }
  if (/^[ad]$/i.test(e.key) && st.mode === 'walk') { st.look += (/d/i.test(e.key) ? 1 : -1) * .3; dirty = true; }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); if (st.focus >= 0 && st.mode === 'focus') rowStep(e.key === 'ArrowUp'); else if (st.mode === 'walk') { st.target += forward() * (e.key === 'ArrowUp' ? 1 : -1) * 1.3; dirty = true; } }
});

function draw() { // 先把展廳上下顛倒畫進貼圖當倒影，再畫正常畫面
  lay.rooms.forEach(r => r.group.visible = r.gap <= 3); lay.floor.visible = false; world.scale.y = -1; world.updateMatrixWorld(true); renderer.setRenderTarget(reflect); renderer.render(scene, camera);
  renderer.setRenderTarget(null); lay.floor.visible = true; world.scale.y = 1; world.updateMatrixWorld(true); renderer.render(scene, camera);
}
/* ---------- 迴圈：只有畫面有變才重畫 ---------- */
let last = 0;
function tick(now) {
  if (!active) return; requestAnimationFrame(tick); const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
  if (st.glide) { const g = st.glide, t = g.dur ? clamp((now - g.t0) / g.dur, 0, 1) : 1; st.pose = { ...st.pose, ...g.fn(t) }; dirty = true; if (t >= 1) { st.glide = null; g.then(); } }
  else if (st.mode === 'walk') { const d = st.target - st.s, q = st.look - st.turn; if (Math.abs(d) > 1e-3 || Math.abs(q) > 1e-4) { st.s = reduce.matches ? st.target : st.s + d * (1 - Math.exp(-dt / .36)); st.turn = reduce.matches ? st.look : st.turn + q * (1 - Math.exp(-dt / .12)); st.pose = walkPose(st.s, st.turn); dirty = true; } }
  if (!dirty) return; dirty = false; stream(); applyPose(st.pose); draw(); caption(); placeScreen();
}
function resize() {
  if (!renderer) return; const w = root.clientWidth, h = root.clientHeight; if (!w || !h) return; W = w; Ht = h;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(W, Ht, false); renderer.getDrawingBufferSize(resPx); reflect.setSize(Math.ceil(resPx.x / 2), Math.ceil(resPx.y / 2)); camera.aspect = W / Ht; camera.fov = FOV(); camera.updateProjectionMatrix();
  if (lay && st.pose) { if (!st.glide) st.pose = st.focus >= 0 ? focusPose(lay.works[st.focus]) : walkPose(st.s, st.turn); else if (st.focus >= 0 && st.glide.to) Object.assign(st.glide.to, focusPose(lay.works[st.focus]), { a: st.glide.to.a }); } dirty = true;
}
async function show() {
  if (started) return; started = true; const items = PG.items();
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch { veil.textContent = '這個瀏覽器無法顯示 3D 展廳，請改用新版 Chrome、Safari 或 Edge。'; return; }
  scene = new THREE.Scene(); scene.background = new THREE.Color('#efe8d9'); scene.fog = new THREE.Fog('#e6ddca', 22, 80); camera = new THREE.PerspectiveCamera(60, 1, .1, 120);
  reflect = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); makeShared();
  try { const words = items.map(x => x.name + x.category + x.english + x.kind).join('') + '第一二三四五六七八九十展廳件品回到入口大指南影片走進名畫，遇見同學的創作點這裡開始休息區 Art Gallery 0123456789:→'; await Promise.race([Promise.all(["'PG Serif'", "'PG Serif TC'", "'PG Script'"].map(f => document.fonts.load('600 40px ' + f, words))), new Promise(r => setTimeout(r, 4000))]); } catch {}
  build(items); st.s = st.target = startS(); resize(); st.pose = walkPose(st.s - .9); new ResizeObserver(resize).observe(root); active = true; glide(walkPose(st.s), 1.8, walkOn);
  veil.classList.add('off'); last = performance.now(); requestAnimationFrame(tick);
}
addEventListener('pg:ready', show); if (PG.ready) show();
if (/[?&]debug/.test(location.search)) window.MUSEUM = { st, cam: camera, get lay() { return lay; }, focusWork, goRoom, get info() { return renderer.info.render; } }; // 測試用
