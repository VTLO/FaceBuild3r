<p align="center">
  <img src="assets/banner.webp" alt="H3ad3r: three animated 3D heads, one turning, one changing expression, one in X-ray" width="100%">
</p>

<p align="center">
  <a href="assets/guide.mp4" title="H3ad3r in 30 seconds"><img src="assets/guide.webp" width="640" alt="Animated walkthrough of H3ad3r"></a>
</p>

# H3AD3R_

**H3ad3r** is an offline 3D head studio: generate a face, give it an expression, pose it, animate it and export it.
It runs as an **Android app** and as a **web app**, with no server, no account and no network.
It is built on Google's [GNM Head](https://github.com/google/GNM) statistical model.

| Platform | Download |
|---|---|
| Android 10+ | [`H3ad3r-android.apk`](downloads/H3ad3r-android.apk) |
| Web (open `index.html`) | [`H3ad3r-web.zip`](downloads/H3ad3r-web.zip) |

Checksums are in [`downloads/SHA256SUMS`](downloads/SHA256SUMS). Instructions: [user guide](docs/USER_GUIDE.md).

## Features
- **Identity** — generator by gender and origin, plus shape sliders (253 components in the model)
- **Expression** — 20 mixable expressions and fine control (383 components)
- **Pose** — neck, head and eyes, with pose correctives; eyes can follow the pointer
- **Motion** — blinking and breathing, turntable, expression tour, identity morph, yes / no
- **Looks** — Skin, Clay, X-ray, Wire
- **Export** — PNG, OBJ, STL, JSON preset

<p align="center">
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

## Build
```bash
# model data (only when the weights change)
curl -LO https://huggingface.co/google/gnm-v3/resolve/main/v3_0/gnm_head.npz
git clone https://github.com/google/GNM.git ../GNM
python3 tools/build_data.py gnm_head.npz ../GNM web/data/h3ad3r_data.js
python3 tools/verify.py gnm_head.npz

# APK (JDK 17+, Android SDK 35, Gradle 8.14)
cd android && gradle assembleRelease

# banner, screenshots and guide (Node with Playwright, Python with Pillow, ffmpeg)
node tools/media.mjs /tmp/h3ad3r && python3 tools/compose.py /tmp/h3ad3r
```

The APK is signed with a debug key: to install a later build you may have to uninstall the previous one first.

## Credits and licence
App by **VTLO** · √t|o. Apache License 2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE).
Head model and samplers: GNM © Google LLC, Apache 2.0. H3ad3r is not affiliated with Google.
