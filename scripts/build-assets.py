"""Builds the game's art from Pixel Frog's Tiny Swords (Free Pack).

The pack may be used in games but not redistributed, so its files stay out of
the repository. Download the free pack from https://pixelfrog-assets.itch.io/tiny-swords
and run:

    pnpm assets "/path/to/Tiny Swords (Free Pack).zip"

The script writes trimmed sprite sheets and packed nine-slice images to
apps/web/public/assets/ts and their sizes to apps/web/src/generated/sprites.ts.
With no argument it looks in ~/.cache/king-is-dead.
"""

import io
import json
import os
import sys
import zipfile

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "apps", "web", "public", "assets", "ts")
MANIFEST = os.path.join(ROOT, "apps", "web", "src", "generated", "sprites.ts")
DEFAULT_ZIP = os.path.expanduser("~/.cache/king-is-dead/Tiny Swords (Free Pack).zip")
PACK = "Tiny Swords (Free Pack)/"

COLORS = {"blue": "Blue", "red": "Red", "yellow": "Yellow", "purple": "Purple", "black": "Black"}


class Pack:
    def __init__(self, source):
        if os.path.isdir(source):
            self.read = lambda rel: open(os.path.join(source, rel), "rb").read()
        else:
            archive = zipfile.ZipFile(source)
            self.read = lambda rel: archive.read(PACK + rel)

    def image(self, rel):
        return Image.open(io.BytesIO(self.read(rel))).convert("RGBA")


manifest = {}


def save(name, image, **meta):
    path = os.path.join(OUT, name + ".png")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    image.save(path, optimize=True)
    manifest[name] = {"src": f"/assets/ts/{name}.png", "w": image.width, "h": image.height, **meta}


def union_box(frames):
    boxes = [frame.getbbox() for frame in frames if frame.getbbox() is not None]
    return (
        min(box[0] for box in boxes),
        min(box[1] for box in boxes),
        max(box[2] for box in boxes),
        max(box[3] for box in boxes),
    )


def strip(pack, rel, name, frame_w, frame_h=None, pad=2):
    """A horizontal animation strip, every frame cropped to the union of their bounds."""
    image = pack.image(rel)
    frame_h = frame_h or image.height
    count = image.width // frame_w
    frames = [image.crop((i * frame_w, 0, (i + 1) * frame_w, frame_h)) for i in range(count)]
    left, top, right, bottom = union_box(frames)
    left, top = max(0, left - pad), max(0, top - pad)
    right, bottom = min(frame_w, right + pad), min(frame_h, bottom + pad)
    w, h = right - left, bottom - top
    sheet = Image.new("RGBA", (w * count, h))
    for i, frame in enumerate(frames):
        sheet.paste(frame.crop((left, top, right, bottom)), (i * w, 0))
    save(name, sheet, frames=count, fw=w, fh=h)


def single(pack, rel, name, pad=1):
    image = pack.image(rel)
    left, top, right, bottom = image.getbbox()
    save(name, image.crop((max(0, left - pad), max(0, top - pad), min(image.width, right + pad), min(image.height, bottom + pad))))


def pack_cells(image, xs, ys):
    """Joins the given cell ranges into one image, dropping the gaps between them."""
    w = sum(b - a for a, b in xs)
    h = sum(b - a for a, b in ys)
    out = Image.new("RGBA", (w, h))
    oy = 0
    for y0, y1 in ys:
        ox = 0
        for x0, x1 in xs:
            out.paste(image.crop((x0, y0, x1, y1)), (ox, oy))
            ox += x1 - x0
        oy += y1 - y0
    return out


def nine(pack, rel, name, xs, ys, trim=True):
    """A nine-slice image packed tight, with the slice insets for CSS border-image."""
    image = pack_cells(pack.image(rel), xs, ys)
    slices = [ys[0][1] - ys[0][0], xs[2][1] - xs[2][0], ys[2][1] - ys[2][0], xs[0][1] - xs[0][0]]
    if trim:
        left, top, right, bottom = image.getbbox()
        image = image.crop((left, top, right, bottom))
        slices = [slices[0] - top, slices[1] - (pack_w(xs) - right), slices[2] - (pack_h(ys) - bottom), slices[3] - left]
    save(name, image, slice=slices)


def pack_w(xs):
    return sum(b - a for a, b in xs)


def pack_h(ys):
    return sum(b - a for a, b in ys)


