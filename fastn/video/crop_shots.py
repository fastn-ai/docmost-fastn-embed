"""Crop the saved Chrome screenshots for the slides; blur avatars."""
from PIL import Image, ImageFilter

S = '/Users/hamzakhattak/docmost-fastn/fastn/video/shots/'


def scaled(im, box):
    sx, sy = im.width / 1568, im.height / 758
    return tuple(int(v * (sx if i % 2 == 0 else sy)) for i, v in enumerate(box))


def crop(src, dst, box, blur=()):
    im = Image.open(S + src).convert('RGB')
    for b in blur:
        r = scaled(im, b)
        im.paste(im.crop(r).filter(ImageFilter.GaussianBlur(12)), r[:2])
    c = im.crop(scaled(im, box))
    c.save(S + dst, quality=95)
    print(dst, c.size)


crop('05-hub-full.jpg', '05-hub.jpg', (250, 40, 1290, 600))
crop('06-page.jpg', '06-page-c.jpg', (250, 40, 1300, 520))
crop('07-drive-full.jpg', '07-drive.jpg', (0, 0, 1120, 505))
crop('07-sheets-full.jpg', '07-sheets.jpg', (0, 0, 910, 215))
crop('08-archived-full.jpg', '08-archived.jpg', (205, 60, 1515, 225), blur=[(990, 184, 1018, 212)])
crop('08-sheets-full.jpg', '08-sheets.jpg', (0, 0, 910, 228))
