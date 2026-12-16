// The six "places" you can visit. Every texture is generated in code, so there are no image files.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2;

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

let spriteTex;
function glowTexture() {
  if (spriteTex) return spriteTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.2, 'rgba(255,255,255,0.8)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  spriteTex = new THREE.CanvasTexture(c);
  return spriteTex;
}

function makePoints(positions, colors, size, extra = {}) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size,
    map: glowTexture(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    ...extra,
  });
  return new THREE.Points(geo, mat);
}

function glow(color, scale, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  s.scale.setScalar(scale);
  return s;
}

function atmosphere(radius, color, power = 3) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { glowColor: { value: new THREE.Color(color) }, power: { value: power } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal; varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 glowColor; uniform float power;
      varying vec3 vNormal; varying vec3 vView;
      void main() {
        float f = pow(1.0 - abs(dot(vNormal, vView)), power);
        gl_FragColor = vec4(glowColor * f * 1.8, f);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 64), mat);
}

/* ------------------------------------------------------------------ */
/* Procedural planet textures (3D value noise sampled on the sphere,   */
/* so there is no seam and no pinching at the poles)                   */
/* ------------------------------------------------------------------ */

function hash3(x, y, z, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(s, 951274213);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
const fade = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

function noise(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz, s);
  return mix(
    mix(mix(c(0, 0, 0), c(1, 0, 0), u), mix(c(0, 1, 0), c(1, 1, 0), u), v),
    mix(mix(c(0, 0, 1), c(1, 0, 1), u), mix(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}

function fbm(x, y, z, s, octaves = 5) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x * freq, y * freq, z * freq, s + i * 17);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function palette(stops, t) {
  t = Math.min(0.9999, Math.max(0, t)) * (stops.length - 1);
  const i = Math.floor(t), f = t - i;
  const a = stops[i], b = stops[i + 1];
  return [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f)];
}

function sphereTexture(w, h, shade) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let py = 0; py < h; py++) {
    const lat = (0.5 - (py + 0.5) / h) * Math.PI;
    const cy = Math.sin(lat), r = Math.cos(lat);
    for (let px = 0; px < w; px++) {
      const lon = ((px + 0.5) / w) * TAU;
      const col = shade(r * Math.cos(lon), cy, r * Math.sin(lon));
      const k = (py * w + px) * 4;
      img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2];
      img.data[k + 3] = col.length > 3 ? col[3] : 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function banded(stops, bands, warp, seed) {
  return (x, y, z) => {
    const n = fbm(x * 3, y * 3, z * 3, seed);
    const t = 0.5 + 0.5 * Math.sin(y * bands + n * warp) * (0.75 + 0.25 * fbm(x * 9, y * 30, z * 9, seed + 5, 3));
    return palette(stops, t);
  };
}

const SHADERS = {
  sun: (x, y, z) => {
    const t = 0.65 * fbm(x * 4, y * 4, z * 4, 1) + 0.35 * fbm(x * 14, y * 14, z * 14, 2, 3);
    return palette([[255, 110, 20], [255, 170, 50], [255, 235, 160]], t * 1.6 - 0.3);
  },
  mercury: (x, y, z) => palette([[70, 66, 62], [150, 140, 130], [185, 175, 165]], fbm(x * 6, y * 6, z * 6, 3)),
  moon: (x, y, z) => {
    const maria = fbm(x * 2, y * 2, z * 2, 41) > 0.55 ? 0.65 : 1;
    return palette([[60, 60, 64], [150, 150, 152], [205, 205, 205]], fbm(x * 8, y * 8, z * 8, 42) * maria);
  },
  venus: (x, y, z) => {
    const wv = fbm(x * 2, y * 2, z * 2, 4) * 2;
    return palette([[180, 120, 60], [225, 180, 110], [245, 220, 170]], fbm(x * 2 + wv, y * 6, z * 2 + wv, 5));
  },
  earth: (x, y, z) => {
    const n = fbm(x * 2.2, y * 2.2, z * 2.2, 7, 6);
    if (Math.abs(y) > 0.9 - n * 0.12) return [235, 242, 250];
    if (n > 0.53) {
      const dry = fbm(x * 5, y * 5, z * 5, 8);
      const desert = Math.abs(y) < 0.45 && dry > 0.55;
      return desert
        ? palette([[190, 160, 100], [220, 195, 140]], (n - 0.53) * 4)
        : palette([[40, 100, 45], [90, 120, 60], [120, 105, 80]], (n - 0.53) * 4);
    }
    return palette([[8, 22, 70], [16, 50, 120], [40, 110, 175]], Math.pow(n / 0.53, 3));
  },
  clouds: (x, y, z) => {
    const n = fbm(x * 3 + fbm(x * 2, y * 2, z * 2, 9) * 1.5, y * 5, z * 3, 10, 6);
    const a = Math.max(0, (n - 0.56) * 2.6);
    return [255, 255, 255, Math.min(1, a) * 255];
  },
  mars: (x, y, z) => {
    if (Math.abs(y) > 0.94) return [240, 235, 230];
    return palette([[110, 45, 22], [180, 85, 40], [215, 135, 85]], fbm(x * 4, y * 4, z * 4, 11));
  },
  jupiter: banded([[140, 95, 65], [215, 180, 140], [240, 228, 205], [190, 130, 85], [230, 205, 170]], 16, 3, 12),
  saturn: banded([[175, 145, 100], [225, 200, 150], [240, 225, 185], [200, 170, 120]], 12, 1.6, 13),
  uranus: banded([[140, 205, 215], [175, 228, 235], [160, 215, 225]], 6, 0.8, 14),
  neptune: banded([[30, 55, 160], [60, 110, 220], [45, 80, 190], [90, 140, 235]], 8, 1.4, 15),
};

const texCache = {};
const tex = (name, w = 512, h = 256) => (texCache[name] ??= sphereTexture(w, h, SHADERS[name]));

function planet(radius, texName, segments = 48, size) {
  const t = size ? tex(texName, size[0], size[1]) : tex(texName);
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, segments, segments),
    new THREE.MeshStandardMaterial({ map: t, roughness: 1, metalness: 0 }),
  );
}

