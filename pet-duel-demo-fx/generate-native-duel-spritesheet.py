from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "hatch-runs" / "doomguy" / "final" / "spritesheet.png"
OUT_DIR = ROOT / "hatch-runs" / "doomguy" / "native-duel"
OUT_PNG = OUT_DIR / "spritesheet.png"
OUT_WEBP = OUT_DIR / "spritesheet.webp"
PREVIEW = OUT_DIR / "running-row-preview.png"

CELL_W = 192
CELL_H = 208
COLS = 8
RUNNING_ROW = 7


def frame(sheet, row, col):
    return sheet.crop((col * CELL_W, row * CELL_H, (col + 1) * CELL_W, (row + 1) * CELL_H))


def fit_sprite(image, scale=0.58):
    w = round(CELL_W * scale)
    h = round(CELL_H * scale)
    return image.resize((w, h), Image.Resampling.LANCZOS)


def paste_sprite(canvas, sprite, x, y, alpha=1.0):
    sprite = sprite.copy()
    if alpha < 1:
      sprite.putalpha(ImageEnhance.Brightness(sprite.getchannel("A")).enhance(alpha))
    canvas.alpha_composite(sprite, (x, y))


def glow(draw, xy, color, width=4):
    x1, y1, x2, y2 = xy
    for grow, opacity in ((9, 45), (5, 70), (2, 120)):
        draw.line((x1, y1, x2, y2), fill=(*color, opacity), width=width + grow)
    draw.line(xy, fill=(*color, 240), width=width)


def starburst(draw, cx, cy, radius, color):
    for i in range(12):
        angle = i * 30
        if angle in (0, 180):
            end = (cx + (radius if angle == 0 else -radius), cy)
        elif angle in (90, 270):
            end = (cx, cy + (radius if angle == 90 else -radius))
        else:
            dx = radius * (0.707 if angle in (45, 315) else -0.707)
            dy = radius * (0.707 if angle in (45, 135) else -0.707)
            end = (cx + dx, cy + dy)
        draw.line((cx, cy, *end), fill=color, width=2)


def fragment(draw, x, y, color, size=6):
    draw.polygon(
        [(x, y), (x + size, y + 2), (x + size - 2, y + size), (x - 2, y + size - 1)],
        fill=color,
    )


def make_scene(sheet, index):
    canvas = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas, "RGBA")

    pet_scale = 0.48
    old_idle = fit_sprite(frame(sheet, 0, index % 6), pet_scale)
    old_hit = fit_sprite(frame(sheet, 5, min(index, 7)), pet_scale)
    challenger_run = fit_sprite(frame(sheet, 2, min(index + 1, 7)), pet_scale)
    challenger_stand = fit_sprite(frame(sheet, 2, 4), pet_scale)
    challenger_main = fit_sprite(frame(sheet, 0, 0), pet_scale)

    floor_y = 177
    old_x = 12
    old_y = floor_y - old_idle.height
    challenger_x = 119
    challenger_y = floor_y - challenger_run.height

    if index == 0:
        paste_sprite(canvas, old_idle, old_x, old_y)
    elif index == 1:
        paste_sprite(canvas, old_idle, old_x, old_y)
        draw.ellipse((129, 70, 181, 122), outline=(84, 200, 255, 150), width=5)
        draw.ellipse((141, 82, 169, 111), fill=(255, 255, 255, 50), outline=(255, 245, 120, 165), width=3)
        paste_sprite(canvas, challenger_run, challenger_x, challenger_y, 0.35)
        starburst(draw, 155, 96, 26, (118, 226, 255, 165))
    elif index == 2:
        paste_sprite(canvas, old_idle, old_x, old_y)
        paste_sprite(canvas, challenger_run, challenger_x, challenger_y)
        draw.arc((105, 72, 166, 130), start=110, end=238, fill=(255, 245, 120, 190), width=4)
    elif index == 3:
        paste_sprite(canvas, old_idle, old_x, old_y)
        paste_sprite(canvas, challenger_stand, challenger_x, challenger_y)
        draw.rounded_rectangle((101, 117, 145, 124), radius=3, fill=(42, 48, 58, 245), outline=(230, 235, 222, 160), width=1)
        draw.rectangle((88, 116, 104, 121), fill=(35, 38, 44, 240))
    elif index == 4:
        paste_sprite(canvas, old_hit, old_x - 7, old_y + 6, 0.68)
        paste_sprite(canvas, challenger_stand, challenger_x, challenger_y)
        draw.rounded_rectangle((100, 117, 146, 124), radius=3, fill=(36, 40, 46, 255), outline=(245, 245, 220, 190), width=1)
        glow(draw, (34, 120, 103, 120), (255, 231, 92), width=4)
        draw.ellipse((89, 111, 108, 130), fill=(255, 112, 30, 185), outline=(255, 248, 130, 240), width=2)
        for x, y, color in (
            (24, 126, (92, 150, 112, 220)),
            (38, 139, (132, 132, 132, 225)),
            (51, 114, (74, 104, 88, 230)),
        ):
            fragment(draw, x, y, color)
    else:
        survivor_y = floor_y - challenger_main.height
        paste_sprite(canvas, challenger_main, challenger_x, survivor_y)
        for x, y, color in (
            (42, 166, (94, 128, 100, 110)),
            (56, 173, (122, 122, 122, 100)),
            (70, 164, (208, 178, 84, 100)),
        ):
            fragment(draw, x, y, color, 5)
        draw.arc((133, 61, 183, 105), start=205, end=334, fill=(255, 238, 120, 150), width=3)

    shadow = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    shadow_draw = ImageDraw.Draw(shadow, "RGBA")
    shadow_draw.ellipse((18, 169, 60, 182), fill=(0, 0, 0, 32))
    shadow_draw.ellipse((130, 169, 172, 182), fill=(0, 0, 0, 32))
    shadow.alpha_composite(canvas)
    return shadow


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    sheet = Image.open(SOURCE).convert("RGBA")
    output = sheet.copy()
    preview = Image.new("RGBA", (CELL_W * 6, CELL_H), (20, 20, 24, 255))

    for col in range(6):
        scene = make_scene(sheet, col)
        output.alpha_composite(scene, (col * CELL_W, RUNNING_ROW * CELL_H))
        preview.alpha_composite(scene, (col * CELL_W, 0))

    output.save(OUT_PNG)
    output.save(OUT_WEBP, "WEBP", lossless=True, quality=100, method=6)
    preview.save(PREVIEW)
    print(OUT_WEBP)
    print(PREVIEW)


if __name__ == "__main__":
    main()
