import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  CHART, METER, chartPaper, concreteTexture, folderTexture, glowTexture, gritTexture, meterTexture, plateTexture, woodTexture,
} from './textures.js';

const STEP = 1 / 60;
const SAMPLES = 220;
const FLOOR = -7.5;
const LIVE = 1;

/**
 * The interrogation room never moves, so it is rendered once into a picture (`room`).
 * Each frame draws that picture plus the few moving parts on the LIVE layer. Those use unlit
 * materials only: fewer shaders to compile at startup, and cheap to draw.
 * One unit is about 10 cm, the table top is y = 0.
 */
export async function createScene(canvas, label) {
  await Promise.all(['700 40px Oswald', "700 40px 'Courier Prime'"].map((f) => document.fonts.load(f)));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: devicePixelRatio < 2 });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // the room is static: shadows are rendered once
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  renderer.setClearColor(0x060708);
  renderer.autoClear = false;
  scene.fog = new THREE.Fog(0x060708, 17, 44);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio(), 0.04).texture;
  scene.environmentIntensity = 0.24;
  pmrem.dispose();

  const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const live = (object) => object.traverse((o) => o.layers.set(LIVE));
  const std = (options) => new THREE.MeshStandardMaterial(options);
  const flat = (options) => new THREE.MeshBasicMaterial(options);

  const grit = gritTexture();
  const oak = woodTexture([38, 20, 11], [128, 78, 44], 4, 3);
  const walnut = woodTexture([44, 20, 9], [142, 76, 36], 1, 9);
  const mat = {
    enamel: std({ color: 0x4a564a, metalness: 0.4, roughness: 0.42, bumpMap: grit(1.3), bumpScale: 0.22 }),
    black: std({ color: 0x15161a, metalness: 0.5, roughness: 0.42 }),
    chrome: std({ color: 0xb9b6ac, metalness: 1, roughness: 0.24 }),
    steel: std({ color: 0x6b6a66, metalness: 0.9, roughness: 0.42 }),
    brass: std({ color: 0xb58a3e, metalness: 1, roughness: 0.34 }),
    walnut: std({ map: walnut(0.22, 0.22), roughness: 0.5 }),
    rubber: std({ color: 0x0c0c0d, roughness: 0.75 }),
  };

  // Room
  const floor = add(scene, new THREE.PlaneGeometry(60, 40), std({ map: concreteTexture(false)(5, 3.5), roughness: 0.82 }), 0, FLOOR, 0);
  floor.rotation.x = -Math.PI / 2;
  add(scene, new THREE.PlaneGeometry(60, 30), std({ map: concreteTexture(true)(7, 3.5), roughness: 0.95 }), 0, FLOOR + 15, -13);

  // Table
  add(scene, new RoundedBoxGeometry(19, 0.5, 9, 3, 0.08), std({ map: oak(2.2, 1.6), roughness: 0.5 }), 0, -0.25, 0);
  for (const x of [-8.6, 8.6]) for (const z of [-3.6, 3.6]) add(scene, new THREE.BoxGeometry(0.6, 7, 0.6), mat.walnut, x, -4, z);

  // Polygraph: side profile (z, y) pulled across x
  const device = new THREE.Group();
  scene.add(device);
  const slab = (grow, depth, material, x) => {
    const outline = [
      [-2.1 - grow, 0], [2.1 + grow, 0], [2.1 + grow, 0.75 + grow],
      [-0.5 + grow, 1.9 + grow], [-0.95 + grow, 4 + grow], [-2.1 - grow, 4 + grow],
    ];
    const geo = new THREE.ExtrudeGeometry(
      new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y))),
      { depth, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 },
    );
    geo.translate(0, 0, -depth / 2);
    geo.rotateY(-Math.PI / 2);
    add(device, geo, material, x);
  };
  slab(-0.05, 6, mat.enamel, 0);
  slab(0.08, 0.2, mat.walnut, -3.16);
  slab(0.08, 0.2, mat.walnut, 3.16);

  // Upper panel with the meter
  const riser = new THREE.Group();
  riser.position.set(0, 2.95, -0.725);
  riser.rotation.x = -Math.atan2(0.45, 2.1);
  device.add(riser);

  const face = meterTexture();
  add(riser, new THREE.PlaneGeometry(METER.w, METER.h), flat({ map: face, color: 0xcdbca4 }), 0, 0.03, 0.05).castShadow = false;
  const bezel = roundedRect(new THREE.Shape(), METER.w + 0.26, METER.h + 0.24, 0.16);
  bezel.holes.push(roundedRect(new THREE.Path(), METER.w - 0.04, METER.h - 0.04, 0.09));
  add(riser, new THREE.ExtrudeGeometry(bezel, { depth: 0.14, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }), mat.black, 0, 0.03, 0.02);

  const needle = new THREE.Group();
  needle.position.set(0, 0.03 + METER.pivotY, 0.1);
  riser.add(needle);
  const tip = METER.radius + 0.05;
  const blade = new THREE.ShapeGeometry(new THREE.Shape([[-0.028, -0.16], [0.028, -0.16], [0.007, tip], [-0.007, tip]].map(([x, y]) => new THREE.Vector2(x, y))));
  add(needle, blade, new THREE.MeshBasicMaterial({ color: 0x0d0a08 })).castShadow = false;
  add(needle, blade, new THREE.MeshBasicMaterial({ color: 0x3a2508, transparent: true, opacity: 0.28 }), 0.035, -0.03, -0.03).castShadow = false;
  add(needle, new THREE.CircleGeometry(0.13, 28), flat({ color: 0x77736a }), 0, 0, 0.04);
  add(needle, new THREE.CircleGeometry(0.1, 28), flat({ color: 0xa39e92 }), 0, 0, 0.05);
  const glass = add(riser, new THREE.PlaneGeometry(METER.w, METER.h), flat({ transparent: true, opacity: 0.025 }), 0, 0.03, 0.17);
  glass.castShadow = glass.receiveShadow = false;
  live(needle);
  live(glass);

  const knob = (x, y, r, turn) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0.04);
    g.rotation.x = Math.PI / 2;
    riser.add(g);
    add(g, new THREE.CylinderGeometry(r * 1.25, r * 1.3, 0.05, 32), mat.chrome);
    add(g, new THREE.CylinderGeometry(r * 0.86, r, 0.3, 28), mat.black, 0, 0.15);
    add(g, new THREE.BoxGeometry(0.035, 0.02, r * 0.8), std({ color: 0xe8dcc0 }), Math.sin(turn) * r * 0.42, 0.31, -Math.cos(turn) * r * 0.42).rotation.y = -turn;
  };
  knob(-2.3, 0.45, 0.27, -0.7);
  knob(-2.3, -0.45, 0.27, 0.9);
  knob(2.3, -0.45, 0.27, 0.3);

  const halo = glowTexture();
  const lamp = (x, color) => {
    add(riser, new THREE.CylinderGeometry(0.17, 0.19, 0.08, 24), mat.chrome, x, 0.5, 0.05).rotation.x = Math.PI / 2;
    add(riser, new THREE.SphereGeometry(0.13, 20, 14), std({ color: new THREE.Color(color).multiplyScalar(0.3), roughness: 0.25 }), x, 0.5, 0.12);
    const glow = add(riser, new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshBasicMaterial({ map: halo, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), x, 0.5, 0.3);
    live(glow);
    return glow;
  };
  const lamps = { calm: lamp(2.08, 0x35d46c), spike: lamp(2.54, 0xff3526) };

  // Sloped desk with the chart paper and three pens
  const desk = new THREE.Group();
  desk.position.set(0, 1.325, 0.8);
  desk.rotation.x = -Math.atan2(2.6, 1.15);
  device.add(desk);

  const paper = chartPaper(SAMPLES);
  const chartX = -0.4;
  const chartY = 0.2;
  add(desk, new RoundedBoxGeometry(CHART.w + 0.34, CHART.h + 0.2, 0.1, 2, 0.04), mat.black, chartX, chartY, 0);
  live(add(desk, new THREE.PlaneGeometry(CHART.w, CHART.h), flat({ map: paper.tex, color: 0xd2c4ac }), chartX, chartY, 0.056));
  for (const side of [-1, 1]) add(desk, new THREE.CylinderGeometry(0.11, 0.11, CHART.h + 0.1, 20), mat.chrome, chartX + side * (CHART.w / 2 + 0.1), chartY, 0.06);

  const ARM = 1.15;
  const tipX = chartX - CHART.w / 2 + CHART.penU * CHART.w;
  const penBase = [0, 0.64, -0.64];
  const pens = penBase.map((y, k) => {
    const g = new THREE.Group();
    g.position.set(tipX + ARM, chartY + y, 0.15);
    desk.add(g);
    add(g, new THREE.BoxGeometry(ARM, k ? 0.024 : 0.04, 0.02), flat({ color: k ? 0x4a4843 : 0x7d5518 }), -ARM / 2, 0, 0.03);
    add(g, new THREE.ConeGeometry(0.035, 0.12, 10), flat({ color: 0x0a0908 }), -ARM, 0, -0.02).rotation.x = -Math.PI / 2;
    live(g);
    add(desk, new THREE.CylinderGeometry(0.1, 0.12, 0.26, 20), mat.steel, tipX + ARM + 0.06, chartY + y, 0.12).rotation.x = Math.PI / 2;
    return g;
  });

  for (let i = 0; i < 5; i++) {
    const x = -2.4 + i * 0.42;
    const flip = i % 2 ? 1 : -1;
    add(desk, new THREE.CylinderGeometry(0.1, 0.1, 0.05, 18), mat.chrome, x, -1.12, 0.02).rotation.x = Math.PI / 2;
    add(desk, new THREE.CylinderGeometry(0.045, 0.028, 0.26, 12), mat.chrome, x, -1.12 + flip * 0.05, 0.14).rotation.x = Math.PI / 2 - flip * 0.45;
  }
  add(desk, new RoundedBoxGeometry(1.6, 0.28, 0.04, 2, 0.02), mat.brass, 1.7, -1.12, 0.02);
  add(desk, new THREE.PlaneGeometry(1.5, 0.2), flat({ map: plateTexture('POLYGRAPH NO. 5'), transparent: true }), 1.7, -1.12, 0.045).castShadow = false;

  // Sensor leads running off across the table
  const lead = (points) => add(scene, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 70, 0.065, 8), mat.rubber);
  lead([[3.2, 0.5, 0.6], [3.9, 0.35, 0.9], [4.6, 0.08, 1.8], [4.2, 0.08, 3], [5.4, 0.08, 3.4], [7.4, 0.08, 2.2]]);
  lead([[3.2, 0.5, 0.2], [4.1, 0.3, 0.2], [5.1, 0.08, 1], [5.6, 0.08, 2.2], [7, 0.08, 2.9], [8.2, 0.08, 2]]);
  add(scene, new RoundedBoxGeometry(0.9, 0.28, 0.4, 3, 0.1), mat.black, 7.6, 0.15, 2.15);
  add(scene, new RoundedBoxGeometry(0.9, 0.28, 0.4, 3, 0.1), mat.black, 8.4, 0.15, 1.95);

  // Case folder
  const folderEdge = std({ color: 0x9a7b4a, roughness: 0.9 });
  const folderTop = std({ map: folderTexture(label), roughness: 0.9 });
  add(scene, new THREE.BoxGeometry(2.9, 0.14, 3.9), [folderEdge, folderEdge, folderTop, folderEdge, folderEdge, folderEdge], -5.6, 0.07, 1.7).rotation.y = 0.28;

  const rod = (parent, from, to, r, material) => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const m = add(parent, new THREE.CylinderGeometry(r, r, a.distanceTo(b), 12), material);
    m.position.lerpVectors(a, b, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  };

  // Desk lamp
  add(scene, new THREE.CylinderGeometry(0.95, 1.05, 0.22, 40), mat.black, -6, 0.11, -2);
  rod(scene, [-6, 0.2, -2], [-6.7, 3.2, -2.3], 0.075, mat.brass);
  rod(scene, [-6.7, 3.2, -2.3], [-4.9, 5.2, -1.7], 0.075, mat.brass);
  const shade = new THREE.Group();
  shade.position.set(-4.75, 5, -1.6);
  shade.rotation.z = 0.5;
  scene.add(shade);
  add(shade, new THREE.CylinderGeometry(0.28, 0.95, 0.95, 36, 1, true), std({ color: 0x1d3a2c, metalness: 0.4, roughness: 0.35 }));
  add(shade, new THREE.SphereGeometry(0.26, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffdf9e }), 0, -0.22).castShadow = false;
  const warm = new THREE.PointLight(0xffa64d, 26, 13, 2);
  warm.position.set(-4.5, 4.3, -1.3);
  scene.add(warm);

  // Film camera on a tripod in the corner
  const tripod = new THREE.Group();
  tripod.position.set(6, FLOOR, -9.5);
  tripod.rotation.y = -0.5;
  scene.add(tripod);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    rod(tripod, [0, 9.6, 0], [Math.cos(a) * 2.7, 0, Math.sin(a) * 2.7], 0.1, mat.steel);
  }
  add(tripod, new RoundedBoxGeometry(1.1, 1.5, 2, 3, 0.1), mat.black, 0, 10.5, 0);
  for (const z of [-0.6, 0.65]) add(tripod, new THREE.CylinderGeometry(0.66, 0.66, 0.36, 32), mat.steel, 0, 11.85, z).rotation.z = Math.PI / 2;
  add(tripod, new THREE.CylinderGeometry(0.32, 0.42, 1, 24), mat.chrome, 0, 10.6, 1.4).rotation.x = Math.PI / 2;

  // Light: one hard source from above, cold rim from behind, faint fill on the front
  const key = new THREE.SpotLight(0xffe0b0, 820, 40, 0.4, 0.75, 2);
  key.position.set(1.2, 15, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 6;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 3;
  scene.add(key);
  const rim = new THREE.SpotLight(0x86a9c9, 420, 40, 0.7, 0.8, 2);
  rim.position.set(7, 8, -10);
  scene.add(rim);
  const back = new THREE.SpotLight(0x8fa6b5, 95, 30, 0.6, 1, 2);
  back.position.set(3, 13, -5);
  back.target.position.set(6, 1, -13);
  scene.add(back, back.target);
  const fill = new THREE.DirectionalLight(0xcdd6df, 0.2);
  fill.position.set(-2, 5, 12);
  scene.add(fill);

  // Visible beam
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 5.4, 15, 48, 1, true),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 n; varying vec3 v; varying float h;
        void main() { h = uv.y; n = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); v = -p.xyz; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec3 n; varying vec3 v; varying float h;
        void main() { float edge = pow(abs(dot(normalize(n), normalize(v))), 2.6); gl_FragColor = vec4(vec3(1., .86, .64) * edge * (.006 + .06 * h), 1.); }`,
    }),
  );
  beam.position.set(0.5, 7.5, 1.2);
  scene.add(beam);

  const dustPos = Float32Array.from({ length: 90 * 3 }, (_, i) => (i % 3 === 1 ? Math.random() * 10 : (Math.random() - 0.5) * 9));
  const dustGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffe2b4, size: 0.035, transparent: true, opacity: 0.4, depthWrite: false }));
  live(dust);
  scene.add(dust);

  // Camera: the device always fits the free area the card leaves on screen.
  // Panning and zooming only change the view rectangle, measured in units on the plane through
  // the focus point. That is why the pre-rendered room can be reused for every view.
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 6.4, 13.2);
  const focus = new THREE.Vector3(0, 1.9, 0);
  camera.lookAt(focus);
  const distance = camera.position.distanceTo(focus);
  const frame = { left: 0, top: 0, right: innerWidth, bottom: innerHeight / 2 };
  const view = { ppu: 0, x: 0, y: 0 }; // pixels per unit, screen position of the focus point
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const rectOf = ({ ppu, x, y }) => ({ l: -x / ppu, r: (innerWidth - x) / ppu, t: y / ppu, b: (y - innerHeight) / ppu });
  const pointCamera = ({ l, r, t, b }) => {
    const near = 1;
    const s = near / distance;
    camera.projectionMatrix.makePerspective(l * s, r * s, t * s, b * s, near, 70);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  };

  const room = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  let covered = null; // view rectangle the room picture shows, plus its sharpness in ppu
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { map: { value: room.texture }, offset: { value: new THREE.Vector2() }, scale: { value: new THREE.Vector2() } },
      vertexShader: 'uniform vec2 offset; uniform vec2 scale; varying vec2 p; void main() { p = offset + uv * scale; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D map; varying vec2 p;
        void main() { gl_FragColor = vec4(texture2D(map, p).rgb, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }),
  );
  backdrop.frustumCulled = false;
  live(backdrop);

  const goalFor = ({ left, top, right, bottom }) => ({
    ppu: Math.min((right - left) / 7.1, (bottom - top) / 5.3),
    x: (left + right) / 2,
    y: (top + bottom) / 2,
  });

  // Covers both the smallest and the largest area the card can leave free, so that nothing has to
  // be re-rendered (and no frame dropped) while the needle swings
  const roomyStart = () => {
    const [small, large] = [0.36, 0.88].map((part) => goalFor({ ...frame, bottom: Math.max(frame.top + 1, innerHeight * part) }));
    const [a, b] = [small, large].map(rectOf);
    return { l: Math.min(a.l, b.l), r: Math.max(a.r, b.r), t: Math.max(a.t, b.t), b: Math.min(a.b, b.b), ppu: large.ppu, fresh: true };
  };

  // Re-renders the room only if the wanted view shows more, or needs it sharper, than the picture has
  const coverRoom = (goal) => {
    const g = rectOf(goal);
    const c = covered ?? roomyStart();
    if (!c.fresh && g.l >= c.l && g.r <= c.r && g.t <= c.t && g.b >= c.b && goal.ppu <= c.ppu * 1.02) return;
    const pad = (g.t - g.b) * 0.08;
    covered = {
      l: Math.min(g.l, c.l), r: Math.max(g.r, c.r), t: Math.max(g.t + pad, c.t), b: Math.min(g.b - pad, c.b),
      ppu: Math.max(goal.ppu, c.ppu),
    };
    const w = covered.r - covered.l;
    const h = covered.t - covered.b;
    // At most 3 megapixels, to stay within phone memory
    const density = Math.min(covered.ppu * renderer.getPixelRatio(), Math.sqrt(3e6 / (w * h)));
    room.setSize(Math.ceil(w * density), Math.ceil(h * density));
    camera.layers.set(0);
    pointCamera(covered);
    renderer.setRenderTarget(room);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
  };

  const draw = (dt) => {
    const goal = goalFor(frame);
    if (view.ppu === 0) Object.assign(view, goal);
    coverRoom(goal);
    const k = still ? 1 : 1 - Math.exp(-dt * 5.5);
    for (const axis in view) view[axis] += (goal[axis] - view[axis]) * k;
    const v = rectOf(view);
    const w = covered.r - covered.l;
    const h = covered.t - covered.b;
    backdrop.material.uniforms.offset.value.set((v.l - covered.l) / w, (v.b - covered.b) / h);
    backdrop.material.uniforms.scale.value.set((v.r - v.l) / w, (v.t - v.b) / h);
    camera.layers.set(LIVE);
    pointCamera(v);
    renderer.clear();
    renderer.render(backdrop, camera);
    renderer.render(scene, camera);
  };

  // Signal: what the machine "measures"
  let mode = 'idle';
  let modeTime = 0;
  let clock = 0;
  let scrolled = 0;
  let drawn = 0;
  let value = 0.4;
  let velocity = 0;
  const history = Array.from({ length: SAMPLES }, () => [...penBase]);
  const wobble = (f) => (Math.sin(clock * f) + Math.sin(clock * f * 1.73 + 1.3) + Math.sin(clock * f * 2.91 + 4.1)) / 3;
  const signals = {
    idle: () => [0.42 + wobble(7) * 0.07, wobble(13) * 0.1],
    tense: () => [0.46 + wobble(19) * 0.13, wobble(24) * 0.17],
    calm: () => [0.11 + wobble(2) * 0.008, Math.sin(clock * 3.2) * 0.025],
    spike: () => [
      0.93 - 0.05 * Math.abs(wobble(17)),
      Math.sin(clock * 23) * (0.5 + 0.12 * wobble(9)) * Math.max(0.16, 1 - modeTime / 2.6),
    ],
  };

  const tick = () => {
    clock += STEP;
    modeTime += STEP;
    const [target, main] = signals[mode]();
    velocity += (130 * (target - value) - 8.5 * velocity) * STEP;
    value += velocity * STEP;
    // Mechanical stops at both ends of the scale
    if (value < 0 || value > 1) {
      value = THREE.MathUtils.clamp(value, 0, 1);
      velocity *= -0.35;
    }
    const last = history[SAMPLES - 1][0];
    const next = last + (main - last) * 0.55;
    const pulse = Math.max(0, Math.sin(clock * (mode === 'spike' ? 11 : 7))) ** 8;
    history.push([next, penBase[1] + Math.sin(clock * 2.1) * 0.06, penBase[2] + pulse * 0.1]);
    history.shift();
    scrolled++;
  };

  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight, false);
    covered = null;
    view.ppu = 0;
  };
  addEventListener('resize', resize);
  // Phones may drop the graphics context while the app is in the background
  canvas.addEventListener('webglcontextrestored', () => {
    covered = null;
    renderer.shadowMap.needsUpdate = true;
  });
  resize();

  // Compile in the background: the card is already playable meanwhile
  renderer.setRenderTarget(room);
  const compiled = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  await compiled;

  let before = performance.now();
  let backlog = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - before) / 1000, 0.1);
    before = now;
    backlog += dt;
    for (; backlog >= STEP; backlog -= STEP) tick();
    // The chart is the most expensive moving part: 30 redraws per second are enough
    if (scrolled - drawn >= 2) {
      paper.draw(history, scrolled);
      drawn = scrolled;
    }
    needle.rotation.z = THREE.MathUtils.lerp(METER.swing, -METER.swing, value);
    pens.forEach((pen, k) => { pen.rotation.z = -Math.asin((history[SAMPLES - 1][k] - penBase[k]) / ARM); });
    const blinkOff = mode === 'spike' && modeTime < 2 && Math.sin(modeTime * 12) < -0.3;
    for (const name in lamps) {
      lamps[name].visible = mode === name && !blinkOff;
    }
    dust.rotation.y = clock * 0.012;
    dust.position.y = Math.sin(clock * 0.1) * 0.3;
    draw(dt);
  });

  return {
    /** 'idle' | 'tense' | 'calm' (true statement) | 'spike' (false statement) */
    setMode(next) {
      mode = next;
      modeTime = 0;
    },
    setLabel(next) {
      if (next === label) return;
      label = next;
      folderTop.map.dispose();
      folderTop.map = folderTexture(label);
      covered = null;
    },
    setFrame(rect) {
      Object.assign(frame, rect);
    },
  };
}

// What the metal reflects: a dark room with a few light panels
function studio() {
  const s = new THREE.Scene();
  const box = new THREE.BoxGeometry();
  const panel = (level, position, size) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(level), side: THREE.DoubleSide }));
    m.position.set(...position);
    m.scale.set(...size);
    s.add(m);
  };
  panel(0.12, [0, 0, 0], [20, 14, 20]);
  panel(9, [0, 6.5, 1], [5, 0.2, 5]);
  panel(3, [-9, 2, 4], [0.2, 5, 3]);
  panel(2, [9, 3, -3], [0.2, 4, 5]);
  panel(1.2, [2, 2, 9], [6, 3, 0.2]);
  return s;
}

function roundedRect(path, w, h, r) {
  const x = w / 2;
  const y = h / 2;
  path.moveTo(-x + r, -y);
  path.lineTo(x - r, -y);
  path.quadraticCurveTo(x, -y, x, -y + r);
  path.lineTo(x, y - r);
  path.quadraticCurveTo(x, y, x - r, y);
  path.lineTo(-x + r, y);
  path.quadraticCurveTo(-x, y, -x, y - r);
  path.lineTo(-x, -y + r);
  path.quadraticCurveTo(-x, -y, -x + r, -y);
  return path;
}
