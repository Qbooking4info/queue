"""
Renders every launcher asset for the four apps from one geometry.

Source of truth is the 2026-12-14 handoff's icon SVGs (queue-app-themes/
queue-app-icons/*.svg) -- the same cross the app draws in QueueMark.tsx: a
horizontal arm (the queue), two small dots (the people waiting), a vertical bar
across it, and the warm dot at the crossing (you).

The handoff ships one flat PNG per app, which is not enough: Android's adaptive
icon needs the mark and its ground as separate layers with the mark inside the
66% safe zone, Android 13's themed icon needs a monochrome silhouette, and iOS
needs a square with no rounded corners because it applies its own mask (a
pre-rounded PNG shows the designer's corners inside Apple's, with black in the
gap). So the geometry is re-rendered here at each shape rather than resized.

    python scripts/gen-app-icons.py            # all four apps
    python scripts/gen-app-icons.py hospital   # just one

Supersampled 4x and downsampled with LANCZOS: PIL has no anti-aliasing of its
own, and the arm's 11-unit corner radius is visibly stepped without it.
"""
import sys
from PIL import Image, ImageDraw

SS = 4  # supersample factor

BRANDS = {
    'patient':   dict(dir='client',    frm='#13786F', to='#0C5753', arm='#D6E5E3', queued='#0E766D'),
    'doctor':    dict(dir='doctor',    frm='#0B3D75', to='#03254C', arm='#D7E1EE', queued='#03254C'),
    'hospital':  dict(dir='hospital',  frm='#08946B', to='#065F46', arm='#D1EDE3', queued='#065F46'),
    'ambulance': dict(dir='ambulance', frm='#A8162F', to='#6B0A1D', arm='#F3D6DC', queued='#7A0C22'),
}
YOU = '#FF7A59'
BAR = '#FFFFFF'

# viewBox 0 0 120 120, straight off the SVGs
ARM = (15, 43, 105, 77, 11)
BAR_R = (43, 14, 77, 106, 11)
WAITING = [(23.5, 60, 3.3, 0.5), (33.5, 60, 4, 1.0)]
YOU_C = (60, 60, 8.5)
CORNER = 27


def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def diagonal_gradient(size, c1, c2):
    """The SVGs' linearGradient x1=0 y1=0 x2=1 y2=1, i.e. corner to corner."""
    a, b = rgb(c1), rgb(c2)
    img = Image.new('RGB', (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * (size - 1))
            px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))
    return img


def draw_mark(draw, scale, offset, colors, alpha=255, mono=False):
    """The cross, in viewBox units scaled by `scale` and shifted by `offset`."""
    ox, oy = offset

    def box(c):
        return [ox + c[0] * scale, oy + c[1] * scale, ox + c[2] * scale, oy + c[3] * scale]

    def dot(cx, cy, r):
        return [ox + (cx - r) * scale, oy + (cy - r) * scale,
                ox + (cx + r) * scale, oy + (cy + r) * scale]

    arm_c = (255, 255, 255, round(alpha * 0.55)) if mono else rgb(colors['arm']) + (alpha,)
    bar_c = (255, 255, 255, alpha) if mono else rgb(BAR) + (alpha,)
    q_c = colors['queued']
    you_c = (255, 255, 255, alpha) if mono else rgb(YOU) + (alpha,)

    draw.rounded_rectangle(box(ARM), radius=ARM[4] * scale, fill=arm_c)
    for cx, cy, r, o in WAITING:
        c = (255, 255, 255, round(alpha * o * 0.7)) if mono else rgb(q_c) + (round(alpha * o),)
        draw.ellipse(dot(cx, cy, r), fill=c)
    draw.rounded_rectangle(box(BAR_R), radius=BAR_R[4] * scale, fill=bar_c)
    draw.ellipse(dot(*YOU_C), fill=you_c)


def render(size, brand, ground=True, rounded=False, inset=1.0, mono=False):
    s = size * SS
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    if ground:
        bg = diagonal_gradient(s, brand['frm'], brand['to']).convert('RGBA')
        if rounded:
            mask = Image.new('L', (s, s), 0)
            ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1],
                                                   radius=CORNER / 120 * s, fill=255)
            bg.putalpha(mask)
        img.alpha_composite(bg)
    layer = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    scale = s / 120 * inset
    off = ((s - 120 * scale) / 2, (s - 120 * scale) / 2)
    draw_mark(ImageDraw.Draw(layer), scale, off, brand, mono=mono)
    img.alpha_composite(layer)
    return img.resize((size, size), Image.LANCZOS)


def main(only=None):
    root = 'apps/%s/assets/'
    for key, b in BRANDS.items():
        if only and key != only:
            continue
        out = root % b['dir']
        # iOS / store icon: square, full bleed, no rounding (iOS masks it).
        render(1024, b).convert('RGB').save(out + 'icon.png')
        # Android adaptive: two layers. The mark sits in the 66% safe circle,
        # so 0.62 leaves a hair of margin before the launcher's crop.
        render(1024, b, ground=False, inset=0.62).save(out + 'android-icon-foreground.png')
        render(1024, b, ground=True, inset=0.0001).convert('RGB').save(out + 'android-icon-background.png')
        # Android 13 themed icon: silhouette only, same safe zone.
        render(1024, b, ground=False, inset=0.62, mono=True).save(out + 'android-icon-monochrome.png')
        # Splash and notification: mark alone on transparent.
        render(1024, b, ground=False, inset=0.78).save(out + 'splash-icon.png')
        render(96, b, ground=False, inset=0.8, mono=True).save(out + 'notification-icon.png')
        # Web: the designer's rounded tile, which is what a favicon wants.
        render(48, b, rounded=True).save(out + 'favicon.png')
        print('wrote', out, key)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else None)
