"""Draw the NIBIRU Home Screen icons (pink rounded square, white N). Run: python -I -X utf8 app/scripts/icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / 'public' / 'nibiru'
ACCENT = (255, 61, 184)

def font(size):
    for name in ('arialbd.ttf', 'segoeuib.ttf', 'DejaVuSans-Bold.ttf'):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()

for px in (180, 192, 512):
    img = Image.new('RGB', (px, px), ACCENT)  # iOS rounds the corners itself
    d = ImageDraw.Draw(img)
    f = font(int(px * 0.62))
    box = d.textbbox((0, 0), 'N', font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text(((px - w) / 2 - box[0], (px - h) / 2 - box[1]), 'N', font=f, fill=(255, 255, 255))
    d.ellipse([px * 0.70, px * 0.16, px * 0.84, px * 0.30], fill=(193, 165, 252))
    img.save(OUT / f'icon-{px}.png')
    print(OUT / f'icon-{px}.png')
