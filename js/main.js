import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildScenes, makeStarfield } from './scenes.js';
import { createHandTracker, countFingers, palmSize, palmCenter, Stabilizer, drawHand } from './gestures.js';

const $ = (id) => document.getElementById(id);
const GESTURE_NAMES = ['✊ Fist', '☝️ 1 finger', '✌️ 2 fingers', '3 fingers', '4 fingers', '🖐️ Open palm'];

/* ---------- renderer ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000004);
scene.add(new THREE.AmbientLight(0xffffff, 0.06));
const starfield = makeStarfield();
scene.add(starfield);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 5000);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 1, 0.6, 0.12);
composer.addPass(bloom);
composer.addPass(new OutputPass());

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

/* ---------- the six places (built after first paint so the page shows up fast) ---------- */
let SCENES = [];
let current = -1, previous = -1, switchedAt = -10;
const SWITCH_TIME = 1.3;

function setScene(i) {
  if (i === current || !SCENES[i]) return;
  if (previous >= 0 && previous !== i) SCENES[previous].group.visible = false;
  previous = current;
  current = i;
  switchedAt = clock.elapsedTime;
  SCENES[i].group.visible = true;
  SCENES[i].group.scale.setScalar(0.001);

  const card = $('title-card');
  card.classList.add('swap');
  setTimeout(() => {
    const s = SCENES[i];
    $('scene-gesture').textContent = GESTURE_NAMES[i];
    $('scene-title').textContent = s.title;
    $('scene-sub').textContent = s.subtitle;
    $('scene-facts').replaceChildren(...s.facts.map((f) => Object.assign(document.createElement('li'), { textContent: f })));
    card.classList.remove('swap');
  }, 250);
  document.querySelectorAll('#legend li').forEach((li) => li.classList.toggle('active', +li.dataset.scene === i));
}

/* ---------- camera control ---------- */
const view = { yaw: 0, pitch: 0.45, zoom: 1, dist: 120 };
const target = { yaw: 0, pitch: 0.45, zoom: 1 };
let handSeenAt = -10;

addEventListener('keydown', (e) => {
  if (e.key >= '0' && e.key <= '5') setScene(+e.key);
});
addEventListener('pointermove', (e) => {
  if (tracker && clock.elapsedTime - handSeenAt < 1.5) return; // the hand is in charge
  if (e.buttons !== 1) return;
  target.yaw -= e.movementX * 0.005;
  target.pitch = THREE.MathUtils.clamp(target.pitch + e.movementY * 0.005, -1.2, 1.2);
});
addEventListener('wheel', (e) => {
  target.zoom = THREE.MathUtils.clamp(target.zoom * (1 + e.deltaY * 0.001), 0.35, 2);
});

/* ---------- hand tracking ---------- */
const video = $('webcam');
const overlay = $('overlay');
const octx = overlay.getContext('2d');
let tracker = null;
let lastVideoTime = -1;
const stabilizer = new Stabilizer(7);
let yawBase = 0; // lets the scene keep its slow spin when you take your hand away

async function startCamera() {
  const status = $('status');
  status.textContent = 'Starting camera…';
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 640, height: 480, facingMode: 'user' }, audio: false,
  });
  video.srcObject = stream;
  await video.play();
  $('cam-panel').hidden = false;
  status.textContent = 'Loading hand-tracking model…';
  tracker = await createHandTracker();
  status.textContent = 'Hand tracking on. Number keys 0–5 also work.';
}

function trackHand(t) {
  if (!tracker || video.readyState < 2 || video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;

  if (overlay.width !== video.videoWidth) {
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
  }
  const result = tracker.detectForVideo(video, performance.now());
  octx.clearRect(0, 0, overlay.width, overlay.height);

  const lm = result.landmarks?.[0];
  if (!lm) {
    stabilizer.push(null);
    $('gesture-readout').textContent = 'Show your hand';
    return;
  }
  handSeenAt = t;
  drawHand(octx, lm);

  const fingers = countFingers(lm);
  $('gesture-readout').textContent = `${GESTURE_NAMES[fingers]}  →  ${SCENES[fingers].title}`;
  const stable = stabilizer.push(fingers);
  if (stable !== null) setScene(stable);

  // Hand position orbits the camera. The image is mirrored, so flip x to match what you see.
  const c = palmCenter(lm);
  target.yaw = yawBase + (0.5 - (1 - c.x)) * Math.PI * 1.4;
  target.pitch = THREE.MathUtils.clamp(0.45 + (c.y - 0.5) * 1.8, -1.1, 1.2);
  // Hand closer to the camera = bigger palm = zoom in.
  target.zoom = THREE.MathUtils.clamp(0.17 / palmSize(lm), 0.4, 1.9);
}

/* ---------- loop ---------- */
const clock = new THREE.Clock();
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  trackHand(t);

  // With no hand in view, drift slowly around the scene.
  if (t - handSeenAt > 1.5) {
    yawBase += dt * 0.08;
    target.yaw += dt * 0.08;
  }

  // Transition: the old place shrinks away while the new one grows in with a twist.
  const p = Math.min(1, (t - switchedAt) / SWITCH_TIME);
  const e = ease(p);
  if (current >= 0) {
    const g = SCENES[current].group;
    g.scale.setScalar(Math.max(0.001, e));
    g.rotation.y = (1 - e) * -2.5;
    bloom.strength = THREE.MathUtils.lerp(bloom.strength, SCENES[current].bloom, 0.05);
  }
  if (previous >= 0) {
    const g = SCENES[previous].group;
    g.scale.setScalar(Math.max(0.001, 1 - e) * (1 + e * 0.5));
    if (p >= 1) g.visible = false;
  }
  // The starfield streaks past during a switch, like a jump to light speed.
  starfield.scale.setScalar(1 - Math.sin(p * Math.PI) * 0.35);

  for (const s of SCENES) if (s.group.visible) s.update(dt, t);

  // Smoothly follow the targets.
  const k = 1 - Math.exp(-dt * 4);
  view.yaw += (target.yaw - view.yaw) * k;
  view.pitch += (target.pitch - view.pitch) * k;
  view.zoom += (target.zoom - view.zoom) * k;
  if (current >= 0) view.dist += (SCENES[current].camDist - view.dist) * k;
  const d = view.dist * view.zoom;
  camera.position.set(
    d * Math.cos(view.pitch) * Math.sin(view.yaw),
    d * Math.sin(view.pitch),
    d * Math.cos(view.pitch) * Math.cos(view.yaw),
  );
  camera.lookAt(0, 0, 0);

  composer.render();
}
animate();

/* ---------- start-up ---------- */
requestAnimationFrame(() => setTimeout(() => {
  SCENES = buildScenes();
  for (const s of SCENES) {
    s.group.visible = false;
    scene.add(s.group);
  }
  setScene(5);

  const camBtn = $('btn-camera'), keyBtn = $('btn-nocam');
  camBtn.textContent = 'Start with camera';
  camBtn.disabled = keyBtn.disabled = false;

  const begin = () => {
    $('start-screen').classList.add('gone');
    $('hud').hidden = false;
  };
  camBtn.onclick = async () => {
    begin();
    try {
      await startCamera();
    } catch (err) {
      console.error(err);
      $('status').textContent = 'Camera unavailable: use number keys 0–5, drag to orbit, scroll to zoom.';
    }
  };
  keyBtn.onclick = () => {
    begin();
    $('status').textContent = 'Number keys 0–5 change place. Drag to orbit, scroll to zoom.';
  };
}, 50));
