# Hand Galaxy: a gesture-controlled universe

Explore space with your hand. A webcam tracks your hand in real time, and the number of
fingers you hold up takes you to a different place in the universe, rendered in 3D in the browser.

**Live demo:** https://darshitaliya.github.io/hand-galaxy/ (allow camera access, then hold up fingers)

![The six scenes](preview.png)

| Gesture | Place |
|---|---|
| ✊ Fist | Black hole: spinning accretion disk and jets |
| ☝️ 1 finger | Solar system: Sun, 8 planets, asteroid belt |
| ✌️ 2 fingers | Planet explorer: 13 worlds, **swipe** to go through them |
| 3 fingers | Binary stars: two suns with planets orbiting both |
| 4 fingers | Nebula: glowing gas clouds and newborn stars |
| 🖐️ Open palm | Spiral galaxy: 80,000 stars in 4 arms |

**Planet explorer worlds:** the Sun, Mercury, Venus, Earth, the Moon, Mars, Jupiter (with the Great Red Spot),
Saturn, Uranus, Neptune, Pluto, and two real exoplanets: the lava world 55 Cancri e and the possible ocean world Kepler-22b.

![The 13 worlds of the planet explorer](planets.png)

| Other gestures | What it does |
|---|---|
| 👋 Quick swipe left / right (in the planet explorer) | Next / previous planet |
| 🙌 Two hands: move apart / together | Zoom in / zoom out |
| Move one hand slowly | Orbit the camera around the scene |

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
4. **Swipe detection**: the palm's horizontal position is kept for the last ~0.35 s; if it crossed
   more than 20% of the frame in that time it is a swipe (slow movement only orbits the camera).
   A short cool-down stops one swipe from counting twice.
5. **Two-hand zoom**: when two hands are visible, the distance between the palms sets the zoom,
   relative to where they started, and finger counting pauses so zooming never changes the scene.
6. **Camera control**: palm centre → orbit angles, with exponential smoothing so motion feels steady.
7. **Rendering** (`js/scenes.js`): Three.js with an Unreal Bloom pass. All planet textures are made
   in code from 3D fractal noise sampled on the sphere (no image files, no seams). The black hole's
   disk follows Kepler's law, so inner gas orbits faster.

## Project structure

```
index.html       page, UI, and CDN import map
style.css        HUD styling
js/main.js       renderer, game loop, transitions, camera, webcam wiring
js/gestures.js   MediaPipe setup, finger counting, stabilizer, swipe detector, landmark drawing
js/scenes.js     the six 3D scenes and procedural textures
```

## Tech

JavaScript (ES modules) · MediaPipe Tasks Vision · Three.js · WebGL · GLSL shaders

## For your CV

> **Hand Galaxy: gesture-controlled 3D universe** (JavaScript, MediaPipe, Three.js, WebGL)
> - Built a real-time computer vision app that recognises hand gestures from a webcam with MediaPipe's
>   21-point hand landmark model: finger counting, swipes and two-hand pinch-to-zoom, used to explore
>   six 3D space scenes and 13 planets and exoplanets.
> - Designed a rotation-tolerant finger-counting method using landmark distances, with a
>   7-frame temporal filter that removes flicker between gestures.
> - Rendered 150k+ particles at interactive frame rates with Three.js, procedural noise textures,
>   custom GLSL atmosphere shaders and bloom post-processing; runs fully in the browser.

## Ideas to extend it

- Grab gesture to spin a planet by hand.
- Use MediaPipe's Gesture Recognizer model, or train your own classifier on the landmarks.
- Add a Python + OpenCV version that sends gestures to the page over WebSockets.