/* ------------------------------------------------------------------ */
/* Background starfield (always visible)                               */
/* ------------------------------------------------------------------ */

export function makeStarfield(count = 9000) {
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const r = rand(600, 1400), th = Math.random() * TAU, ph = Math.acos(2 * Math.random() - 1);
    pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3);
    c.setHSL(rand(0.55, 0.68), rand(0.2, 0.6), rand(0.5, 0.95));
    col.set([c.r, c.g, c.b], i * 3);
  }
  const stars = makePoints(pos, col, 5);
  stars.name = 'starfield';
  return stars;
}

/* ------------------------------------------------------------------ */
/* 0 ✊  Black hole                                                     */
/* ------------------------------------------------------------------ */

function blackHole() {
  const group = new THREE.Group();
  group.rotation.x = 0.28;

  const N = 26000;
  const radius = new Float32Array(N), angle = new Float32Array(N), height = new Float32Array(N);
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const stops = [[1, 0.97, 0.9], [1, 0.75, 0.35], [0.95, 0.35, 0.1], [0.45, 0.08, 0.05]];
  for (let i = 0; i < N; i++) {
    const r = 8 + Math.pow(Math.random(), 2.2) * 32;
    radius[i] = r;
    angle[i] = Math.random() * TAU;
    height[i] = gauss() * 0.25 * (r / 10);
    const c = palette(stops, (r - 8) / 32 + rand(-0.05, 0.05));
    const b = rand(0.5, 1);
    col.set([c[0] * b, c[1] * b, c[2] * b], i * 3);
  }
  const disk = makePoints(pos, col, 0.35, { opacity: 0.55 });
  group.add(disk);

  // Event horizon: plain black, it hides the disk behind it.
  group.add(new THREE.Mesh(new THREE.SphereGeometry(6.2, 64, 64), new THREE.MeshBasicMaterial({ color: 0x000000 })));

  // Photon ring: a thin bright ring that always faces the camera.
  const rc = document.createElement('canvas');
  rc.width = rc.height = 256;
  const g = rc.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, 'rgba(0,0,0,0)');
  grd.addColorStop(0.36, 'rgba(0,0,0,0)');
  grd.addColorStop(0.4, 'rgba(255,220,170,1)');
  grd.addColorStop(0.46, 'rgba(255,140,60,0.35)');
  grd.addColorStop(1, 'rgba(255,90,30,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const ring = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(rc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  ring.scale.setScalar(32);
  group.add(ring);

  // Relativistic jets.
  const J = 3000;
  const jetPos = new Float32Array(J * 3), jetCol = new Float32Array(J * 3), jetSpeed = new Float32Array(J);
  for (let i = 0; i < J; i++) {
    const y = Math.random() * 60 * (i % 2 ? 1 : -1);
    const spread = 0.4 + Math.abs(y) * 0.05;
    jetPos.set([gauss() * spread, y, gauss() * spread], i * 3);
    jetCol.set([0.35, 0.55, 1], i * 3);
    jetSpeed[i] = rand(12, 25);
  }
  const jets = makePoints(jetPos, jetCol, 0.5, { opacity: 0.6 });
  group.add(jets);

  return {
    group,
    title: 'Black Hole',
    subtitle: 'Where gravity wins.',
    facts: [
      'Light that crosses the event horizon can never escape.',
      'Its disk of gas orbits close to light speed and heats to millions of degrees.',
      'Jets of particles shoot out from its poles.',
    ],
    camDist: 75,
    bloom: 0.75,
    update(dt) {
      const p = disk.geometry.attributes.position.array;
      for (let i = 0; i < N; i++) {
        angle[i] += dt * 22 / Math.pow(radius[i], 1.5); // inner gas orbits faster (Kepler)
        p[i * 3] = Math.cos(angle[i]) * radius[i];
        p[i * 3 + 1] = height[i];
        p[i * 3 + 2] = Math.sin(angle[i]) * radius[i];
      }
      disk.geometry.attributes.position.needsUpdate = true;

      const jp = jets.geometry.attributes.position.array;
      for (let i = 0; i < J; i++) {
        const dir = i % 2 ? 1 : -1;
        jp[i * 3 + 1] += dir * jetSpeed[i] * dt;
        if (Math.abs(jp[i * 3 + 1]) > 60) jp[i * 3 + 1] = dir * 6;
      }
      jets.geometry.attributes.position.needsUpdate = true;
    },
  };
}

