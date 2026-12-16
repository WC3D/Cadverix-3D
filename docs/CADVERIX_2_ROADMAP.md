# Cadverix 2.0 — Parametric Design

Goal: combine SolidWorks-style design intent with Shapr3D-style direct editing in a lightweight, local-first browser CAD application. This is a proposal, not a list of shipped capabilities. Build on existing tools and preserve older SKF projects.

## Release checklist

- [ ] Interactive feature history tree
- [ ] Automatic downstream regeneration
- [ ] Persistent face and edge references
- [ ] Comprehensive sketch constraint solver
- [ ] Smart dimensions and sketch constraint status
  - [x] Edit straight lengths, circle diameters and endpoint distances inline, including undo and SKF persistence.
  - [x] Identify fully constrained lines from fixed points, horizontal/vertical alignment and lengths. Preserve two-anchor references.
  - [x] Distinguish temporary Measure checks from saved driving and reference dimensions in the sketch toolbar and viewport.
  - [x] Drag saved length, diameter, distance and reference labels independently of sketch geometry.
  - [x] Pick circle dots for reference chords and the curved edge for driving diameters.
  - [ ] Add angular, radial, arc-length and directional dimensions and general degrees-of-freedom reporting.
- [x] Direct push-pull editing of planar faces with a draggable handle and signed dimensions
- [x] Context-sensitive modeling toolbar for selected bodies, picked faces and active edge sessions
- [x] Use consistent SVG outline icons across Geometry, Sketch, Drawing and PCB toolbars.
- [ ] Variables and mathematical expressions
- [ ] Advanced extrusion and cut options
- [ ] Multi-profile lofts and sweeps
- [ ] Professional Hole Wizard
- [ ] Improved selection, navigation and command search
  - [x] Prioritize applicable tools in Ctrl/Cmd+K for single and multiple selections. Explain the selection required for edge tools, shell, face hole patterns and alignment.
  - [x] Show the same requirements directly under disabled Modify menu tools, including Fillet and Align.
  - [x] Bring quick actions directly into the viewport for face and edge selections.
  - [x] Highlight hovered and selected faces, carry face picks into Push / pocket, show direction and refresh the preview after edits.
  - [x] Drag a planar face handle, preview the depth and apply a single undoable change.
  - [x] Resize plain boxes continuously during full-face drags and keep the preview visible until the CAD result arrives.
  - [x] Drag the selected edge’s viewport handle to preview fillet radius or chamfer distance. Support exact numeric input, multi-edge edits, Apply, Cancel and Undo.

**Acceptance workflow:** Fully constrain an 80 mm bracket, extrude symmetrically, pattern four standard mounting holes, fillet, chamfer and shell. Change the width to 120 mm. Verify hole spacing follows constraints, edge treatments and wall thickness survive, and the drawing updates. Save, reopen and edit every feature again. If a reference becomes ambiguous, identify the broken feature and keep the last valid model.

## Delivery order

| Phase | Work | Impact | Complexity |
| --- | --- | --- | --- |
| 1 | Contextual tools, selection, viewport and direct editing | Very high | Medium |
| 2 | Professional sketch solver and dimensions | Very high | High |
| 3 | Parametric feature engine and history tree | Very high | Very high |
| 4 | Advanced extrude, revolve, sweep and loft | Very high | High |
| 5 | Variables, equations and configurations | High | Medium–high |
| 6 | Hole Wizard, hardware and engineering inspection | High | Medium |
| 7 | Mechanical assemblies and mates | Very high | Very high |
| 8 | Associative production drawings | High | High |
| 9 | Surface modeling and sheet metal | High | Very high |
| 10 | Manufacturing and automation | High | High |

Start reference and dependency design alongside Phase 1. Use the [parametric architecture plan](PARAMETRIC_CAD_PLAN.md) for implementation gates, including its multi-plane loft scenario.

## Architecture

Keep OpenCascade for exact geometry, Three.js for display and the mesh tools for mesh operations. Build five shared capabilities:

