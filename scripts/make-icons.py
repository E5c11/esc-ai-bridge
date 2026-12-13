"""Draws the esc-ai-bridge app icons into public/icons (run: python3 -I scripts/make-icons.py)."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
BG = (17, 17, 17, 255)
FG = (255, 255, 255, 255)


def check(draw, size, scale, colour):
    """A check mark centred in a size x size square, spanning `scale` of it."""
    s = size * scale
    ox, oy = (size - s) / 2, (size - s) / 2
    points = [(ox + s * 0.10, oy + s * 0.55), (ox + s * 0.38, oy + s * 0.82), (ox + s * 0.90, oy + s * 0.22)]
    draw.line(points, fill=colour, width=max(2, round(s * 0.14)), joint="curve")
    r = s * 0.07
    for x, y in (points[0], points[-1]):
        draw.ellipse((x - r, y - r, x + r, y + r), fill=colour)


def icon(size, *, maskable=False, rounded=True):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable or not rounded:
        d.rectangle((0, 0, size, size), fill=BG)
    else:
        d.rounded_rectangle((0, 0, size - 1, size - 1), radius=size * 0.22, fill=BG)
    # A maskable icon keeps its content inside the central 80% safe zone.
    check(d, size, 0.5 if maskable else 0.62, FG)
    return img


def badge(size):
    """Android status-bar badge: white on transparent, only the alpha channel is used."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    check(ImageDraw.Draw(img), size, 0.8, FG)
    return img


OUT.mkdir(parents=True, exist_ok=True)
icon(192).save(OUT / "icon-192.png", optimize=True)
icon(512).save(OUT / "icon-512.png", optimize=True)
icon(512, maskable=True).save(OUT / "icon-maskable-512.png", optimize=True)
icon(180, rounded=False).save(OUT / "apple-touch-icon.png", optimize=True)
badge(96).save(OUT / "badge-96.png", optimize=True)
