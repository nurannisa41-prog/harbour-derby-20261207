#!/usr/bin/env python3
"""Pixel probes on true 256x160 captures (fix-pass designer gates).

Usage: python3 tests/pixel-probe.py <dir-with-cover/shape/goal/fulltime-256.png>
Exits nonzero on any FAIL.
"""
import sys
from PIL import Image

AMBER = (232, 163, 61)
TEAL = (42, 181, 160)
GOLD = (255, 201, 77)
DARK = (15, 27, 45)

fails = []


def check(name, ok, detail):
    print(("PASS" if ok else "FAIL") + f" [PX] {name} — {detail}")
    if not ok:
        fails.append(name)


def near(px, target, tol=60):
    return all(abs(px[i] - target[i]) <= tol for i in range(3))


def lum(px):
    def ch(v):
        s = v / 255
        return s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4
    return 0.2126 * ch(px[0]) + 0.7152 * ch(px[1]) + 0.0722 * ch(px[2])


def components(mask, w, h):
    seen = [[False] * w for _ in range(h)]
    comps = []
    for y in range(h):
        for x in range(w):
            if mask[y][x] and not seen[y][x]:
                stack = [(x, y)]
                seen[y][x] = True
                pts = []
                while stack:
                    cx, cy = stack.pop()
                    pts.append((cx, cy))
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nx, ny = cx + dx, cy + dy
                        if 0 <= nx < w and 0 <= ny < h and mask[ny][nx] and not seen[ny][nx]:
                            seen[ny][nx] = True
                            stack.append((nx, ny))
                comps.append(pts)
    return comps


def load(d, name):
    return Image.open(f"{d}/{name}-256.png").convert("RGB")