1. An executable feature graph with stable inputs, cycle checks and ordered rebuilds of affected features only.
2. Persistent face and edge references with explicit repair when geometry changes. Never rely on triangle indices.
3. A geometric solver with constraint residuals, conflicts and degrees of freedom.
4. A unified, unit-aware parameter system for dimensions, variables and expressions.
5. Atomic regeneration with last-good geometry, undo/redo, recovery and versioned project persistence.

Integration points in `apps/web/src`: `CadverixEditor.tsx` for editing and regeneration, `WorkplaneViewport.tsx` for picking and manipulators, `SketchWorkspace.tsx` and `sketchConstraints.ts` for sketching, `sketchCad.worker.ts`, `cadModifier.worker.ts` and `brepKernel.ts` for geometry, `constructionPlanes.ts` for references, `editorHistory.ts` for undo and `skfProject.ts` for persistence. Undo snapshots and the editable feature tree serve different purposes.

## 1. Parametric modeling

Expand the model browser into an editable tree:

```text
Motor Bracket
  Origin → XY, XZ, YZ planes and X, Y, Z axes
  Variables → Thickness = 4 mm, Width = 80 mm, HoleDiameter = 5 mm
  Bracket
    Sketch 01 → Extrude 01
    Sketch 02 → Extrude Cut 01
    Fillet 01 → Hole Pattern 01 → Chamfer 01 → Shell 01
  Construction Geometry → Offset Plane 01, Reference Axis 01
```

Double-click to edit; suppress, reorder compatible features, roll back, rename and organize folders. Show parents, children, failed features and repair actions. Rebuild downstream operations after a source edit instead of requiring users to remove them first.

## 2. Sketching

- Constraints: coincident, horizontal, vertical, parallel, perpendicular, tangent, concentric, equal, symmetric, midpoint, collinear, fixed and curvature.
- Smart dimensions: length, distance, diameter, radius, angle, arc length, horizontal/vertical and minimum/maximum distance.
- Status: blue under-constrained, theme-adaptive fully constrained, red conflicts, green fixed, purple projections and orange selections. Include text and highlight remaining motion from a status such as “Sketch 03 · 3 degrees of freedom”.
- Native circles, arcs, ellipses and elliptical arcs; straight, curved and center-point slots; rounded rectangles, centerlines, splines, fillets and chamfers.
- Associative projections, inferred constraints, duplicate and gap repair, closed contour selection and reusable sketch blocks.

## 3. Direct modeling

| Selection | Suggested actions |
| --- | --- |
| Planar face | Extrude, offset, move, sketch, shell |
| Edge | Fillet, chamfer, measure, select loop |
| Two bodies | Union, subtract, intersect, align, mate |

Drag planar faces to extend, cylindrical faces to change diameter, edges to round and closed regions to extrude. Double-click a plane face to sketch. Offer Add, Cut, Intersect or New Body based on contact. Provide live previews, editable viewport dimensions, numeric input, cancellation and editable feature records.

## 4. Solid modeling

- [x] Verify inward cube shells for top, bottom, both ends and closed cavities, preserving the outside dimensions.
- [x] Shell overlapping grouped boxes from their analytic operands. Verified two 20 mm cubes spaced 10 mm apart with a 2 mm top shell: 30 × 20 × 20 mm exterior, 26 × 16 × 18 mm cavity and 4,512 mm³ of material. Undo restores the editable group.
- Extrude and cut: blind, through all, up to face/body, offset from surface, symmetric, two-sided, multi-contour and thin features.
- Revolve around arbitrary axes with partial angles and cuts. Sweep along complex paths with orientation, twist and guide controls.
- Loft ordered sketches on different planes with guide rails, alignment and continuity controls. Example: rounded rectangle → offset ellipse → tilted circle for a duct adapter.
- Shell with multiple openings and variable walls; variable and full-round fillets, tangent chains, asymmetric and distance-angle chamfers.
- Draft, ribs, split body/face, offset, replace and heal faces, curved emboss/deboss.
- Linear, circular, curve- and sketch-driven patterns; feature, face, body and component mirrors; helices for springs and threads.

