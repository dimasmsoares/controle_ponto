"""
Generates high-precision, anti-aliased vector SDF PNG icons for "Meu e-Ponto":
- icon.png (1024x1024)
- android-icon-foreground.png (1024x1024, transparent bg, centered in 62% adaptive safe zone)
- android-icon-background.png (1024x1024, smooth emerald-teal gradient)
- android-icon-monochrome.png (1024x1024, white silhouette for Material You themed icons)
- splash-icon.png (1024x1024, crisp emblem on transparent bg)
- favicon.png (64x64)

Uses pure Python stdlib (math, struct, zlib) with analytical Signed Distance Fields (SDF)
for razor-sharp subpixel anti-aliasing and smooth drop shadows — zero external dependencies.
"""

import math
import os
import struct
import zlib

ASSETS_DIR = os.path.join(os.path.dirname(__file__), "..", "assets")


def write_png(path: str, width: int, height: int, rgba_bytes: bytearray) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)  # filter type 0
        start = y * stride
        raw.extend(rgba_bytes[start : start + stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), level=6))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)


def clamp01(v: float) -> float:
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = clamp01((x - edge0) / (edge1 - edge0))
    return t * t * (3.0 - 2.0 * t)


def sd_segment(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    pax = px - ax
    pay = py - ay
    bax = bx - ax
    bay = by - ay
    denom = bax * bax + bay * bay
    h = clamp01((pax * bax + pay * bay) / denom) if denom > 0 else 0.0
    dx = pax - bax * h
    dy = pay - bay * h
    return math.hypot(dx, dy)


def blend_over(
    dst_r: float, dst_g: float, dst_b: float, dst_a: float,
    src_r: float, src_g: float, src_b: float, src_a: float,
):
    if src_a <= 0.0:
        return dst_r, dst_g, dst_b, dst_a
    out_a = src_a + dst_a * (1.0 - src_a)
    if out_a <= 0.0:
        return 0.0, 0.0, 0.0, 0.0
    out_r = (src_r * src_a + dst_r * dst_a * (1.0 - src_a)) / out_a
    out_g = (src_g * src_a + dst_g * dst_a * (1.0 - src_a)) / out_a
    out_b = (src_b * src_a + dst_b * dst_a * (1.0 - src_a)) / out_a
    return out_r, out_g, out_b, out_a


def background_color(nx: float, ny: float):
    # Diagonal emerald-teal gradient (#0D9488 top-left -> #0F766E mid -> #0B4F4A bottom-right)
    t = clamp01(0.5 + 0.42 * nx + 0.48 * ny)
    r = 13.0 * (1.0 - t) + 10.0 * t
    g = 148.0 * (1.0 - t) + 84.0 * t
    b = 136.0 * (1.0 - t) + 79.0 * t
    # Subtle radial top-left soft highlight
    dist_glow = math.hypot(nx + 0.35, ny + 0.42)
    glow = (1.0 - smoothstep(0.0, 1.15, dist_glow)) * 0.14
    r = min(255.0, r + 52.0 * glow)
    g = min(255.0, g + 85.0 * glow)
    b = min(255.0, b + 70.0 * glow)
    return r, g, b


def emblem_distances(nx: float, ny: float, scale: float):
    """
    Returns signed distances (negative = inside) for:
    - clock_ring: open circular arc with rounded caps (gap at bottom-right for check badge)
    - clock_hands: hour & minute hands + center hub + subtle 12/3/6/9 ticks
    - badge_bg: circular mint-green check badge at bottom-right of clock
    - badge_check: crisp checkmark inside badge
    Coordinates are normalized in [-1, 1], scaled by `scale`.
    """
    x = nx / scale
    y = ny / scale

    # Main clock ring (radius 0.72, stroke half-width 0.085)
    r_ring = 0.72
    stroke = 0.085
    dist_origin = math.hypot(x, y)
    ang = math.atan2(y, x)  # radians, 0 at +x (3 o'clock), +pi/2 at +y (6 o'clock)

    # Gap centered at bottom-right (+0.78 rad ~ 45 deg), half-angle 0.56 rad
    gap_center = 0.78
    gap_half = 0.58
    diff = math.atan2(math.sin(ang - gap_center), math.cos(ang - gap_center))
    if abs(diff) >= gap_half:
        d_ring = abs(dist_origin - r_ring) - stroke
    else:
        # Distance to rounded arc endpoints
        a1 = gap_center - gap_half
        a2 = gap_center + gap_half
        e1 = math.hypot(x - r_ring * math.cos(a1), y - r_ring * math.sin(a1)) - stroke
        e2 = math.hypot(x - r_ring * math.cos(a2), y - r_ring * math.sin(a2)) - stroke
        d_ring = min(e1, e2)

    # Hour hand pointing ~8:30 (upper-left / 10:10 aesthetic -> 10:10 looks balanced & uplifting!)
    # Actually let's point hour hand to ~8:30 (210 deg -> left-down) and minute hand to ~12:10 or 3:00!
    # Classic friendly clock: hour hand ~10 o'clock (-150 deg) and minute hand ~2 o'clock (-30 deg),
    # OR 9:00 and 12:00! Let's use 12:00 (up) and 3:00 (right-up ~2:00) — super crisp and iconic!
    d_hand1 = sd_segment(x, y, 0.0, 0.0, 0.0, -0.44) - 0.068  # vertical minute hand (12 o'clock)
    d_hand2 = sd_segment(x, y, 0.0, 0.0, 0.31, -0.18) - 0.068  # angled hour hand (~2 o'clock)
    d_hub = dist_origin - 0.095

    # Subtle cardinal hour dots at 12, 9, 6 (skip 3/4.5 near badge)
    d_dot12 = math.hypot(x - 0.0, y + 0.54) - 0.036
    d_dot9 = math.hypot(x + 0.54, y - 0.0) - 0.036
    d_dot6 = math.hypot(x - 0.0, y - 0.54) - 0.036
    d_dot3 = math.hypot(x - 0.54, y - 0.0) - 0.036

    d_white_clock = min(d_ring, d_hand1, d_hand2, d_hub, d_dot9, d_dot6)
    _ = (d_dot12, d_dot3)

    # Checkmark badge at bottom-right (centered on arc at 45 deg)
    bx = 0.51
    by = 0.51
    badge_r = 0.34
    d_badge = math.hypot(x - bx, y - by) - badge_r

    # Checkmark strokes inside badge
    c1 = sd_segment(x, y, bx - 0.145, by + 0.01, bx - 0.035, by + 0.12) - 0.048
    c2 = sd_segment(x, y, bx - 0.035, by + 0.12, bx + 0.165, by - 0.105) - 0.048
    d_check = min(c1, c2)

    return (
        d_white_clock * scale,
        d_badge * scale,
        d_check * scale,
    )


def render_icon(size: int, mode: str, scale: float) -> bytearray:
    """
    mode:
      - 'full': gradient bg + shadow + white clock + mint badge + dark-teal check
      - 'foreground': transparent bg + shadow + white clock + mint badge + dark-teal check
      - 'background': gradient bg only
      - 'monochrome': transparent bg + solid white silhouette (clock + check cutout)
    """
    buf = bytearray(size * size * 4)
    aa = 2.2 / size  # ~1.1 px smooth AA width in normalized [-1, 1] coords
    inv_half = 2.0 / size

    for py in range(size):
        ny = (py + 0.5) * inv_half - 1.0
        row_offset = py * size * 4
        for px in range(size):
            nx = (px + 0.5) * inv_half - 1.0

            if mode in ("full", "background"):
                r, g, b = background_color(nx, ny)
                a = 1.0
            else:
                r, g, b, a = 0.0, 0.0, 0.0, 0.0

            if mode != "background":
                d_clock, d_badge, d_check = emblem_distances(nx, ny, scale)

                if mode == "monochrome":
                    # Solid white silhouette: clock ring/hands + badge ring with checkmark punched out
                    a_clock = 1.0 - smoothstep(-aa, aa, d_clock)
                    a_badge = 1.0 - smoothstep(-aa, aa, d_badge)
                    a_check = 1.0 - smoothstep(-aa, aa, d_check)
                    a_mono = clamp01(max(a_clock, a_badge * (1.0 - a_check)))
                    r, g, b, a = 255.0, 255.0, 255.0, a_mono
                else:
                    # Soft drop shadow offset slightly down
                    ds_clock, ds_badge, _ = emblem_distances(nx, ny - 0.032, scale)
                    d_shadow = min(ds_clock, ds_badge)
                    a_shadow = (1.0 - smoothstep(-0.01, 0.085, d_shadow)) * 0.24
                    if a_shadow > 0.002:
                        r, g, b, a = blend_over(r, g, b, a, 5.0, 38.0, 36.0, a_shadow)

                    # Crisp white clock
                    a_clock = 1.0 - smoothstep(-aa, aa, d_clock)
                    if a_clock > 0.002:
                        r, g, b, a = blend_over(r, g, b, a, 255.0, 255.0, 255.0, a_clock)

                    # Mint-emerald badge (#34D399 -> #10B981 gradient)
                    a_badge = 1.0 - smoothstep(-aa, aa, d_badge)
                    if a_badge > 0.002:
                        bt = clamp01((ny / scale - 0.2) / 0.65)
                        br = 52.0 * (1.0 - bt) + 16.0 * bt
                        bg = 211.0 * (1.0 - bt) + 185.0 * bt
                        bb = 153.0 * (1.0 - bt) + 129.0 * bt
                        r, g, b, a = blend_over(r, g, b, a, br, bg, bb, a_badge)

                    # Deep teal checkmark inside badge (#064E3B)
                    a_check = 1.0 - smoothstep(-aa, aa, d_check)
                    if a_check > 0.002:
                        r, g, b, a = blend_over(r, g, b, a, 6.0, 78.0, 59.0, a_check)

            idx = row_offset + px * 4
            buf[idx] = int(round(clamp01(r / 255.0) * 255))
            buf[idx + 1] = int(round(clamp01(g / 255.0) * 255))
            buf[idx + 2] = int(round(clamp01(b / 255.0) * 255))
            buf[idx + 3] = int(round(clamp01(a) * 255))

    return buf


def main() -> None:
    os.makedirs(ASSETS_DIR, exist_ok=True)
    jobs = [
        ("icon.png", 1024, "full", 0.72),
        ("android-icon-foreground.png", 1024, "foreground", 0.56),
        ("android-icon-background.png", 1024, "background", 0.56),
        ("android-icon-monochrome.png", 1024, "monochrome", 0.56),
        ("splash-icon.png", 1024, "foreground", 0.68),
        ("favicon.png", 64, "full", 0.76),
    ]
    for filename, size, mode, scale in jobs:
        out = os.path.join(ASSETS_DIR, filename)
        print(f"Rendering {filename} ({size}x{size}, {mode})...")
        rgba = render_icon(size, mode, scale)
        write_png(out, size, size, rgba)
    print("All icons generated successfully!")


if __name__ == "__main__":
    main()
