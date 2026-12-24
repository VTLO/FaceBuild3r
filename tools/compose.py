#!/usr/bin/env python3
"""Assemble the animated banner and guide from tools/media.mjs output. Run from the repo root."""
import math, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

work = sys.argv[1]
W, H, N = 1280, 420, 48
CYAN, PINK, INK = (34, 230, 255), (255, 43, 214), (232, 236, 255)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'
big, mid, small = (ImageFont.truetype(FONT, s) for s in (72, 24, 18))

background = Image.new('RGB', (W, H), (7, 7, 13))
draw = ImageDraw.Draw(background)
for x in range(0, W, 40):
    draw.line([(x, 0), (x, H)], fill=(17, 18, 34))
for y in range(0, H, 40):
    draw.line([(0, y), (W, y)], fill=(17, 18, 34))

frames = []
for i in range(N):
    im = background.copy()
    for k, (x, size) in enumerate([(515, 380), (760, 420), (990, 320)]):
        head = Image.open(f'{work}/banner/{k}_{i:03d}.png').convert('RGBA')
        head = head.resize((size, round(size * head.height / head.width)), Image.LANCZOS)
        im.paste(head, (x, H - head.height + 20), head)
    d = ImageDraw.Draw(im)
    glitch = 6 if i in (30, 31, 33) else 2
    d.text((44 - glitch, 100), 'FACEBUILD3R_', font=big, fill=CYAN)
    d.text((44 + glitch, 100), 'FACEBUILD3R_', font=big, fill=PINK)
    d.text((44, 100), 'FACEBUILD3R_', font=big, fill=INK)
    d.text((48, 206), 'your face in 3D · hair · offline', font=mid, fill=INK)
    d.text((48, 242), 'ANDROID APK  +  WEB APP', font=mid, fill=CYAN)
    d.text((48, 332), '√t|o  by VTLO', font=small, fill=PINK)
    y = int((i / N) * H)
    d.line([(0, y), (W, y)], fill=(40, 90, 120))
    frames.append(im)
frames[0].save('assets/banner.webp', save_all=True, append_images=frames[1:], duration=83, loop=0, quality=82, method=4)
frames[12].save('assets/social.png')

def ff(*args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)
ff('-framerate', '12', '-i', f'{work}/guide/%04d.jpg', '-c:v', 'libx264', '-preset', 'medium', '-crf', '23',
   '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'assets/guide.mp4')
ff('-framerate', '12', '-i', f'{work}/guide/%04d.jpg', '-vf', 'scale=800:-1:flags=lanczos', '-c:v', 'libwebp_anim',
   '-quality', '60', '-loop', '0', 'assets/guide.webp')
