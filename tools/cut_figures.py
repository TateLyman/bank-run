"""Cut the engraved figures out of the scanned pages.

  python3 tools/cut_figures.py <folder with page scans> <output folder> [name ...]

Pages come from https://archive.org/download/publicprivatelif00stahrich/page/<n>_w1800.jpg
and the bank from https://tile.loc.gov/storage-services/master/pnp/cph/3a00000/3a00000/3a00900/3a00900u.tif
Anchor points were placed by eye. Between two anchors the cut follows the
darkest line, which is the engraver's own outline.
"""
import sys
import cv2
import numpy as np
from skimage.graph import route_through_array

K = 2384 / 485  # the tracing sheets used a 485 pixel wide preview


def ink_of(page):
    """Ink opacity 0..1: divide by the paper tone, then keep only real ink."""
    g = page.astype(np.float32)
    paper = cv2.GaussianBlur(cv2.dilate(g, np.ones((41, 41))), (0, 0), 25)
    return np.clip((0.80 - g / paper) / (0.80 - 0.42), 0, 1)


def wire(ink, a, b, stiff):
    """The darkest path from a to b that stays near the straight line."""
    pad = 34
    x0, y0 = max(0, min(a[0], b[0]) - pad), max(0, min(a[1], b[1]) - pad)
    x1, y1 = min(ink.shape[1], max(a[0], b[0]) + pad), min(ink.shape[0], max(a[1], b[1]) + pad)
    if np.hypot(b[0] - a[0], b[1] - a[1]) < 6:
        return [a, b]
    win = ink[y0:y1, x0:x1]
    yy, xx = np.mgrid[y0:y1, x0:x1]
    d = np.array([b[0] - a[0], b[1] - a[1]], float)
    off = np.abs((xx - a[0]) * d[1] - (yy - a[1]) * d[0]) / np.hypot(*d)
    cost = 0.06 + (1 - win) ** 1.5 + stiff * (off / 10) ** 2
    path, _ = route_through_array(cost, (a[1] - y0, a[0] - x0), (b[1] - y0, b[0] - x0), fully_connected=True, geometric=True)
    return [(x + x0, y + y0) for y, x in path]


def trace(ink, points, stiff=0.05, grow=4):
    """Closed outline through the anchors. A point marked 's' starts a straight cut."""
    line = []
    for p, q in zip(points, points[1:] + points[:1]):
        a, b = (int(p[0]), int(p[1])), (int(q[0]), int(q[1]))
        line += [a, b] if len(p) > 2 else wire(ink, a, b, stiff)
    mask = np.zeros(ink.shape, np.uint8)
    cv2.fillPoly(mask, [np.array(line, np.int32)], 255)
    return shave(cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1,) * 2)))


def shave(mask, r=5):
    """Drop stubs of background hatching that stick out of an outline."""
    disc = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1,) * 2)
    m = cv2.morphologyEx(mask, cv2.MORPH_OPEN, disc)
    return ((cv2.GaussianBlur(m, (0, 0), 2.2) > 120) * 255).astype(np.uint8)


def hug(ink, box, close=17, cut=None):
    """On bare paper: close the ink, fill it, keep the largest piece."""
    m = ((ink > 0.35) * 255).astype(np.uint8)
    keep = np.zeros_like(m)
    x0, y0, x1, y1 = box
    keep[y0:y1, x0:x1] = 255
    if cut is not None:
        inside = np.zeros_like(m)
        cv2.fillPoly(inside, [np.array(cut, np.int32)], 255)
        keep &= inside
    m &= keep
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close, close)))
    shapes, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    out = np.zeros_like(m)
    cv2.drawContours(out, [max(shapes, key=cv2.contourArea)], -1, 255, -1)
    return shave(out)


def sheet(x0, y0, scale):
    """Anchors were read off a cropped sheet: turn sheet pixels into page pixels."""
    return lambda pts: [(x0 * K + p[0] / scale, y0 * K + p[1] / scale, *p[2:]) for p in pts]