/* ------------------------------------------------------------------ */
/* 1 ☝️  Solar system                                                  */
/* ------------------------------------------------------------------ */

function solarSystem() {
  const group = new THREE.Group();

  const sunMat = new THREE.MeshBasicMaterial({ map: tex('sun') });
  sunMat.color.setScalar(1.5);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(5, 64, 64), sunMat);
  group.add(sun, glow(0xffa040, 34, 0.9));
  const light = new THREE.PointLight(0xffffff, 3.2, 0, 0);
  group.add(light);

  const planets = [
    ['mercury', 0.5, 9, 1.6],
    ['venus', 0.9, 12.5, 1.2],
    ['earth', 1.0, 16.5, 1.0],
    ['mars', 0.7, 20.5, 0.8],
    ['jupiter', 2.6, 33, 0.43],
    ['saturn', 2.2, 42, 0.32],
    ['uranus', 1.5, 50, 0.23],
    ['neptune', 1.45, 57, 0.18],
  ];
  const orbits = [];
  for (const [name, r, d, speed] of planets) {
    const pivot = new THREE.Object3D();
    pivot.rotation.y = Math.random() * TAU;
    const mesh = planet(r, name);
    mesh.position.x = d;
    pivot.add(mesh);

    if (name === 'saturn') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r * 1.3, r * 2.3, 64),
        new THREE.MeshBasicMaterial({ color: 0xd8c49a, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }),
      );
      ring.rotation.x = -Math.PI / 2 + 0.45;
      mesh.add(ring);
    }
    if (name === 'earth') {
      const moonPivot = new THREE.Object3D();
      const moon = planet(0.27, 'moon', 24);
      moon.position.x = 2;
      moonPivot.add(moon);
      mesh.add(moonPivot);
      orbits.push({ pivot: moonPivot, speed: 4, mesh: moon });
    }

    const pts = [];
    for (let i = 0; i <= 160; i++) pts.push(new THREE.Vector3(Math.cos(i / 160 * TAU) * d, 0, Math.sin(i / 160 * TAU) * d));
    group.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x3a4a7a, transparent: true, opacity: 0.45 }),
    ));
    group.add(pivot);
    orbits.push({ pivot, speed, mesh });
  }

  // Asteroid belt between Mars and Jupiter.
  const A = 5000;
  const ap = new Float32Array(A * 3), ac = new Float32Array(A * 3);
  for (let i = 0; i < A; i++) {
    const r = rand(24, 28.5), a = Math.random() * TAU;
    ap.set([Math.cos(a) * r, gauss() * 0.4, Math.sin(a) * r], i * 3);
    const b = rand(0.25, 0.55);
    ac.set([b, b * 0.9, b * 0.8], i * 3);
  }
  const belt = makePoints(ap, ac, 0.3);
  group.add(belt);

  return {
    group,
    title: 'Solar System',
    subtitle: 'Our home: one star and eight planets.',
    facts: [
      'The Sun holds 99.8% of all the mass in the solar system.',
      'Inner planets go round faster: Mercury takes 88 days, Neptune 165 years.',
      'Sizes and distances here are not to scale.',
    ],
    camDist: 100,
    bloom: 1.0,
    update(dt) {
      sun.rotation.y += dt * 0.05;
      belt.rotation.y += dt * 0.02;
      for (const o of orbits) {
        o.pivot.rotation.y += dt * o.speed * 0.35;
        o.mesh.rotation.y += dt * 0.6;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* 2 ✌️  Earth and Moon                                                */
/* ------------------------------------------------------------------ */

function earthAndMoon() {
  const group = new THREE.Group();
  const sunLight = new THREE.DirectionalLight(0xffffff, 2.6);
  sunLight.position.set(60, 20, 40);
  group.add(sunLight);

  const tilt = new THREE.Object3D();
  tilt.rotation.z = 0.41; // 23.4 degrees
  group.add(tilt);

  const earth = planet(10, 'earth', 96, [1024, 512]);
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(10.15, 96, 96),
    new THREE.MeshStandardMaterial({ map: tex('clouds', 1024, 512), transparent: true, depthWrite: false }),
  );
  tilt.add(earth, clouds, atmosphere(10.7, 0x4da6ff, 2.5));

  const moonPivot = new THREE.Object3D();
  moonPivot.rotation.x = 0.09;
  const moon = planet(2.7, 'moon', 64);
  moon.position.x = 32;
  moonPivot.add(moon);
  group.add(moonPivot);

  return {
    group,
    title: 'Earth & Moon',
    subtitle: 'The pale blue dot.',
    facts: [
      'About 71% of Earth’s surface is ocean.',
      'The Moon is drifting away from Earth by about 3.8 cm a year.',
      'Earth’s 23.4° tilt is what gives us seasons.',
    ],
    camDist: 42,
    bloom: 0.55,
    update(dt) {
      earth.rotation.y += dt * 0.12;
      clouds.rotation.y += dt * 0.15;
      moonPivot.rotation.y += dt * 0.12;
      moon.rotation.y += dt * 0.12;
    },
  };
}

/* ------------------------------------------------------------------ */
/* 3  Saturn                                                           */
/* ------------------------------------------------------------------ */

function saturn() {
  const group = new THREE.Group();
  const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.8);
  sunLight.position.set(-50, 25, 40);
  group.add(sunLight);

  const tilt = new THREE.Object3D();
  tilt.rotation.z = 0.47;
  tilt.rotation.x = 0.15;
  group.add(tilt);

  const body = planet(9, 'saturn', 96, [1024, 512]);
  tilt.add(body);

  const N = 45000;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    let r;
    do { r = rand(12, 24); } while (r > 18.6 && r < 19.5); // the Cassini division
    const a = Math.random() * TAU;
    pos.set([Math.cos(a) * r, gauss() * 0.06, Math.sin(a) * r], i * 3);
    const band = 0.55 + 0.45 * Math.sin(r * 2.6) * Math.sin(r * 0.9);
    const b = band * rand(0.6, 1) * (r < 14 ? 0.45 : 1);
    col.set([0.9 * b, 0.78 * b, 0.58 * b], i * 3);
  }
  const rings = makePoints(pos, col, 0.22, { opacity: 0.85 });
  tilt.add(rings);

  const titanPivot = new THREE.Object3D();
  const titan = planet(0.9, 'venus', 32);
  titan.position.x = 34;
  titanPivot.add(titan);
  tilt.add(titanPivot);

  return {
    group,
    title: 'Saturn',
    subtitle: 'The ringed giant.',
    facts: [
      'Its rings are billions of chunks of ice, some as small as dust.',
      'Saturn is less dense than water: it would float in a big enough bathtub.',
      'A day on Saturn lasts only about 10.7 hours.',
    ],
    camDist: 58,
    bloom: 0.6,
    update(dt) {
      body.rotation.y += dt * 0.15;
      rings.rotation.y += dt * 0.04;
      titanPivot.rotation.y += dt * 0.15;
    },
  };
}

