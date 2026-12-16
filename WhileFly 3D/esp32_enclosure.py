from pathlib import Path
from build123d import *

# Aesthetic Aerodynamic Stealth Drone-Pod Enclosure for ESP32-S3-DevKitC-1 v1.1
# - Multi-stage swept stealth nose (-X) with 42-deg faceted canopy & chin
# - Integrated swept wing-root drone mounting skirts (seamless fairing, 4x M3 holes)
# - 2.2 mm upper canopy armor bevel + crisp 0.5 mm parting-line shadow groove
# - Swept delta dorsal V-channels + flow-aligned side chines (zero perpendicular drag)
# - Recessed dual Type-C stadium ports (+X tail) & Ø 8.0 mm side cable port (-Y)

L_IN = 82.0          # Internal cavity X (-41.0 to +41.0)
W_IN = 44.0          # Internal cavity Y (-22.0 to +22.0)
WALL_T = 2.6         # Side/end wall thickness
FLOOR_T = 2.4        # Bottom floor thickness
ROOF_T = 3.4         # Top lid roof thickness (supports 2.2 mm bevel + V-grooves)
Z_PART = 15.4        # Parting plane Z (aligned to USB-C receptacle centerline)
H_TOTAL = 25.0       # Total assembled height (Z = 0 to 25.0)

L_OUT = L_IN + 2.0 * WALL_T      # 87.2 mm main body (-43.6 to +43.6)
W_OUT = W_IN + 2.0 * WALL_T      # 49.2 mm main body (-24.6 to +24.6)
NOSE_TIP_X = -63.0               # Swept aerodynamic nose tip
NOSE_MID_X = -50.0               # Two-stage nose shoulder
NOSE_MID_HW = 16.5
NOSE_START_X = -37.0             # Where side hull tapers into stealth nose
NOSE_TIP_HW = 5.0                # Sleek 10.0 mm chisel tip
TAIL_CHAMFER = 6.0               # Rear +X boat-tail corner chamfer
Z_CEIL = H_TOTAL - ROOF_T        # 21.6 mm inner lid ceiling

# 4x M3 corner bosses
BOSS_X = 35.6                    # ±35.6 mm
BOSS_Y = 17.8                    # ±17.8 mm
BOSS_R = 4.6                     # 9.2 mm OD (>= 1.35 mm wall around counterbore)
M3_TAP_DIA = 2.75                # Direct M3 self-tapping bore in bottom
M3_TAP_Z_BOT = 4.0               # Blind hole bottom (11.4 mm depth)
M3_CLR_DIA = 3.4                 # Top lid M3 clearance hole
M3_CBORE_DIA = 6.5               # M3 SHCS head counterbore (head = 5.5 mm)
M3_CBORE_DEPTH = 3.2             # M3 SHCS head height = 3.0 mm -> recessed flush

# Cable & Type-C cutouts at parting line Z_PART = 15.4 mm
USBC_SLOT_W = 10.0               # Type-C shaped stadium width
USBC_SLOT_H = 5.0                # Type-C shaped stadium height
USBC_SLOT_R = 2.2                # Type-C corner radius
USBC_Y_OFFSET = 5.8              # Dual USB-C spacing (leaves 1.6 mm center bridge)
MAIN_CABLE_DIA = 8.0             # Larger regular cable hole on -Y side wall
MAIN_CABLE_X = -27.5             # Rear wiring zone clear of -X boss

# ESP32-S3-DevKitC-1 v1.1 dimensions (69.0 x 25.4 x 1.6 mm)
PCB_L = 69.0
PCB_W = 25.4
PCB_T = 1.6
PCB_X_MAX = L_IN / 2.0 - 0.3     # +40.7 mm (flush against +X rear tail wall)
PCB_X_MIN = PCB_X_MAX - PCB_L    # -28.3 mm
PCB_CX = 0.5 * (PCB_X_MIN + PCB_X_MAX)  # +6.2 mm
PCB_Z_BOT = FLOOR_T + 9.8        # 12.2 mm (clears 8.5 mm downward pin headers)
PCB_Z_TOP = PCB_Z_BOT + PCB_T    # 13.8 mm

boss_centers = [
    (-BOSS_X, -BOSS_Y),
    ( BOSS_X, -BOSS_Y),
    ( BOSS_X,  BOSS_Y),
    (-BOSS_X,  BOSS_Y),
]