def crow(ink):
    at = sheet(40, 238, 0.816)
    return trace(ink, at([
        (166, 139), (245, 62), (325, 26), (368, 88), (410, 155), (499, 167), (497, 178), (455, 184), (478, 203), (507, 217), (528, 238), (492, 246),
        (447, 262), (442, 286), (466, 308), (477, 345), (462, 352), (482, 382), (497, 400), (525, 440), (545, 478), (557, 530), (560, 575), (574, 625), (579, 675),
        (567, 738), (549, 742), (540, 690), (526, 684), (514, 742), (480, 790), (430, 842), (385, 885), (345, 928), (318, 985), (298, 1040), (280, 1090), (277, 1150), (283, 1230), (296, 1300),
        (293, 1345, "s"), (262, 1345), (247, 1290), (228, 1210), (206, 1130), (200, 1096), (170, 1140), (140, 1190), (108, 1228), (72, 1252), (38, 1272), (22, 1240), (20, 1120), (20, 980), (24, 850), (43, 748), (83, 640), (138, 565),
        (210, 512), (290, 480), (350, 455), (382, 425), (381, 402), (345, 393), (302, 387), (315, 372), (335, 362), (328, 347), (300, 345), (272, 315), (266, 292), (240, 312), (220, 328), (215, 318), (232, 285), (248, 256), (200, 195),
    ]), grow=3), (196, 1165, 912, 2830)


def cat(ink):
    at = sheet(85, 262, 0.852)
    page = at([(0, 700), (0, 0), (1257, 0), (1257, 560), (900, 560), (860, 700), (776, 1050), (772, 1120), (700, 1190), (620, 1190), (470, 1130), (462, 1330), (460, 1365, "s"), (225, 1330), (225, 1130), (190, 1000), (0, 1010)])
    m = hug(ink, (430, 1340, 1880, 2860), 19, [p[:2] for p in page])
    # Whiskers are single hairs: keep the lines, not the space between them.
    x0, y0 = at([(1008, 90)])[0]
    m[int(y0):int(y0) + 300, int(x0) + 34:] = 0
    hairs = cv2.dilate(((ink > 0.3) * 255).astype(np.uint8), np.ones((3, 3)))
    m[int(y0):int(y0) + 300, int(x0):int(x0) + 230] |= hairs[int(y0):int(y0) + 300, int(x0):int(x0) + 230]
    # Bare paper showing between the sleeve and the trousers, and under the hat.
    f = lambda pts: np.array([(440 + (x - 559) / 0.8638, 1345 + y / 0.8638) for x, y in pts], np.int32)
    for gap in ([(1099, 622), (1117, 655), (1115, 725), (1100, 775), (1099, 850), (1090, 850), (1095, 700)], [(1190, 1147), (1262, 1147), (1262, 1170), (1190, 1170)],
                [(1072, 945), (1092, 955), (1090, 985), (1070, 985)], [(1002, 1195), (1020, 1195), (1020, 1300), (1002, 1300)], [(860, 835), (878, 860), (868, 885), (850, 900)]):
        cv2.fillPoly(m, [f(gap)], 0)
    return m, (440, 1345, 1850, 2850)


def gossips(ink):
    at = sheet(168, 300, 1.0955)
    back = trace(ink, at([
        (128, 190), (170, 162), (215, 145), (290, 126), (375, 119), (390, 132), (400, 180), (412, 240), (425, 300), (480, 312), (531, 322), (520, 332), (440, 328), (470, 358), (520, 400), (550, 432), (562, 464),
        (548, 468), (543, 482), (505, 478), (450, 462), (395, 444), (365, 462), (330, 492), (300, 520), (262, 553), (240, 562), (252, 592), (285, 608), (318, 600), (324, 620), (300, 640), (312, 662), (288, 670), (262, 652), (264, 690), (240, 700), (225, 715), (200, 733), (194, 722), (212, 690), (218, 650), (205, 618),
        (190, 670), (157, 735), (120, 818), (72, 875), (25, 913), (-13, 979), (-37, 1026, "s"), (-52, 1036, "s"), (-65, 979, "s"), (-79, 936, "s"), (-112, 916, "s"), (-150, 903), (-60, 848), (0, 795), (40, 738), (85, 670), (130, 600), (152, 545), (172, 512), (170, 490), (140, 468), (122, 440), (125, 425), (116, 418), (150, 400), (182, 380), (172, 330), (150, 262),
    ]), grow=3)
    front = trace(ink, at([
        (637, 104), (680, 88), (760, 77), (860, 79), (893, 93), (895, 180), (895, 278), (940, 292), (985, 312), (982, 326), (940, 322), (900, 320), (912, 350), (960, 372), (1010, 402), (1028, 425), (1027, 442), (980, 441), (915, 442), (850, 443),
        (820, 452), (785, 462), (755, 485), (735, 518), (744, 545), (746, 580), (726, 568), (706, 590), (690, 612), (668, 640), (640, 668), (634, 690), (632, 760), (625, 830), (612, 900), (605, 960), (612, 1020), (614, 1060), (570, 1086), (516, 1070), (520, 1020), (528, 970), (518, 905),
        (490, 925), (450, 948), (430, 965), (418, 1010), (398, 1060), (386, 1110, "s"), (345, 1110), (348, 1050), (342, 1000), (318, 1020), (290, 995), (240, 1003), (170, 1015), (100, 1030), (45, 1044), (4, 1042), (30, 1015), (62, 1002), (85, 965), (120, 930), (160, 880), (186, 845), (150, 855), (108, 860), (130, 840), (170, 810), (192, 795), (192, 772),
        (230, 762), (270, 730), (320, 690), (360, 650), (400, 612), (455, 588), (518, 580), (520, 566), (545, 535), (575, 505), (604, 502), (612, 510), (630, 480), (655, 465), (664, 430), (668, 380), (664, 352), (620, 374), (580, 377), (563, 370), (572, 350), (600, 330), (650, 298), (645, 240), (640, 170),
    ]), grow=3)
    x0, y0 = at([(-155, 70)])[0]
    x1, y1 = at([(1036, 1112)])[0]
    return back | front, (int(x0), int(y0), int(x1), int(y1))