## 5. Variables and configurations

Use named dimensions in every dimensional field. Examples: `InnerWidth = Width - 2 * WallThickness`, `ScrewDiameter + Clearance`, `360 deg / HoleCount`, `1.5 in`. Report invalid units, missing references and cycles.

| Parameter | Small | Medium | Large |
| --- | ---: | ---: | ---: |
| Width (mm) | 60 | 100 | 150 |
| Height (mm) | 40 | 65 | 90 |
| Wall (mm) | 2 | 2.4 | 3 |
| Mounting holes | 4 | 4 | 6 |

Switch variants within one project and regenerate the model.

## 6. Mechanical assemblies

Insert linked projects, instance and ground parts, edit in context and replace compatible components without losing mates. Support coincident, concentric, parallel, perpendicular, distance, angle and tangent mates; rigid, revolute, slider, cylindrical, ball and gear joints with motion limits. Drag within constraints, inspect interference and clearances, create exploded views and generate bills of materials. Validate with a gearbox containing shafts, bearings, gears and repeated hardware.

## 7. Viewport and navigation

Keep the model tree on the left, selection properties on the right, workspaces above and feature history and units below. Prioritize canvas space on smaller screens.

- Interactive view cube, smooth transitions, normal-to-face, saved views and cursor-based orbit.
- Isolation, temporary transparency, X-ray, overlapping selection cycling, box/lasso, entity filters, tangent chains and loops.
- Multiple section planes, shaded with/without edges, wireframe, hidden line, illustration, transparent, realistic and curvature display modes.
- Search commands, shortcuts, recent tools and selection-aware suggestions. Preserve existing shortcuts and text editing.

## 8. Engineering inspection

Measure points, edges, areas, minimum separation, center spacing, angles, radii, diameters, walls, bounds and volume. Assign material density to compute mass and center of gravity. Add wall-thickness maps, draft analysis, curvature combs, zebra stripes, interference, clearance and manufacturing checks.

## 9. Hole Wizard and hardware

Choose standard, fastener, size, fit, depth, thread and positions with preview. Support clearance, counterbore, countersink, tapped, blind, through, dowel and heat-set insert holes, cosmetic and modeled threads. Example: ISO M4 socket-head counterbore, normal fit, through all.

Provide editable metric and imperial fasteners, bearings, bushings, rails, extrusion profiles, springs, gears, timing components, motors, standoffs, magnets, inserts and electronics.

## 10. Production drawings

Multiple sheets, associative dimensions with orphan warnings, sections, details, auxiliary and broken views. Add center marks, centerlines, hole and thread callouts, ordinate and baseline dimensions, tolerances, GD&T, surface finish, revisions, balloons, BOM tables, title blocks, DXF and true-scale PDF.

## 11. Surfaces

Extruded, revolved, swept, lofted, boundary, filled and offset surfaces. Trim, extend, untrim, stitch, knit, thicken, patch, replace faces and convert watertight surfaces to solids.

## 12. Sheet metal

Base, edge and miter flanges; hems, jogs, bends, unbends, reliefs and corners. Support K-factor, bend allowance, gauge tables, associative folded/flat states and flat-pattern DXF.

## 13. Interoperability

Preserve STEP assemblies, colors, names and exact solids; support IGES surfaces, DXF sketches/drawings/flat patterns and native BREP. Investigate licensed DWG options. Improve STL repair, 3MF assemblies and materials, OBJ materials and SVG curve scaling. Keep SKF as the complete editable document. Recognize planes, holes, rounds, chamfers, pockets, extrusions and patterns in imported solids without assuming original history.

## 14. Cadverix advantages

- Printing: fit and shrinkage compensation, snap fits, print-in-place joints, support-free chamfers, overhangs, minimum printable features, build-volume splitting, alignment pins and sliding/friction/interference fits.
- Electronics: derive enclosures, bosses, connector openings, keep-outs, lid clearance and ventilation from linked PCB designs. Retain associations when boards change.
