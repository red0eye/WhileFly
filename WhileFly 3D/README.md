# ESP32-S3-DevKitC-1 v1.1 Aerodynamic Drone-Pod Enclosure (Bolted 2-Part)

## Dimensions & UAV Design
- Overall footprint: 105.6 x 58.2 x 24.8 mm (including swept stealth nose & drone mounting lugs)
- Internal cavity: 82.0 x 44.0 x 19.2 mm (fits 69.0 x 25.4 mm ESP32-S3-DevKitC-1 v1.1 flush against rear +X tail wall with 9.8 mm downward pin-header clearance)
- Aerodynamics & Drone Mounting (100% support-free FDM):
  - Swept stealth nose cone (-X leading edge) with 42-deg faceted upper canopy and lower chin bevels
  - Flow-aligned longitudinal side strakes/chines along +Y and -Y flanks (no perpendicular drag)
  - 3x longitudinal 45-deg V-channels along top canopy
  - 4x low-profile base M3 mounting tabs (X = ±18.0 mm, Y = ±27.0 mm, Ø 3.3 mm holes for M3 frame bolts or zip-ties)
- Fasteners: 4x M3 x 16 mm socket head cap screws (counterbored top lid, 2.75 mm blind tap bores in bottom housing)
- Openings at parting line (Z = 15.4 mm, shielded at rear/side):
  - 2x Type-C shaped stadium slots (10.0 x 5.0 mm, R=2.2 mm) side-by-side in the rear +X wall (Y = -5.8 mm and +5.8 mm), directly aligned with the board's dual USB-C ports
  - 1x larger circular cable hole (8.0 mm diameter) on the -Y side wall (X = -27.5 mm)

## Files
- `bottom_housing.stl` — Bottom tray (print upright, no supports needed)
- `top_lid.stl` — Top cover (already flipped flat-top-down for printing, no supports needed)
- `esp32_enclosure_print_bed.stl` — Both printable parts side-by-side in a single STL
- `esp32_enclosure.stl` — Full assembly STL (housing + ESP32-S3-DevKitC-1 + bolts)
- `esp32_enclosure_print_only.step` — Housing + lid CAD model (STEP)
- `esp32_enclosure_print_bed.step` — Both parts arranged flat for printing (STEP)
- `esp32_enclosure.step` — Full assembly including ESP32-S3-DevKitC-1 v1.1 & 4x M3 bolts (STEP)
- `esp32_enclosure.py` — Parametric Build123d source script
- `esp32_enclosure_views.png` & `esp32_enclosure_section_views.png` — Preview & quarter-section renders