/* ------------------------------------------------------------------ */
/* 4  Nebula                                                           */
/* ------------------------------------------------------------------ */

function nebula() {
  const group = new THREE.Group();
  const cloud = new THREE.Group();
  group.add(cloud);
  const palettes = [
    [0.95, 0.25, 0.55], [0.2, 0.75, 0.85], [1.0, 0.55, 0.2], [0.55, 0.3, 1.0], [0.9, 0.3, 0.8],
  ];
  const clumps = Array.from({ length: 14 }, (_, i) => ({
    c: new THREE.Vector3(gauss() * 40, gauss() * 18, gauss() * 40),
    s: rand(8, 18),
    col: palettes[i % palettes.length],
  }));

  const N = 4000;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const k = clumps[i % clumps.length];
    pos.set([k.c.x + gauss() * k.s, k.c.y + gauss() * k.s * 0.6, k.c.z + gauss() * k.s], i * 3);
    const b = rand(0.5, 1);
    col.set([k.col[0] * b, k.col[1] * b, k.col[2] * b], i * 3);
  }
  const gas = makePoints(pos, col, 13, { opacity: 0.03 });
  cloud.add(gas);

  const S = 4000;
  const sp = new Float32Array(S * 3), sc = new Float32Array(S * 3);
  for (let i = 0; i < S; i++) {
    const k = clumps[i % clumps.length];
    sp.set([k.c.x + gauss() * k.s * 1.3, k.c.y + gauss() * k.s, k.c.z + gauss() * k.s * 1.3], i * 3);
    const hot = Math.random() < 0.15;
    sc.set(hot ? [0.7, 0.85, 1] : [1, 0.95, 0.85], i * 3);
  }
  cloud.add(makePoints(sp, sc, 0.7));

  // A few newborn stars, very bright.
  for (let i = 0; i < 6; i++) {
    const s = glow(0xbfd8ff, rand(6, 12));
    s.position.copy(clumps[i].c);
    cloud.add(s);
  }

  return {
    group,
    title: 'Nebula',
    subtitle: 'A cloud where stars are born.',
    facts: [
      'Nebulae are giant clouds of hydrogen, helium and dust.',
      'Gravity pulls the gas into clumps that ignite as new stars.',
      'The colours come from different gases glowing: hydrogen red, oxygen teal.',
    ],
    camDist: 95,
    bloom: 0.5,
    update(dt) {
      cloud.rotation.y += dt * 0.03;
    },
  };
}