def main():
    d = sys.argv[1] if len(sys.argv) > 1 else "/tmp/hdpx"
    cover = load(d, "cover")
    shape = load(d, "shape")
    goal = load(d, "goal")
    ft = load(d, "fulltime")
    w, h = cover.size
    assert (w, h) == (256, 160), f"expected 256x160 got {w}x{h}"

    # Cover: 10 countable kit discs, >=2px separation. Tight kit-color
    # boxes (gold ball rim excluded), one dilation, then fragments of
    # one disc (stripe/head splits) merge by centre distance.
    def is_amber(px):
        return 200 <= px[0] <= 255 and 125 <= px[1] <= 195 and 25 <= px[2] <= 100

    def is_teal(px):
        return px[0] <= 95 and 118 <= px[1] <= 215 and 105 <= px[2] <= 195

    raw = [[is_amber(cover.getpixel((x, y))) or is_teal(cover.getpixel((x, y)))
            for x in range(w)] for y in range(h)]
    mask = [[any(raw[yy][xx] for yy in range(max(0, y - 1), min(h, y + 2)) for xx in range(max(0, x - 1), min(w, x + 2)))
             for x in range(w)] for y in range(h)]
    # Raw-pixel floor: a lone AA pixel (chevron/rim edge) dilates
    # into a 9px fragment; real disc caps carry >=3 raw kit px.
    frags = [c for c in components(mask, w, h)
             if len(c) >= 3
             and sum(1 for p in c if raw[p[1]][p[0]]) >= 3
             and 6 <= sum(p[0] for p in c) / len(c) <= 250
             and 40 <= sum(p[1] for p in c) / len(c) <= 150
             # The set-piece pill's team chip now sits in the
             # scoreboard band (amber square at x6-10, y7-11),
             # above the cy>=40 window; kept as a guard.
             and not (sum(p[0] for p in c) / len(c) <= 10
                      and sum(p[1] for p in c) / len(c) <= 14)]
    parent = list(range(len(frags)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    cents = [(sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c)) for c in frags]
    for i in range(len(frags)):
        for j in range(i + 1, len(frags)):
            if (cents[i][0] - cents[j][0]) ** 2 + (cents[i][1] - cents[j][1]) ** 2 <= 49:
                parent[find(i)] = find(j)
    groups = {}
    for i, c in enumerate(frags):
        groups.setdefault(find(i), []).extend(c)
    comps = list(groups.values())
    centers = [(sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c)) for c in comps]
    raw_sets = []
    for c in comps:
        s = set(c)
        raw_sets.append([p for p in s if raw[p[1]][p[0]]])
    min_gap = 999
    for i in range(len(raw_sets)):
        for j in range(i + 1, len(raw_sets)):
            dmin = min(abs(a[0] - b[0]) + abs(a[1] - b[1]) for a in raw_sets[i] for b in raw_sets[j])
            min_gap = min(min_gap, dmin)
    check("cover 5+5 countable discs at 256", len(comps) == 10, f"discs={len(comps)} centers={[(round(x), round(y)) for x, y in centers]}")
    check("cover disc separation >=2px at 256", min_gap >= 2, f"minGap={min_gap}px")
    kits = []
    for c in comps:
        amb = sum(1 for p in c if is_amber(cover.getpixel(p)))
        tea = sum(1 for p in c if is_teal(cover.getpixel(p)))
        kits.append("A" if amb >= tea else "T")
    same_centre = min(((centers[i][0] - centers[j][0]) ** 2 + (centers[i][1] - centers[j][1]) ** 2) ** 0.5
                      for i in range(len(centers)) for j in range(i + 1, len(centers)) if kits[i] == kits[j]) if len(centers) > 1 else 0
    cross_centre = min(((centers[i][0] - centers[j][0]) ** 2 + (centers[i][1] - centers[j][1]) ** 2) ** 0.5
                       for i in range(len(centers)) for j in range(i + 1, len(centers)) if kits[i] != kits[j]) if len(centers) > 1 else 0
    # Countability is kit-core separation, measured per pair from
    # the raw kit-colour extents (keeper cores run wider than
    # outfield cores, so a single centre-distance proxy misreads
    # mixed pairs). Same-kit cores must keep a >=2px edge gap.
    core_d = []
    for c in comps:
        xs = [p[0] for p in c if raw[p[1]][p[0]]]
        core_d.append((max(xs) - min(xs) + 1) if xs else 0)
    same_core_gap = 999
    for i in range(len(centers)):
        for j in range(i + 1, len(centers)):
            if kits[i] != kits[j]:
                continue
            d = ((centers[i][0] - centers[j][0]) ** 2 + (centers[i][1] - centers[j][1]) ** 2) ** 0.5
            same_core_gap = min(same_core_gap, d - (core_d[i] + core_d[j]) / 2)
    check("cover same-kit core edge gap >=2px at 256 (pair-measured)",
          same_core_gap >= 2, f"sameKitCoreGap={same_core_gap:.1f}px sameKitCentre={same_centre:.1f}px crossKitDuelCentre={cross_centre:.1f}px kits={''.join(kits)}")
    # Disc diameter incl. outline: bounding box of kit-or-outline
    # pixels within 8px of each disc centre.
    diameters = []
    for (ccx, ccy) in centers:
        cyi = round(ccy)
        cxi = round(ccx)
        pts = []
        for y in range(max(0, cyi - 8), min(h, cyi + 9)):
            for x in range(max(0, cxi - 8), min(w, cxi + 9)):
                px = cover.getpixel((x, y))
                if is_amber(px) or is_teal(px) or lum(px) < 0.02:
                    pts.append((x, y))
        diameters.append(max(p[0] for p in pts) - min(p[0] for p in pts) + 1 if pts else 0)
    diameters.sort()
    median_d = diameters[len(diameters) // 2] if diameters else 0
    check("cover disc diameter >=12.5px at 256 (outline-inclusive scan)", median_d >= 12.5,
          f"medianD={median_d}px diameters={diameters}")

    # Ball: white paneled component in flight over the right
    # box (256-coords ~(242,123)); its white edge must sit
    # clear of the touchline column (x=250, pitch right
    # 1248/5) so the ball reads detached.
    wmask = [[all(v > 235 for v in cover.getpixel((x, y))) for x in range(w)] for y in range(h)]
    ball_comps = [c for c in components(wmask, w, h)
                  if 212 <= sum(p[0] for p in c) / len(c) <= 250 and 100 <= sum(p[1] for p in c) / len(c) <= 145]
    ball_w = 0
    ball_c = None
    for c in ball_comps:
        cw = max(p[0] for p in c) - min(p[0] for p in c) + 1
        if cw > ball_w:
            ball_w = cw
            ball_c = (sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c))
    check("cover ball >=8px at 256 in flight over the box",
          ball_w >= 8 and ball_c is not None and ball_c[0] <= 246,
          f"ballW={ball_w}px centre={ball_c} comps={len(ball_comps)}")
    # Ball detachment: the white body's right edge must sit clear
    # of the touchline column (x=250) so the ball reads airborne
    # off the arc, not parked on the line. The capture holds
    # the centre 39px@1280 from the line against a 34px ball
    # radius, so the gate is >=1px of pitch green between ball
    # white and line white.
    ball_gap = 0
    for c in ball_comps:
        cw = max(p[0] for p in c) - min(p[0] for p in c) + 1
        if cw == ball_w:
            ball_gap = 250 - (max(p[0] for p in c) + 1)
    check("cover ball white edge detached from touchline (gap>=1px)",
          ball_gap >= 1, f"edgeGap={ball_gap}px")

    # Floodlight depth: pitch-centre luma minus corner luma.
    def region_lum(img, x0, x1, y0, y1):
        vals = [lum(img.getpixel((x, y))) for y in range(y0, y1) for x in range(x0, x1)]
        return sum(vals) / len(vals)
    centre_l = region_lum(cover, 110, 146, 70, 90)
    corner_l = min(region_lum(cover, 20, 40, 35, 50), region_lum(cover, 216, 236, 35, 50))
    luma_range = (centre_l - corner_l) * 255
    check("floodlight luma range >=14 (centre vs corners)", luma_range >= 14,
          f"range={luma_range:.1f} centre={centre_l * 255:.1f} corner={corner_l * 255:.1f}")

    # F1 vs F2 visual delta over the dynamic content (players, ball,
    # HUD text/badges): the shared pitch/surround shell is identical
    # by construction, so delta is measured on the union of saturated
    # or bright content pixels, with the raw whole-frame delta also
    # reported for transparency.
    def dynamic(px):
        mx = max(px)
        mn = min(px)
        sat = (mx - mn) / mx if mx else 0
        pitch_green = px[1] > px[0] + 15 and px[1] > px[2] + 10 and px[0] < 90
        return lum(px) > 0.55 or (sat > 0.4 and lum(px) > 0.08 and not pitch_green)
    union = diff = raw_diff = 0
    for y in range(h):
        for x in range(w):
            a = cover.getpixel((x, y))
            b = shape.getpixel((x, y))
            changed = max(abs(a[i] - b[i]) for i in range(3)) > 40
            if changed:
                raw_diff += 1
            if dynamic(a) or dynamic(b):
                union += 1
                if changed:
                    diff += 1
    delta = diff / max(1, union)
    check("F1<->F2 visual delta >=0.40 (dynamic content)", delta >= 0.40,
          f"delta={delta:.3f} rawDelta={raw_diff / (w * h):.3f} union={union}px")

    # Charge arc on F2: dark track + gold-orange filled sweep in the
    # annulus around the shooter (carrier display pos 503.6,237.3
    # at 1280 from the R3 staging, aim at the left goal).
    import math
    # Centreline sampling: walk the arc at three radii and classify
    # each sample as filled (gold-orange) or track (dark), so nearby
    # disc outlines/shadows cannot masquerade as gauge track.
    ccx, ccy = 503.6, 237.3
    aim = math.atan2(426 - 237.3, 32 - 503.6)
    a0 = aim - 2.1
    track_px = filled_px = 0
    for step_i in range(90):
        ang = a0 + 4.2 * step_i / 89
        for rad in (50, 54, 58):
            x = round((ccx + math.cos(ang) * rad) / 5)
            y = round((ccy + math.sin(ang) * rad) / 4.5)
            if 0 <= x < w and 0 <= y < h:
                px = shape.getpixel((x, y))
                if px[0] > 170 and px[1] > 85 and px[2] < 140:
                    filled_px += 1
                elif near(px, (11, 30, 38), 20) and px[1] < 45:
                    track_px += 1
    ratio = filled_px / max(1, filled_px + track_px)
    check("charge arc dark_track>=18px filled>=12px ratio 0.55-0.85",
          track_px >= 18 and filled_px >= 12 and 0.55 <= ratio <= 0.85,
          f"track={track_px}px filled={filled_px}px ratio={ratio:.2f}")

    # Stamina pills read at 256: per-team percentage chips flanking
    # the split bar. Gate: numeral ink >=7px tall and ink-vs-chip
    # contrast >=7:1 on both pills, both live frames.
    def core_extent(counts, floor, contiguous=False):
        # Glyph-core extent: indices whose ink count reaches
        # max(floor, 50% of the peak count). Canvas-scaled PNG
        # and JPG+LANCZOS fringes differ by 1px AA halos; the
        # core reads identically on both paths (stamina pills:
        # inkH=8, clearance=5px on PNG-fresh and JPG-committed
        # alike). Rows pass contiguous=True: the glyph mass is
        # one contiguous run, and isolated bright features
        # outside it (a pitch line one row below the pill on
        # canvas-scaled PNGs) are not ink. Columns stay
        # unanchored — digit columns are naturally gappy.
        # Gates unchanged.
        if not counts or max(counts.values()) == 0:
            return []
        if contiguous:
            idx = sorted(counts)
            runs, run = [], [idx[0]] if counts[idx[0]] >= floor else []
            for i in idx[1:]:
                if counts[i] >= floor and run and i == run[-1] + 1:
                    run.append(i)
                elif counts[i] >= floor:
                    if run:
                        runs.append(run)
                    run = [i]
                elif run:
                    runs.append(run)
                    run = []
            if run:
                runs.append(run)
            if not runs:
                return []
            pool = max(runs, key=lambda r: (len(r), sum(counts[i] for i in r)))
        else:
            pool = sorted(counts)
        cut = max(floor, -(-max(counts[i] for i in pool) // 2))
        return [i for i in pool if counts[i] >= cut]

    def pill_measure(img, x0, x1, y0=23, y1=33):
        ink = [img.getpixel((x, y)) for y in range(y0, y1) for x in range(x0, x1)
               if lum(img.getpixel((x, y))) > 0.5]
        row_counts = {y: sum(1 for x in range(x0, x1)
                             if lum(img.getpixel((x, y))) > 0.5)
                      for y in range(y0, y1)}
        rows = core_extent(row_counts, 2, contiguous=True)
        ink_h = (max(rows) - min(rows) + 1) if rows else 0
        # Median luminances: means are polluted by anti-aliased edge
        # pixels and the team-tinted pill borders inside the box.
        import statistics as _stats
        bg = [lum(img.getpixel((x, y))) for y in range(y0, y1) for x in range(x0, x1)
              if lum(img.getpixel((x, y))) < 0.3]
        if ink and bg:
            ink_l = _stats.median(lum(p) for p in ink)
            bg_l = _stats.median(bg)
            ratio = (ink_l + 0.05) / (bg_l + 0.05)
        else:
            ratio = 0.0
        return ink_h, len(ink), ratio
    for label, img in (("F2", shape), ("F3", goal)):
        for side, (x0, x1) in (("HAR", (74, 105)), ("FER", (151, 182))):
            ink_h, ink_px, ratio = pill_measure(img, x0, x1)
            check(f"stamina {side} pill ink >=7px + contrast >=7:1 at 256 ({label})",
                  ink_h >= 7 and ink_px >= 10 and ratio >= 7.0,
                  f"inkH={ink_h}px inkPx={ink_px} contrast={ratio:.2f}:1")
            # Padding clearance: ink bbox vs the pill chip's
            # edges on its mid row (the leading "1" crowded the
            # border at the old +26 padding). The chip run is
            # walked from the ink outward until pitch-green or
            # team-fill pixels: border-column counting breaks
            # on the amber bar fill and the STAMINA bolt.
            col_counts = {x: sum(1 for y in range(23, 33)
                                 if lum(img.getpixel((x, y))) > 0.5)
                          for x in range(x0, x1)}
            ink_cols = core_extent(col_counts, 2)
            # Chip interior walk: ink, chip fill, and neutral
            # AA gray are interior; the team-coloured border
            # (hue family, not a tolerance box — the box
            # flipped on the PNG/JPG border pixel) and pitch
            # green stop the walk. Reads identically on
            # PNG-fresh and JPG-committed frames.
            def border_family(px):
                r, g, b = px
                if side == "HAR":
                    return r > g > b and r > 90 and (r - b) > 40
                return g > r + 40 and b > r + 20 and g > 80
            def interior(px):
                green = px[1] > px[0] + 15 and px[1] > px[2] + 10 and px[0] < 90
                if border_family(px) or green:
                    return False
                if lum(px) > 0.5 or lum(px) < 0.35:
                    return True
                return (max(px) - min(px)) < 25
            if ink_cols:
                mid_y = 28
                chip_l = min(ink_cols)
                while chip_l > 0 and interior(img.getpixel((chip_l - 1, mid_y))):
                    chip_l -= 1
                chip_r = max(ink_cols)
                while chip_r < 255 and interior(img.getpixel((chip_r + 1, mid_y))):
                    chip_r += 1
                clearance = min(min(ink_cols) - chip_l, chip_r - max(ink_cols))
            else:
                clearance = 0
            check(f"stamina {side} pill padding clearance >=4px at 256 ({label})",
                  clearance >= 4,
                  f"clearance={clearance}px inkCols={min(ink_cols) if ink_cols else '-'}..{max(ink_cols) if ink_cols else '-'}")

    # Charge chip carries its POWER label (gold glyphs above the
    # % numerals) so the readout cannot be mistaken for a second
    # stamina meter. Box placed left of the carrier by the
    # clearance solver: 256-coords x44-90, y42-63 (R3 staging).
    power_px = sum(1 for y in range(43, 53) for x in range(44, 91)
                   if near(shape.getpixel((x, y)), GOLD, 70))
    pct_px = sum(1 for y in range(52, 64) for x in range(44, 91)
                 if lum(shape.getpixel((x, y))) > 0.5)
    check("charge chip POWER label + % numerals read at 256",
          power_px >= 8 and pct_px >= 10,
          f"powerPx={power_px} pctPx={pct_px}")

    # Keycap grammar (FINALPREP5): borderless 66x50 caps with
    # 58px glyphs and a 5px same-colour stroke (measured ink
    # heights at 256: J 11px, K 9px, 2 9px on both render
    # paths). Gemini B5 on FINALPREP4: [J] thinned against
    # PASS and [2] crowded x4 across the divider — the PASS
    # text now sits 55px clear of the cap inside a wider
    # pill (x64..420) and the badge shifts right
    # (x560..944), widening the divider. Gates below lock
    # both named gaps at >=10px at 256 plus the divider.
    def is_gold_band(px):
        return px[0] > 200 and 150 < px[1] < 225 and px[2] < 130

    def is_dark_band(px):
        return lum(px) < 0.04

    pass_r = max([x for x in range(0, 95)
                  if sum(1 for y in range(146, 156) if is_dark_band(shape.getpixel((x, y)))) >= 6],
                 default=0)
    badge_l = min([x for x in range(95, 256)
                   if sum(1 for y in range(146, 156) if is_gold_band(shape.getpixel((x, y)))) >= 6],
                  default=255)
    pill_gap = badge_l - pass_r - 1
    check("keycap pill gap >=16px at 256 (PASS pill to formation badge)",
          pill_gap >= 16, f"gap={pill_gap}px passR={pass_r} badgeL={badge_l}")

    def is_cream(px):
        return px[0] > 235 and px[1] > 225 and px[2] > 195

    def glyph_ink(box_cols, box_rows, glyph_test):
        pts = [(x, y) for y in box_rows for x in box_cols
               if glyph_test(shape.getpixel((x, y)))]
        rows = sorted(set(y for _, y in pts))
        return len(pts), (rows[-1] - rows[0] + 1) if rows else 0

    j_px, j_h = glyph_ink(range(17, 28), range(146, 156),
                          lambda px: lum(px) < 0.15)
    k_px, k_h = glyph_ink(range(37, 47), range(48, 58),
                          lambda px: lum(px) < 0.15)
    two_px, two_h = glyph_ink(range(117, 128), range(146, 156),
                              lambda px: px[0] > 200 and px[1] > 190 and px[2] > 150)
    check("keycap glyphs read at 256 (J/2/K ink in cap, >=9px tall)",
          j_px >= 12 and j_h >= 9 and k_px >= 20 and k_h >= 9
          and two_px >= 10 and two_h >= 9,
          f"J px={j_px} h={j_h} | 2 px={two_px} h={two_h} | K px={k_px} h={k_h}")

    # Named keycap gaps (FINALPREP5, Gemini B5): [J] cap ->
    # PASS ink and x4 ink -> [2] cap, each >=10px at 256,
    # plus [2] cap -> PRESS ink at the same floor. Cap edges
    # read from majority columns (cream cap / dark cap);
    # text ink from gold (PASS) and dark-on-gold (PRESS).
    jcap_r = max([x for x in range(5, 45)
                  if sum(1 for y in range(146, 156) if is_cream(shape.getpixel((x, y)))) >= 6],
                 default=0)
    pass_ink = [x for x in range(25, 100)
                if sum(1 for y in range(146, 156) if is_gold_band(shape.getpixel((x, y)))) >= 3]
    # Cap edges from row 146 (cap top band, glyph-free: the
    # '2' ink starts at row 147): the longest dark run in
    # that row is the cap; the badge's own border stroke is
    # a separate 1-2px run. Majority-row counts fail here —
    # the cream glyph eats most rows of the central columns.
    cap_runs = []
    run_s = None
    for x in range(105, 140):
        if is_dark_band(shape.getpixel((x, 146))):
            if run_s is None:
                run_s = x
        elif run_s is not None:
            cap_runs.append((run_s, x - 1))
            run_s = None
    if run_s is not None:
        cap_runs.append((run_s, 139))
    # Glyph AA splits the cap's top row into fragments; the
    # cap spans the first to last run of width >=3 (the
    # badge border run is 1-2px and PRESS ink starts lower).
    cap_frags = [r for r in cap_runs if r[1] - r[0] + 1 >= 3]
    cap2_l = cap_frags[0][0] if cap_frags else 255
    cap2_r = cap_frags[-1][1] if cap_frags else 255
    press_l = min([x for x in range(cap2_r + 3, 185)
                   if sum(1 for y in range(146, 156) if is_dark_band(shape.getpixel((x, y)))) >= 3],
                  default=255)
    j_gap = (min(pass_ink) - jcap_r - 1) if pass_ink else 0
    x4_gap = (cap2_l - max(pass_ink) - 1) if pass_ink else 0
    two_gap = press_l - cap2_r - 1
    check("keycap gaps >=10px at 256 ([J]->PASS, x4->[2], [2]->PRESS)",
          j_gap >= 10 and x4_gap >= 10 and two_gap >= 10,
          f"Jgap={j_gap}px x4gap={x4_gap}px 2gap={two_gap}px "
          f"jcapR={jcap_r} passInk={min(pass_ink) if pass_ink else '-'}..{max(pass_ink) if pass_ink else '-'} "
          f"cap2={cap2_l}..{cap2_r} pressL={press_l}")

    # Cover band carries NO restart segment (FINALPREP4
    # amendment, muse2 B2 peer measurement): the corner
    # delivery reads via taker + arc and breadth via the
    # title's "3 SET PIECES", so the cover capsule is
    # score/clock | weather only and the SLIP token holds
    # its right-edge air at true 256. Probes: band cols
    # 5..32 (left of the score group) carry no text ink,
    # and the score text holds >=7px cap ink. Ink edges
    # at lum>0.5 (the harbour chip at lum ~0.44 and JPEG
    # border halos at lum 0.3-0.5 stay below threshold).
    seg_ink = sum(1 for y in range(1, 10) for x in range(5, 33)
                  if lum(cover.getpixel((x, y))) > 0.5)
    score_rows = [y for y in range(1, 10)
                  if sum(1 for x in range(37, 101) if lum(cover.getpixel((x, y))) > 0.5) >= 3]
    score_ink_h = (max(score_rows) - min(score_rows) + 1) if score_rows else 0
    score_ink_l = min([x for x in range(33, 101)
                       if sum(1 for y in range(1, 10) if lum(cover.getpixel((x, y))) > 0.5) >= 2],
                      default=101)
    check("cover band: no restart segment (cols 5..32 ink-free) + score ink >=7px cap at 256",
          seg_ink == 0 and score_ink_h >= 7,
          f"segInkPx={seg_ink} scoreInkH={score_ink_h}px scoreL={score_ink_l}")

    # Micro-glyph class (fix7): judged separators are drawn
    # geometry. A separator dot reads at 256 as a compact light
    # run at mid-cap height with dark columns on both sides —
    # a text middot collapses into a hyphen-like stroke fused
    # to its neighbours instead. Dots are r=7.5 at 1280 (3px
    # geometric diameter at 256): bright core >=2px with AA
    # edges spanning >=3px at a low threshold.
    def is_light(img, x, y, t=0.4):
        return lum(img.getpixel((x, y))) > t

    def dot_reads(img, rows, dot_cols, dark_cols):
        hits = 0
        for y in rows:
            if any(is_light(img, x, y) for x in dot_cols) and all(not is_light(img, x, y) for x in dark_cols):
                hits += 1
        return hits

    def dot_span(img, y, x0, x1, t=0.1):
        cols = [x for x in range(x0, x1) if lum(img.getpixel((x, y))) > t]
        return (max(cols) - min(cols) + 1) if cols else 0

    def light_runs(img, y, x0, x1, t=0.1):
        runs = []
        s = None
        for x in range(x0, x1):
            if lum(img.getpixel((x, y))) > t:
                if s is None:
                    s = x
            elif s is not None:
                runs.append((s, x - 1))
                s = None
        if s is not None:
            runs.append((s, x1 - 1))
        return runs

    def find_dot_run(img, y, x0, x1, min_gap=2):
        # A separator dot (r=9 at 1280) reads as an isolated
        # light run 2-6px wide with dark gaps to the nearest
        # glyph runs on both sides. Returns (a, b, gapL, gapR)
        # of the best candidate (widest gaps), or None.
        runs = light_runs(img, y, x0, x1)
        best = None
        for i, (a, b) in enumerate(runs):
            if not (2 <= b - a + 1 <= 6):
                continue
            gap_l = a - runs[i - 1][1] - 1 if i > 0 else 99
            gap_r = runs[i + 1][0] - b - 1 if i + 1 < len(runs) else 99
            if gap_l >= min_gap and gap_r >= min_gap:
                score = min(gap_l, gap_r)
                if best is None or score > best[4]:
                    best = (a, b, gap_l, gap_r, score)
        return best[:4] if best else None

    def find_dot_run2(img, y, x0, x1, min_gap=1):
        # Dot discriminator vs mid-height glyph fragments
        # (en-dashes, digit waists): a round dot appears at a
        # consistent x-range across rows y-1..y+1 and is
        # absent at rows y-4 and y+4, where glyph stems and
        # cap rows still carry ink. Span = widest run across
        # the three centre rows. Returns (a, b, gapL, gapR).
        def overlap(runs, a, b):
            return any(not (rb < a - 1 or ra > b + 1) for (ra, rb) in runs)
        runs = light_runs(img, y, x0, x1)
        best = None
        for i, (a, b) in enumerate(runs):
            if not (2 <= b - a + 1 <= 6):
                continue
            if not overlap(light_runs(img, y - 1, x0, x1), a, b):
                continue
            if not overlap(light_runs(img, y + 1, x0, x1), a, b):
                continue
            if overlap(light_runs(img, y - 4, x0, x1), a, b):
                continue
            if overlap(light_runs(img, y + 4, x0, x1), a, b):
                continue
            gap_l = a - runs[i - 1][1] - 1 if i > 0 else 99
            gap_r = runs[i + 1][0] - b - 1 if i + 1 < len(runs) else 99
            if gap_l < min_gap or gap_r < min_gap:
                continue
            span = b - a + 1
            for yy in (y - 1, y + 1):
                for (ra, rb) in light_runs(img, yy, x0, x1):
                    if not (rb < a - 1 or ra > b + 1):
                        span = max(span, rb - ra + 1)
            # Edge gaps (99) cap at 3 and ties break toward
            # the window centre, so a glyph fragment at the
            # window edge cannot outscore the centred dot.
            score = min(gap_l, gap_r, 3) * 100 - abs((a + b) / 2 - (x0 + x1) / 2)
            if best is None or score > best[4]:
                best = (a, b, gap_l, gap_r, score, span)
        if best is None:
            return None
        return (best[0], best[0] + best[5] - 1, best[2], best[3])

    def dark_run(img, y, x_from, step):
        n = 0
        x = x_from
        while 0 <= x < img.width and not is_light(img, x, y):
            n += 1
            x += step
        return n

    # Capsule band (FINALPREP4): ONE pill x16..1226,
    # y1..40 at 1280 -> cols 3..245, rows 0..9 at 256,
    # carrying [restart] | score/clock | weather segments
    # split by dividers at x280 (col 56) and x846 (col
    # 169). Probes: (a) single contiguous pill rect — no
    # gap wider than 2 cols in band material across cols
    # 5..244 on cover/shape/goal (the old two-capsule row
    # left a ~14-col surround gap between pills); band
    # material = ink/AA (lum>0.08) or band fill/tint
    # (dark blue-green, B-G<=12 — the surround navy sits
    # at B-G=19 and the floodlight cone blend below the
    # lum floor, so neither poses as band); (b) weather
    # segment ink >=7px with the drawn dot reading;
    # (c) >=2px ink air to the weather divider on both
    # sides; (d) right-edge air >=6px at 256 — the full
    # "RAIN · SLIP 18%" token and the band cap both end
    # by col 249/250 on every gameplay frame.
    def band_material(px):
        # Ink/AA, band fill/tint, JPEG-dark glyph counters
        # and amber-chip blends count as band material; the
        # surround navy (B-G=19, lum ~0.01) and floodlight
        # cone blends (lum ~0.05) do not, so an open gap
        # between capsules still breaks the run.
        return (lum(px) > 0.06
                or (px[0] < 34 and px[1] - px[0] >= 12 and px[2] - px[1] <= 16)
                or (px[0] <= 10 and px[1] <= 14 and px[2] <= 22)
                or (px[0] >= 50 and px[0] > px[1] > px[2]))

    def band_gap(img):
        cols = [x for x in range(5, 245)
                if sum(1 for y in range(1, 8) if band_material(img.getpixel((x, y)))) >= 5]
        worst = 0
        run = 0
        sset = set(cols)
        for x in range(5, 245):
            run = run + 1 if x not in sset else 0
            worst = max(worst, run)
        return worst, (max(cols) if cols else 0)

    def ink_band_h(img, y0, y1, x0, x1, t=0.5):
        rows = [y for y in range(y0, y1)
                if sum(1 for x in range(x0, x1) if lum(img.getpixel((x, y))) > t) >= 3]
        return (max(rows) - min(rows) + 1) if rows else 0

    def band_ink_edges(img, x0, x1):
        cols = [x for x in range(x0, x1)
                if sum(1 for y in range(1, 10) if lum(img.getpixel((x, y))) > 0.5) >= 2]
        return (min(cols), max(cols)) if cols else (x1, x0)

    wx_ink_h = ink_band_h(cover, 1, 9, 172, 246)
    wx_dot = find_dot_run2(cover, 4, 188, 210)
    wx_dot_span = (wx_dot[1] - wx_dot[0] + 1) if wx_dot else 0
    band_results = {}
    for label, img in (("cover", cover), ("shape", shape), ("goal", goal)):
        gap, band_r = band_gap(img)
        wx_l, wx_r = band_ink_edges(img, 170, 252)
        mid_r = band_ink_edges(img, 120, 169)[1]
        band_results[label] = (gap, band_r, wx_l, wx_r, mid_r)
    check("capsule band: single contiguous pill rect on cover/shape/goal (no gap >2 cols) at 256",
          all(v[0] <= 2 for v in band_results.values()),
          " ".join(f"{k}:gap={v[0]} bandR={v[1]}" for k, v in band_results.items()))
    check("weather segment: ink >=7px + drawn dot >=3px + >=2px divider air both sides at 256",
          wx_ink_h >= 7 and wx_dot_span >= 3
          and all(v[2] - 169 - 1 >= 2 and 169 - v[4] - 1 >= 2 for v in band_results.values()),
          f"inkH={wx_ink_h}px dot={wx_dot} dotSpan={wx_dot_span}px "
          + " ".join(f"{k}:divAirL={169 - v[4] - 1} divAirR={v[2] - 169 - 1}" for k, v in band_results.items()))
    check("band right-edge air >=6px at 256 on cover/shape/goal (token ink col <=249, band cap col <=250)",
          all(v[3] <= 249 and v[1] <= 250 for v in band_results.values()),
          " ".join(f"{k}:tokenR={v[3]} tokenAir={255 - v[3]} bandR={v[1]} bandAir={255 - v[1]}" for k, v in band_results.items()))

    # Title: two stroked text lines over the pitch (L1
    # "HARBOUR DERBY / 5V5" big, L2 "3 SET PIECES / 3
    # WEATHERS / GOLDEN GOAL"), each >=7px ink rows with
    # drawn-dot separators located dynamically per line.
    # Muse2 margin targets: title->subtitle gap >=3 rows,
    # chrome (scoreboard + title, i.e. title bottom ink
    # row - 1) <=28 rows, pitch >=112 rows.
    def line_bands(y0, y1):
        rows = [y for y in range(y0, y1)
                if sum(1 for x in range(70, 190) if lum(cover.getpixel((x, y))) > 0.45) >= 3]
        bands = []
        for y in rows:
            if bands and y - bands[-1][1] <= 1:
                bands[-1][1] = y
            else:
                bands.append([y, y])
        return bands
    title_bands = line_bands(10, 34)
    title_ink = [b[1] - b[0] + 1 for b in title_bands[:2]]
    title_gap = (title_bands[1][0] - title_bands[0][1] - 1) if len(title_bands) >= 2 else 0
    title_bottom = title_bands[1][1] if len(title_bands) >= 2 else 999
    # Dot probe rows derive from the measured line bands:
    # scan band rows (dot centre sits ~2 rows below the ink
    # midpoint) so locator rows track layout trims.
    def find_dot_in_band(band, x0, x1):
        if not band:
            return None
        mid = (band[0] + band[1]) // 2
        for y in [mid + 2, mid + 1, mid + 3, mid, mid - 1]:
            if band[0] + 2 <= y <= band[1] - 2:
                hit = find_dot_run2(cover, y, x0, x1)
                if hit:
                    return hit
        return None
    l1d = find_dot_in_band(title_bands[0] if title_bands else None, 140, 185)
    l2d = find_dot_in_band(title_bands[1] if len(title_bands) >= 2 else None, 80, 104)
    l2d2 = find_dot_in_band(title_bands[1] if len(title_bands) >= 2 else None, 146, 172)
    # Binding gap definition (re-locked): blank rows from
    # subtitle bottom ink +1 to the first row containing
    # non-pitch ink, full-width scan. Pitch lines are
    # pitch-surface ink and do NOT stop the gap (touchlines
    # at cols ~6/249 run 1px wide at 256); only player discs
    # (kit colours), ball, text and UI stop it. A row stops
    # the gap on any kit pixel or a >=3px run of text-bright
    # pixels (glyph stems/ball runs; a 1-2px line never
    # forms a 3px run). Binding measure: disc sliver at row
    # 43 -> gap 15.
    def row_has_ink(y):
        # Kit masks widened to the goal-counter hue boxes so
        # the dark teal disc sliver at row 43 (px ~87,108,93,
        # 4px contiguous run) stops the gap: binding gap 15,
        # not the 24 a tight mask reports (solid-disc row
        # 52). A >=3px contiguous kit run is required so lone
        # halfway-line AA / rain-sheen pixels (rows 29-42,
        # all isolated) cannot stop the gap.
        run = 0
        kit_run = 0
        for x in range(256):
            px = cover.getpixel((x, y))
            if (px[0] >= 160 and px[0] > px[1] + 30 and px[2] <= 130) or \
               (px[1] >= 80 and px[1] > px[0] + 20 and px[0] <= 130):
                kit_run += 1
                if kit_run >= 3:
                    return True
            else:
                kit_run = 0
            run = run + 1 if lum(px) > 0.45 else 0
            if run >= 3:
                return True
        return False
    gap_rows = 0
    first_ink_row = -1
    if title_bottom < 900:
        for y in range(title_bottom + 1, 80):
            if row_has_ink(y):
                first_ink_row = y
                break
            gap_rows += 1
    check("title: 2 lines ink >=7px + drawn dots read + subtitle->pitch gap >=3 clean rows at 256",
          len(title_ink) == 2 and min(title_ink) >= 7 and gap_rows >= 3
          and l1d and l2d and l2d2,
          f"inkBands={title_ink} gapRows={gap_rows} firstInkRow={first_ink_row} "
          f"lineGap={title_gap} bands={title_bands[:2]} dots=({l1d},{l2d},{l2d2})")

    # Muse2 chrome/pitch gates: chrome = scoreboard rows +
    # title rows = title bottom ink row - 1 (their 52 =
    # card bottom row 53 - 1); pitch = green-row extent.
    def is_green(px):
        return px[1] > px[0] + 15 and px[1] > px[2] + 10 and px[0] < 90
    pitch_rows = [y for y in range(h)
                  if sum(1 for x in range(20, 236) if is_green(cover.getpixel((x, y)))) >= 40]
    chrome_rows = title_bottom - 1
    pitch_h_rows = (pitch_rows[-1] - pitch_rows[0] + 1) if pitch_rows else 0
    check("cover dominance: chrome <=28 rows + pitch >=112 rows at 256",
          chrome_rows <= 28 and pitch_h_rows >= 112,
          f"chromeRows={chrome_rows} pitchRows={pitch_h_rows} firstGreenRow={pitch_rows[0] if pitch_rows else '-'} titleBottomRow={title_bottom}")

    # Goal delta chevron: located dynamically in the subtitle
    # band (GOAL_SUBTITLE y256-316 at 1280 -> rows 57-70).
    # The ">" signature: tip reaching right on the middle
    # rows, arms back on the top/bottom rows. R3 buy-back:
    # tip-arm clearance >=5px (R2 measured exactly 3).
    chev_rows = [y for y in range(54, 72)
                 if any(is_light(goal, x, y) for x in range(80, 115))]
    chev_span = (max(chev_rows) - min(chev_rows) + 1) if chev_rows else 0
    # Chevron isolated from the subtitle text: the arm rows
    # (56-58 top, 67-69 bottom) are text-free (subtitle cap
    # rows are 59-66), so the arm columns come from those
    # rows; the tip is the rightmost light column reachable
    # contiguously from the arm on the middle rows (the "2"
    # glyph sits behind a dark gap and cannot extend it).
    arm_top_xs = [x for y in (56, 57, 58) for x in range(80, 115) if is_light(goal, x, y)]
    arm_lo = min(arm_top_xs) if arm_top_xs else 0
    chev_arm_top = max([x for y in (56, 57, 58) for x in range(arm_lo, arm_lo + 14) if is_light(goal, x, y)] or [999])
    chev_arm_bot = max([x for y in (67, 68, 69) for x in range(arm_lo, arm_lo + 14) if is_light(goal, x, y)] or [999])
    # Tip window: chevron depth 48px at 1280 = 9.6px at 256,
    # and the "2" glyph starts >=6px past the tip (chevGap
    # 30px), so [arm_lo+4, arm_lo+13] holds the tip only.
    chev_tip = max([x for y in (62, 63, 64) for x in range(arm_lo + 4, arm_lo + 14) if is_light(goal, x, y)] or [0])
    gd = find_dot_run2(goal, 64, 105, 150)
    goal_dot_x = gd[0] if gd else -1
    goal_span = (gd[1] - gd[0] + 1) if gd else 0
    check("goal chevron > signature (span>=10, tip-arm>=5 R3 buy-back) + drawn dot (span>=3px) at 256",
          chev_span >= 10 and chev_tip - max(chev_arm_top, chev_arm_bot) >= 5
          and gd and goal_span >= 3,
          f"span={chev_span}px tipX={chev_tip} armTop={chev_arm_top} armBot={chev_arm_bot} dot={gd} dotSpan={goal_span}px")

    # Teal vs both pitch stripes (sample stripe bands inside the pitch).
    teal_px = [cover.getpixel((x, y)) for y in range(h) for x in range(w) if near(cover.getpixel((x, y)), TEAL, 50)]
    teal_avg = tuple(sum(p[i] for p in teal_px) / len(teal_px) for i in range(3))
    import statistics
    def band_median(x0, x1):
        px = [cover.getpixel((x, y)) for y in range(95, 110) for x in range(x0, x1)]
        return tuple(int(statistics.median(p[i] for p in px)) for i in range(3))
    stripeA = band_median(18, 36)
    stripeB = band_median(40, 58)
    for label, sp in (("stripeA", stripeA), ("stripeB", stripeB)):
        r = (max(lum(teal_avg), lum(sp)) + 0.05) / (min(lum(teal_avg), lum(sp)) + 0.05)
        check(f"teal vs {label} >= 3.7:1 (pixel-sampled)", r >= 3.7, f"{r:.2f}:1 pitch={sp}")

    # Outline thinnest point: scan rows through a teal disc
    # centre. Pick the leftmost teal disc deterministically
    # (component scan order is not stable across renders), and
    # take the best dark run over centre+-2 rows: a keeper's
    # centre row legitimately carries its gold stripe, which
    # thins that one row's run without thinning the outline.
    teal_discs = [c for c in comps
                  if sum(1 for p in c if is_teal(cover.getpixel(p))) > sum(1 for p in c if is_amber(cover.getpixel(p)))]
    if teal_discs:
        teal_discs.sort(key=lambda c: sum(p[0] for p in c) / len(c))
        c = teal_discs[0]
        cy = round(sum(p[1] for p in c) / len(c))
        cx = round(sum(p[0] for p in c) / len(c))
        thick = 0
        for yy in range(max(0, cy - 2), min(h, cy + 3)):
            row = [cover.getpixel((x, yy)) for x in range(max(0, cx - 9), min(w, cx + 10))]
            run = 0
            for px in row:
                if lum(px) < 0.06:
                    run += 1
                    thick = max(thick, run)
                else:
                    run = 0
        check("outline reads >=2px at 256 (dark run on disc row)", thick >= 2, f"darkRun={thick}px disc@({cx},{cy})")
    else:
        check("outline reads >=2px at 256", False, "no teal disc found")

    # Goal: 10 countable discs behind the GOAL bundle. Same
    # component method as the cover (dilate, fragment merge by
    # centre distance), with hue-widened kit masks: downscale
    # overshoot pushes tide green past the cover box. Fragment
    # floor matches the cover counter (len>=3, raw>=3) so the
    # celebration confetti surfaces as a fragment instead of
    # hiding behind thresholds; confetti pieces spawn around
    # the ball, so groups centred inside a ball-anchored
    # exclusion zone are confetti, not discs (muse2 counted
    # the piece at ~(12,66) as an 11th disc). The zone is
    # guarded: an excluded group with disc-core stats fails
    # the probe, so the exclusion can never eat a real disc.
    def is_amber_g(px):
        return px[0] >= 175 and 110 <= px[1] <= 205 and px[2] <= 115 and px[0] > px[1] + 40

    def is_teal_g(px):
        return px[0] <= 115 and px[1] >= 105 and px[2] >= 85 and px[1] > px[0] + 35

    graw = [[is_amber_g(goal.getpixel((x, y))) or is_teal_g(goal.getpixel((x, y)))
             for x in range(w)] for y in range(h)]
    gmask2 = [[any(graw[yy][xx] for yy in range(max(0, y - 1), min(h, y + 2)) for xx in range(max(0, x - 1), min(w, x + 2)))
               for x in range(w)] for y in range(h)]
    gfrags = [c for c in components(gmask2, w, h)
              if len(c) >= 3
              and sum(1 for p in c if graw[p[1]][p[0]]) >= 3
              and 6 <= sum(p[0] for p in c) / len(c) <= 250
              and 50 <= sum(p[1] for p in c) / len(c) <= 130]
    gparent = list(range(len(gfrags)))

    def gfind(i):
        while gparent[i] != i:
            gparent[i] = gparent[gparent[i]]
            i = gparent[i]
        return i

    gcents = [(sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c)) for c in gfrags]
    for i in range(len(gfrags)):
        for j in range(i + 1, len(gfrags)):
            # Merge radius 12px: the diving keeper's stretched
            # ellipse splits into fragments ~20px apart at the
            # R3 disc scale, while distinct displayed discs sit
            # >=18px apart centre-to-centre.
            if (gcents[i][0] - gcents[j][0]) ** 2 + (gcents[i][1] - gcents[j][1]) ** 2 <= 144:
                gparent[gfind(i)] = gfind(j)
    ggroups = {}
    for i, c in enumerate(gfrags):
        ggroups.setdefault(gfind(i), []).extend(c)

    def disc_like(c):
        bw = max(p[0] for p in c) - min(p[0] for p in c) + 1
        bh = max(p[1] for p in c) - min(p[1] for p in c) + 1
        raw = sum(1 for p in c if graw[p[1]][p[0]])
        # Width ceiling 28 admits the diving keeper's rotated
        # ellipse (~26px bbox); merged disc pairs run >=30.
        # Raw kit-core floor 15: every real disc carries >=23
        # raw kit px at 256 on both PNG and committed-JPG
        # paths, while JPEG-grown UI/confetti fragments carry
        # <=14 (badge-corner fragment raw=5, confetti raw=14).
        return (25 <= len(c) <= 320 and raw >= 15 and 7 <= bw <= 28 and 7 <= bh <= 24
                and len(c) / (bw * bh) >= 0.3
                and 6 <= sum(p[0] for p in c) / len(c) <= 250
                and 50 <= sum(p[1] for p in c) / len(c) <= 130)

    # Ball anchor: densest 7x7 white window in the scoring
    # mouth band (ball rests in the net at the goal capture;
    # net mesh alone never packs 7x7 white). Exclusion zone
    # radius 16px: the confetti cluster centroid sits ~11px
    # from the ball, the nearest real disc ~32px.
    def is_white_g(px):
        return all(v > 235 for v in px)

    ball_best = (0, 0, 0)
    for by in range(50, 120):
        for bx in range(0, 40):
            n = sum(1 for y in range(by - 3, by + 4) for x in range(bx - 3, bx + 4)
                    if 0 <= x < w and 0 <= y < h and is_white_g(goal.getpixel((x, y))))
            if n > ball_best[0]:
                ball_best = (n, bx, by)
    ball_c = (ball_best[1], ball_best[2])
    EXCL_R = 16

    def disc_core(c):
        # A real disc core: dense raw kit pixels in a
        # near-square, well-filled bbox. Confetti groups
        # (raw<=~5, bbox<=5px) never qualify.
        bw = max(p[0] for p in c) - min(p[0] for p in c) + 1
        bh = max(p[1] for p in c) - min(p[1] for p in c) + 1
        raw = sum(1 for p in c if graw[p[1]][p[0]])
        return raw >= 25 and min(bw, bh) >= 9 and len(c) / (bw * bh) >= 0.65

    # GOAL_BADGE rect (render.js GOAL_BADGE x332 y564 w616
    # h78 at 1280x720 -> cols 66..190, rows 125..143 at
    # 256): the route badge is UI ink in the counter band's
    # bottom rows; on the committed-JPG path its top-left
    # corner pocket splits into a disc-shaped fragment at
    # ~(79,128) (muse1's 11th disc). Groups centred inside
    # the badge rect are badge ink, excluded under the same
    # disc-core guard as the confetti zone: a real disc
    # inside the badge rect fails the probe (the badge
    # clearance checks already assert discs stay clear).
    BADGE = (66, 190, 125, 143)
    gcenters = []
    gexcluded = []
    gcore_in_zone = []
    gbadge = []
    gcore_in_badge = []
    for c in ggroups.values():
        cx = sum(p[0] for p in c) / len(c)
        cy = sum(p[1] for p in c) / len(c)
        if BADGE[0] <= cx <= BADGE[1] and BADGE[2] <= cy <= BADGE[3]:
            gbadge.append((round(cx, 1), round(cy, 1), len(c),
                           sum(1 for p in c if graw[p[1]][p[0]])))
            if disc_core(c):
                gcore_in_badge.append((round(cx, 1), round(cy, 1)))
        elif (cx - ball_c[0]) ** 2 + (cy - ball_c[1]) ** 2 <= EXCL_R ** 2:
            gexcluded.append((round(cx, 1), round(cy, 1), len(c),
                              sum(1 for p in c if graw[p[1]][p[0]])))
            if disc_core(c):
                gcore_in_zone.append((round(cx, 1), round(cy, 1)))
        elif disc_like(c):
            gcenters.append((round(cx), round(cy)))
    gcenters.sort()
    check("goal confetti exclusion: ball zone holds no disc-core group",
          ball_best[0] >= 20 and len(gcore_in_zone) == 0,
          f"ball={ball_c} white7x7={ball_best[0]} exclR={EXCL_R}px excluded={gexcluded} discCoreInZone={gcore_in_zone}")
    check("goal badge exclusion: GOAL_BADGE rect holds no disc-core group",
          len(gcore_in_badge) == 0,
          f"badge={BADGE} badgeInk={gbadge} discCoreInBadge={gcore_in_badge}")
    check("goal 10 countable discs at 256 (bundle occludes none)",
          len(gcenters) == 10,
          f"discs={len(gcenters)} centers={gcenters}")

    # Shape: 10 countable discs — the charge box is placed by
    # clearance solver so it occludes none (B2 countability
    # FAIL: the fixed below-carrier box hid two teal discs).
    # Amber mask tightened to the kit core so the gauge arc
    # (#FFB03D segments) cannot bridge the carrier disc to
    # its neighbour; fragments centred inside the charge
    # box (x44-90, y42-63 — label glyphs, solver-guaranteed
    # disc-free) are excluded.
    def is_amber_s(px):
        return 210 <= px[0] <= 250 and 140 <= px[1] <= 185 and 35 <= px[2] <= 85
    sraw = [[is_amber_s(shape.getpixel((x, y))) or is_teal(shape.getpixel((x, y)))
             for x in range(w)] for y in range(h)]
    smask = [[any(sraw[yy][xx] for yy in range(max(0, y - 1), min(h, y + 2)) for xx in range(max(0, x - 1), min(w, x + 2)))
              for x in range(w)] for y in range(h)]
    sfrags = [c for c in components(smask, w, h)
              if len(c) >= 3
              and sum(1 for p in c if sraw[p[1]][p[0]]) >= 3
              and 6 <= sum(p[0] for p in c) / len(c) <= 250
              and 40 <= sum(p[1] for p in c) / len(c) <= 140
              and not (42 <= sum(p[0] for p in c) / len(c) <= 92
                       and 40 <= sum(p[1] for p in c) / len(c) <= 65)]
    sparent = list(range(len(sfrags)))

    def sfind(i):
        while sparent[i] != i:
            sparent[i] = sparent[sparent[i]]
            i = sparent[i]
        return i

    scents = [(sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c)) for c in sfrags]
    for i in range(len(sfrags)):
        for j in range(i + 1, len(sfrags)):
            if (scents[i][0] - scents[j][0]) ** 2 + (scents[i][1] - scents[j][1]) ** 2 <= 49:
                sparent[sfind(i)] = sfind(j)
    sgroups = {}
    for i, c in enumerate(sfrags):
        sgroups.setdefault(sfind(i), []).extend(c)
    scomps = list(sgroups.values())
    scenters = [(round(sum(p[0] for p in c) / len(c)), round(sum(p[1] for p in c) / len(c)))
                for c in scomps if len(c) >= 10]
    check("shape 10 countable discs at 256 (charge box occludes none)",
          len(scenters) == 10,
          f"discs={len(scenters)} centers={scenters}")

    # Fulltime: 10 countable discs — both teams line up in
    # flank columns beside the summary card (displayPositions
    # FT staging) instead of hiding behind the opaque modal
    # (Gemini B2 countability FAIL: only 2 keepers visible).
    # Count disc-shaped kit groups in the flank bands (card
    # spans cols 34-222 at 256 after the FINALPREP7 return
    # to 940px; line-up columns at x76/x1204).
    # Guards police the card border,
    # where a real hazard would live: every counted disc
    # keeps >=10px of bbox air to the card rect (Gemini
    # B2''''': at 8px the inner discs read half-occluded),
    # and no
    # uncounted disc-core group may sit in a flank band (an
    # 11th disc cannot hide there). Card-interior kit ink is
    # text (team words, chip numerals) behind an opaque card,
    # so interior groups are not disc evidence either way.
    fraw = [[is_amber(ft.getpixel((x, y))) or is_teal(ft.getpixel((x, y)))
             for x in range(w)] for y in range(h)]
    fmask = [[any(fraw[yy][xx] for yy in range(max(0, y - 1), min(h, y + 2)) for xx in range(max(0, x - 1), min(w, x + 2)))
              for x in range(w)] for y in range(h)]
    ffrags = [c for c in components(fmask, w, h)
              if len(c) >= 3
              and sum(1 for p in c if fraw[p[1]][p[0]]) >= 3
              and 20 <= sum(p[1] for p in c) / len(c) <= 150]
    fparent = list(range(len(ffrags)))

    def ffind(i):
        while fparent[i] != i:
            fparent[i] = fparent[fparent[i]]
            i = fparent[i]
        return i

    fcens = [(sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c)) for c in ffrags]
    for i in range(len(ffrags)):
        for j in range(i + 1, len(ffrags)):
            if (fcens[i][0] - fcens[j][0]) ** 2 + (fcens[i][1] - fcens[j][1]) ** 2 <= 49:
                fparent[ffind(i)] = ffind(j)
    fgroups = {}
    for i, c in enumerate(ffrags):
        fgroups.setdefault(ffind(i), []).extend(c)

    def fdisc_core(c):
        bw = max(p[0] for p in c) - min(p[0] for p in c) + 1
        bh = max(p[1] for p in c) - min(p[1] for p in c) + 1
        raw = sum(1 for p in c if fraw[p[1]][p[0]])
        return raw >= 25 and min(bw, bh) >= 9 and len(c) / (bw * bh) >= 0.65

    def fdisc_like(c):
        bw = max(p[0] for p in c) - min(p[0] for p in c) + 1
        bh = max(p[1] for p in c) - min(p[1] for p in c) + 1
        raw = sum(1 for p in c if fraw[p[1]][p[0]])
        return (25 <= len(c) <= 320 and raw >= 15 and 7 <= bw <= 28 and 7 <= bh <= 24
                and len(c) / (bw * bh) >= 0.3)

    fcenters = []
    fborder_air = 999
    funknown_core = []
    for c in fgroups.values():
        cx = sum(p[0] for p in c) / len(c)
        cy = sum(p[1] for p in c) / len(c)
        if cx > 32 and cx < 224:
            continue
        if fdisc_like(c):
            fcenters.append((round(cx), round(cy)))
            if cx <= 32:
                fborder_air = min(fborder_air, 34 - (max(p[0] for p in c) + 1))
            else:
                fborder_air = min(fborder_air, min(p[0] for p in c) - 223)
        elif fdisc_core(c):
            funknown_core.append((round(cx), round(cy)))
    fcenters.sort()
    check("fulltime line-up discs keep >=10px air to the card border, no uncounted disc-core in flanks",
          fborder_air >= 10 and len(funknown_core) == 0,
          f"borderAir={fborder_air}px uncountedCore={funknown_core}")
    check("fulltime 10 countable discs at 256 (line-up flanks the card)",
          len(fcenters) == 10,
          f"discs={len(fcenters)} centers={fcenters}")

    # FT inner padding (FINALPREP7): every text row keeps
    # >=8px of ink air to the card inner edges (card cols
    # 34..222 at 256) instead of sitting flush. The scan
    # excludes the border-stroke columns (33-34 / 221-222)
    # so the gold frame never masquerades as text ink.
    # Row windows (FINALPREP9 stack): HAR ~52-61, FER
    # ~71-80, GG ~87-96, stats chips ~98-122, FINISH
    # ~124-134, MOTM ~136-144, REMATCH ~146-156.
    # Threshold 0.3 so team-colour words and the
    # POWER tint count as ink (chip borders sit below it).
    def ft_line_margins(y0, y1, t=0.3):
        cols = [x for x in range(36, 221)
                if sum(1 for y in range(y0, y1) if lum(ft.getpixel((x, y))) > t) >= 2]
        if not cols:
            return (0, 0)
        return (min(cols) - 34, 222 - max(cols))
    ft_margins = {
        "HAR": ft_line_margins(52, 66), "FER": ft_line_margins(70, 84),
        "GG": ft_line_margins(85, 99), "stats": ft_line_margins(97, 123),
        "FINISH": ft_line_margins(123, 135), "MOTM": ft_line_margins(134, 147),
        "REMATCH": ft_line_margins(144, 158),
    }
    check("FT row inner padding >=8px to card edges at 256 (HAR/FER/GG/stats/FINISH/MOTM/REMATCH)",
          all(min(m) >= 8 for m in ft_margins.values()),
          " ".join(f"{k} L={m[0]} R={m[1]}" for k, m in ft_margins.items()))

    # FT card inner-border clearance on all four sides
    # (FINALPREP9, Gemini D8): no card content may sit flush
    # against the gold frame at 256. Left/right reuse the
    # row margins above plus title/subtitle rows; top =
    # dark rows between the gold top border (stroke rows
    # ~8-9) and the title ink; bottom = dark rows between
    # the REMATCH glyph bottoms and the frame's bottom row
    # (the card rect y40+690=730 puts the bottom stroke
    # past the 720 frame edge, so row 159 is the judged
    # bottom inner edge — FINALPREP8 glyphs ran into it).
    def ft_gold_row(y):
        return sum(1 for x in range(60, 197)
                   if ft.getpixel((x, y))[0] > 180 and ft.getpixel((x, y))[1] > 140
                   and ft.getpixel((x, y))[2] < 130)
    border_rows = [y for y in range(4, 16) if ft_gold_row(y) >= 50]
    border_bottom = max(border_rows) if border_rows else 9
    title_ink_rows = [y for y in range(border_bottom + 1, 34)
                      if sum(1 for x in range(36, 221) if lum(ft.getpixel((x, y))) > 0.3) >= 3]
    clear_top = (min(title_ink_rows) - border_bottom - 1) if title_ink_rows else 0
    rematch_ink_rows = [y for y in range(144, 160)
                        if sum(1 for x in range(90, 167) if lum(ft.getpixel((x, y))) > 0.32) >= 3]
    rematch_bottom = max(rematch_ink_rows) if rematch_ink_rows else 159
    clear_bottom = 159 - rematch_bottom
    side_margins = list(ft_margins.values()) + [ft_line_margins(17, 32), ft_line_margins(33, 46)]
    clear_left = min(m[0] for m in side_margins)
    clear_right = min(m[1] for m in side_margins)
    check("FT card inner-border clearance >=2px at 256 on all four sides (FINALPREP9)",
          clear_top >= 2 and clear_bottom >= 2 and clear_left >= 2 and clear_right >= 2,
          f"top={clear_top}px bottom={clear_bottom}px left={clear_left}px right={clear_right}px "
          f"borderBottomRow={border_bottom} rematchInkBottomRow={rematch_bottom}")

    # Goal: GK zone teal distinctness.
    zone_teal = sum(1 for y in range(55, 116) for x in range(0, 61) if near(goal.getpixel((x, y)), TEAL, 70))
    check("goal GK zone teal >= 60px", zone_teal >= 60, f"teal={zone_teal}px in x0-60,y55-115")
    # FER keeper disc: densest teal blob inside the zone.
    gmask = [[near(goal.getpixel((x, y)), TEAL, 70) for x in range(w)] for y in range(h)]
    gcomps = [c for c in components(gmask, w, h) if len(c) >= 6 and min(p[0] for p in c) < 60 and 55 <= sum(p[1] for p in c) / len(c) <= 115]
    if gcomps:
        c = max(gcomps, key=len)
        cx = round(sum(p[0] for p in c) / len(c))
        cy = round(sum(p[1] for p in c) / len(c))
        teal = amber = gold = 0
        for y in range(cy - 3, cy + 4):
            for x in range(cx - 3, cx + 4):
                if (x - cx) ** 2 + (y - cy) ** 2 <= 9 and (x - 11) ** 2 + (y - 89) ** 2 >= 81:
                    px = goal.getpixel((x, y))
                    if near(px, TEAL, 70):
                        teal += 1
                    elif near(px, GOLD, 35):
                        gold += 1
                    elif near(px, AMBER, 45):
                        amber += 1
        frac = teal / max(1, teal + amber + gold)
        check("goal GK disc >=80% single-kit (teal)", frac >= 0.8, f"disc@({cx},{cy}) teal={teal} amber={amber} gold={gold} frac={frac:.2f}")
    else:
        check("goal GK disc >=80% single-kit (teal)", False, "no teal disc in GK zone")

    # Goal badge ink height: dark glyphs inside the gold badge band
    # (badge relocated to the lower pitch band, 256-rows 120-139).
    badge_rows = [y for y in range(118, 142) if any(near(goal.getpixel((x, y)), DARK, 60) for x in range(66, 190))]
    ink = (max(badge_rows) - min(badge_rows) + 1) if badge_rows else 0
    check("goal PLACED badge ink >= 10px at 256", ink >= 10, f"ink={ink}px")

    # Orphan surge bar: the old amber scarf strip under the right
    # crowd dots (256-box x138-156, y28-29) must hold zero amber px.
    orphan = sum(1 for y in range(28, 30) for x in range(138, 157) if is_amber(goal.getpixel((x, y))))
    check("goal orphan surge bar px == 0", orphan == 0, f"orphanAmberPx={orphan}")

    # FT: FINISH row numeral ink + 3 ledger text rows.
    # The finish split sits on its own row (~124-134);
    # each route numeral (x3 gold ~133-149, x2 power
    # ~196-210) must hold >=8 ink rows.
    def ft_ink_rows(x0, x1, y0, y1, t):
        rows = [y for y in range(y0, y1)
                if sum(1 for x in range(x0, x1) if lum(ft.getpixel((x, y))) > t) >= 3]
        return (max(rows) - min(rows) + 1) if rows else 0
    # Ink extent is measured at half the ink's own
    # luminance (the sweep's convention: gold 0.32 of 0.62,
    # cream 0.45 of 0.9); the POWER tint sits at lum 0.36,
    # so its extent threshold is 0.18.
    fin_ink1 = ft_ink_rows(130, 152, 123, 135, 0.32)
    fin_ink2 = ft_ink_rows(193, 213, 123, 135, 0.18)
    check("FT FINISH row numerals ink >= 8px each at 256",
          fin_ink1 >= 8 and fin_ink2 >= 8,
          f"placedNum={fin_ink1}px powerNum={fin_ink2}px")
    # FINALPREP6 ledger: one row per team (HAR ~58, FER
    # ~76) plus the GG callout (~92); stats chips and MOTM
    # follow at ~98-122 / ~140. Cream band scan (lum>0.4)
    # counts the rows; the amber/teal team words opening
    # each ledger row are counted by kit-colour pixels
    # (blended cream AA falls inside wide near() tolerances,
    # so colour counting cannot share the band scan).
    def text_bands(y0, y1, min_px=12):
        rows = []
        for y in range(y0, y1):
            n = sum(1 for x in range(36, 220) if lum(ft.getpixel((x, y))) > 0.4)
            if n >= min_px:
                rows.append(y)
        bands = []
        for y in rows:
            if bands and y - bands[-1][1] <= 2:
                bands[-1][1] = y
            else:
                bands.append([y, y])
        return bands
    ledger_bands = text_bands(50, 98)
    har_hdr = sum(1 for y in range(52, 66) for x in range(40, 92)
                  if near(ft.getpixel((x, y)), AMBER, 80))
    fer_hdr = sum(1 for y in range(70, 84) for x in range(40, 92)
                  if near(ft.getpixel((x, y)), TEAL, 80))
    check("FT ledger = HAR row + FER row + GG callout at 256 (team-colour words lead)",
          len(ledger_bands) == 3 and har_hdr >= 15 and fer_hdr >= 15,
          f"creamRows={len(ledger_bands)} at y={[b[0] for b in ledger_bands]} harWordPx={har_hdr} ferWordPx={fer_hdr}")
    finish_bands = text_bands(123, 135)
    motm_bands = text_bands(135, 146)
    check("FT FINISH/MOTM = 1 band each at 256",
          len(finish_bands) == 1 and len(motm_bands) == 1,
          f"finishRows={len(finish_bands)} motmRows={len(motm_bands)}")

    # Ink heights: ledger rows and the two stats rows must each
    # clear 6px of glyph height at 256. A line's cap height is
    # its ink-row extent: mixed-case lines (digit tops above an
    # x-height body) split into sub-runs, so ink rows group into
    # bands across gaps of <=2px and the band extent is measured.
    def ink_bands(img, y0, y1, x0, x1, min_light=12, t=0.5):
        rows = [y for y in range(y0, y1)
                if sum(1 for x in range(x0, x1) if lum(img.getpixel((x, y))) > t) >= min_light]
        bands = []
        for y in rows:
            if bands and y - bands[-1][1] <= 2:
                bands[-1][1] = y
            else:
                bands.append([y, y])
        return [b[1] - b[0] + 1 for b in bands]
    # FINALPREP6 glance gates (B2''''): every FT row holds
    # >=8px of cap ink AND >=4px mean character width at
    # 256 — the old card passed ink alone at ~3px/char.
    def row_char_width(y0, y1, chars):
        cols = [x for x in range(36, 221)
                if sum(1 for y in range(y0, y1) if lum(ft.getpixel((x, y))) > 0.3) >= 2]
        return (max(cols) - min(cols) + 1) / chars if cols else 0
    ledger_ink = ink_bands(ft, 50, 98, 36, 220, min_light=8, t=0.3)
    ledger_cw = [row_char_width(52, 66, 25), row_char_width(70, 84, 26),
                 row_char_width(89, 103, 24)]
    check("FT ledger ink >=8px per row + char width >=4px@256 (HAR/FER/GG)",
          len(ledger_ink) == 3 and min(ledger_ink) >= 8 and min(ledger_cw) >= 4,
          f"inkBands={ledger_ink} charW={[round(v, 1) for v in ledger_cw]}")
    stats_ink = ink_bands(ft, 97, 123, 36, 220, min_light=5, t=0.3)
    check("FT stats chips = label band + numeral band at 256",
          len(stats_ink) == 2 and min(stats_ink) >= 8,
          f"statsBands={stats_ink}")
    finish_ink = ink_bands(ft, 123, 134, 36, 220, min_light=8, t=0.3)
    motm_ink = ink_bands(ft, 135, 146, 36, 220, min_light=8)
    motm_cw = row_char_width(135, 146, 25)
    finish_cw = row_char_width(123, 135, 27)
    sub_cw = row_char_width(33, 46, 23)
    check("FT stats numerals ink >=8px + FINISH/MOTM ink >=8px + FINISH/MOTM/subtitle char width >=4px@256",
          len(stats_ink) >= 1 and min(stats_ink) >= 8
          and len(finish_ink) >= 1 and min(finish_ink) >= 8
          and len(motm_ink) >= 1 and min(motm_ink) >= 8
          and motm_cw >= 4 and finish_cw >= 4 and sub_cw >= 4,
          f"statsBands={stats_ink} finishBands={finish_ink} motmBands={motm_ink} "
          f"finishCharW={finish_cw:.1f} motmCharW={motm_cw:.1f} subCharW={sub_cw:.1f}")

    # Drawn separator dots on the FT card: the two ledger
    # dots (44px slots between scorer segments) and the GG
    # dot (112px slot between "GG #7 OTTO" and the route).
    # Each must read as an isolated mid-height run with dark
    # air on both sides. Muse2 hard gate: GG dot right air
    # <8px fails (112px slot holds 9.4px geometric air).
    def ft_dot(rows, dot_cols, dark_cols):
        return dot_reads(ft, rows, dot_cols, dark_cols)

    # GG dot located as an isolated run on the GG row
    # (y~92); air = dark columns to the nearest glyph runs.
    gg_dot = find_dot_run(ft, 92, 100, 175)
    ledger_span = (gg_dot[1] - gg_dot[0] + 1) if gg_dot else 0
    ledger_air_l = gg_dot[2] if gg_dot else 0
    ledger_air_r = gg_dot[3] if gg_dot else 0
    sd1 = find_dot_run2(ft, 58, 112, 152, min_gap=1)
    sd2 = find_dot_run2(ft, 76, 112, 152, min_gap=1)
    stats_span1 = (sd1[1] - sd1[0] + 1) if sd1 else 0
    stats_span2 = (sd2[1] - sd2[0] + 1) if sd2 else 0
    check("FT drawn dots read at 256 (GG separator + both ledger separators, spans>=3px, GG air>=8px/side muse2 gate)",
          gg_dot and sd1 and sd2
          and ledger_span >= 3 and stats_span1 >= 3 and stats_span2 >= 3
          and ledger_air_l >= 8 and ledger_air_r >= 8,
          f"ggDot={gg_dot} ggSpan={ledger_span}px airL={ledger_air_l}px airR={ledger_air_r}px "
          f"harDot={sd1} span1={stats_span1}px ferDot={sd2} span2={stats_span2}px")

    # Cover apron below the pitch (rows 149-159): the near-side
    # crowd dots (rows 153/155/158) are venue, not text. Every
    # other apron row must stay free of text-like light runs;
    # route telemetry on the cover read as clutter at judge
    # scale, so route evidence lives on the goal/FT frames.
    crowd_rows = {153, 155, 158}
    apron_bad = [y for y in range(149, 160) if y not in crowd_rows
                 and sum(1 for x in range(16, 240) if lum(cover.getpixel((x, y))) > 0.5) >= 10]
    crowd_max_run = 0
    for y in crowd_rows:
        run = 0
        for x in range(16, 240):
            run = run + 1 if lum(cover.getpixel((x, y))) > 0.5 else 0
            crowd_max_run = max(crowd_max_run, run)
    check("cover apron clean: no text bands below the pitch (crowd dots only)",
          len(apron_bad) == 0 and crowd_max_run <= 3,
          f"badRows={apron_bad} crowdMaxRun={crowd_max_run}px")

    # POWER numeral tint: hue separation from the PLACED
    # gold numeral plus contrast against the dark card,
    # sampled from each FINISH numeral's bright pixels.
    import colorsys
    import statistics as _stats
    def bright_median(x0, x1, y0, y1):
        px = [ft.getpixel((x, y)) for y in range(y0, y1) for x in range(x0, x1)
              if lum(ft.getpixel((x, y))) > 0.3]
        if not px:
            return (0, 0, 0)
        px.sort(key=lum)
        return px[len(px) // 2]
    placed_fill = bright_median(133, 150, 124, 134)
    power_fill = bright_median(196, 212, 124, 134)
    def hue_deg(rgb):
        return colorsys.rgb_to_hsv(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255)[0] * 360
    hue_delta = abs(hue_deg(power_fill) - hue_deg(placed_fill))
    text_ratio = (lum(power_fill) + 0.05) / (lum(DARK) + 0.05)
    check("FT POWER numeral hue delta >= 18deg vs PLACED gold", hue_delta >= 18,
          f"delta={hue_delta:.1f}deg placed={placed_fill} power={power_fill}")
    check("FT POWER numeral contrast vs dark card >= 4.5:1", text_ratio >= 4.5, f"{text_ratio:.2f}:1")

    # -------------------------------------------------------
    # [SS] Stroke-survival sweep (ported from r3-qa 75274c1,
    # regions recalibrated to the integrated R3 geometry):
    # every judged text element must hold >=6.5px of measured
    # cap-ink rows at 256 (AA-inclusive ink-row extent), every
    # separator dot a >=3px run, the chevron tip-arm >=4px,
    # and the GG dot >=8px clear air per side (muse2 gate).
    # -------------------------------------------------------
    T_TEXT = 0.45
    T_GOLD = 0.32

    def ss_rows(img, x0, x1, y0, y1, t, minpx=3):
        return [y for y in range(y0, y1)
                if sum(1 for x in range(x0, x1) if lum(img.getpixel((x, y))) > t) >= minpx]

    def ss_dark_rows(img, x0, x1, y0, y1, minpx=6):
        return [y for y in range(y0, y1)
                if sum(1 for x in range(x0, x1) if lum(img.getpixel((x, y))) < 0.15) >= minpx]

    def ss_ink(img, x0, x1, y0, y1, t, minpx=3):
        rows = ss_rows(img, x0, x1, y0, y1, t, minpx)
        return (max(rows) - min(rows) + 1) if rows else 0

    def ss_ink_core(img, x0, x1, y0, y1, t, minpx=3):
        # Stamina pills: glyph-core rows so PNG-fresh and
        # JPG-committed measurements agree (AA fringe rows
        # differ by path; the core does not). Gate unchanged.
        counts = {y: sum(1 for x in range(x0, x1)
                         if lum(img.getpixel((x, y))) > t)
                  for y in range(y0, y1)}
        rows = core_extent(counts, minpx, contiguous=True)
        return (max(rows) - min(rows) + 1) if rows else 0

    def ss_ink_cols(img, cols, y0, y1, t, minpx=10):
        rows = []
        for y in range(y0, y1):
            n = sum(1 for (x0, x1) in cols for x in range(x0, x1)
                    if lum(img.getpixel((x, y))) > t)
            if n >= minpx:
                rows.append(y)
        return (max(rows) - min(rows) + 1) if rows else 0

    def ss_dark(img, x0, x1, y0, y1, minpx=6):
        rows = ss_dark_rows(img, x0, x1, y0, y1, minpx)
        return (max(rows) - min(rows) + 1) if rows else 0

    def dot_run_span(img, y, x0, x1, t=0.1):
        cols = [x for x in range(x0, x1) if lum(img.getpixel((x, y))) > t]
        return (max(cols) - min(cols) + 1) if cols else 0

    def ss_ink_color(img, x0, x1, y0, y1, color, tol=90, minpx=3):
        # Team-coloured headers: blended teal-on-dark sits
        # below the lum thresholds, so ink rows count pixels
        # near the kit colour instead.
        rows = [y for y in range(y0, y1)
                if sum(1 for x in range(x0, x1) if near(img.getpixel((x, y)), color, tol)) >= minpx]
        return (max(rows) - min(rows) + 1) if rows else 0

    ss_items = [
        ("weather kind", ss_ink(cover, 172, 198, 1, 9, T_TEXT)),
        ("weather token", ss_ink(cover, 202, 246, 1, 9, T_GOLD)),
        ("score", ss_ink(cover, 37, 100, 1, 9, T_TEXT)),
        ("clock", ss_ink(cover, 102, 140, 1, 9, T_GOLD)),
        ("title L1", ss_ink(cover, 70, 190, 11, 21, T_GOLD)),
        ("title L2", ss_ink(cover, 25, 226, 19, 29, T_TEXT)),
        ("STAMINA label", ss_ink(shape, 106, 152, 17, 27, T_GOLD)),
        ("stamina HAR pill", ss_ink_core(shape, 74, 105, 23, 33, T_TEXT)),
        ("stamina FER pill", ss_ink_core(shape, 151, 182, 23, 33, T_TEXT)),
        ("charge POWER label", ss_ink(shape, 44, 91, 44, 52, T_GOLD)),
        ("charge %", ss_ink(shape, 44, 91, 52, 63, T_TEXT)),
        ("PASS chip", ss_ink(shape, 40, 82, 145, 156, T_GOLD)),
        ("formation badge", ss_dark(shape, 136, 172, 145, 156)),
        ("GOAL! pop", ss_ink(goal, 100, 156, 40, 53, T_GOLD)),
        ("goal subtitle", ss_ink_cols(goal, [(64, max(65, arm_lo - 3)), (chev_tip + 2, 192)], 57, 71, T_TEXT)),
        ("goal PLACED badge", ss_dark(goal, 70, 186, 127, 141)),
        # FINALPREP7 FT items carry their own gates: rows and
        # numerals >=8px, chip labels >=5px (56px type
        # measures ~9), REMATCH >=6.5px.
        ("FT title 3-2 FULL TIME", ss_ink(ft, 70, 210, 17, 32, T_TEXT), 8),
        ("FT subtitle GOLDEN GOAL", ss_ink(ft, 45, 140, 33, 45, T_GOLD), 8),
        ("FT subtitle HARBOUR WINS", ss_ink(ft, 145, 215, 33, 45, T_TEXT), 8),
        ("FT HAR ledger row", ss_ink(ft, 36, 220, 52, 66, T_TEXT), 8),
        ("FT FER ledger row", ss_ink(ft, 36, 220, 70, 84, T_TEXT), 8),
        ("FT GG line", ss_ink(ft, 36, 220, 85, 99, T_TEXT), 8),
        ("FT SHOTS label", ss_ink(ft, 42, 97, 98, 111, T_TEXT), 5),
        ("FT SAVES label", ss_ink(ft, 101, 155, 98, 111, T_TEXT), 5),
        ("FT CORNERS label", ss_ink(ft, 159, 214, 98, 111, T_TEXT), 5),
        ("FT SHOTS numeral", ss_ink(ft, 42, 97, 110, 123, T_GOLD), 8),
        ("FT SAVES numeral", ss_ink(ft, 101, 155, 110, 123, T_GOLD), 8),
        ("FT CORNERS numeral", ss_ink(ft, 159, 214, 110, 123, T_GOLD), 8),
        ("FT FINISH PLACED", ss_ink(ft, 100, 152, 123, 135, T_TEXT), 8),
        ("FT FINISH POWER", ss_ink(ft, 152, 216, 123, 135, T_GOLD), 8),
        ("FT MOTM", ss_ink(ft, 36, 220, 135, 146, T_TEXT), 8),
        ("FT REMATCH", ss_ink(ft, 90, 166, 144, 159, T_GOLD), 7),
    ]
    for item in ss_items:
        label, ink_h = item[0], item[1]
        gate = item[2] if len(item) > 2 else 6.5
        check(f"[SS] {label} ink >={gate}px at 256", ink_h >= gate, f"inkH={ink_h}px")

    ss_dots = [
        ("weather dot", wx_dot_span),
        ("title L1 dot", (l1d[1] - l1d[0] + 1) if l1d else 0),
        ("title L2 dot1", (l2d[1] - l2d[0] + 1) if l2d else 0),
        ("title L2 dot2", (l2d2[1] - l2d2[0] + 1) if l2d2 else 0),
        ("goal subtitle dot", goal_span),
        ("GG dot", ledger_span),
        ("HAR ledger dot", stats_span1),
        ("FER ledger dot", stats_span2),
    ]
    for label, span in ss_dots:
        check(f"[SS] {label} span >=3px at 256", span >= 3, f"span={span}px")

    check("[SS] chevron tip-arm >=4px at 256",
          chev_tip - max(chev_arm_top, chev_arm_bot) >= 4,
          f"tipArm={chev_tip - max(chev_arm_top, chev_arm_bot)}px")
    check("[SS] GG dot clear air >=8px per side (muse2 gate)",
          ledger_air_l >= 8 and ledger_air_r >= 8,
          f"airL={ledger_air_l}px airR={ledger_air_r}px")

    print(f"pixel checks failures={len(fails)}")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