def hen(cut, box):
    def f(ink):
        at = sheet(340, 168, 1.4531)
        x0, y0 = at([(0, 0)])[0]
        page = [p[:2] for p in at(cut)]
        m = hug(ink, (int(x0), int(y0), 2384, 2300), 25, page)
        (a, b), (c, d) = at([box[:2]])[0], at([box[2:]])[0]
        return m, (int(a), int(b), int(c), int(d))
    return f


hen1 = hen([(90, 0), (515, 0), (515, 300), (483, 326), (483, 352), (520, 372), (524, 840), (506, 1060), (112, 1060), (98, 900), (96, 600), (125, 560), (140, 320), (90, 300)], (92, 36, 526, 1056))
hen2 = hen([(476, 100), (928, 100), (890, 1060), (540, 1060), (530, 950), (560, 700), (585, 640), (510, 510), (560, 420), (479, 356), (474, 338)], (470, 150, 892, 1056))


def bank(pages, out):
    """The 1873 bank run, lifted off its page. The crop stops above a hole in
    the print; in the game that edge sits behind the button."""
    g = cv2.imread(f"{pages}/3a00900u.tif", 0).astype(np.float32)[140:1096, 40:1118]
    g = cv2.resize(g, None, fx=1.35, fy=1.35, interpolation=cv2.INTER_LANCZOS4)
    t = g / cv2.GaussianBlur(cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((131, 131))), (0, 0), 60)
    t += 0.9 * (t - cv2.GaussianBlur(t, (0, 0), 2.2))
    ink = cv2.resize(np.clip((0.82 - t) / (0.82 - 0.52), 0, 1), (1080, 958), interpolation=cv2.INTER_AREA)
    none = np.zeros(ink.shape, np.uint8)
    cv2.imwrite(f"{out}/bank.png", cv2.merge([none, none, none, (ink * 255).astype(np.uint8)]))


FIGURES = {"crow": (144, crow), "cat": (283, cat), "gossips": (144, gossips), "hen1": (144, hen1), "hen2": (144, hen2)}


def main():
    """Also packs the two figures and four papers in art/cutouts the same way."""
    pages, out, *only = sys.argv[1:]
    if not only or "bank" in only:
        bank(pages, out)
    for name in [n for n in only if n != "bank"] or ([] if only else FIGURES):
        page, cut = FIGURES[name]
        ink = ink_of(cv2.imread(f"{pages}/{page}.jpg", 0))
        mask, (x0, y0, x1, y1) = cut(ink)
        mask = cv2.GaussianBlur(mask, (0, 0), 0.9)
        art = (255 * (1 - ink)).astype(np.uint8)
        # White paper with black ink, and the figure's own shape as transparency.
        rgba = cv2.merge([art, art, art, mask])[y0:y1, x0:x1]
        cv2.imwrite(f"{out}/{name}.png", rgba)
        print(name, rgba.shape[1::-1])
    for name in () if only else ("hoopoe", "cockatoo", "paper1", "paper2", "paper3", "paper4"):
        ink, shape = (cv2.imread(f"art/cutouts/{name}_{k}.png", -1)[..., 3] for k in ("ink", "sil"))
        art = 255 - ink
        cv2.imwrite(f"{out}/{name}.png", cv2.merge([art, art, art, cv2.max(shape, ink)]))
        print(name, art.shape[::-1])


if __name__ == "__main__":
    main()
