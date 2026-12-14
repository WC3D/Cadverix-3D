# Changelog

## 1.40.4

- Updated desktop packaging dependencies to address the remaining glob and minimatch security alerts.
- Upgraded Electron, Next.js, Three.js, Manifold, OCCT and the development tools. Preserved the existing text fonts and sketch fill rules.
- Removed the local BVH compatibility patch now included upstream.

## 1.40.3

- Replaced macOS automatic updates with manual downloads from the latest GitHub release, avoiding missing updater-manifest errors for unsigned builds.
- Updated archive, HTTP, XML and deployment dependencies to address security findings; moderate Electron packaging-tool findings remain.

- First missing-generator batch: editable Skådis mounting plates/hooks and clip latches (both/pins/clip), using shared mesh/native STEP plans, fit controls, undo/redo, saved defaults and compatible LYL interchange.
- Added explicit confirmation for geometry-only LYL import when an incompatible object has a validated saved mesh. Supported objects remain editable; converted objects are labeled, keep transforms and project undo states, and save as ordinary SKF meshes. Missing meshes, unsupported unbaked deformations and invalid assets still block import.
- Adapted Layerling's numeric vertex/edge tables for cut-boundary checks, SVG mesh validation, drawing projections and face-pattern connectivity, preserving existing welding tolerances.
- Added conservative SVG outline bounds checks and nearest-parent short-circuiting, and avoided repeated sketch hover/drag updates when coordinates, snap labels and guides are unchanged.
- Serialized CAD worker requests across kernel initialization/recovery, rejected pending requests on worker replacement, and reclaimed mesh-reconstruction and preview temporaries without releasing prepared geometry.
- Upgraded `occt-wasm` from 5.17.1 to 5.24.1 and `brepjs` from 19.0.5 to 20.29.0. Runtime staging now includes the kernel's LGPL/OCCT exception, other license notices and source/build pointer.
- Project formats, minimum-reader versions and the existing partial Layerling `.lyl` compatibility are unchanged.

## 1.40.2

- Removed the separate 64 MB project JSON limit from autosave and SKF/LYL export/import while retaining archive safety limits.
- Added package round-trip and browser regression coverage for saved project JSON above 64 MiB.
- Updated application/package versions, the README badge, and SKF `createdWithVersion` metadata to **1.40.2**. Document format and minimum-reader versions are unchanged.

## 1.40.0

- Updated the application/package versions, README badge, and SKF `createdWithVersion` metadata to **1.40.0**. SKF format and minimum-reader versions are unchanged.
- Prepared Windows x64, Linux x64, and macOS Intel/Apple Silicon desktop packages for publication through the existing Desktop Release workflow.

## 1.21.0

- Added independent named sketches, **Save sketch only**, model-browser edit/extrude actions, and source-linked exact extrusions. Source edits rebuild directly linked extrusions atomically; failed or stale builds retain committed geometry.
- Added editable reference-plane definitions and three-point planes, dependency/cycle validation, and protection against deleting referenced sketches or planes. Reference helpers are hidden unless selected, with a **Show all reference planes** control.
- Added explicit extrusion distance and one-sided/reverse/symmetric directions, editable line dimensions, sketch-plane-normal resizing, and restoration of the 3D camera when leaving sketch mode. Fixed double transformation of vertical sketch extrusions.
- Replaced partial mesh slices and overlapping face-edge outlines with projected silhouettes built by the existing Manifold/Clipper2 engine. Preserve real holes and separate components, distinguish existing bodies from new-feature previews, and keep reference inputs stable to avoid repeated projection work.
- Fixed invalid SVG coordinates from empty plane references, large-mesh sketch-entry argument overflows, and the dashboard save/render loop caused by repeatedly normalizing face-plane axes.
- Added blocked-storage recovery messages, visible editor save-failure warnings, and a guard against opening a missing nonempty project as an empty, autosaving replacement. Recovery snapshots remain best-effort; these changes do not reconstruct lost or previously corrupted geometry.
- Added SKF format/minimum reader **5** for independent sketches, source-linked extrusions, or three-point planes in retained history. Ordinary modeling, drawing, and PCB packages retain their feature-appropriate format versions; native readers accept formats **1–5**.
- Updated application/package versions, the README badge, and SKF `createdWithVersion` metadata to **1.21.0**. Full constraint solving, loft evaluation, general downstream regeneration, and persistent subshape naming remain outside this increment. This source update does not build or publish desktop installers.

## 1.20.2

- Added independent text width, letter height, and extrusion depth controls that work at any rotation, with matching viewport and export geometry.
- Updated package versions, the README badge, and SKF `createdWithVersion` metadata to **1.20.2**. SKF format and minimum-reader versions are unchanged.

## 1.20.1