def drone_pod_pts():
    """Two-stage swept stealth nose (-X) + boat-tail rear (+X)."""
    hx = L_OUT / 2.0
    hy = W_OUT / 2.0
    return [
        (NOSE_TIP_X,        -NOSE_TIP_HW),
        (NOSE_MID_X,        -NOSE_MID_HW),
        (NOSE_START_X,      -hy),
        (hx - TAIL_CHAMFER, -hy),
        (hx,                -hy + TAIL_CHAMFER),
        (hx,                 hy - TAIL_CHAMFER),
        (hx - TAIL_CHAMFER,  hy),
        (NOSE_START_X,       hy),
        (NOSE_MID_X,         NOSE_MID_HW),
        (NOSE_TIP_X,         NOSE_TIP_HW),
    ]

def inner_cavity_pts():
    hx = L_IN / 2.0
    hy = W_IN / 2.0
    cf = 6.5
    cb = 5.0
    return [
        (-hx + cf, -hy), ( hx - cb, -hy),
        ( hx, -hy + cb), ( hx,  hy - cb),
        ( hx - cb,  hy), (-hx + cf,  hy),
        (-hx,  hy - cf), (-hx, -hy + cf),
    ]

def wing_skirt_pts(y_sign: float):
    """Continuous swept wing-root fairing along side base (Z = 0..3.2 mm)."""
    hy = W_OUT / 2.0
    y_in = y_sign * (hy - 1.5)
    y_out = y_sign * (hy + 5.2)
    return [
        (-33.0, y_in),
        (-24.0, y_out),
        ( 24.0, y_out),
        ( 33.0, y_in),
    ]

def cut_parting_openings_and_bezel():
    """Subtract 2x Type-C stadium slots + recessed bezel (+X tail) and cable hole (-Y)."""
    with BuildSketch(Plane.YZ.offset(L_OUT / 2.0 - 0.5)) as sk_bez:
        with Locations((0, Z_PART)):
            RectangleRounded(24.6, 8.0, radius=2.5)
    extrude(sk_bez.sketch, amount=1.0, mode=Mode.SUBTRACT)

    for uy in (-USBC_Y_OFFSET, USBC_Y_OFFSET):
        with BuildSketch(Plane.YZ.offset(L_IN / 2.0 - 0.5)) as sk_usbc:
            with Locations((uy, Z_PART)):
                RectangleRounded(USBC_SLOT_W, USBC_SLOT_H, radius=USBC_SLOT_R)
        extrude(sk_usbc.sketch, amount=WALL_T + 1.5, mode=Mode.SUBTRACT)

    with Locations(Pos(MAIN_CABLE_X, -W_IN / 2.0 - WALL_T / 2.0, Z_PART) * Rot(90, 0, 0)):
        Cylinder(radius=MAIN_CABLE_DIA / 2.0, height=WALL_T + 2.0, mode=Mode.SUBTRACT)

def add_longitudinal_chine(y_sign: float, z_bot: float, z_top: float, x_start: float, x_end: float):
    """Add sleek flow-aligned side strake with swept 45-deg ends."""
    hy = W_OUT / 2.0
    strake_out = 1.2
    y0 = y_sign * (hy - 0.2)
    y1 = y_sign * (hy + strake_out)
    pts = [
        (y0, z_bot),
        (y1, z_bot + strake_out),
        (y1, z_top - strake_out),
        (y0, z_top),
    ]
    with BuildSketch(Plane.YZ.offset(x_start)) as sk_ch:
        with BuildLine():
            Polyline(*pts, close=True)
        make_face()
    extrude(sk_ch.sketch, amount=x_end - x_start)

