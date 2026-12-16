// Hand tracking with MediaPipe, plus the rules that turn 21 hand landmarks into a gesture.
import { FilesetResolver, HandLandmarker, DrawingUtils } from '@mediapipe/tasks-vision';

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export async function createHandTracker() {
  const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numHands: 2, // two hands = zoom
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  });
  try {
    return await HandLandmarker.createFromOptions(fileset, options('GPU'));
  } catch {
    // Some machines can't run the GPU path; the CPU path is slower but works everywhere.
    return HandLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

// Landmark indices: 0 wrist, 1-4 thumb, 5-8 index, 9-12 middle, 13-16 ring, 17-20 pinky.
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Count raised fingers. Distance-based, so it works whatever way the hand is rotated:
 * a finger is raised when its tip is clearly farther from the wrist than its middle joint.
 */
export function countFingers(lm) {
  const wrist = lm[0];
  let count = 0;
  for (const [tip, pip] of [[8, 6], [12, 10], [16, 14], [20, 18]]) {
    if (dist(lm[tip], wrist) > dist(lm[pip], wrist) * 1.1) count++;
  }
  // Thumb: raised when its tip sits well away from the base of the little finger.
  if (dist(lm[4], lm[17]) > dist(lm[2], lm[17]) * 1.25) count++;
  return count;
}

/** Wrist to middle-finger knuckle: grows as the hand moves toward the camera. */
export const palmSize = (lm) => dist(lm[0], lm[9]);

export function palmCenter(lm) {
  const ids = [0, 5, 9, 13, 17];
  let x = 0, y = 0;
  for (const i of ids) { x += lm[i].x; y += lm[i].y; }
  return { x: x / ids.length, y: y / ids.length };
}

/** Reports a value only after it has been seen for `frames` frames in a row, which stops flicker. */
export class Stabilizer {
  constructor(frames = 7) {
    this.frames = frames;
    this.last = null;
    this.seen = 0;
    this.stable = null;
  }
  push(value) {
    if (value === this.last) this.seen++;
    else { this.last = value; this.seen = 1; }
    if (this.seen >= this.frames && value !== this.stable) {
      this.stable = value;
      return value;
    }
    return null;
  }
}

/**
 * Spots a quick sideways flick of the hand. Feed it the mirrored palm x (0 = your left, 1 = your right).
 * Returns -1 for a flick to the left, +1 for a flick to the right, 0 otherwise.
 * Slow movement (used for orbiting) never counts: the hand must cross 20% of the frame within about a third of a second.
 */
export class SwipeDetector {
  constructor({ window = 0.35, distance = 0.2, cooldown = 0.7 } = {}) {
    Object.assign(this, { window, distance, cooldown });
    this.history = [];
    this.blockedUntil = 0;
  }
  push(t, x) {
    this.history.push({ t, x });
    while (this.history.length && t - this.history[0].t > this.window) this.history.shift();
    if (t < this.blockedUntil || this.history.length < 2) return 0;
    const dx = x - this.history[0].x;
    if (Math.abs(dx) < this.distance) return 0;
    this.blockedUntil = t + this.cooldown;
    this.history = [];
    return Math.sign(dx);
  }
  reset() {
    this.history = [];
  }
}

let drawer = null;
export function drawHand(ctx, lm) {
  drawer ??= new DrawingUtils(ctx);
  drawer.drawConnectors(lm, HandLandmarker.HAND_CONNECTIONS, { color: '#8fb4ff', lineWidth: 3 });
  drawer.drawLandmarks(lm, { color: '#ffffff', fillColor: '#ff7ab6', radius: 3, lineWidth: 1 });
}
