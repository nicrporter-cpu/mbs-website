"""Build the Isar Case Club logos from Fraunces, as outlined SVG paths.

Main logo: "ICC" (Fraunces SemiBold, optical size 144), a vertical rule, then
ISAR / CASE / CLUB stacked in three tracked uppercase lines (Fraunces SemiBold,
optical size 9) — the layout of the brand guide's reference image. Short logo:
"ICC" alone. Antique gold #BFA055 only, transparent ground, no <text>: nothing
depends on the font being installed. Also writes favicon.svg (short logo on
deep pine #0F2B1F) and og-image.svg (1200x630, main logo on deep pine).

The font is the site's own: the latin Fraunces subset embedded in
fonts/fonts.css (a variable font, opsz 9-144, wght 100-900), read straight
from that file.

Needs fontTools, brotli and skia-pathops (pip install fonttools brotli skia-pathops).

Usage: python make_logo.py fonts/fonts.css <outdir> [name_opsz] [icc_tracking] [name_tracking]
       python build/make_logo.py fonts/fonts.css out    # the shipped files (defaults 9, 0.06, 0.26)

The PNGs in assets/ were rendered from these SVGs with headless Chrome
(transparent background, device scale 1): icc-logo.png 1600 wide,
icc-logo-short.png 800 wide, favicon.png 512x512, apple-touch-icon.png
180x180 (from favicon.svg), og-image.png 1200x630.
"""
import sys, pathlib, re, io, base64
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.varLib.instancer import OverlapMode
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen

GOLD = '#BFA055'
DEEP = '#0F2B1F'

src, outdir = sys.argv[1], pathlib.Path(sys.argv[2])
NAME_OPSZ = float(sys.argv[3]) if len(sys.argv) > 3 else 9
outdir.mkdir(parents=True, exist_ok=True)


def font_bytes(path):
    """The Fraunces latin subset, from fonts/fonts.css or a font file."""
    if not path.endswith('.css'):
        return pathlib.Path(path).read_bytes()
    css = pathlib.Path(path).read_text()
    for face in re.findall(r'@font-face\s*{([^}]*)}', css):
        if 'Fraunces' in face and 'U+0000-00FF' in face:
            return base64.b64decode(re.search(r'base64,([^")]+)', face).group(1))
    sys.exit('no latin Fraunces face in ' + path)


FONT = font_bytes(src)


def instance(opsz):
    f = TTFont(io.BytesIO(FONT))
    return instancer.instantiateVariableFont(f, {'wght': 600, 'opsz': opsz}, overlap=OverlapMode.REMOVE)


icc_font = instance(144)
name_font = instance(NAME_OPSZ)


class Text:
    """A run of glyphs laid out with advance widths plus optional tracking."""

    def __init__(self, font, text, size, tracking=0.0):
        self.font, self.size = font, size
        self.gs = font.getGlyphSet()
        self.upm = font['head'].unitsPerEm
        cmap = font.getBestCmap()
        hmtx = font['hmtx']
        self.items, x = [], 0.0
        for i, ch in enumerate(text):
            g = cmap[ord(ch)]
            self.items.append((g, x))
            x += hmtx[g][0] + (tracking * self.upm if i < len(text) - 1 else 0)
        self.cap = font['OS/2'].sCapHeight

    def ink_bounds(self):
        """Ink bounds in font units, y up."""
        b = BoundsPen(self.gs)
        for g, x in self.items:
            self.gs[g].draw(TransformPen(b, (1, 0, 0, 1, x, 0)))
        return b.bounds

    def draw(self, pen, ox, oy, scale):
        """Draw into pen with the baseline at (ox, oy), SVG y-down coordinates."""
        for g, x in self.items:
            self.gs[g].draw(TransformPen(pen, (scale, 0, 0, -scale, ox + x * scale, oy)))


# ---- geometry, in px of a logo whose ICC cap height is H -------------------
H = 380.0
ICC_TRACK = float(sys.argv[4]) if len(sys.argv) > 4 else 0.06
icc = Text(icc_font, 'ICC', 0, ICC_TRACK)
s_icc = H / icc.cap
xmin, ymin, xmax, ymax = icc.ink_bounds()
icc_left = -xmin * s_icc
icc_right = (xmax - xmin) * s_icc
icc_top_ink = -ymax * s_icc          # relative to baseline (y-down)
icc_bottom_ink = -ymin * s_icc
baseline = 0.0
icc_mid = baseline - H / 2           # visual middle of the caps

