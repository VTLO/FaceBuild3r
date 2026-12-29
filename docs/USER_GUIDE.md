# FaceBuild3r — user guide

## Install
**Android (10 or newer):** download [`FaceBuild3r-android.apk`](../downloads/FaceBuild3r-android.apk), open it and allow installs from this source if Android asks. The only permission is the camera, asked the first time you scan. The app has no internet permission.

**Web (Windows, Linux, macOS):** download [`FaceBuild3r-web.zip`](../downloads/FaceBuild3r-web.zip), unzip it and open `index.html` in a recent Chrome, Edge or Firefox. No server and no internet needed.

## The screen
The head is in the middle (top on a phone) with its six tabs beside it (below on a phone). `☰` reopens the built-in guide.

| Control | Action |
|---|---|
| Drag | Turn the head |
| Scroll or pinch | Zoom |
| Skin / Clay / X-ray / Wire | Change the look |

## Your face
**Identity → Scan my face** opens the camera and guides you through three shots: front, a little to your left, a little to your right. The chips turn blue as each check passes (one face, distance, centred, light, angle, neutral, still) and the shot is taken by itself. **Take now** forces it.

**Import photos** builds a face from up to 6 pictures of one person. A sharp, evenly lit front photo with a neutral expression works best; side angles improve the shape.

The result lands in **My faces** and behaves like any other head: expressions, pose, animations, hair, export and presets. It is stored only on this device; ✕ deletes it, and a preset saved while it is selected contains it (so share that file with care). Use your own photos, or someone's with their permission.

**Accuracy:** this is an estimate, not a 3D scan. The likeness comes mostly from the photo wrapped on the front; the shape is approximate, and the back and top of the head come from the model.

## Identity
Set **Female ⟷ Male**, optionally pick one or more origin groups (the labels of Google's sampler), set **Variety**, then tap **New head**. With no group picked, each new head draws one at random. The app opens on the empty model; **Template** returns to it (blank head, clay, no hair). **Muse** loads a demo face made from a fictitious portrait. **Main shape axes** nudge the first 16 shape components.

## Hair
Tap a style to apply it, tap it again to remove it. 20 scalp styles, 6 eyebrows, 2 eyelashes, 6 beards, 4 moustaches, 12 colours and a custom colour. **Amount** and **Variety** set how much and how irregular, **New hair** draws a random look, **Bald** clears it. **Fine control** has 39 sliders for the scalp, colour, eyebrows, eyelashes, beard and moustache. A saved face remembers its hair.

Hair is not read from your photos: choose it yourself.

## Expression
Tap one or several of the 20 expressions to mix them. **Strength** scales the mix, **Variation** draws another take, **Clear** resets. **Fine control** moves single components by region.

## Pose
Neck, head and eye angles in degrees. **Eyes follow the pointer** makes the gaze track your finger or mouse.

## Motion
**Alive** (blinking, breathing, gaze), **Turntable**, **Expression tour**, **Identity morph**, **Yes / No**. They can be combined.

## Light
**Motion → Light:** **Studio** (the default) gives a soft key light, a rim light and a dark backdrop. **Daylight** uses the sun: **Time of day** runs from 07:00 to 19:00 and changes the sun, the sky, the shadows and the colour of the light. **Sun moves across the day** animates it. The sky shows behind the Skin and Clay looks.

## Export
| Button | Result |
|---|---|
| PNG | Picture of the head, transparent background |
| OBJ | Mesh in metres, hair included as flat strands |
| STL | Binary, millimetres, Z up, without hair. The mesh has eyes, teeth and tongue as separate parts and an open neck: repair it in your slicer before printing |
| JSON | Preset to reopen with **Open a preset…** |

On Android the files go to `Downloads/FaceBuild3r`.
