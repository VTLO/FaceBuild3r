<p align="center">
  <img src="assets/banner.webp" alt="FaceBuild3r: the blank 3D head as clay, wireframe and X-ray" width="100%">
</p>

<p align="center">
  <a href="assets/guide.mp4" title="FaceBuild3r walkthrough"><img src="assets/guide.webp" width="640" alt="Animated walkthrough of FaceBuild3r"></a>
</p>

# FACEBUILD3R_

**FaceBuild3r** is an offline 3D head studio: build your own face from a guided selfie or photos, or generate one, add hair, give it an expression, pose it, animate it and export it.
It runs as an **Android app** and as a **web app**, with no server, no account and no network.
It is built on Google's [GNM Head](https://github.com/google/GNM) statistical model.

| Platform | Download |
|---|---|
| Android 10+ | [`FaceBuild3r-android.apk`](downloads/FaceBuild3r-android.apk) |
| Web (open `index.html`) | [`FaceBuild3r-web.zip`](downloads/FaceBuild3r-web.zip) |

Checksums are in [`downloads/SHA256SUMS`](downloads/SHA256SUMS). Instructions: [user guide](docs/USER_GUIDE.md).

## Features
- **Your face** — guided three-angle camera capture or photo import, saved on the device
- **Hair** — 20 styles, eyebrows, beards, moustaches, eyelashes, colours and 39 fine sliders, grown strand by strand
- **Identity** — generator by gender and origin, plus shape sliders (253 components in the model)
- **Expression** — 20 mixable expressions and fine control (383 components)
- **Pose** — neck, head and eyes, with pose correctives; eyes can follow the pointer
- **Motion** — blinking and breathing, turntable, expression tour, identity morph, yes / no
- **Light** — a studio setup with soft key and rim light, or daylight with sun, sky and soft shadows from 07:00 to 19:00
- **Empty model** — the app opens on the blank template head (clay, no hair); **Muse** is an optional demo face made from a fictitious portrait
- **Looks** — Skin, Clay, X-ray, Wire
- **Export** — PNG, OBJ (with hair), STL, JSON preset

<p align="center">
  <img src="assets/screens/scan.png" width="49%" alt="Guided face scan">
  <img src="assets/screens/hair.png" width="49%" alt="Hair tab">
  <img src="assets/screens/identity.png" width="49%" alt="Identity tab">
  <img src="assets/screens/expression.png" width="49%" alt="Expression tab">
  <img src="assets/screens/wire.png" width="49%" alt="Wireframe look">
  <img src="assets/screens/xray.png" width="49%" alt="X-ray look">
</p>

## How it works
`web/engine.js` re-implements GNM's formula (shape bases, pose correctives, linear blend skinning) and both samplers
in plain JavaScript. The weights are quantised to about 17 MB. On a random test pose the result differs from a NumPy
reference by 0.12 mm on average and 0.27 mm at most. Rendering is plain WebGL, with no third-party library.
The APK is a small WebView shell around the same `web/` folder.

**Your face** is found by MediaPipe Face Landmarker, bundled and offline. `web/fit.js` then solves for the GNM shape
that best matches the landmarks in every view and takes colour from the photos. It is an approximation: in tests on
synthetic heads, three views gave about 1.4 mm average shape error against 1.85 mm for the generic head.
`web/hair.js` grows hair from points on the model, so it follows identity, expression and pose.

## Build
```bash
# model data (only when the weights change)
curl -LO https://huggingface.co/google/gnm-v3/resolve/main/v3_0/gnm_head.npz
git clone https://github.com/google/GNM.git ../GNM
python3 tools/build_data.py gnm_head.npz ../GNM web/data/head_data.js
python3 tools/verify.py gnm_head.npz
python3 tools/icon.py gnm_head.npz       # app icon (web and Android)

# face tracker (only to update it): the npm package @mediapipe/tasks-vision and face_landmarker.task
python3 tools/build_vision.py tasks-vision/package face_landmarker.task
node tools/landmarks.mjs        # landmark-to-vertex map
node tools/verify_fit.mjs       # fitting accuracy on synthetic heads

# APK (JDK 17+, Android SDK 35, Gradle 8.14)
cd android && gradle assembleRelease

# banner, screenshots and guide (Node with Playwright, Python with Pillow, ffmpeg)
node tools/media.mjs /tmp/facebuild3r && python3 tools/compose.py /tmp/facebuild3r
```

The APK is signed with a debug key: to install a later build you may have to uninstall the previous one first.

## Credits and licence
App by **VTLO** · √t|o. Apache License 2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE).
Head model and samplers: GNM © Google LLC, Apache 2.0. Face tracker: MediaPipe © Google LLC, Apache 2.0. FaceBuild3r is not affiliated with Google.