# --- 1. Bottom Housing (Aerodynamic Drone Pod Lower Hull) ---
with BuildPart() as bp_bot:
    with BuildSketch(Plane.XY):
        with BuildLine():
            Polyline(*drone_pod_pts(), close=True)
        make_face()
    extrude(amount=Z_PART)

    # Bottom aerodynamic chin bevel (42-deg from vertical at nose)
    with Locations(Pos(-55.5, 0, 0) * Rot(0, -42, 0)):
        Box(24.0, 60.0, 24.0, align=(Align.MAX, Align.CENTER, Align.MAX), mode=Mode.SUBTRACT)

    # 1.2 mm 45-deg lower perimeter chamfer
    bot_edges = bp_bot.edges().filter_by(lambda e: abs(e.center().Z) < 0.01)
    chamfer(bot_edges, length=1.2)

    # Crisp 0.5 mm shadow-line bevel along parting rim (Z = Z_PART)
    part_edges_bot = bp_bot.edges().filter_by(lambda e: abs(e.center().Z - Z_PART) < 0.01)
    chamfer(part_edges_bot, length=0.5)

    # Inner cavity
    with BuildSketch(Plane.XY.offset(FLOOR_T)):
        with BuildLine():
            Polyline(*inner_cavity_pts(), close=True)
        make_face()
    extrude(amount=Z_PART - FLOOR_T + 0.5, mode=Mode.SUBTRACT)

    # 4 corner M3 bosses
    for bx, by in boss_centers:
        with Locations((bx, by, FLOOR_T + 0.5 * (Z_PART - FLOOR_T))):
            Cylinder(radius=BOSS_R, height=Z_PART - FLOOR_T)

    # Trim bosses cleanly to pod outer hull
    with BuildSketch(Plane.XY):
        with BuildLine():
            Polyline(*drone_pod_pts(), close=True)
        make_face()
    extrude(amount=Z_PART + 0.5, mode=Mode.INTERSECT)

    # Drill blind M3 tap bores
    for bx, by in boss_centers:
        with Locations((bx, by, 0.5 * (M3_TAP_Z_BOT + Z_PART + 0.5))):
            Cylinder(radius=M3_TAP_DIA / 2.0, height=(Z_PART - M3_TAP_Z_BOT) + 0.5, mode=Mode.SUBTRACT)

    # Internal PCB cradle rails INSIDE pin-header rows + outer locating tabs
    for sign in (-1.0, 1.0):
        with Locations((PCB_CX, sign * 6.5, 0.5 * (FLOOR_T + PCB_Z_BOT))):
            Box(PCB_L - 8.0, 2.4, PCB_Z_BOT - FLOOR_T)
        for gx in (PCB_X_MIN + 4.0, PCB_X_MAX - 10.0):
            with Locations((gx, sign * (PCB_W / 2.0 + 0.9), 0.5 * (FLOOR_T + PCB_Z_BOT + 2.0))):
                Box(6.0, 1.4, (PCB_Z_BOT - FLOOR_T) + 2.0)

    # Rear -X PCB stop blocks
    for sign in (-1.0, 1.0):
        with Locations((PCB_X_MIN - 0.9, sign * 9.5, 0.5 * (FLOOR_T + PCB_Z_BOT + 2.0))):
            Box(1.4, 5.0, (PCB_Z_BOT - FLOOR_T) + 2.0)

    # Sleek longitudinal flow chines along flanks (below cable hole Z=15.4)
    add_longitudinal_chine(+1.0, 4.6, 11.4, -33.0, 34.0)
    add_longitudinal_chine(-1.0, 4.6, 11.4, -33.0, 34.0)

    # Integrated swept wing-root drone mounting skirts (Z = 0..3.2 mm, 45-deg top bevel)
    for sign in (-1.0, 1.0):
        with BuildPart(mode=Mode.PRIVATE) as bp_skirt:
            with BuildSketch(Plane.XY):
                with BuildLine():
                    Polyline(*wing_skirt_pts(sign), close=True)
                make_face()
            extrude(amount=3.2)
            top_sk = bp_skirt.edges().filter_by(lambda e: abs(e.center().Z - 3.2) < 0.01)
            chamfer(top_sk, length=1.2)
        add(bp_skirt.part)
        # 2x M3 drone frame mounting holes per side
        lug_y = W_OUT / 2.0 + 2.5
        for lx in (-18.0, 18.0):
            with Locations((lx, sign * lug_y, 1.6)):
                Cylinder(radius=1.65, height=4.0, mode=Mode.SUBTRACT)

    cut_parting_openings_and_bezel()

bottom_housing = bp_bot.part
bottom_housing.label = "bottom_housing"

