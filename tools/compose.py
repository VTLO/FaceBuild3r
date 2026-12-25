#!/usr/bin/env python3
"""Assemble the animated banner and guide from tools/media.mjs output. Run from the repo root."""
import math, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

work = sys.argv[1]
W, H, N = 1280, 420, 48
CYAN, PINK, INK = (34, 230, 255), (255, 43, 214), (232, 236, 255)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans{}.ttf'
big = ImageFont.truetype(FONT.format('-Bold'), 40)
mid = ImageFont.truetype(FONT.format('-Bold'), 22)
small = ImageFont.truetype(FONT.format(''), 19)

# White page on the left, the studio backdrop card on the right.
background = Image.new('RGB', (W, H), (255, 255, 255))
card = Image.new('RGB', (750, H - 32))
draw = ImageDraw.Draw(card)
for y in range(card.height):
    t = y / card.height
    draw.line([(0, y), (750, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip((90, 90, 94), (27, 27, 30))))
corner = Image.new('L', card.size, 0)
ImageDraw.Draw(corner).rounded_rectangle((0, 0, card.width - 1, card.height - 1), 26, fill=255)
background.paste(card, (W - 766, 16), corner)

# The icon, rasterised by media.mjs.
icon = Image.open(f'{work}/icon.png').convert('RGBA').resize((64, 64), Image.LANCZOS)
frames = []
for i in range(N):
    im = background.copy()
    for k, (x, size) in [(2, (1015, 262)), (1, (826, 300)), (0, (552, 350))]:
        head = Image.open(f'{work}/banner/{k}_{i:03d}.png').convert('RGBA')
        head = head.resize((size, round(size * head.height / head.width)), Image.LANCZOS)
        # clipped to the card, so nothing spills onto the white
        layer = Image.new('RGBA', (W, H)); layer.paste(head, (x, H - head.height + 4))
        inside = Image.new('L', (W, H), 0)
        ImageDraw.Draw(inside).rounded_rectangle((W - 766, 16, W - 17, H - 17), 26, fill=255)
        im.paste(layer, (0, 0), Image.composite(layer.getchannel('A'), Image.new('L', (W, H), 0), inside))
    d = ImageDraw.Draw(im)
    im.paste(icon, (44, 44), icon)
    d.text((122, 66), 'F A C E B U I L D 3 R', font=mid, fill=(15, 17, 21))
    for n, line in enumerate(('A 3D studio built', 'around your face.')):
        d.text((42, 132 + n * 54), line, font=big, fill=(15, 17, 21))
    for n, item in enumerate(('Guided selfie or photos', 'Studio light and daylight', 'Android APK + web, offline')):
        y = 268 + n * 36
        d.ellipse((46, y, 72, y + 26), fill=(234, 243, 255))
        d.line([(53, y + 13), (57, y + 18), (66, y + 8)], fill=(11, 99, 246), width=3)
        d.text((86, y + 2), item, font=small, fill=(15, 17, 21))
    frames.append(im)
frames[0].save('assets/banner.webp', save_all=True, append_images=frames[1:], duration=83, loop=0, quality=82, method=4)
frames[12].save('assets/social.png')

def ff(*args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)
ff('-framerate', '12', '-i', f'{work}/guide/%04d.jpg', '-c:v', 'libx264', '-preset', 'medium', '-crf', '23',
   '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'assets/guide.mp4')
ff('-framerate', '12', '-i', f'{work}/guide/%04d.jpg', '-vf', 'scale=800:-1:flags=lanczos', '-c:v', 'libwebp_anim',
   '-quality', '60', '-loop', '0', 'assets/guide.webp')