/* ------------------------------------------------------------------ */
/* 5 🖐️  Spiral galaxy                                                 */
/* ------------------------------------------------------------------ */

function spiralGalaxy() {
  const group = new THREE.Group();
  group.rotation.x = 0.2;
  const disk = new THREE.Group();
  group.add(disk);

  const N = 80000, R = 60, ARMS = 4;
  const inner = new THREE.Color('#ffcf8a'), outer = new THREE.Color('#4f6cff'), pink = new THREE.Color('#ff5fa2');
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const c = new THREE.Color();
  const scatter = (r) => Math.pow(Math.random(), 3) * (Math.random() < 0.5 ? 1 : -1) * (2 + 0.22 * r);
  for (let i = 0; i < N; i++) {
    const r = Math.pow(Math.random(), 1.5) * R;
    const a = ((i % ARMS) / ARMS) * TAU + (r / R) * 3.6;
    pos.set([
      Math.cos(a) * r + scatter(r),
      scatter(r) * 0.35 * (1 - (r / R) * 0.6),
      Math.sin(a) * r + scatter(r),
    ], i * 3);
    c.copy(inner).lerp(outer, Math.min(1, r / (R * 0.8)));
    if (r > 12 && Math.random() < 0.035) c.copy(pink);
    col.set([c.r, c.g, c.b], i * 3);
  }
  disk.add(makePoints(pos, col, 0.55));

  // Soft dust glow along the arms.
  const D = 3000;
  const dp = new Float32Array(D * 3), dc = new Float32Array(D * 3);
  for (let i = 0; i < D; i++) {
    const r = Math.pow(Math.random(), 1.2) * R * 0.9;
    const a = ((i % ARMS) / ARMS) * TAU + (r / R) * 3.6;
    dp.set([Math.cos(a) * r + gauss() * 3, gauss() * 0.8, Math.sin(a) * r + gauss() * 3], i * 3);
    c.copy(inner).lerp(outer, r / R);
    dc.set([c.r, c.g, c.b], i * 3);
  }
  disk.add(makePoints(dp, dc, 7, { opacity: 0.06 }));
  disk.add(glow(0xffd29a, 26));

  return {
    group,
    title: 'Spiral Galaxy',
    subtitle: 'A city of hundreds of billions of stars.',
    facts: [
      'Our Milky Way is about 100,000 light-years across.',
      'The Sun takes about 230 million years to go once around it.',
      'A supermassive black hole sits at the centre.',
    ],
    camDist: 115,
    bloom: 0.9,
    update(dt) {
      disk.rotation.y += dt * 0.06;
    },
  };
}

/** Index = number of fingers held up. */
export function buildScenes() {
  return [blackHole(), solarSystem(), earthAndMoon(), saturn(), nebula(), spiralGalaxy()];
}
