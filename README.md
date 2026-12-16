# Hand Galaxy: a gesture-controlled universe

Explore space with your hand. A webcam tracks your hand in real time, and the number of
fingers you hold up takes you to a different place in the universe, rendered in 3D in the browser.

**Live demo:** https://darshitaliya.github.io/hand-galaxy/ (allow camera access, then hold up fingers)

![The six scenes](preview.png)

| Gesture | Place |
|---|---|
| ✊ Fist | Black hole: spinning accretion disk and jets |
| ☝️ 1 finger | Solar system: Sun, 8 planets, asteroid belt |
| ✌️ 2 fingers | Earth & Moon: clouds, atmosphere glow, axial tilt |
| 3 fingers | Saturn: particle rings with the Cassini division |
| 4 fingers | Nebula: glowing gas clouds and newborn stars |
| 🖐️ Open palm | Spiral galaxy: 80,000 stars in 4 arms |

- **Move your hand** left, right, up or down to orbit the camera.
- **Bring your hand closer** to the webcam to zoom in; move it away to zoom out.
- No webcam? Press **0–5**, drag to orbit, scroll to zoom.

## Run it

It must be served over `http://localhost` (browsers allow the webcam only on localhost or HTTPS):

```bash
cd hand-galaxy
python3 -m http.server 8000
```

Then open http://localhost:8000 in Chrome or Edge and click **Start with camera**.

To share it online, push the folder to GitHub and turn on GitHub Pages (it is a static site, no build step).

## How it works

```
Webcam ─► MediaPipe Hand Landmarker ─► 21 hand points ─► finger count + palm position/size
                                                              │
                         Stabilizer (same count for 7 frames) ▼
                                         Three.js scene switch + camera orbit/zoom ─► Bloom ─► screen
```

1. **Hand tracking** (`js/gestures.js`): Google's MediaPipe Hand Landmarker runs in the browser
   (WebAssembly + GPU) and returns 21 3D landmarks per frame.
2. **Gesture recognition**: a finger counts as raised when its tip is clearly farther from the wrist
   than its middle joint. Distances are used instead of "tip is above joint", so it works with the
   hand tilted. The thumb is raised when its tip is far from the base of the little finger.
3. **Stabilizing**: the count must stay the same for 7 frames in a row before the scene changes,
   so brief misreads while you move your fingers don't flicker.
4. **Camera control**: palm centre → orbit angles; palm size (wrist to middle knuckle) → zoom, with
   exponential smoothing so motion feels steady.
5. **Rendering** (`js/scenes.js`): Three.js with an Unreal Bloom pass. All planet textures are made
   in code from 3D fractal noise sampled on the sphere (no image files, no seams). The black hole's
   disk follows Kepler's law, so inner gas orbits faster.

## Project structure

```
index.html       page, UI, and CDN import map
style.css        HUD styling
js/main.js       renderer, game loop, transitions, camera, webcam wiring
js/gestures.js   MediaPipe setup, finger counting, stabilizer, landmark drawing
js/scenes.js     the six 3D scenes and procedural textures
```

## Tech

JavaScript (ES modules) · MediaPipe Tasks Vision · Three.js · WebGL · GLSL shaders

## For your CV

> **Hand Galaxy: gesture-controlled 3D universe** (JavaScript, MediaPipe, Three.js, WebGL)
> - Built a real-time computer vision app that recognises hand gestures from a webcam with MediaPipe's
>   21-point hand landmark model and uses them to move between six interactive 3D space scenes.
> - Designed a rotation-tolerant finger-counting method using landmark distances, with a
>   7-frame temporal filter that removes flicker between gestures.
> - Rendered 150k+ particles at interactive frame rates with Three.js, procedural noise textures,
>   custom GLSL atmosphere shaders and bloom post-processing; runs fully in the browser.

## Ideas to extend it

- Two hands: pinch with the second hand to grab and spin a planet.
- Swipe gesture to go to the next planet in the solar system.
- Use MediaPipe's Gesture Recognizer model, or train your own classifier on the landmarks.
- Add a Python + OpenCV version that sends gestures to the page over WebSockets.