def three(pack, rel, name, xs, y0, y1):
    """A horizontal three-slice, trimmed to its content."""
    image = pack_cells(pack.image(rel), xs, [(y0, y1)])
    left, top, right, bottom = image.getbbox()
    image = image.crop((left, top, right, bottom))
    slices = [xs[0][1] - xs[0][0] - left, xs[2][1] - xs[2][0] - (pack_w(xs) - right)]
    save(name, image, slice=slices)


GRID_320 = [(0, 64), (128, 192), (256, 320)]
GRID_448 = [(0, 128), (192, 256), (320, 448)]


def build(pack):
    units = "Units/{} Units/"
    for color, folder in COLORS.items():
        base = units.format(folder)
        strip(pack, base + "Warrior/Warrior_Idle.png", f"units/warrior-idle-{color}", 192)
        strip(pack, base + "Warrior/Warrior_Run.png", f"units/warrior-run-{color}", 192)
        strip(pack, base + "Warrior/Warrior_Attack1.png", f"units/warrior-attack-{color}", 192)
        strip(pack, base + "Warrior/Warrior_Guard.png", f"units/warrior-guard-{color}", 192)
        strip(pack, base + "Pawn/Pawn_Idle.png", f"units/pawn-idle-{color}", 192)
        strip(pack, base + "Pawn/Pawn_Run.png", f"units/pawn-run-{color}", 192)
        strip(pack, base + "Monk/Idle.png", f"units/monk-idle-{color}", 192)
        strip(pack, base + "Monk/Heal_Effect.png", f"units/monk-heal-{color}", 192)
        strip(pack, base + "Archer/Archer_Idle.png", f"units/archer-idle-{color}", 192)
        strip(pack, base + "Archer/Archer_Shoot.png", f"units/archer-shoot-{color}", 192)
        strip(pack, base + "Lancer/Lancer_Idle.png", f"units/lancer-idle-{color}", 320)
        strip(pack, base + "Lancer/Lancer_Right_Attack.png", f"units/lancer-attack-{color}", 320)
        buildings = f"Buildings/{folder} Buildings/"
        for building in ["Castle", "Tower", "House1", "House2", "House3", "Barracks", "Monastery", "Archery"]:
            single(pack, buildings + f"{building}.png", f"buildings/{building.lower()}-{color}")

    fx = "Particle FX/"
    strip(pack, fx + "Fire_01.png", "fx/fire-1", 64)
    strip(pack, fx + "Fire_02.png", "fx/fire-2", 64)
    strip(pack, fx + "Fire_03.png", "fx/fire-3", 64)
    strip(pack, fx + "Explosion_01.png", "fx/explosion-1", 192)
    strip(pack, fx + "Explosion_02.png", "fx/explosion-2", 192)
    strip(pack, fx + "Dust_01.png", "fx/dust-1", 64)
    strip(pack, fx + "Dust_02.png", "fx/dust-2", 64)
    strip(pack, fx + "Water Splash.png", "fx/splash", 192)

    terrain = "Terrain/"
    for n in range(1, 6):
        tiles = pack.image(terrain + f"Tileset/Tilemap_color{n}.png")
        # The guide's sixteen 64px flat-ground tiles, including narrow strips.
        # Keep the native grid intact for the board's neighbour-based tile picker.
        save(f"terrain/ground-{n}", tiles.crop((0, 0, 256, 256)))
        # An elevated plateau: grass on top, cliffs below.
        island = pack_cells(tiles, [(320, 384), (384, 448), (448, 512)], [(0, 64), (64, 128), (128, 192), (320, 384)])
        save(f"terrain/island-{n}", island, slice=[64, 64, 128, 64])
        flat = pack_cells(tiles, [(0, 64), (64, 128), (128, 192)], [(0, 64), (64, 128), (128, 192)])
        save(f"terrain/flat-{n}", flat, slice=[64, 64, 64, 64])
    strip(pack, terrain + "Tileset/Water Foam.png", "terrain/foam", 192)
    for n in range(1, 9):
        single(pack, terrain + f"Decorations/Clouds/Clouds_{n:02d}.png", f"terrain/cloud-{n}")
    for n in range(1, 5):
        strip(pack, terrain + f"Decorations/Bushes/Bushe{n}.png", f"terrain/bush-{n}", 128)
        single(pack, terrain + f"Decorations/Rocks/Rock{n}.png", f"terrain/rock-{n}")
        strip(pack, terrain + f"Decorations/Rocks in the Water/Water Rocks_{n:02d}.png", f"terrain/water-rock-{n}", 64)
    strip(pack, terrain + "Resources/Wood/Trees/Tree1.png", "terrain/tree-1", 192)
    strip(pack, terrain + "Resources/Wood/Trees/Tree2.png", "terrain/tree-2", 192)
    strip(pack, terrain + "Resources/Wood/Trees/Tree3.png", "terrain/tree-3", 192)
    strip(pack, terrain + "Resources/Wood/Trees/Tree4.png", "terrain/tree-4", 192)
    strip(pack, terrain + "Resources/Meat/Sheep/Sheep_Idle.png", "terrain/sheep-idle", 128)
    strip(pack, terrain + "Resources/Meat/Sheep/Sheep_Grass.png", "terrain/sheep-grass", 128)
    single(pack, terrain + "Resources/Gold/Gold Resource/Gold_Resource.png", "terrain/gold")
    single(pack, terrain + "Decorations/Rubber Duck/Rubber duck.png", "terrain/duck")

    ui = "UI Elements/UI Elements/"
    nine(pack, ui + "Papers/RegularPaper.png", "ui/paper", GRID_320, GRID_320)
    nine(pack, ui + "Papers/SpecialPaper.png", "ui/paper-special", GRID_320, GRID_320)
    nine(pack, ui + "Banners/Banner.png", "ui/banner", GRID_448, GRID_448)
    nine(pack, ui + "Wood Table/WoodTable.png", "ui/wood", GRID_448, GRID_448)
    for color in ["Blue", "Red"]:
        for state in ["Regular", "Pressed"]:
            nine(pack, ui + f"Buttons/Big{color}Button_{state}.png", f"ui/button-{color.lower()}-{state.lower()}", GRID_320, GRID_320)
        single(pack, ui + f"Buttons/Small{color}RoundButton_Regular.png", f"ui/round-{color.lower()}")
        single(pack, ui + f"Buttons/Small{color}RoundButton_Pressed.png", f"ui/round-{color.lower()}-pressed")
        single(pack, ui + f"Buttons/Small{color}SquareButton_Regular.png", f"ui/square-{color.lower()}")
        single(pack, ui + f"Buttons/Small{color}SquareButton_Pressed.png", f"ui/square-{color.lower()}-pressed")
    for i, color in enumerate(COLORS):
        three(pack, ui + "Ribbons/BigRibbons.png", f"ui/ribbon-{color}", GRID_448, i * 128, (i + 1) * 128)
        three(pack, ui + "Ribbons/SmallRibbons.png", f"ui/ribbon-small-{color}", GRID_320, i * 128, i * 128 + 64)
        three(pack, ui + "Ribbons/SmallRibbons.png", f"ui/tag-{color}", GRID_320, i * 128 + 64, (i + 1) * 128)
        three(pack, ui + "Swords/Swords.png", f"ui/sword-{color}", GRID_448, i * 128, (i + 1) * 128)
    three(pack, ui + "Bars/BigBar_Base.png", "ui/bar", GRID_320, 0, 64)
    single(pack, ui + "Bars/BigBar_Fill.png", "ui/bar-fill", pad=0)
    for n in range(1, 13):
        single(pack, ui + f"Icons/Icon_{n:02d}.png", f"ui/icon-{n}")
    for n in range(1, 26):
        single(pack, ui + f"Human Avatars/Avatars_{n:02d}.png", f"avatars/{n}")
    for n in range(1, 5):
        single(pack, ui + f"Cursors/Cursor_{n:02d}.png", f"ui/cursor-{n}")


def main():
    source = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_ZIP
    if not os.path.exists(source):
        sys.exit(f"Tiny Swords pack not found at {source}. Download the free pack and pass its path.")
    build(Pack(source))
    os.makedirs(os.path.dirname(MANIFEST), exist_ok=True)
    with open(MANIFEST, "w") as out:
        out.write("// Generated by scripts/build-assets.py. Do not edit.\n")
        out.write("export const SPRITES = ")
        out.write(json.dumps(dict(sorted(manifest.items())), indent=2))
        out.write(" as const\n\nexport type SpriteName = keyof typeof SPRITES\n")
    print(f"Wrote {len(manifest)} images to {os.path.relpath(OUT, ROOT)}")


if __name__ == "__main__":
    main()
