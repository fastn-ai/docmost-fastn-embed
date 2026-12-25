"""Render the Docmost × fastn demo slides (1920x1080 PNG) with Pillow."""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1920, 1080
OUT = Path(__file__).parent / "slides"
OUT.mkdir(exist_ok=True)
HN = "/System/Library/Fonts/HelveticaNeue.ttc"
MENLO = "/System/Library/Fonts/Menlo.ttc"


def font(size, bold=False, mono=False):
    if mono:
        return ImageFont.truetype(MENLO, size, index=1 if bold else 0)
    return ImageFont.truetype(HN, size, index=1 if bold else 0)


def background():
    img = Image.new("RGB", (W, H))
    top, bottom = (17, 24, 39), (49, 16, 70)
    d = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        d.line([(0, y), (W, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(top, bottom)))
    return img


def chrome(img, step, caption, sub):
    d = ImageDraw.Draw(img)
    if step:
        f = font(26, bold=True)
        tw = d.textlength(step, font=f)
        d.rounded_rectangle([60, 48, 60 + tw + 44, 98], 25, fill=(233, 84, 47))
        d.text((82, 58), step, font=f, fill="white")
    f = font(30, bold=True)
    label = "Docmost × fastn"
    d.text((W - 60 - d.textlength(label, font=f), 56), label, font=f, fill=(226, 232, 240))
    if caption:
        d.text((80, H - 175), caption, font=font(54, bold=True), fill="white")
    if sub:
        d.text((80, H - 105), sub, font=font(32), fill=(203, 213, 225))


def card(img, shot, box):
    x0, y0, x1, y1 = box
    s = Image.open(shot).convert("RGB")
    s.thumbnail((x1 - x0, y1 - y0), Image.LANCZOS)
    x = x0 + ((x1 - x0) - s.width) // 2
    y = y0 + ((y1 - y0) - s.height) // 2
    shadow = Image.new("RGBA", (s.width + 60, s.height + 60), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([30, 30, s.width + 30, s.height + 30], 24, fill=(0, 0, 0, 150))
    img.paste(shadow.filter(ImageFilter.GaussianBlur(18)), (x - 30, y - 14), shadow.filter(ImageFilter.GaussianBlur(18)))
    mask = Image.new("L", s.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s.width, s.height], 22, fill=255)
    img.paste(s, (x, y), mask)


def title_slide(spec):
    img = background()
    d = ImageDraw.Draw(img)
    chrome(img, None, None, None)
    y = 360
    for line in spec["lines"]:
        f = font(line.get("size", 72), bold=line.get("bold", True))
        tw = d.textlength(line["text"], font=f)
        d.text(((W - tw) / 2, y), line["text"], font=f, fill=tuple(line.get("color", (255, 255, 255))))
        y += line.get("size", 72) + 34
    return img


def bullets_slide(spec):
    img = background()
    d = ImageDraw.Draw(img)
    chrome(img, spec.get("step"), spec.get("caption"), spec.get("sub"))
    y = 200
    for b in spec["items"]:
        d.rounded_rectangle([120, y, W - 120, y + 150], 20, fill=(30, 41, 59), outline=(71, 85, 105), width=2)
        d.text((160, y + 28), b["title"], font=font(40, bold=True), fill="white")
        d.text((160, y + 88), b["meta"], font=font(28), fill=(148, 163, 184))
        y += 180
    return img


def arrow(d, a, b, label=None):
    d.line([a, b], fill=(233, 84, 47), width=6)
    import math

    ang = math.atan2(b[1] - a[1], b[0] - a[0])
    for s in (-0.45, 0.45):
        d.line([b, (b[0] - 26 * math.cos(ang + s), b[1] - 26 * math.sin(ang + s))], fill=(233, 84, 47), width=6)
    if label:
        f = font(24, bold=True)
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        tw = d.textlength(label, font=f)
        d.rounded_rectangle([mx - tw / 2 - 12, my - 44, mx + tw / 2 + 12, my - 8], 14, fill=(15, 23, 42))
        d.text((mx - tw / 2, my - 40), label, font=f, fill=(251, 191, 36))


def node(d, box, title, sub, color=(30, 41, 59)):
    d.rounded_rectangle(box, 22, fill=color, outline=(148, 163, 184), width=2)
    x0, y0, x1, y1 = box
    ft, fs = font(36, bold=True), font(24)
    d.text((x0 + (x1 - x0 - d.textlength(title, font=ft)) / 2, y0 + 30), title, font=ft, fill="white")
    for i, line in enumerate(sub.split("\n")):
        d.text((x0 + (x1 - x0 - d.textlength(line, font=fs)) / 2, y0 + 82 + i * 32), line, font=fs, fill=(203, 213, 225))


def diagram_slide(spec):
    img = background()
    d = ImageDraw.Draw(img)
    chrome(img, spec.get("step"), spec.get("caption"), spec.get("sub"))
    node(d, (90, 300, 520, 520), "Docmost", "pages created, edited\nor moved to trash", (30, 41, 59))
    node(d, (745, 300, 1175, 520), "fastn", "runs each workspace's\nconnected apps", (17, 45, 70))
    node(d, (1400, 230, 1830, 400), "Google Drive", "Markdown copy per page")
    node(d, (1400, 440, 1830, 610), "Google Sheets", "page log row per event")
    arrow(d, (520, 380), (745, 380), "1  signed page event")
    arrow(d, (745, 470), (520, 470), "2  hub (iframe)")
    for y in (315, 525):
        arrow(d, (1175, 410), (1400, y))
    d.text((1196, 330), "3", font=font(30, bold=True), fill=(251, 191, 36))
    return img


def code_slide(spec):
    img = background()
    d = ImageDraw.Draw(img)
    chrome(img, spec.get("step"), spec.get("caption"), spec.get("sub"))
    cols = spec["panes"]
    pw = (W - 120 - 40 * (len(cols) - 1)) // len(cols)
    for i, pane in enumerate(cols):
        x0 = 60 + i * (pw + 40)
        d.rounded_rectangle([x0, 140, x0 + pw, 860], 20, fill=(15, 23, 42), outline=(71, 85, 105), width=2)
        d.text((x0 + 28, 160), pane["file"], font=font(26, bold=True), fill=(251, 191, 36))
        y = 214
        for line in pane["code"].split("\n"):
            hl = line.startswith("!")
            text = line[1:] if hl else line
            if hl:
                d.rectangle([x0 + 14, y - 4, x0 + pw - 14, y + 30], fill=(51, 65, 85))
            d.text((x0 + 28, y), text, font=font(23, mono=True), fill=(226, 232, 240) if hl else (148, 163, 184))
            y += 34
    return img


def shot_slide(spec):
    img = background()
    chrome(img, spec.get("step"), spec.get("caption"), spec.get("sub"))
    shots = spec["shots"]
    if len(shots) == 1:
        card(img, shots[0], (110, 130, W - 110, H - 210))
    else:
        card(img, shots[0], (260, 120, W - 260, 640))
        card(img, shots[1], (160, 670, W - 160, H - 200))
    return img


KINDS = {"title": title_slide, "bullets": bullets_slide, "diagram": diagram_slide, "code": code_slide, "shot": shot_slide}

if __name__ == "__main__":
    specs = json.load(open(sys.argv[1]))
    only = set(sys.argv[2:])
    for s in specs:
        if only and s["id"] not in only:
            continue
        missing = [p for p in s.get("shots", []) if not Path(p).exists()]
        if missing:
            print("skip", s["id"], "missing", missing)
            continue
        KINDS[s["kind"]](s).save(OUT / f"{s['id']}.png")
        print("ok", s["id"])
