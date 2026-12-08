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
             # The set-piece pill's team chip (amber square at
             # x5-8, y48-52) is chrome, not a disc.
             and not (sum(p[0] for p in c) / len(c) <= 9
                      and 44 <= sum(p[1] for p in c) / len(c) <= 57)]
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
    def pill_measure(img, x0, x1, y0=23, y1=33):
        ink = [img.getpixel((x, y)) for y in range(y0, y1) for x in range(x0, x1)
               if lum(img.getpixel((x, y))) > 0.5]
        rows = [y for y in range(y0, y1)
                if sum(1 for x in range(x0, x1) if lum(img.getpixel((x, y))) > 0.5) >= 2]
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
            # Padding clearance: ink bbox vs the team-tinted pill
            # border columns (the leading "1" crowded the border
            # at the old +26 padding).
            border_target = AMBER if side == "HAR" else TEAL
            ink_cols = [x for x in range(x0, x1)
                        if sum(1 for y in range(23, 33) if lum(img.getpixel((x, y))) > 0.5) >= 2]
            border_cols = [x for x in range(max(0, x0 - 3), min(256, x1 + 3))
                           if sum(1 for y in range(23, 33) if near(img.getpixel((x, y)), border_target, 70)) >= 2]
            if ink_cols and border_cols:
                clearance = min(min(ink_cols) - min(border_cols), max(border_cols) - max(ink_cols))
            else:
                clearance = 0
            check(f"stamina {side} pill padding clearance >=4px at 256 ({label})",
                  clearance >= 4,
                  f"clearance={clearance}px inkCols={min(ink_cols) if ink_cols else '-'}..{max(ink_cols) if ink_cols else '-'}")

    # Charge chip carries its POWER label (gold glyphs above the
    # % numerals) so the readout cannot be mistaken for a second
    # stamina meter. Chip at 256-coords x86-116, y66-85
    # (carrier display pos + chip offsets, R3 staging).
    power_px = sum(1 for y in range(66, 76) for x in range(86, 117)
                   if near(shape.getpixel((x, y)), GOLD, 70))
    pct_px = sum(1 for y in range(75, 86) for x in range(86, 117)
                 if lum(shape.getpixel((x, y))) > 0.5)
    check("charge chip POWER label + % numerals read at 256",
          power_px >= 8 and pct_px >= 10,
          f"powerPx={power_px} pctPx={pct_px}")

    # CORNER pill: label-only type at 40px holds >=6px cap ink
    # at 256 (the old "— HAR" suffix dropped out at glance).
    corner_rows = [y for y in range(44, 57)
                   if sum(1 for x in range(11, 48) if lum(cover.getpixel((x, y))) > 0.5) >= 3]
    corner_ink_h = (max(corner_rows) - min(corner_rows) + 1) if corner_rows else 0
    corner_px = sum(1 for y in range(44, 57) for x in range(11, 48)
                    if lum(cover.getpixel((x, y))) > 0.5)
    check("CORNER pill ink >=6px cap at 256",
          corner_ink_h >= 6 and corner_px >= 15,
          f"inkH={corner_ink_h}px inkPx={corner_px}")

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

    def dark_run(img, y, x_from, step):
        n = 0
        x = x_from
        while 0 <= x < img.width and not is_light(img, x, y):
            n += 1
            x += step
        return n

    # Weather chip: 44px segments hold a 6px ink band; the dot
    # is located dynamically (the slip token's width moves it):
    # a compact light run at mid-cap height with dark air on
    # both sides, scanned across the segment gap. The chip
    # stops short of the scoreboard pill (x72 at 256).
    wx_rows = [y for y in range(1, 14)
               if sum(1 for x in range(3, 72) if lum(cover.getpixel((x, y))) > 0.5) >= 3]
    wx_ink_h = (max(wx_rows) - min(wx_rows) + 1) if wx_rows else 0
    wx_dot = 0
    wx_dot_x = -1
    for cand in range(20, 44):
        # Same air criterion as the calibrated fixed locator
        # (dot 29-31, dark 27-28 + 32): the dot core with dark
        # columns immediately adjacent on both sides.
        hits = dot_reads(cover, range(6, 9), (cand, cand + 1, cand + 2),
                         (cand - 2, cand - 1, cand + 3))
        if hits > wx_dot:
            wx_dot = hits
            wx_dot_x = cand
    wx_span = dot_span(cover, 7, wx_dot_x - 1, wx_dot_x + 5) if wx_dot_x >= 0 else 0
    wx_gap = sum(1 for y in range(1, 14) for x in range(71, 74) if lum(cover.getpixel((x, y))) > 0.3)
    check("weather chip ink >=6px + drawn dot reads (span>=3px) + clears scoreboard pill at 256",
          wx_ink_h >= 6 and wx_dot >= 2 and wx_span >= 3 and wx_gap == 0,
          f"inkH={wx_ink_h}px dotRows={wx_dot} dotX={wx_dot_x} dotSpan={wx_span}px gapBright={wx_gap}")

    # Cover subtitle: 56px segments centred at y156/4.5=35.
    # The separator dot is located dynamically: a compact
    # light run at mid-cap height with dark columns on both
    # sides, scanned across the segment gap.
    sub_rows = [y for y in range(29, 42)
                if sum(1 for x in range(55, 206) if lum(cover.getpixel((x, y))) > 0.5) >= 3]
    sub_ink_h = (max(sub_rows) - min(sub_rows) + 1) if sub_rows else 0
    sub_dot = 0
    sub_dot_x = -1
    for cand in range(100, 160):
        hits = dot_reads(cover, range(33, 38), (cand, cand + 1),
                         (cand - 3, cand - 2, cand - 1, cand + 2, cand + 3, cand + 4))
        if hits > sub_dot:
            sub_dot = hits
            sub_dot_x = cand
    check("cover subtitle ink >=8px + drawn dot reads at 256",
          sub_ink_h >= 8 and sub_dot >= 2,
          f"inkH={sub_ink_h}px dotRows={sub_dot} dotX={sub_dot_x}")

    # Goal delta chevron: located dynamically in the subtitle
    # band (GOAL_SUBTITLE y268-328 at 1280 -> rows 60-73).
    # The ">" signature: tip reaching right on the middle
    # rows, arms back on the top/bottom rows. R3 buy-back:
    # tip-arm clearance >=5px (R2 measured exactly 3).
    chev_rows = [y for y in range(58, 76)
                 if any(is_light(goal, x, y) for x in range(100, 115))]
    chev_span = (max(chev_rows) - min(chev_rows) + 1) if chev_rows else 0
    # Arms measured at the arm-end rows (chevron half-height
    # 27px at 1280 -> rows 60-61 and 72-73 at 256), tip on
    # the middle rows: the R2 definition, rescaled.
    chev_tip = max([x for y in range(65, 68) for x in range(100, 115) if is_light(goal, x, y)] or [0])
    chev_arm_top = max([x for y in (60, 61) for x in range(100, 115) if is_light(goal, x, y)] or [999])
    chev_arm_bot = max([x for y in (72, 73) for x in range(100, 115) if is_light(goal, x, y)] or [999])
    goal_dot = 0
    goal_dot_x = -1
    for cand in range(124, 150):
        hits = dot_reads(goal, range(64, 69), (cand, cand + 1),
                         (cand - 2, cand - 1, cand + 2, cand + 3, cand + 4))
        if hits > goal_dot:
            goal_dot = hits
            goal_dot_x = cand
    goal_span = dot_span(goal, 66, goal_dot_x - 2, goal_dot_x + 5) if goal_dot_x >= 0 else 0
    check("goal chevron > signature (span>=10, tip-arm>=5 R3 buy-back) + drawn dot (span>=2px core) at 256",
          chev_span >= 10 and chev_tip - max(chev_arm_top, chev_arm_bot) >= 5
          and goal_dot >= 1 and goal_span >= 2,
          f"span={chev_span}px tipX={chev_tip} armTop={chev_arm_top} armBot={chev_arm_bot} dotRows={goal_dot} dotX={goal_dot_x} dotSpan={goal_span}px")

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
    # overshoot pushes tide green past the cover box. Rendered
    # discs sit >=15px apart centre-to-centre, so confetti
    # fragments cannot bridge cores; isolated confetti groups
    # fail the disc-shape filter on area.
    def is_amber_g(px):
        return px[0] >= 175 and 110 <= px[1] <= 205 and px[2] <= 115 and px[0] > px[1] + 40

    def is_teal_g(px):
        return px[0] <= 115 and px[1] >= 105 and px[2] >= 85 and px[1] > px[0] + 35

    graw = [[is_amber_g(goal.getpixel((x, y))) or is_teal_g(goal.getpixel((x, y)))
             for x in range(w)] for y in range(h)]
    gmask2 = [[any(graw[yy][xx] for yy in range(max(0, y - 1), min(h, y + 2)) for xx in range(max(0, x - 1), min(w, x + 2)))
               for x in range(w)] for y in range(h)]
    gfrags = [c for c in components(gmask2, w, h)
              if len(c) >= 10
              and sum(1 for p in c if graw[p[1]][p[0]]) >= 5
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
        # Width ceiling 28 admits the diving keeper's rotated
        # ellipse (~26px bbox); merged disc pairs run >=30.
        return (25 <= len(c) <= 320 and 7 <= bw <= 28 and 7 <= bh <= 24
                and len(c) / (bw * bh) >= 0.3
                and 6 <= sum(p[0] for p in c) / len(c) <= 250
                and 50 <= sum(p[1] for p in c) / len(c) <= 130)

    gcenters = [(round(sum(p[0] for p in c) / len(c)), round(sum(p[1] for p in c) / len(c)))
                for c in ggroups.values() if disc_like(c)]
    check("goal 10 countable discs at 256 (bundle occludes none)",
          len(gcenters) == 10,
          f"discs={len(gcenters)} centers={gcenters}")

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

    # FT: badge ink + 3 ledger text rows.
    ft_rows = [y for y in range(48, 70) if any(near(ft.getpixel((x, y)), DARK, 60) for x in range(60, 196))]
    ft_ink = (max(ft_rows) - min(ft_rows) + 1) if ft_rows else 0
    check("FT PLACED badge ink >= 10px at 256", ft_ink >= 10, f"ink={ft_ink}px")
    ledger_bands = []
    in_band = False
    # Ledger rows sit below the side-by-side route pills
    # (256-rows ~76/94/112); stats and MOTM rows follow at
    # ~123/132 and are counted separately.
    for y in range(70, 118):
        light = sum(1 for x in range(40, 216) if lum(ft.getpixel((x, y))) > 0.5)
        if light >= 12 and not in_band:
            ledger_bands.append(y)
            in_band = True
        elif light < 12:
            in_band = False
    check("FT ledger = 3 text rows at 256", len(ledger_bands) == 3, f"rows={len(ledger_bands)} at y={ledger_bands}")
    stat_bands = []
    in_band = False
    for y in range(118, 136):
        light = sum(1 for x in range(40, 216) if lum(ft.getpixel((x, y))) > 0.5)
        if light >= 12 and not in_band:
            stat_bands.append(y)
            in_band = True
        elif light < 12:
            in_band = False
    check("FT stats + MOTM = 2 text rows at 256", len(stat_bands) == 2, f"rows={len(stat_bands)} at y={stat_bands}")

    # Ink heights: ledger rows and the two stats rows must each
    # clear 6px of glyph height at 256. A line's cap height is
    # its ink-row extent: mixed-case lines (digit tops above an
    # x-height body) split into sub-runs, so ink rows group into
    # bands across gaps of <=2px and the band extent is measured.
    def ink_bands(img, y0, y1, x0, x1, min_light=12):
        rows = [y for y in range(y0, y1)
                if sum(1 for x in range(x0, x1) if lum(img.getpixel((x, y))) > 0.5) >= min_light]
        bands = []
        for y in rows:
            if bands and y - bands[-1][1] <= 2:
                bands[-1][1] = y
            else:
                bands.append([y, y])
        return [b[1] - b[0] + 1 for b in bands]
    ledger_ink = ink_bands(ft, 70, 118, 40, 216)
    check("FT ledger ink >=8px per row at 256 (58/60px rows, AA-measured bands)",
          len(ledger_ink) == 3 and min(ledger_ink) >= 8,
          f"inkBands={ledger_ink}")
    stats_ink = ink_bands(ft, 118, 138, 40, 216)
    check("FT stats ink >=7px + MOTM >=6px at 256",
          len(stats_ink) == 2 and stats_ink[0] >= 7 and min(stats_ink) >= 6,
          f"inkBands={stats_ink}")

    # Drawn separator dots on the FT card: ledger dot between
    # the two scorer groups (x143-145 on the HAR row, 76px
    # slot), stats dots at x94-95 and x155-157. Each must read
    # as an isolated mid-height run with dark air on both
    # sides; the ledger dot holds >=6px clear air per side
    # (the fix6 ") • #" crowding artifact).
    def ft_dot(rows, dot_cols, dark_cols):
        return dot_reads(ft, rows, dot_cols, dark_cols)

    # Ledger dot located dynamically on the HAR row (y=76):
    # the isolated light run between the two scorer groups.
    ledger_dot_x = -1
    ledger_dot = 0
    for cand in range(128, 160):
        hits = ft_dot(range(75, 78), (cand, cand + 1),
                      (cand - 4, cand - 3, cand - 2, cand - 1, cand + 2, cand + 3, cand + 4, cand + 5))
        if hits > ledger_dot:
            ledger_dot = hits
            ledger_dot_x = cand
    ledger_span = dot_span(ft, 76, ledger_dot_x - 1, ledger_dot_x + 4) if ledger_dot_x >= 0 else 0
    ledger_air_l = dark_run(ft, 76, ledger_dot_x - 1, -1) if ledger_dot_x >= 0 else 0
    ledger_air_r = dark_run(ft, 76, ledger_dot_x + 2, 1) if ledger_dot_x >= 0 else 0
    def locate_ft_dot(x0, x1):
        best_hits, best_x = 0, -1
        for cand in range(x0, x1):
            hits = ft_dot(range(121, 124), (cand, cand + 1),
                          (cand - 2, cand - 1, cand + 2, cand + 3, cand + 4))
            if hits > best_hits:
                best_hits, best_x = hits, cand
        span = dot_span(ft, 122, best_x - 1, best_x + 4) if best_x >= 0 else 0
        return best_hits, span
    stats_dot1, stats_span1 = locate_ft_dot(80, 115)
    stats_dot2, stats_span2 = locate_ft_dot(135, 175)
    check("FT drawn dots read at 256 (ledger separator + both stats separators, spans>=2px core, ledger air>=7px/side R3 buy-back)",
          ledger_dot >= 1 and stats_dot1 >= 1 and stats_dot2 >= 1
          and ledger_span >= 3 and stats_span1 >= 2 and stats_span2 >= 2
          and ledger_air_l >= 7 and ledger_air_r >= 7,
          f"ledgerDotRows={ledger_dot} ledgerSpan={ledger_span}px airL={ledger_air_l}px airR={ledger_air_r}px "
          f"statsDot1Rows={stats_dot1} span1={stats_span1}px statsDot2Rows={stats_dot2} span2={stats_span2}px")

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

    # POWER badge tint: hue separation from the PLACED gold badge
    # plus dark-text contrast, sampled from badge interiors.
    import colorsys
    import statistics as _stats
    def badge_median(x0, x1, y0, y1):
        px = [ft.getpixel((x, y)) for y in range(y0, y1) for x in range(x0, x1)]
        return tuple(int(_stats.median(p[i] for p in px)) for i in range(3))
    placed_fill = badge_median(33, 40, 54, 60)
    power_fill = badge_median(133, 140, 54, 60)
    def hue_deg(rgb):
        return colorsys.rgb_to_hsv(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255)[0] * 360
    hue_delta = abs(hue_deg(power_fill) - hue_deg(placed_fill))
    text_ratio = (lum(power_fill) + 0.05) / (lum(DARK) + 0.05)
    check("FT POWER badge hue delta >= 18deg vs PLACED gold", hue_delta >= 18,
          f"delta={hue_delta:.1f}deg placed={placed_fill} power={power_fill}")
    check("FT POWER badge text contrast >= 4.5:1", text_ratio >= 4.5, f"{text_ratio:.2f}:1")

    print(f"pixel checks failures={len(fails)}")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
