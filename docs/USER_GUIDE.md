# H3ad3r — user guide

## Install
**Android (10 or newer):** download [`H3ad3r-android.apk`](../downloads/H3ad3r-android.apk), open it and allow installs from this source if Android asks. The app requests no permissions.

**Web (Windows, Linux, macOS):** download [`H3ad3r-web.zip`](../downloads/H3ad3r-web.zip), unzip it and open `index.html` in a recent Chrome, Edge or Firefox. No server and no internet needed.

## The screen
The head is in the middle (top on a phone) with its five tabs beside it (below on a phone). `?` reopens the built-in guide.

| Control | Action |
|---|---|
| Drag | Turn the head |
| Scroll or pinch | Zoom |
| Skin / Clay / X-ray / Wire | Change the look |

## Identity
Set **Female ⟷ Male**, optionally pick one or more origin groups (the labels of Google's sampler), set **Variety**, then tap **New head**. With no group picked, each new head draws one at random. **Template** returns to the average head. **Main shape axes** nudge the first 16 shape components.

## Expression
Tap one or several of the 20 expressions to mix them. **Strength** scales the mix, **Variation** draws another take, **Clear** resets. **Fine control** moves single components by region.

## Pose
Neck, head and eye angles in degrees. **Eyes follow the pointer** makes the gaze track your finger or mouse.

## Motion
**Alive** (blinking, breathing, gaze), **Turntable**, **Expression tour**, **Identity morph**, **Yes / No**. They can be combined.

## Export
| Button | Result |
|---|---|
| PNG | Picture of the head, transparent background |
| OBJ | Mesh in metres |
| STL | Binary, millimetres, Z up. The mesh has eyes, teeth and tongue as separate parts and an open neck: repair it in your slicer before printing |
| JSON | Preset to reopen with **Open a preset…** |

On Android the files go to `Downloads/H3ad3r`.
