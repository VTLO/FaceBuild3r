"""App icon: the model's own side profile, smooth on the face side and faceted behind, with "3D".
Usage: python3 tools/icon.py gnm_head.npz   (writes web/icon.svg and the Android vector)"""
import sys, random
import numpy as np, cv2

d = np.load(sys.argv[1], allow_pickle=False)
v, f = d['template_vertex_positions'], d['triangles']
S = 1000
pts = np.stack([-v[:, 2], -v[:, 1]], 1)                      # looking from the side, nose to the left
pts -= (pts.max(0) + pts.min(0)) / 2
pts = pts * (S * .74 / np.ptp(pts[:, 1])) + S / 2
mask = np.zeros((S, S), np.uint8)
for tri in f:
    cv2.fillConvexPoly(mask, np.round(pts[tri]).astype(np.int32), 255)
outline = max(cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0], key=cv2.contourArea)
outline = cv2.approxPolyDP(outline, 2.2, True)[:, 0]
path = 'M' + 'L'.join(f'{x},{y}' for x, y in outline) + 'Z'

random.seed(3)
mid, step, grid = S * .5, 78, []
for j in range(16):
    row = []
    for i in range(9):
        jx, jy = (random.uniform(-24, 24), random.uniform(-24, 24)) if i else (0, 0)
        row.append((round(mid + i * step + jx), round(j * step + jy)))
    grid.append(row)
def shade(x, y):
    stops = [(0, (47, 196, 214)), (.4, (47, 126, 208)), (.7, (84, 82, 190)), (1, (132, 58, 168))]
    t = min(1, max(0, (x - mid) / 320 * .65 + y / S * .35))
    for (a, p), (b, q) in zip(stops, stops[1:]):
        if t <= b:
            k = (t - a) / (b - a); light = random.uniform(.86, 1.16)
            return '#' + ''.join(f'{min(255, round((m + (n - m) * k) * light)):02x}' for m, n in zip(p, q))
facets = []
for j in range(15):
    for i in range(8):
        a, b, c, e = grid[j][i], grid[j][i+1], grid[j+1][i+1], grid[j+1][i]
        for t in ([a, b, c], [a, c, e]):
            facets.append((shade(sum(p[0] for p in t) / 3, sum(p[1] for p in t) / 3), 'M' + 'L'.join(f'{x},{y}' for x, y in t) + 'Z'))
left = f'M0,0H{mid:.0f}V{S}H0Z'
# "3D", drawn as strokes so that no font is needed.
three = 'M360,438C400,398 482,410 478,460C476,492 446,503 415,503C450,503 486,516 486,553C486,610 396,624 352,576'
dee = 'M544,420V588H578C640,588 668,552 668,504C668,456 640,420 578,420Z'

svg = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}">',
       f'<defs><clipPath id="h"><path d="{path}"/></clipPath><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
       '<stop offset="0" stop-color="#35e0df"/><stop offset="1" stop-color="#12a6d8"/></linearGradient></defs>',
       f'<circle cx="500" cy="500" r="500" fill="#fff"/><g clip-path="url(#h)"><path d="{left}" fill="url(#g)"/>']
svg += [f'<path d="{p}" fill="{c}"/>' for c, p in facets]
svg += ['</g>'] + [f'<path d="{p}" fill="none" stroke="#fff" stroke-width="42" stroke-linecap="round" stroke-linejoin="round"/>' for p in (three, dee)] + ['</svg>']
open('web/icon.svg', 'w').write(''.join(svg))

# Android adaptive icon foreground: the same drawing inside the 108 dp canvas (safe zone 66 dp).
xml = ['<vector xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt"',
       '    android:width="108dp" android:height="108dp" android:viewportWidth="1000" android:viewportHeight="1000">',
       '<group android:pivotX="500" android:pivotY="500" android:scaleX="0.74" android:scaleY="0.74">',
       f'<group><clip-path android:pathData="{path}"/><path android:pathData="{left}" android:fillColor="#20C6DC"/>']
xml += [f'<path android:pathData="{p}" android:fillColor="{c}"/>' for c, p in facets]
xml += ['</group>'] + [f'<path android:pathData="{p}" android:strokeColor="#FFFFFF" android:strokeWidth="42" android:strokeLineCap="round" android:strokeLineJoin="round"/>' for p in (three, dee)]
xml += ['</group></vector>']
open('android/app/src/main/res/drawable/ic_head.xml', 'w').write('\n'.join(xml) + '\n')