RULE_W = 0.053 * H
RULE_H = 1.62 * H
GAP = 0.37 * H

NAME_CAP = 0.232 * H
PITCH = 0.447 * H
lines = ['ISAR', 'CASE', 'CLUB']
TRACK = float(sys.argv[5]) if len(sys.argv) > 5 else 0.26  # em of the name font, after each letter
name_runs = [Text(name_font, t, 0, TRACK) for t in lines]
s_name = NAME_CAP / name_runs[0].cap

rule_x = icc_right + GAP
rule_y = icc_mid - RULE_H / 2
name_x = rule_x + RULE_W + GAP
block_h = 2 * PITCH + NAME_CAP
first_baseline = icc_mid - block_h / 2 + NAME_CAP


def svg_doc(paths, rects, bbox, bg=None, size=None):
    x0, y0, x1, y1 = bbox
    w, h = x1 - x0, y1 - y0
    attrs = f'viewBox="{x0:.2f} {y0:.2f} {w:.2f} {h:.2f}"'
    if size:
        attrs += f' width="{size[0]}" height="{size[1]}"'
    body = ''
    if bg:
        body += f'<rect x="{x0:.2f}" y="{y0:.2f}" width="{w:.2f}" height="{h:.2f}" fill="{bg}"/>'
    for d in paths:
        body += f'<path d="{d}"/>'
    for (rx, ry, rw, rh) in rects:
        body += f'<rect x="{rx:.2f}" y="{ry:.2f}" width="{rw:.2f}" height="{rh:.2f}"/>'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" {attrs} role="img">'
            f'<title>__TITLE__</title><g fill="{GOLD}">{body}</g></svg>\n')


def path_of(draw):
    pen = SVGPathPen(None, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
    draw(pen)
    return pen.getCommands()


def record(draw):
    pen = RecordingPen()
    draw(pen)
    return pen.value


icc_draw = lambda pen: icc.draw(pen, icc_left, baseline, s_icc)
name_draws = [(lambda pen, r=r, i=i: r.draw(pen, name_x, first_baseline + i * PITCH, s_name))
              for i, r in enumerate(name_runs)]

# bounds
name_right = max(name_x + (r.ink_bounds()[2]) * s_name for r in name_runs)
main_bbox = (0.0, rule_y, name_right, rule_y + RULE_H)
short_bbox = (0.0, icc_top_ink, icc_right, icc_bottom_ink)

main_paths = [path_of(icc_draw)] + [path_of(d) for d in name_draws]
main_rects = [(rule_x, rule_y, RULE_W, RULE_H)]
short_paths = [path_of(icc_draw)]

(outdir / 'icc-logo.svg').write_text(svg_doc(main_paths, main_rects, main_bbox).replace('__TITLE__', 'Isar Case Club'))
(outdir / 'icc-logo-short.svg').write_text(svg_doc(short_paths, [], short_bbox).replace('__TITLE__', 'Isar Case Club'))

# Favicon: short logo centred on a deep-pine square, ICC filling ~70% of the width.
sw, sh = short_bbox[2] - short_bbox[0], short_bbox[3] - short_bbox[1]
side = sw / 0.72
fx0 = short_bbox[0] - (side - sw) / 2
fy0 = short_bbox[1] - (side - sh) / 2
fav = svg_doc(short_paths, [], (fx0, fy0, fx0 + side, fy0 + side), bg=DEEP)
(outdir / 'favicon.svg').write_text(fav.replace('__TITLE__', 'Isar Case Club'))

# OG image, 1200x630: main logo centred on deep pine, 64% of the width.
mw, mh = main_bbox[2] - main_bbox[0], main_bbox[3] - main_bbox[1]
ow = mw / 0.64
oh = ow * 630 / 1200
ox0 = main_bbox[0] - (ow - mw) / 2
oy0 = main_bbox[1] - (oh - mh) / 2
og = svg_doc(main_paths, main_rects, (ox0, oy0, ox0 + ow, oy0 + oh), bg=DEEP, size=(1200, 630))
(outdir / 'og-image.svg').write_text(og.replace('__TITLE__', 'Isar Case Club'))

print('main', [round(v, 1) for v in main_bbox], 'aspect', round(mw / mh, 3))
print('name/icc width', round((name_right - name_x) / icc_right, 3), 'I-C gap/H', round((icc.items[1][1]*s_icc - (icc_font['hmtx'][icc.items[0][0]][0]*s_icc)) / H, 3))
print('short', [round(v, 1) for v in short_bbox], 'aspect', round(sw / sh, 3))
