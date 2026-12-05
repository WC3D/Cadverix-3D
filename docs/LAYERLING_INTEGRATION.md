# Selected Layerling improvements

These additions were reviewed against [henmedia/layerling](https://github.com/henmedia/layerling)
at commit `f309232160bd208f71e1903f22f58db9eacc709d`. Adapted algorithms
retain AGPL-3.0 attribution in their source files; Cadverix remains AGPL-3.0.
This is a selective adaptation, not a merge of Layerling's editor, branding,
storage endpoints, deployment settings, or project format.

## December 2026 performance follow-up

Selected algorithms were adapted from Layerling through `c1ffa83c7177`
(December 5, 2026), particularly `7aa05a55be83`, `b67df5fd4073`,
`9be92cd7cc56` and `85c330ad0642`:

- Numeric vertex welding and edge tables replace per-corner/per-edge string
  keys in cut-boundary checks, SVG solid analysis and drawing projection.
  Face-pattern connectivity also reuses numeric vertex IDs.
- SVG nesting caches outline bounds, rejects safely separated edges, and stops
  at the nearest enclosing parent. Uncertain large-coordinate tests retain the
  exhaustive path. Collapsed cut triangles no longer introduce false gaps.
- Sketch pointer updates preserve state when coordinates and all snap metadata
  are unchanged; labels and guides still update independently of position.
- CAD requests run sequentially even while the kernel loads or recovers.
  Replacing a worker rejects its pending requests and clears old watchdogs.
  Mesh reconstruction releases intermediate handles; preview checkpoints reclaim
  temporary geometry while retaining the prepared body and edges.

Preview cleanup uses the kernel checkpoint API. The subsequent dependency upgrade
pins `occt-wasm` 5.24.1 and `brepjs` 20.29.0, the versions available through the
configured registry (`brepjs` 20.30.1 returned 404). Project formats and modeling
limits are unchanged. Upstream's multilingual
release-history lazy loading and speedups for generators with different local
implementations were not imported.

## Storage and safety

- Project-list replacement never deletes the old list first. A quota error
  retains the previous list and reports the failure. Inline card pictures
  migrate to IndexedDB before their data URLs are removed from localStorage.
- **Dashboard → Storage & backups → Recover missing designs** rebuilds missing
  cards from retained project packages in IndexedDB. Unreadable records remain
  untouched. This cannot recover data after browser site storage is cleared;
  downloaded SKF backups remain important.
- MCP deletion, ungrouping, and edge treatment reject locked targets before
  changing any selected objects. Existing update/group/boolean protections stay.

## Finding and positioning tools

- **Ctrl/Cmd+K**, or the search button beside the workspace tabs, searches
  Geometry commands and shape generators. Keywords such as `round edges` and
  `shell` work. Disabled commands remain visible with an explanation. Arrow
  keys select results, Enter runs one, Escape closes, and recent commands appear
  first for an empty search. Workspace switching is also searchable.
- Dragged objects snap their edges or centers to visible solids and show guide
  lines. Hold **Alt** to pause object snapping; **Shift** constrains the move to
  one horizontal axis. The snap reach follows the camera scale (eight pixels).
  Snapping uses world-horizontal bounding boxes, not exact curved-surface mates;
  tilted workplanes keep their existing grid behavior.

## Geometry → Modify → Modeling tools

- **Section view:** inspect a cut across X, Y, or Z, change its offset, or flip
  the retained side. This is a visual clipping plane, without generated caps,
  section measurements, or section SVG export. Model geometry and geometry
  exports remain whole. Section settings are session-local.
- **Show overhangs:** orange highlights downward-facing triangles above the
  plate beyond the chosen angle (45° initially). This is inspection guidance,
  not slicer support generation or a guarantee of printability. It is also
  session-local and does not modify saved geometry.
- **Pick face pivot:** a single body's pivot is saved in its normalized local
  frame, follows movement/rotation/resizing/mirroring, and survives SKF/LYL
  round-trips. Baking a transformed body rebases its pivot without moving it.
  A multi-object selection still uses a session-local pivot. **Clear pivot**
  removes the saved pivot from unlocked selected bodies. Old readers can open
  the geometry but do not necessarily honor the pivot when editing it.
- **Face hole pattern:** select one unlocked solid, choose round, square,
  rectangular, hexagonal, or slot holes, then pick a flat face. Grid/staggered
  rows, spacing, edge margin, and through/blind depth are supported. The preview
  is temporary; **Create hole pattern** performs one undoable cut. Ungroup
  restores the source body and ordinary editable mesh cutters. Changing settings
  clears the preview; pick the face again to refresh it. Closing the panel or
  changing the source discards a pending result. Patterns are limited to 256
  holes, at least 0.4 mm separation, 100,000 input triangles, and a bounded
  synchronous face-test budget. Detailed meshes may need simplification.
- **Reusable shapes:** name and save a selection, then insert an independent
  copy into a project. The library stores validated SKF snapshots in IndexedDB,
  including needed source assets, not references to another project's live
  objects. Each insertion receives fresh object IDs and is undoable. Live sketch
  projections become independent geometry, and attached sketch planes use their
  saved poses rather than following planes in the source project. The library
  is local to this browser/site: 16 MB per entry and 128 MB total. Existing
  inserted copies survive deletion of a library entry. Export SKF backups before
  clearing browser data. Shared-library synchronization is not included.

## Equal-gap distribution

Select at least three shapes and open **Modify → Transform → Align**. The diamond
handle beyond each axis's alignment dots distributes parts with equal edge-to-edge
gaps; hover or keyboard-focus it to preview, then click to apply in one undo step.
The two outer parts stay fixed. Differently sized and rotated parts use their
world-axis mesh bounds. Axis labels use the displayed CAD axes (Z is height).
Command search also finds Align with **equal gaps** or **distribute**.

Locked parts and the selected alignment anchor never move. A fixed interior part
that would need to move, or insufficient room, disables that axis's diamond and
explains why in its tooltip. Already-even layouts do not create an undo step.
This is a single-row operation: it does not detect containing boards or separate
rows, accept a typed gap, or check collisions with unselected objects.

Behavior and spacing math adapted from Layerling's `alignDistribute.ts` at
`17ccd2a17917487f3b33bf12b671efafa94e495a` (AGPL-3.0); editor, previews, locking,
and undo use the existing Cadverix alignment workflow.

## Clearance checker

Open **Modify → Print → Check clearance**, choose selected visible solids or all
visible solids, set a minimum gap (0.01–5 mm; initially 0.3 mm), and press
**Check clearance**. The tool is also in command search and the modeling-tool
chooser. Locked solids are checked; hidden objects, hole cutters, reference
planes, sketches and image plates are excluded. Selection scope never checks
unselected objects.

The checker uses solid intersections to find overlap (including a body entirely
inside another), then BVH nearest-surface distances on the transformed mesh.
It reports overlaps, touching surfaces, too-tight gaps, sufficient gaps, and
unchecked pairs. Gaps beyond 5 mm are counted without an exact distance. Gaps
between stacked surfaces are labeled **between layers**; other gaps are **side
to side**. Distances use the exported/display mesh, not analytic B-Rep tolerances.
Below 0.001 mm counts as touching; tiny positive intersections below 0.01 mm³
also remain a touching warning rather than a pass.

**Check separate parts inside each object** also checks disconnected bodies in
one imported mesh, retaining enclosed cavity surfaces with their enclosing body.
Changing the minimum gap reclassifies already-measured distances. Changing the
model, scope, or separate-parts setting clears results and cancels active work.
Selection changes alone retain the last-check snapshot; press Check again to
check a newly selected set. **Select pair** selects its source objects; use
**Shift+F** to frame them. No geometry, exports, project formats, or undo steps
are changed. Reports/settings are session-local and disappear when closed.

Jobs run in a disposable browser worker with cancellation and a 90-second
timeout. Limits are 64 source objects, 64 resulting parts, 250,000 total input
triangles, and 100,000 triangles per nearby pair. Multi-body splitting accepts
at most 256 disconnected boundary shells. Invalid/open meshes or sources that
cannot be split within the budget are explicitly listed as **not checked**;
oversized/failed nearby pairs are **unchecked**, never passes. The list shows
the first 100 nearby/unchecked pairs, problems first, with full summary counts.
Simplify meshes or check a smaller selection if limits are reached.

This is read-only fit guidance, not slicer validation or a guarantee of
printability. Calibrate the minimum gap for the printer and material. This port
does not include overlap-volume overlays, exact closest-point markers, printer
calibration storage, or clearance MCP commands.

Adapted from Layerling's `clearanceCheck.ts` at
`17ccd2a17917487f3b33bf12b671efafa94e495a` (AGPL-3.0). Cavity reconstruction uses
signed meshes instead of the upstream `compose()` call because this project's
Manifold version lazy-unions compositions and can discard inward cavity skins.

## Enclosure generators

Open **Generators** (or command search) to add these editable native shapes:

| Generator | Controls |
| --- | --- |
| **Screw boss** | Heat-set insert / self-tapping / custom, M2–M5 nominal presets, pocket diameter and depth, and post dimensions. A pocket as deep as the post is through; a shallower one leaves a floor. **Hole** mode cuts only the pocket, retaining its height at the top rather than dropping it to the floor. |
| **Snap-fit** | Hook, catch or both, arm thickness, undercut, clearance, entry and retaining angles, mounting-foot thickness, and dimensions. Both is a disconnected pair in the engaged position, not one fused body. Parameters are bounded to the space available. The displayed cantilever root-strain estimate is guidance, not a material/strength guarantee. |
| **Rib / gusset** | Straight reinforcing rib or clipped triangular gusset, dimensions, and flat/rounded/chamfered top on straight ribs. Length across the floor is Width; thickness is Length. |
| **Connector opening** | USB-C socket/plug, Micro-USB, USB-A, HDMI/Mini-HDMI/Micro-HDMI, DisplayPort/Mini DisplayPort and RJ45 presets, custom profile, corner radius, dimensions, and extra per-side clearance. Starts as a hole cutter; depth runs through the wall along local Z. |

The connector presets include upstream nominal fitting room. Extra Clearance adds
to that, not to a zero-clearance connector drawing. Verify the actual connector
and insert/screw datasheets, and test-print the fit. Post pockets remain circular
when the outer footprint is made elliptical. Ribs/gussets are separate generators
to group with posts or enclosure walls; integrated post gussets, rib feet, imperial
boss presets and battery/industrial connector profiles are not included.

Shape properties invalidate viewport caches and participate in undo/redo,
duplication, browser autosave, reusable-shape snapshots and editable SKF saves.
Project input validates the added finite dimensions and enum values. STL, OBJ
and 3MF use the same geometry builders as the viewport and boolean operations.
Native STEP and editable LYL support for compatible variants are listed below.
SKF preserves all native settings, including variants that Layerling cannot
represent with the same parameters.
Older application versions do not know the new shape kinds.

Plans, profiles and preset dimensions are adapted from Layerling's `screwBoss.ts`,
`snapFit.ts`, `rib.ts` and `portGeometry.ts` at
`17ccd2a17917487f3b33bf12b671efafa94e495a` (AGPL-3.0). Mesh construction uses the
installed Three.js extrusion/lathe builders; no runtime dependencies were added.

## Mechanical generators

Open **Generators** or command search:

- **GT2 Pulley:** 10–200 teeth, belt-band width, flange thickness/rise, hub
  height/diameter and through bore. The outside diameter is `teeth × 2 / π −
  0.508 mm`; the grooves retain the upstream GT2 tip, flank and fillet arcs,
  sampled for the mesh. Diameter and total height follow these settings rather
  than stretching the tooth profile. Width/depth handle edits choose the nearest
  tooth count; height edits change band width. A zero flange/hub height removes
  that part; a zero bore closes the center. Native pulleys cannot be tapered.
- **Hirth Joint:** 6–90 symmetric radial teeth, tooth height, circular bore and
  overall dimensions. Root material and a wall round the bore are retained.
  A copy rotated 180° about local X and moved into contact mates at whole-tooth
  increments; half-tooth increments clash. Ratchet teeth add a 45–89° steep flank
  and reversed direction; exactly vertical 90° steps remain unsupported.
- **Knurled grip:** straight or crossed (`diamond`) V grooves, groove count/depth,
  crossed angle, end chamfers and dimensions. Width/depth are 1–500 mm; height
  is 0.1–500 mm. Count targets 0.8 mm nominal pitch (with a six-groove minimum) and the mesh budget
  (6–120 requested grooves); the inspector shows the effective count/depth.
  Crossed angles are quantized slightly to a groove-aligned mesh. Geometry is
  bounded to roughly 60,000 cells / fewer than 125,000 triangles per grip.
  Rounded-wave knurls are not included.

Settings survive browser autosave, undo/redo, duplication and SKF/history
round-trips. Mesh export and booleans share the viewport builders. Native STEP
and LYL support is listed below; use SKF for unrestricted editable backups.
CAD/mesh conversions can remove native parameter
controls; stretching a converted pulley no longer preserves its GT2 pitch.
Check the slicer and test-print belt/bore/joint fits before applying load.

Geometry/calculations adapted from Layerling's `pulleyGeometry.ts`,
`hirthGeometry.ts` and `knurlGeometry.ts` at
`17ccd2a17917487f3b33bf12b671efafa94e495a` (AGPL-3.0), using existing Three.js.

## Curved primitives and native interchange

**Curved Cone** adds top diameter (0–100% of base), side bend (−100 to +100),
sides and dimensions. **Paraboloid** adds a quadratic dome with Steps and
dimensions. Both allow elliptical footprints, boolean operations, mesh exports,
undo/redo and editable SKF saves. Their quadratic sections are adapted from
Layerling's `curvedCone.ts` and `cadProfileExtrusion.ts` at `17ccd2a1` (AGPL-3.0).

| Generator | Native STEP | Editable LYL |
| --- | --- | --- |
| Curved Cone / Paraboloid | Exact revolved quadratic profile, circular or elliptical footprint | Yes |
| Screw boss | Exact circular/elliptical post and circular blind/through pocket | Circular insert/custom bosses with compatible pocket limits |
| Rib / gusset | Exact extruded profile, including rounded caps | Yes, except short caps with differing upstream clamps |
| Connector opening | Exact lines and circular arcs | Yes |
| GT2 Pulley | Exact tooth arcs, flanges, hub and bore | Yes |
| Hirth Joint | Exact symmetric/ratchet planar crown, circular/elliptical rim and circular bore | Compatible tooth-height limits; steep flanks up to 89° |
| Knurled grip | Straight extruded flanks and conical end chamfers; diamond is mesh-only | Compatible groove limits; knurls must be circular |
| Snap-fit | Exact extruded hook/catch profiles; both retains two solids | Hook/both with matching physical-fit limits; standalone catch remains incompatible |
| Gridfinity | Shared rounded step profiles, bin cavity, lip and optional magnet pockets | Bounded bins/baseplates; advanced upstream options rejected |
| Print-in-place hinge | Two separate leaves with analytic barrels, bores and integrated pin | Basic pin/plate variant; advanced upstream options rejected |

STEP contains CAD surfaces, not triangle-to-face conversions. Hole generators
must accompany a solid to cut. Native generator taper and baked mesh variants
are rejected rather than silently exporting the unmodified generator. A retained
CAD B-Rep still uses the existing exact-body exporter. Snap-fit hook/catch/both
remain editable and export without fusing separate parts. LYL flips the snap
hook's local Z mirror on write and read to preserve its facing direction.

The kernel is pinned to `occt-wasm 5.24.1` with compatible `brepjs 20.29.0`.
Runtime staging includes the package's license notices, OCCT LGPL exception
and `SOURCE.txt` source/build pointer beside the WASM.
This replaces the old kernel that corrupted affine bodies during BREP/STEP
serialization and did not truly fuse face-adjacent solids in its batch union.
Previously blocked oval and pointed quadratic profiles now pass real-kernel
round-trips. Elliptical posts/rims are built as true extruded ellipse profiles.

Browser STEP exports run in a fresh disposable worker, with the existing
90-second worker timeout and termination on editor teardown. A kernel error or
timeout cannot corrupt the editor's importer or another export's kernel.
Diamond knurls are rejected before CAD construction, matching Layerling's mesh-only
policy: use STL/OBJ/3MF for geometry or SKF/compatible LYL for editable settings.
OCCT still returns an empty intersection for some short/coarse crossed knurls
(reproduced with 6 grooves, 20 mm diameter, 5 mm height, no chamfer).
The executable `it.fails` kernel regression records this unresolved upstream bug.

LYL keeps generator fields editable. Compatibility checks run on read and write,
including history, and reject known semantic differences: self-tapping boss IDs,
oval bosses/knurls, integrated boss gussets, rib feet, vertical 90° Hirth steps,
standalone snap catches, short hooks/catches, and geometry-budget/clamp differences.
These are deliberate partial mappings,
not complete Layerling parity. Use SKF when a compatibility check refuses LYL.
Cross-application interactive editing in Layerling has not been verified.

### LYL import is compatibility-limited

`.lyl` remains an accepted editable-project import, not a promise to open every
current Layerling design. Compatible primitives, meshes, groups, notes, retained
history and the mapped generator variants above are supported. The reader
currently accepts Layerling format/minimum-reader versions 1–3.

Known incompatible features are rejected during validation, including:

- Upstream lofts, vases, flat springs and rulers, and definitions using the local
  `tag`/`qrCode` shape kinds with incompatible upstream parameters.
- Unsupported native generator variants, such as advanced Gridfinity/hinges,
  rib feet, self-tapping bosses, and modified generators with retained geometry.
- Unknown shape kinds without usable saved meshes, extended extrusion/curved-text settings and
  history-specific workplanes.

These are known checks, not exhaustive validation of every new Layerling field.
Upstream name/icon-tag and QR-code library presets use text metadata rather than
the local generator models; opening a file is not proof of full-fidelity import.
Checks also cover retained history, so an unsupported object in an older undo
state can prevent the package from opening. Keep the original LYL; use STEP (when exact
geometry is available), 3MF or STL from Layerling for otherwise unsupported
designs. Those formats do not retain Layerling's editable generator settings or
undo history.

### Optional saved-mesh fallback

When opening an incompatible packaged LYL with a standalone derived-mesh asset,
**Import saved geometry instead?** offers Cancel or an explicitly approved
geometry-only import. The default/programmatic reader remains strict; callers
must opt in with `allowLylMeshFallback: true`.

Supported objects remain editable. Converted objects become ordinary mesh objects
named **(LYL geometry only)**; their dimensions, placement, rotations, mirrors,
supported taper settings, colors, visibility and locking are retained. Project
undo states are retained and converted consistently. Generator parameters and
retained exact CAD data on these converted objects are not preserved; keep the
original file for future editable imports. SKF saves retain the converted meshes.

The reader checks archive safety limits, asset hashes, mesh headers, finite
coordinates/normals, base dimensions and triangle counts. It does not manufacture
geometry, regenerate unsupported objects from source files, or bypass unknown
format versions, operations or workplane semantics. Groups without a standalone
mesh, missing geometry, and unsupported deformation/texture fields not known to
be baked remain errors. This is not a guarantee for every current Layerling file.

Existing-shape STEP coverage now also includes rounded boxes without top/bottom
fillets, ellipses, capsules, circular/elliptical tubes and rings, counterbores,
countersinks, dovetails, wedges/roofs, round roofs, half spheres and tori.
Rounded-box top/bottom fillets are explicitly rejected rather than dropped.
Gears and other unmapped older shapes remain pending.

## Gridfinity and hinges

**Gridfinity** supports 1–4 columns/rows on a 42 mm grid, bins with 2–20 height
units (7 mm each), optional stacking lip and 6.5 × 2.4 mm magnet pockets, or
5 mm open socket baseplates. Bin footprints are 0.5 mm smaller than the grid.
The floor is 1.2 mm thick; wall thickness is 0.8–1.75 mm. Dimension edits snap
back to grid units rather than stretching feet. Bins can have 1–4 evenly spaced
compartments in each direction; dividers use the wall thickness and stop 0.85 mm
below the nominal stacking height. Custom outlines, movable dividers, trays,
half-grid units and advanced baseplate options are not implemented.

**Print-in-place hinge** supports basic flat leaves, 3–15 odd knuckles, an
integrated pin, leaf thickness and 0.1–1 mm clearance. Size and fit settings are
bounded to preserve a barrel wall and keep the leaf below the pin bore. Both
leaves remain disconnected in mesh and native STEP exports. Cone/lift-off joints,
raised/finger leaves are not implemented. Each leaf can have 0–4 circular mounting
holes with bounded diameter, keeping material round the hole and away from the
barrel. Holes are disabled where the leaf is too narrow to hold them.

Both use shared piece plans for Manifold mesh booleans and exact CAD construction,
with editable controls, undo/history, workspace defaults, SKF and compatible LYL.
Viewport meshes rebuild when the existing Manifold runtime becomes ready after
reload; export during runtime startup reports a retryable loading error.
Plans adapted from Layerling `gridfinityGeometry.ts` / `hingeGeometry.ts` at
`17ccd2a1` (AGPL-3.0). Fit tests verify bin/baseplate and stacked-bin non-overlap,
and hinge separation through the upward half turn. Physical calibration and
bridge sag remain printer/material-dependent: test-print before a large batch.

## Smaller generators and advanced variants

### Skådis and latch: first follow-up batch

- **Skådis hook:** plate width 5–200 mm, height 13–200 mm, total depth up to
  100 mm, adjustable plate thickness, slot clearance 0–1 mm and bounded inner
  rounding. Hook columns and lower anti-tilt pegs follow the nominal 40 mm grid
  for 5 × 15 mm slots in a 5 mm board.
- **Latch:** both pin mounts plus removable clip, pins only, or clip alone.
  Clip width 6–30 mm, grip 0.05–1 mm and adjustable pin spacing up to 80 mm.
  Both retains three separate bodies; changing fit controls restores the natural
  dimensions. Independent stretching is permitted but changes physical fit.

Both appear under Generators and support shared viewport/boolean/mesh-export
geometry, native STEP, duplication, undo/redo, workspace defaults, SKF and
compatible editable LYL. Fit measures and profiles are adapted from Layerling's
`skadisGeometry.ts`, `lidLatch.ts` and `latchShape.ts` at `c1ffa83c7177`
(AGPL-3.0). Existing Manifold/OCCT plan builders replace upstream mesh builders.
Test-print the fit before use; neither generator is load-rated.

**Generators** now also contains:

| Generator | Implemented controls / limits |
| --- | --- |
| Double countersink | Shaft, head angle and dimensions. Symmetric cones meet at the set angle when too short for a straight shaft. Starts as a hole cutter. |
| Finishing washer | Bore, conical-seat depth/angle and dimensions, with a true quarter-ellipse dome. |
| Flat spring | Rounded serpentine strip, 1–30 turns, bounded band width and dimensions, with plain ends. At least 0.4 mm band width; fewer turns where needed. No eye/tab ends or zigzag/square patterns. |
| Printable ruler | 10–200 mm metric length, width and thickness. Engraved 1 mm ticks, longer 5/10 mm ticks, and geometric numerals every 10 mm. Starts at its left edge; no inch scale. |
| Transition loft | Solid ruled transition between rectangular/round ends, top dimensions and overall size. Top stays inside the bottom footprint. No wall, offsets, twist or intermediate sections. |
| Vase | Hollow quadratic revolved body, neck diameter, radial wall, floor and dimensions. Open neck, closed floor; elliptical stretching also stretches wall thickness. No surface relief, accessories or spiral-vase-mode solid. |
| Name / icon tag | Raised fitted bold text, optional star/heart and a 4 mm key-ring hole on a rounded plate. One bundled font; unsupported glyphs are rejected. Maximum 48 characters. |
| QR code | Raised UTF-8 code on a square plate, 1–120 bytes, medium error correction and a mandatory four-module quiet zone. Plate is 65% of total height, code 35%. |

All eight have native STEP, shared display/mesh-export geometry, undo/redo,
autosave, workspace defaults and editable SKF persistence. Double countersinks
and finishing washers also have editable LYL support. Flat springs, rulers,
lofts, vases, tags and QR codes deliberately reject LYL export/import because
their bounded local settings are not Layerling's full parameter models.

Straight ribs can stand on square feet with independent rib/foot thickness,
retaining the whole footprint and height. Gusset/oval feet remain unsupported.
Rib feet, divided Gridfinity bins and mounting-hole hinges currently require SKF
for editable project interchange; LYL rejects these unverified variants.

Ruler accuracy depends on printer calibration and shrinkage. Flat springs and
ratchet teeth are not load-rated. QR modules need adequate size (aim for 0.8 mm+)
and dark-on-light contrast from a filament change or paint: a single-color print
is not guaranteed to scan. An independent `jsqr` test decodes the actual planned
module geometry, including UTF-8; physical print/scanner tests remain necessary.

Double-sink and finishing-washer sections are adapted from Layerling
`screwHoleGeometry.ts` / `finishingWasherGeometry.ts`, and ratchet-flank measures
from `hirthGeometry.ts` at `17ccd2a1` (AGPL-3.0). Other bounded builders use the
existing Three.js/Manifold/CAD infrastructure. `qrcode-generator` (MIT, also used
upstream) is the one added runtime dependency; `jsqr` is test-only.

## Viewport work

Overlay materials for move dimensions, arrows, and CAD edge selection are shared
within each viewport and released on teardown. CAD edge-array props stay stable
when their contents have not changed. Imported connected-part counts are cached
by immutable position-array identity, rather than recomputed after every move,
resize, or rotation. No new runtime dependencies were added.

## Verification

`tests/unit/nativeGenerators.test.ts` checks editable LYL/settings/history,
quadratic SKF persistence and incompatible-variant rejection. Real OCCT tests in
`tests/e2e/stepRoundTrip.e2e.ts` export and re-import all nine supported generator
kinds with conserved volume, including straight knurls, split snap-fits,
and oval/pointed variants. `tests/e2e/cadKernelRegression.e2e.ts` checks affine
volume, BREP serialization, and single/assembly STEP round-trips independently.
Mechanical kernel tests cover closed quadratic
meshes at extreme bends and top diameters with elliptical resizing.

The full unit suite passed (985 tests). Full kernel suites passed 190 tests plus
the one expected coarse-knurl failure. Chromium workflows exercise live edits,
history, stored reload, 3MF and editable LYL downloads for curved/mechanical
generators and Gridfinity/hinges, plus native STEP worker downloads for all seven.
`smallGenerators.spec.ts` extends this to all eight smaller generators and four
advanced variants, with live canvas changes, undo/redo, saved reload, 3MF and
native STEP worker downloads. `smallGenerators.e2e.ts` verifies closed meshes and
STEP volume agreement, including tag counters/icons, short double sinks,
spring limits, elliptical profiles, divided bins and mounting-hole hinges.
Interactive editing in Layerling, WebKit and physical fit tests remain unverified.

## Remaining integration work

Compared with Layerling `c1ffa83c7177`, missing dedicated generators/library
variants still include architectural building parts and Patties
pattern plates, photo/SVG-fitted tool inserts, plant pots, lampshades, SBC boards,
fans and folding handles. Polygon, cove and sector primitives and Layerling's
dedicated `thread` shape are also not mapped; Cadverix's local screw/nut/thread
tools are not that upstream parameter model. Cable-channel routing and mold
generation are separate missing tools, not entries in the local Generators menu.

This is not completion of the whole upstream merge. In the requested order:

1. **Native interchange:** STEP is implemented for the nine added generator kinds;
    remaining LYL semantic gaps are explicitly rejected or use the approved,
    labeled saved-mesh fallback above. No faceted STEP substitutes were added.
2. **Gridfinity and print-in-place hinges:** bounded basic variants integrated;
   advanced variants and cross-application interactive tests remain pending.
3. **Advanced parity:** the eight smaller generator categories are implemented in
   the bounded forms above. Still pending: richer loft/vase editors, rounded
   knurls, integrated boss gussets, oval/gusset rib feet, more connector presets,
   advanced Gridfinity/hinge styles, and the remaining LYL semantic mappings.
4. **Release review:** retain and review the uncommitted changes, run expanded
   regressions and physical fit checks, then explicitly stage/commit the agreed
   changes. No commits, pushes, or wholesale Git merge have been performed.

Mechanical unit tests check GT2 pitch/arc continuity, pitch-preserving resizing,
field validation and SKF settings/history. `tests/e2e/mechanicalShapes.e2e.ts`
checks real closed solids, pulley options, Hirth mating/misalignment, round
bores, knurl variants and worst-case geometry budgets. Browser workflows in
`tests/browser/mechanicalShapes.spec.ts` check live canvas changes, undo/redo,
stored-state reload and 3MF export (including the pulley's exported diameter).

Enclosure coverage includes closed/manifold geometry, bounds, blind/through
pockets and their placement, distinct hook/catch bodies, extreme-fit settings,
rib tops, gussets and all connector presets cutting a solid in
`tests/e2e/enclosureShapes.e2e.ts`. Unit tests cover catalog defaults, geometry
cache invalidation/editor equality, workspace normalization, SKF/history
round-trips and rejected malformed fields. `tests/browser/enclosureShapes.spec.ts`
checks actual canvas changes, undo/redo, stored-state reload, mode changes and
3MF downloads for all four generators.

Clearance coverage includes real-kernel overlap/containment, rotated and vertical
gaps, hollow assemblies, existing flexi links, invalid/open meshes, and resource
limits in `tests/e2e/clearanceCheck.e2e.ts`. Unit tests cover scope filtering,
threshold classification, the focused panel, and worker lifecycle. Browser tests
in `tests/browser/clearanceCheck.spec.ts` exercise the actual worker, read-only
results, selecting pairs, threshold changes, model invalidation, and termination
when the panel closes.

Equal-gap unit tests cover different widths, fixed parts, insufficient room,
invalid bounds, and repeat application. `tests/browser/alignDistribution.spec.ts`
checks preview isolation, apply, undo/redo, and saved-state reload.

Unit coverage includes failed list writes, command ranking, snapping, face-pattern
boundaries/cutters/winding, overhangs, section axes, pivot transforms and package
round-trips, shared materials, and avoiding topology recounts. Browser tests in
`tests/browser/layerlingAdditions.spec.ts` exercise command search, phone sizing,
inspection, saved pivots, library reload/insert/undo, hole preview/cut/undo,
missing-card recovery, thumbnail migration, and snapping guides/Alt bypass.