- Added **Trim Entities** and **Extend Entities** under the active sketch's **Create / Transform** group, with sketch undo/redo. Trim removes the clicked section between straight-line intersections (or the whole line when unbounded); Extend reaches the nearest straight-line boundary beyond the chosen endpoint. Curves are not supported yet. Extending a fixed endpoint is rejected, and affected dimensions are removed with a notice.
- Added **Inspect → Repair Sketch** to highlight open endpoints and possible endpoint gaps up to 0.5 mm, with selection and view-centering controls. Inspection does not change geometry or automatically repair it; overlaps, duplicates, and full profile validation are outside this first pass. See the [sketch guide](CADVERIX_USER_MANUAL.md#repair-sketch-inspection).
- Consolidated the transitive `undici` override at **8.12.2** and refreshed the lockfile to address dependency-scan findings against 8.10.2.
- Updated application/package versions, the README badge, and SKF `createdWithVersion` metadata to **1.20.1**. SKF format and minimum-reader versions are unchanged. This source update does not build or publish desktop installers.

## 1.0.15

- Added a PCB workspace adapted from SketchForge-PCB, with multiple independent board designs and linked 3D instances inside one mechanical project. Combined projects use SKF format/minimum reader 4 and participate in autosave, backups, shared storage and project history.
- Added per-board SFPCB/KiCad/Gerber/SVG/BOM exports, all-board export packages, mechanical/PCB/assembly geometry export scopes, source-edit protection for linked references, and independently editable CAD copies.
- Changed the icon monogram from C3D to WC3D and regenerated the desktop, favicon, Apple touch, and PWA icons.
- Added shared project themes throughout the PCB circuit workspace, settings, panels, and 3D preview, with improved grid, component, and toolbar contrast.
- Added bounded interactive DC testing for batteries, resistors, switches, LEDs, and passive headers, including keyboard switch control, explicit unsupported-circuit errors, and current/safety warnings. Test state is temporary and does not modify saved designs. See [PCB workspace](PCB_WORKSPACE.md).
- Removed the redundant PCB **Project → Save** toolbar group. Autosave and Ctrl/Cmd+S combined SKF downloads remain available; touch users can use Geometry's SKF export.
- Added command search, object alignment snapping/guides, section and overhang inspection, saved face pivots, face hole patterns, and reusable shapes. Hardened project-list writes, thumbnail storage, missing-design recovery, and locked-object MCP operations; reduced repeated viewport geometry work. See [Selected Layerling improvements](LAYERLING_INTEGRATION.md).
- Added dual-axis split-plane rotation and splitting across combined model selections.
- Updated dependencies, including the Next.js 16.4 and Electron 43 release lines.
- Updated the application version, README badge, and SKF `createdWithVersion` metadata to 1.0.15 for fresh desktop packages. PCB-bearing projects require an SKF format-4 reader; older readers reject them instead of dropping circuits.

## 1.0.14

- Upgraded Next.js to 16.3.8 and added defense-in-depth containment for shared-project thumbnail paths.
- Ad-hoc signed macOS builds when Developer ID credentials are unavailable, preventing structurally invalid app bundles from being reported as damaged. These fallback builds remain unnotarized and retain the `-unsigned` filename suffix.
- Updated the application version, README badge, and SKF `createdWithVersion` metadata to 1.0.14.

## 1.0.13

- Added editable workplane notes that can be free-positioned or pinned to bodies, collapsed, dragged, detached, deleted, persisted in SKF/Layerling files, and included in undo/redo history.
- Added Layerling project export with compatibility checks, embedded assets, format-specific encoding caches, and project-note interoperability.
- Added body and plane splitting, with plane splitting grouped under Combine and axes aligned to the Z-up modeling workspace.
- Enabled authenticated MCP access in the packaged desktop app through a loopback-only, per-launch capability. Installed apps can be launched with `--mcp-server` by Codex, Claude Desktop, and other MCP clients without a source checkout.
- Made native Electron downloads the recommended offline choice on supported desktop systems in the static/Cloudflare dashboard, while retaining the installable PWA as the desktop fallback and primary mobile option.
- Updated the application version, README badge, and SKF `createdWithVersion` metadata to 1.0.13.

- Imported Layerling's complete 190-profile printer catalog, grouped the resulting 199 presets by manufacturer, and retained existing Cadverix preset IDs and dimensions. The bundled catalog includes source attribution and a pinned update script.
- Added an installable offline PWA for HTTPS/localhost static deployments, with Cadverix app icons, verified app/CAD-worker precaching, an offline-readiness banner, retry handling, and updates that wait for open editor tabs to close.
- Added printer build-volume presets for the Tronxy X5SA, Wanhao Duplicator i3, original Creality HALOT-ONE, and original Elegoo Saturn.
- Added browser-side XYZ/circular patterns, face-pivot rotation, lay-flat, and inward shelling with an isolated CAD-worker timeout/cancellation path.
- Added nested cross-file 3MF component resolution, fractional/decimal viewport and sketch measurements, and bundled printer build-volume presets with out-of-volume indicators.
- Added an internal sketch clipboard with copy/cut/paste/duplicate shortcuts and undoable straight-segment corner fillet/chamfer tools.
- Added capability-based Storage & backups: browser recovery snapshots and SKF downloads everywhere, filesystem folders/copy/move/version archives on configured servers and desktop. The static Cloudflare deployment remains browser-storage-only.
- Removed vulnerable transitive `braces` and `http-cache-semantics` dependencies by replacing `patch-package` with a dependency-free compatibility installer and using `@electron/get` 5.1.0 for electron-builder on Node 24.
- Added a **Drawing** tab beside Sculpt for 2D CAD sheets: ISO A0–A4 and ANSI A–E paper templates, title blocks, first-/third-angle layouts, draggable model views, custom rotations, scale, hidden edges, and independent drawing history.
- Added paper lines, rectangles, circles and notes, plus horizontal, vertical, aligned, angular, radius and diameter dimensions. Source-geometry changes flag model measurements for review instead of silently retaining outdated values.
- Added physical-size SVG and Print/PDF output and project autosave for drawings. Drawing projects use SKF format/minimum reader 3; modeling-only projects remain format 2 and older files remain readable.
- Added color-coded toolbar group outlines and wide Shapes and Generators palettes, with generator entries appearing only in Generators. Palettes adapt between three, two, and one column, stay inside the viewport, and keep their title/close control visible while scrolling. Bent Tube now has a dedicated curved-tube menu icon.
- Fixed Honeycomb and Bent Tube previews retaining stale geometry after parameter edits. The viewport's shared geometry cache now includes the complete parametric input set, with rendered-image regressions for immediate updates, undo/redo, autosave, and reload in Chromium and WebKit.
- Redesigned the Cadverix 3D logo with a C3D monogram, isometric cube, drafting pencil, sketch curve, and measurement/grid details; added dedicated Apple touch and PNG favicon assets.
- Renamed the product to **Cadverix 3D** across the browser editor, dashboard, desktop application, installers, export labels, current documentation, and MCP tooling, with a new vector/native application icon.
- Added `CADVERIX_` configuration names, `cadverix_*` MCP tools, and `/api/cadverix-mcp`, retaining legacy aliases and persisted project/storage identifiers for compatibility. Release/update links now use the existing WC3D repository. See [rename compatibility](CADVERIX_REBRAND.md).
- Updated installer verification for the spaced `Cadverix 3D` product name and aligned desktop web builds with the configured Webpack pipeline. New OBJ exports explicitly declare Y-up coordinates while legacy branded Z-up files remain readable.
- Hardened the macOS release action against shell template injection: architecture, signing state, and artifact suffixes now pass through quoted environment variables, and the architecture input is restricted to `x64` or `arm64` before building.

## 1.0.12

### CAD edge tools

- Added a rounded-rim Fillet path for supported complete, convex, horizontal outer rims on imported meshes. Rational circular profiles follow the adjacent wall slopes, avoiding the native 121-edge fillet-builder memory fault reproduced on the door-repair STL.
- Added a tapered-cut Chamfer path for supported faceted outer rims. Rim treatments validate available material and the resulting solid, preserve the body below the treatment band, and retain B-Rep geometry.
- Stop treating WebAssembly memory faults as retryable topology failures. Faulted workers are replaced, including when optional exact preview serialization fails.
- Added fault diagnostics with the operation stage, geometry strategy, selected edge IDs, amount, and underlying error, logged under `[SketchForge CAD]` and available through the local MCP error report.

### Editor and mobile alpha

- Prevent mobile object Multi mode from injecting Shift into Fillet/Chamfer taps and silently selecting one edge instead of the tangent chain. The Multi control is hidden during edge treatment and restored afterward.
- Fixed a viewport settings feedback loop that could trigger React's maximum-update-depth error. Settings notify persistence at edit time, incoming values are compared before updating state, and saved defaults no longer override later snap/theme choices.
- Fixed wheel/trackpad zoom over selection handles by using a native non-passive listener, eliminating the repeated `preventDefault` warnings.

### Dependencies and validation

- Added a reproducible `three-bvh-csg@0.0.18` compatibility patch that replaces deprecated `maxLeafSize` with `targetLeafSize` in its ESM and CommonJS builds. Installation applies it through `patch-package`, and Docker copies the patches before installing dependencies.
- Added mathematical radius/tangency checks, real-kernel solid/volume/B-Rep tests, worker-recovery and diagnostic tests, and browser coverage for wheel zoom and settings persistence.
- Added an opt-in local-project regression covering actual rim taps, Fillet/Chamfer preview and Apply, and Multi on/off in Chromium and WebKit. The project fixture remains external to the repository.
- Updated the application version, README badge, and SKF `createdWithVersion` metadata to 1.0.12. The SKF format version remains 2.

## 1.0.11

- Added a dedicated **Generators** toolbar menu and moved Gear, Screw, Washer, and Nut out of the basic Shapes menu.
- Added editable, watertight screw, washer, and hex-nut generators that participate in selection, transforms, booleans, mesh exports, and editable `.skf` project persistence.
- Added ISO metric presets for M3, M4, M5, M6, M8, M10, and M12 threads, including standards-based hex-head across-flats dimensions, head heights, nut widths, and nut thicknesses.
- Added common UNC and UNF presets from #8 through 3/8 inch, with inch thread pitch and common ASME hex-head and finished-nut dimensions converted to millimeters.
- Added custom thread pitch, depth, handedness, quality, shaft diameter, bore diameter, head height, and across-flats controls.
- Added internal and external threading options to cylinders, including right- and left-hand threads.
- Added exact OpenCascade B-Rep STEP construction for generated screws, nuts, washers, and internally or externally threaded cylinders. STEP generation now guards against thread definitions exceeding 80 turns to avoid unsafe kernel workloads.
- Added dedicated screw, washer, and hex-nut menu artwork and updated the Center Rectangle sketch icon with a visible center point.
- Added geometry, catalog, persistence, and real-kernel STEP round-trip coverage for fasteners and threaded parts.

## 1.0.10

- Fixed STEP export for filleted and chamfered objects that retain exact CAD B-Rep geometry.
- Fixed three-point arcs creating separate coincident endpoints instead of joining existing open paths. Arc joins now preserve curve handles and produce closed, selectable profiles, including when the endpoints are picked in the same order.

- Added a Three-point Arc sketch tool: choose start and end points, then the bulge, with a live preview, cancellation, and one-step undo. Arcs use editable Bezier spans, consistent with sketch circles. Updated the separate Bezier Curve icon to show tangent handles.

- Arrow-key holds (including Ctrl/Cmd+arrow elevation changes) now finish as one undo step and one save on release. Separate taps remain separate undo steps.
- Reduced autosave work after transforms by sharing CAD display edges across undo states and reusing immutable mesh, B-Rep, and image encoding.
- Added `.skf` format 2 shared display-edge assets, with continued reading of format 1 packages and legacy JSON projects. New saves require the updated reader.
- Display-edge assets now use the compact upstream `SKFEDG1` binary encoding. Earlier JSON display-edge assets remain readable; binary saves require a reader with binary display-edge support.

## 1.0.9

- Corrected Top and Bottom camera views so they align exactly with the vertical axis in both perspective and orthographic projection.
- Added Ctrl/Cmd + right-button panning in Sketch mode while preserving middle-button panning.

## 1.0.8

- Duplicated objects now stay in the exact position of their source instead of receiving an automatic offset.
- Added geometry shortcuts: `R` rotates selected objects by 45 degrees and `Shift+R` rotates them by 22.5 degrees around the active workplane normal.
- Corrected rotation controls so objects turn in the direction indicated by the pointer on every rotation plane.
- Kept selection outlines, resize anchors, and height controls stable during close zoom while naturally hiding controls that leave the viewport.
- Kept object faces visible from inside the object and hid rotation controls while the camera is inside the selection.

## 1.0.7

- Raised the supported `project.json` size in `.skf` packages from 32 MiB to 64 MiB and compacted new project exports without removing editable data.
- Reused decoded derived-mesh data across restored history states to reduce memory pressure when opening large `.skf` projects.
- Prevented workspace-only changes from advancing the persisted shape revision and replacing newer live objects with an older snapshot.

## 1.0.6

- Fixed dense STL imports failing with `Invalid string length` while creating their initial undo-history fingerprint.
- Streamed large numeric mesh arrays into deterministic hashes instead of converting millions of coordinates to one oversized JSON string.

## 1.0.5

- Made the rotation handles larger and aligned their arrow glyphs with the model faces as the camera moves, including stable behavior on long objects.
- Positioned the lower rotation handle consistently at the model base and corrected its visual and drag directions.
- Added an optional **Select before moving** workspace setting so the first click selects an object without immediately dragging it.

## 1.0.4

- Fixed imported STL objects briefly appearing and then vanishing when a stale IndexedDB project read completed after the import.
- Prevented older persisted project data from overwriting newer live editor state during asynchronous project hydration.

## 0.1.0

- Initial open-source alpha.
- Browser-based 3D workspace with primitive shape editing.
- STL import and STL/OBJ export.
- Grouping and hole subtraction workflows.
- Local project dashboard with generated thumbnails.
