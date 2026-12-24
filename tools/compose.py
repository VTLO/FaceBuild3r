#!/usr/bin/env python3
"""Assemble the animated banner and guide from tools/media.mjs output. Run from the repo root."""
import math, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

work = sys.argv[1]
W, H, N = 1280, 420, 48
CYAN, PINK, INK = (34, 230, 255), (255, 43, 214), (232, 236, 255)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'
big, mid, small = (ImageFont.truetype(FONT, s) for s in (72, 24, 18))

# A late-morning sky, deeper behind the title.
background = Image.new('RGB', (W, H))
draw = ImageDraw.Draw(background)
for y in range(H):
    t = y / H
    draw.line([(0, y), (W, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip((74, 108, 148), (212, 178, 158))))
shade = Image.new('L', (W, 1))
shade.putdata([round(150 * max(0, 1 - x / 720)) for x in range(W)])
background.paste(Image.new('RGB', (W, H), (16, 18, 34)), (0, 0), shade.resize((W, H)))

frames = []
for i in range(N):
    im = background.copy()
    for k, (x, size) in [(2, (990, 330)), (1, (800, 380)), (0, (505, 440))]:
        head = Image.open(f'{work}/banner/{k}_{i:03d}.png').convert('RGBA')
        head = head.resize((size, round(size * head.height / head.width)), Image.LANCZOS)
        im.paste(head, (x, H - head.height + 24), head)
    d = ImageDraw.Draw(im)
    glitch = 6 if i in (30, 31, 33) else 2
    d.text((44 - glitch, 100), 'FACEBUILD3R_', font=big, fill=CYAN)
    d.text((44 + glitch, 100), 'FACEBUILD3R_', font=big, fill=PINK)
    d.text((44, 100), 'FACEBUILD3R_', font=big, fill=INK)
    d.text((48, 206), 'your face in 3D · daylight · offline', font=mid, fill=INK)
    d.text((48, 242), 'ANDROID APK  +  WEB APP', font=mid, fill=CYAN)
    d.text((48, 332), '√t|o  by VTLO', font=small, fill=PINK)
    frames.append(im)
frames[0].save('assets/banner.webp', save_all=True, append_images=frames[1:], duration=83, loop=0, quality=82, method=4)
frames[12].save('assets/social.png')

def ff(*args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)
ff('-framerate', '12', '-i', f'{work}/guide/%04d.jpg', '-c:v', 'libx264', '-preset', 'medium', '-crf', '23',
   '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'assets/guide.mp4')
ff('-framerate', '12', '-i', f'{work}/guide/%04d.jpg', '-vf', 'scale=800:-1:flags=lanczos', '-c:v', 'libwebp_anim',
   '-quality', '60', '-loop', '0', 'assets/guide.webp')