# --- 2. Top Lid (Swept Stealth Canopy, Flat-Top Printable) ---
LID_H = H_TOTAL - Z_PART           # 9.6 mm (Z = 15.4 to 25.0)
with BuildPart() as bp_lid:
    with BuildSketch(Plane.XY.offset(Z_PART)):
        with BuildLine():
            Polyline(*drone_pod_pts(), close=True)
        make_face()
    extrude(amount=LID_H)

    # Bold 2.2 mm 45-deg upper aerodynamic shoulder bevel
    top_edges = bp_lid.edges().filter_by(lambda e: abs(e.center().Z - H_TOTAL) < 0.01)
    chamfer(top_edges, length=2.2)

    # Swept 42-deg aerodynamic stealth nose canopy bevel
    with Locations(Pos(-54.0, 0, H_TOTAL) * Rot(0, 42, 0)):
        Box(24.0, 60.0, 24.0, align=(Align.MAX, Align.CENTER, Align.MIN), mode=Mode.SUBTRACT)

    # Crisp 0.5 mm shadow-line bevel along parting rim (Z = Z_PART)
    part_edges_lid = bp_lid.edges().filter_by(lambda e: abs(e.center().Z - Z_PART) < 0.01)
    chamfer(part_edges_lid, length=0.5)

    # Hollow inner pocket up to Z_CEIL = 21.6 mm
    with BuildSketch(Plane.XY.offset(Z_PART - 0.5)):
        with BuildLine():
            Polyline(*inner_cavity_pts(), close=True)
        make_face()
    extrude(amount=(Z_CEIL - Z_PART) + 0.5, mode=Mode.SUBTRACT)

    # 4 corner bolt pads
    for bx, by in boss_centers:
        with Locations((bx, by, Z_PART + 0.5 * LID_H)):
            Cylinder(radius=BOSS_R, height=LID_H)

    # Trim pads cleanly to outer hull
    with BuildSketch(Plane.XY.offset(Z_PART)):
        with BuildLine():
            Polyline(*drone_pod_pts(), close=True)
        make_face()
    extrude(amount=LID_H, mode=Mode.INTERSECT)

    # Matching upper longitudinal side chines
    add_longitudinal_chine(+1.0, Z_PART + 0.8, H_TOTAL - 3.2, -31.0, 32.0)
    add_longitudinal_chine(-1.0, Z_PART + 0.8, H_TOTAL - 3.2, -31.0, 32.0)

    # Drill M3 clearance + SHCS counterbore
    for bx, by in boss_centers:
        with Locations((bx, by, Z_PART + 0.5 * LID_H)):
            Cylinder(radius=M3_CLR_DIA / 2.0, height=LID_H + 1.0, mode=Mode.SUBTRACT)
        with Locations((bx, by, H_TOTAL - 0.5 * M3_CBORE_DEPTH + 0.25)):
            Cylinder(radius=M3_CBORE_DIA / 2.0, height=M3_CBORE_DEPTH + 0.5, mode=Mode.SUBTRACT)

    # Swept delta dorsal 45-deg V-grooves on top canopy (0% overhang on print bed)
    # Central sleek spine V-groove
    v_center_pts = [(-1.1, H_TOTAL + 0.1), (1.1, H_TOTAL + 0.1), (0.0, H_TOTAL - 1.0)]
    with BuildSketch(Plane.YZ.offset(-26.0)) as sk_vc:
        with BuildLine():
            Polyline(*v_center_pts, close=True)
        make_face()
    extrude(sk_vc.sketch, amount=50.0, mode=Mode.SUBTRACT)

    # Twin swept delta V-grooves (±10 deg diverging toward tail)
    for sign, angle in ((-1.0, -10.0), (1.0, 10.0)):
        with BuildPart(mode=Mode.PRIVATE) as bp_v:
            with BuildSketch(Plane.YZ.offset(-27.0)):
                with BuildLine():
                    Polyline((-1.1, H_TOTAL + 0.1), (1.1, H_TOTAL + 0.1), (0.0, H_TOTAL - 1.0), close=True)
                make_face()
            extrude(amount=54.0)
        v_cutter = bp_v.part.moved(Location((0, sign * 9.5, 0), (0, 0, angle)))
        add(v_cutter, mode=Mode.SUBTRACT)

    cut_parting_openings_and_bezel()

top_lid = bp_lid.part
top_lid.label = "top_lid"

# --- 3. Internal ESP32-S3-DevKitC-1 v1.1 Board (flush at +X tail wall) ---
with BuildPart() as bp_pcb:
    with Locations((PCB_CX, 0, PCB_Z_BOT + PCB_T / 2.0)):
        Box(PCB_L, PCB_W, PCB_T)
esp32_pcb = bp_pcb.part
esp32_pcb.label = "esp32_s3_pcb"

with BuildPart() as bp_wroom:
    with Locations((PCB_X_MIN + 16.5, 0, PCB_Z_TOP + 1.55)):
        Box(18.0, 18.0, 3.1)
    with Locations((PCB_X_MIN + 3.75, 0, PCB_Z_TOP + 0.6)):
        Box(7.5, 18.0, 1.2)
esp32_wroom = bp_wroom.part
esp32_wroom.label = "esp32_s3_wroom_module"

with BuildPart() as bp_usbc:
    for uy in (-USBC_Y_OFFSET, USBC_Y_OFFSET):
        with Locations((PCB_X_MAX - 3.5, uy, PCB_Z_TOP + 1.6)):
            Box(7.4, 9.0, 3.2)
    for by_btn in (-5.8, 5.8):
        with Locations((PCB_X_MAX - 11.5, by_btn, PCB_Z_TOP + 0.75)):
            Box(3.5, 2.8, 1.5)
esp32_dual_usbc = bp_usbc.part
esp32_dual_usbc.label = "esp32_dual_usbc_and_buttons"

with BuildPart() as bp_pins:
    for sign in (-1.0, 1.0):
        with Locations((PCB_CX + 1.5, sign * 11.43, PCB_Z_BOT - 4.25)):
            Box(56.0, 2.54, 8.5)
esp32_headers = bp_pins.part
esp32_headers.label = "esp32_pin_headers"

# --- 4. 4x M3 x 16 mm Socket Head Cap Screws ---
SHCS_HEAD_DIA = 5.5
SHCS_HEAD_H = 3.0
SHCS_SHANK_DIA = 2.70
SHCS_SHANK_LEN = 16.0
Z_HEAD_SEAT = H_TOTAL - M3_CBORE_DEPTH  # 21.8 mm

m3_bolts = []
for idx, (bx, by) in enumerate(boss_centers, start=1):
    with BuildPart() as bp_bolt:
        with Locations((bx, by, Z_HEAD_SEAT + 0.5 * SHCS_HEAD_H)):
            Cylinder(radius=SHCS_HEAD_DIA / 2.0, height=SHCS_HEAD_H)
        with BuildSketch(Plane.XY.offset(Z_HEAD_SEAT + SHCS_HEAD_H)):
            RegularPolygon(radius=1.45, side_count=6)
        extrude(amount=-1.5, mode=Mode.SUBTRACT)
        with Locations((bx, by, Z_HEAD_SEAT - 0.5 * SHCS_SHANK_LEN)):
            Cylinder(radius=SHCS_SHANK_DIA / 2.0, height=SHCS_SHANK_LEN)
    b = bp_bolt.part
    b.label = f"m3_bolt_{idx}"
    m3_bolts.append(b)

# Export printable STLs & STEP kits
out_dir = Path(r"C:\Users\admin\.gemini\antigravity\scratch\esp32_enclosure")
out_dir.mkdir(parents=True, exist_ok=True)
export_stl(bottom_housing, str(out_dir / "bottom_housing.stl"))
top_lid_printable = top_lid.moved(Location((0, 0, H_TOTAL), (180, 0, 0)))
top_lid_printable.label = "top_lid_print_orientation"
export_stl(top_lid_printable, str(out_dir / "top_lid.stl"))
export_step(Compound(children=[bottom_housing, top_lid]), str(out_dir / "esp32_enclosure_print_only.step"))

print_bed_assy = Compound(children=[bottom_housing, top_lid_printable.moved(Location((0, W_OUT + 14.0, 0)))])
export_step(print_bed_assy, str(out_dir / "esp32_enclosure_print_bed.step"))
export_stl(print_bed_assy, str(out_dir / "esp32_enclosure_print_bed.stl"))

result = Compound(children=[
    bottom_housing,
    top_lid,
    esp32_pcb,
    esp32_wroom,
    esp32_dual_usbc,
    esp32_headers,
    *m3_bolts,
])
