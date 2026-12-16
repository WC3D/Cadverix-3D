# Cadverix 3D User Manual

Applies to source release **1.21.0**. See the [changelog](CHANGELOG.md) for release history.

## Editor reference

For ISO/ANSI technical sheets, model views, and drawing dimensions, open the **Drawing** tab beside Sculpt and see the [Drawing workspace guide](DRAWING_WORKSPACE.md).

For independent circuits, linked mechanical board instances, fabrication exports,
project themes, and basic interactive DC switch/LED tests, open **PCB** beside
Drawing and see the [PCB workspace guide](PCB_WORKSPACE.md). PCB edits autosave;
**Ctrl/Cmd+S** downloads the combined SKF project. There is no separate PCB Save
button; touch users can use **Geometry → Export → SKF**. PCB-bearing packages
require at least an SKF format-4 reader; independent sketches or three-point planes raise the project requirement to version 5.

For command search, alignment snapping, section/overhang inspection, saved pivots,
face hole patterns, reusable shapes, and storage recovery, see
[Selected Layerling improvements](LAYERLING_INTEGRATION.md) and
[Modeling and storage](MODELING_AND_STORAGE.md).

Browser-based 3D modeling, 2D sketching, and fabrication export

See the [changelog](CHANGELOG.md) for release-specific additions and fixes.

![Cadverix 3D editor overview](media/cadverix-editor.png)

> This manual describes the core Cadverix 3D editor workflows. Projects are local-first and autosave in the browser. Menu labels and available properties can vary with the selected object or active tool. See [CAD edge tools](CAD_EDGE_TOOLS.md) and [Mobile Alpha](MOBILE_ALPHA.md) for the latest rim-treatment and touch workflows.

## Contents

1. Getting started
2. Navigating the editor
3. Creating and editing 3D geometry
4. Placement and construction planes
5. Combining and modifying geometry
6. Measurement tools
7. The 2D sketch workspace
8. Turning sketches into 3D models
9. Import, export, and project files
10. Workspace settings
11. Complete keyboard shortcut reference
12. Troubleshooting and current limitations

# 1. Getting Started

## What Cadverix 3D Does

Cadverix 3D is a browser-based modeler for creating parts from primitives or custom 2D profiles. It supports solid and hole workflows, boolean grouping, construction and placement planes, fillets and chamfers, sketch extrusion, revolve, sweep, and common fabrication formats.

Projects normally stay on the device in browser storage. No account is required. A server deployment can optionally provide shared SKF project storage and controlled local-folder exports.

## Browser Requirements

- A current browser with WebGL 2, IndexedDB, Web Workers, and WebAssembly.
- Hardware acceleration enabled for the 3D viewport and revolve preview.
- Enough local storage for imported files and project history.
- Network access is not required after the application and its local worker assets have loaded.

## Create Your First Model

1. Open the dashboard and select **Create new 3D design**.
2. In the editor, stay in the **Geometry** workspace.
3. Open **Shapes** and choose **Box**.
4. Select the box and use the handles or Shape Inspector to change its size and position.
5. Add a cylinder, change it to a **Hole**, and move it through the box.
6. Select both objects and choose **Group** to subtract the hole.
7. Open **Export** and choose STL or 3MF for 3D printing.

## Dashboard Basics

- **Create:** starts a new local project.
- **Open:** opens a local project card or an SKF package.
- **Import geometry:** creates a project from STL, 3MF, STEP/STP, or SVG files.
- **Rename:** changes the local project name.
- **Delete:** permanently removes the selected local project after confirmation.
- **Search and sort:** filter by name and sort by recent activity or name.
- **Grid/List:** change the project-card layout.
- **Shared:** available only when shared project storage is configured by the server administrator.

Projects autosave geometry, history, imported assets, workspace settings, and thumbnails. Opening a shared SKF file creates a local editable copy. Saving back to shared storage checks the server revision before replacing the file.

Autosave is not an independent backup. If **Project not saved** appears in the editor, export an SKF backup before closing the tab. A missing saved record for a nonempty project is reported instead of being opened and saved as an empty replacement. **Storage & backups** offers retained recovery snapshots, but cannot recover geometry that never reached storage. Keep a downloaded, verified SKF before restarting a troubled browser or clearing site data. Different browser profiles, protocols, hostnames/IP addresses, and ports have separate storage; changing from a LAN address to `localhost` does not move your designs.

# 2. Navigating The Editor

## Main Areas

- **Top toolbar:** project, clipboard, history, shape, visibility, combine, modify, arrange, and output commands.
- **3D viewport:** selection, camera navigation, object transforms, workplane placement, and ruler tools.
- **Shape Inspector:** object type, dimensions, position, rotation, color, solid/hole state, sketch settings, and special properties.
- **Workspace tabs:** switch between Geometry, Sketch, Drawing, and PCB workflows; Sculpt is a Geometry tool.
- **Snap Grid:** sets movement and sketch precision.
- **Status message:** reports completed actions, requirements, and errors.

## Mouse And Camera Controls

| Input | Action |
| --- | --- |
| Left click | Select a shape or use an active handle/tool. |
| Shift + left click | Add or remove a shape from the selection. |
| Drag empty viewport | Marquee-select intersecting shapes. |
| Shift + marquee | Add marquee hits to the existing selection. |
| Right drag | Orbit the 3D camera. |
| Middle drag | Pan the camera. |
| Ctrl/Command + left drag | Pan the camera. |
| Mouse wheel | Zoom toward the pointer. |
| View cube | Switch to a face, edge, or corner view. |

Use **Home**, `F`, or the `Home` key to reset the camera. Press `O` to toggle perspective and orthographic projection. Use `+` and `-` to zoom without the mouse wheel.

> Camera Home restores a fixed default view. It is not a fit-selection command.

# 3. Creating And Editing 3D Geometry

## Primitive Shape Library

Open **Shapes** for basic and profile shapes in a wide icon-and-label grid. Open **Generators** for Gear, Screw, Washer, Nut, Spring, Honeycomb, and Bent Tube; these entries appear only in that menu. Each palette adapts to the available screen width and scrolls beneath its title and close button. Toolbar group outlines use consistent colors for each tool family, with labels and tooltips identifying the actions.

| Tool | Description | Useful properties |
| --- | --- | --- |
| Box | Rectangular solid, cutter, or rounded box. | Width, depth, height, corner radius, steps. |
| Cylinder | Circular or elliptical prism. | Width, depth, height, sides. |
| Sphere | Ellipsoid generated from a sphere. | Width, depth, height, resolution steps. |
| Cone | Cone or frustum. | Base radius, top radius, depth scale, sides. |
| Pyramid | Pointed polygonal solid. | Width, depth, height, sides. |
| Wedge | Sloped block. | Width, depth, height. |
| Text | Extruded 3D text. | Text, font, bevel, segments, dimensions. |
| Round Roof | Half-round roof profile. | Dimensions and side resolution. |
| Half Sphere | Upper half of an ellipsoid. | Dimensions and resolution. |
| Torus | Ring-shaped solid. | Width, depth, height. |
| Tube | Hollow cylindrical body. | Dimensions and wall thickness. |
| Gear | Spur, helical, or bevel-style gear. | Teeth, tooth size/width, center hole, helix angle and quality. |

New shapes are inserted on the active placement workplane. Their initial orientation follows that plane.

## Selection

- Click a shape to replace the selection.
- Shift-click to toggle another shape.
- Drag on empty space to create a selection marquee.
- Press `Escape` or click empty space to clear the selection.
- Press `Mod+A` to select all visible shapes.
- Hidden shapes are not selected by Select All.
- Locked shapes can be selected but cannot be moved through normal transform handles.

## Transform Handles

Width, depth, and height labels stay visible on a selection where those dimensions are editable; no handle hover is required. Click a label to enter an exact value, then press **Enter** to apply or **Escape** to cancel. Parametric sketch extrusions keep their existing resize restrictions. Elevation appears when using the lift control.

Rotation arrows are red for **X**, green for **Y**, and blue for **Z** (height). Drag an arrow to rotate, or click it to enter an angle. Tooltips and accessible labels identify each axis as well as its color.

Selected shapes can expose controls for:

- Moving along the active workplane axes.
- Changing width and depth.
- Changing height.
- Raising or lowering elevation.
- Rotating around X, Y, or Z.
- Entering exact dimensions, movement distances, and angles.

Hold **Shift** while dragging a corner resize handle to preserve width/depth proportions. Hold **Alt/Option** to resize around the center. Hold both modifiers to combine those behaviors. Hold **Shift** while rotating to snap to 45-degree increments.

### Viewport quick actions

Select an unlocked solid in Geometry. The amber **Push / pocket** button comes first above the workplane, followed by **Pick face**, **Fillet**, **Chamfer**, and **Shell**. On narrow screens, collapse **Scene** if it covers the controls.

- Choose **Pick face**, then click the selected body. Cyan marks the surface under the pointer; amber marks the selection. **Push / pocket** carries a planar face into the modifier. **Lay flat** reorients the body, **Pivot here** saves the clicked point as the rotation pivot, and **Hole pattern** starts a preview at that point. **Back** clears the pick without editing the model.
- In **Push / pocket**, click a flat face or choose it in the list. Drag the amber arrow along the face normal. When looking straight at the face, drag up to add material or down to cut. Hold **Alt** to bypass grid snapping.
- For an exact depth, type a signed distance beside the arrow: `3.5` adds 3.5 mm and `-3.5` cuts a 3.5 mm pocket. The panel shows the direction and unsigned depth. The allowed depth is 0.2–100 mm.
- On a plain box with zero inset, the box resizes as you drag. Other profiles use a cyan guide. Release the arrow or pause typing to calculate the exact solid preview. **Apply modifier** commits one undoable change; **Cancel** discards it. This extrudes the selected profile without moving neighboring chamfers.
- **Shell** can hollow overlapping grouped boxes as a single connected body. The original editable boxes are restored by Undo. Mixed mesh groups still depend on the quality of the combined mesh.
- For a fillet or chamfer, select highlighted edges. On wider screens the bar shows the selection count, **All edges**, **Clear**, **Apply**, and **Cancel**. Use the edge panel for dimensions and the same controls on phones.
- Select a hole for **Make solid**, **Duplicate**, and **Mirror**. Select multiple editable bodies for **Align**, **Mirror**, and, when applicable, **Group** or **Clearance**.

## Quick Themes, Help, And Modifiers

The title row's palette selector changes the workspace theme immediately using the same presets and persistence as Workspace settings. Custom uses the current custom palette; edit its colors in Workspace settings. The adjacent icons open the user manual, knowledge-base guides, keyboard shortcut reference, and GitHub support issues in new tabs. These online resources require an internet connection. On narrow screens, scroll the title row horizontally to reach these controls.

**Geometry → Modify** uses four grouped menus without reducing tool icon sizes:

- **Transform:** align, mirror, arrays, face pivots, and snap to grid.
- **Shape:** chamfer, fillet, shell/hollow, hole patterns, offset, delete faces, and push/pocket. **Modeling tools** is also here for inspection and reusable shapes.
- **Print:** flexi joints, cookie cutters, and lids.
- **Mesh:** simplification and surface textures.

Selecting a tool closes the menu and opens its existing focused panel. Menus support keyboard navigation, Escape, and outside-click dismissal. Command search (**Ctrl/Cmd+K**) still finds every individual tool directly. **Modeling tools** opens a compact chooser with separate **Inspect / print** and **Reusable shapes** panels; **All modeling tools** returns to that chooser. Geometry behavior and undo support are unchanged.

The row also includes **Flexi joints**, **Cookie cutter**, **Lid**, **Offset body**, **Delete faces**, **Push / pocket face**, **Simplify mesh**, and **Surface texture**. These use a Preview → Apply workflow; Cancel retains the original and Apply creates one undo step. See [Layerling-inspired modifiers](LAYERLING_MODIFIERS.md) for supported settings, printer-fit calibration, geometry limits, and differences from upstream.

## Shape Inspector

The inspector shows only the controls supported by the current object. Common controls include:

- Name, color, visibility, and lock state.
- Solid or Hole mode.
- Width, depth/length, height, elevation, and position.
- X, Y, and Z rotation.
- Snap precision.
- Shape-specific radius, side, resolution, wall, text, or gear settings.

Press `Enter` after typing a numeric property to commit it. Press `Escape` to restore the prior displayed value.

## Moving With The Keyboard

- Arrow keys move selected unlocked shapes on the active placement plane.
- Hold Shift for 5-unit steps instead of 1-unit steps.
- Hold Mod with Up/Down to move along the placement-plane normal.
- Press `D` to drop selected unlocked shapes onto the active placement workplane.

## Clipboard And History

- Copy, cut, paste, duplicate, and delete work on selected 3D shapes.
- Paste creates new IDs and offsets the copies so they are visible.
- Clipboard data can be shared between Cadverix 3D tabs when browser permissions allow.
- Undo and redo are separate from the temporary history used while editing a sketch.
- History retention is configurable in Workspace Settings.

> Delete and Cut can remove selected locked objects. Lock protects normal transforms and inspector edits, not every destructive command.

## Visibility, Locking, And Separation

- **Hide selected:** hides unlocked selected shapes.
- **Show selected:** restores selected hidden shapes.
- **Show all hidden:** restores every hidden shape.
- **Lock:** prevents normal transforms and property changes.
- **Separate:** splits a mesh or grouped object into disconnected components when multiple components exist.

# 4. Placement And Construction Planes

Cadverix 3D uses two related plane systems.

## Placement Workplane

The placement workplane controls where new objects are inserted and how movement, nudging, and Drop to Workplane are oriented.

1. Select **Place workplane** or press `W`.
2. Click a planar model face.
3. Hold Shift while clicking to reverse the face normal.
4. Click empty grid space to return the placement workplane to the base horizontal plane.

Press `Shift+W` with exactly one visible shape selected to place the workplane on its local top face. Press `Escape` to cancel placement mode.

Picking a model face also creates and activates an associative construction plane for sketching.

## Persistent Construction Planes

Open **Reference planes** in the Scene/model browser, or **Geometry > Workplane**, to manage sketch planes:

- Base XZ plane.
- Offset XZ/top plane.
- Offset XY/front plane.
- Offset YZ/side plane.
- Planes attached to planar model faces.
- Associative angle planes and midplanes between parallel source planes.
- Three-point planes defined by non-collinear world-space coordinates in millimeters.

Face-attached construction planes follow movement, rotation, and resizing of the source object. Construction-plane helpers are locked and omitted from normal geometry exports.

Use **Edit active plane** to change a plane's definition. Dependent sketches move with it without changing their local dimensions. Referenced planes cannot be deleted until their dependents are removed. Reference helpers are hidden in the viewport unless selected; enable **Show all reference planes** to display the others. This is a session display control, not a change to each node's saved visibility. The base grid remains visible according to workspace settings, and placement mode displays the active workplane.

## Plane Workflow Tips

- Select the intended construction plane before starting a sketch.
- Use a persistent construction plane for angled projection, sweep, or revolve workflows.
- Use placement planes for quick object insertion and movement orientation.
- Reset the persistent sketch plane from the Construction Planes panel when returning to Base XZ.

# 5. Combining And Modifying Geometry

## Solids And Holes

Any normal shape can act as a cutter:

1. Select the cutter shape.
2. Choose **Hole** or press `H`.
3. Position it so it intersects a solid.
4. Select the solid and hole together.
5. Choose **Group**.

Press `S` to change selected unlocked holes back to solids. Standalone holes are translucent and omitted from normal mesh/vector exports.

## Group And Ungroup

- Group requires at least two selected unlocked objects.
- A solid-only group creates one grouped object.
- A group containing solids and holes performs subtraction.
- Ungroup restores stored operands when available.
- If a hole completely consumes its solid, the operation can remove all selected operands. Use Undo to recover them.

## Boolean Intersection

Intersection requires at least one unlocked solid and one unlocked hole. The result keeps their overlapping volume.

If the intersection is empty, the selected operands may be removed. Use Undo if this was not intended.

## Split By Plane

Select the mechanical bodies to cut and open **Geometry → Combine → Split by plane**.
Choose an X, Y, or Z plane orientation, adjust its two rotation controls for an
angled cut, and set **Plane position** using the slider or measurement field.
Review the translucent plane, then choose **Split model**. Intersected objects
become closed meshes; combined selections are supported. Use Undo to restore
the originals. Linked PCB references must first become independent CAD copies.

## Align

Align requires at least two selected shapes.

1. Enter Align mode or press `L`.
2. Choose minimum, center, or maximum alignment on X, Y, or Z.
3. Hover an alignment point to preview.
4. Click an object to make it the anchor where available.

A locked selected object acts as the fixed anchor. Align mode and Mirror mode are mutually exclusive.

## Mirror

Mirror transforms selected unlocked shapes in place around the combined selection center.

1. Select one or more shapes.
2. Enter Mirror mode or press `M`.
3. Choose X, Y, or Z.
4. Review the preview and apply.

Mirror does not create copies. Duplicate first when both versions are required.

## Fillet And Chamfer

Requirements:

- Exactly one selected object.
- The object is unlocked and is not a hole.
- Geometry can be prepared by the local OpenCascade worker.

Workflow:

1. Choose **Fillet** or **Chamfer**.
2. Wait for edge preparation.
3. Click highlighted edges.
4. Hold Shift to toggle only the clicked edge rather than its tangent chain.
5. Drag the amber double arrow up to increase the size or down to decrease it. The preview updates as you drag. Dragging uses 0.1 mm increments; hold **Alt** for finer control.
6. For an exact size, type the fillet radius (**R**) or chamfer distance (**D**) in millimeters beside the arrow. One size applies to all selected edges. The panel also controls chamfer angle, sharp-edge threshold, tangent chains, resize behavior and preview quality.
7. Check the preview for any fitted size or skipped edges. Select **Apply** to save one undoable change, or press `Escape` to cancel. `Enter` finishes numeric entry; outside the controls it applies a ready preview.

Applied features retain removable history when possible. Removing an older feature also removes newer features that depend on it.

## Boolean And Edge Limitations

Operations can fail on open, non-manifold, very complex, or unsuitable imported meshes. Cadverix 3D attempts exact, Manifold, and fallback methods, but not every triangle soup can become a valid solid. Edge preparation and complex STEP operations may take longer the first time because the local CAD kernel must load.

# 6. Measurement Tools

## Selection Dimensions

Transform overlays can show editable width, depth, height, elevation, rotation, and optional movement distances. Press Enter to commit a direct numeric edit and Escape to cancel it.

When movement dimensions are enabled, use Tab and Shift+Tab to move between settled movement fields.

## 3D Ruler

Open **Ruler tools** and choose:

- Add measurement.
- Move measurement points.
- Delete measurement parts.

Ruler points can attach to vertices, edges, and model surfaces. Clicking an edge can measure its full polyline length. Attached measurements follow transforms when the referenced topology remains available.

Ruler annotations are viewport-session state, not project geometry.

## Workplane Notes

Choose **Add note** in the Manage group, then click a body to pin the note to it or click empty workplane space to place a free note. Type directly in the card. Drag the numbered pin to move or reattach it, click the pin to collapse or expand it, and use **Detach** to leave a pinned note at its current position.

Notes are separate from printable geometry and from Drawing-workspace paper notes. They participate in geometry undo/redo, autosave, and SKF/LYL project history. Use **Visibility options → Notes** to hide or show all workplane notes without deleting them. Deleting or grouping a referenced body keeps its note but detaches it.

## Sketch Measure And Dimension

- **Measure** (orange ruler): check the distance between two points. Switching tools clears the measurement without changing the sketch.
- **Smart Dimension** (blue double arrow): set a size that changes geometry and stays with the sketch. Choose **Reference only** to save a measurement without changing geometry.

The underlying model uses millimeters. Some inspector controls convert display units, while sketch dimensions, ruler values, and transform overlays currently show raw model/mm values.

# 7. The 2D Sketch Workspace

## Start Or Edit A Sketch

1. Switch to **Sketch**.
2. Open **Sketch to 3D**.
3. Choose **Extrude sketch** or **Revolve sketch**.
4. Choose **XZ · Top**, **XY · Front**, **YZ · Side**, the active workplane, or a listed construction plane.
5. Draw a profile. Choose **Save sketch only** to retain it without a solid, **Finish sketch** to build the feature, or **Cancel** to discard the edit.

To edit a sketch-derived object, select exactly one such object and choose **Edit sketch**. Finishing replaces the same 3D object. Canceling discards the edit.

**Save sketch only** creates an independent sketch inside the current project, not a separate dashboard card. Select it in the model browser to edit it, extrude it, rename it, or change its visibility. Legacy sketch-derived objects can still carry embedded profiles. See [Independent sketches and reusable inputs](#independent-sketches-and-reusable-inputs) for linked rebuild behavior.

## Body References And The 3D Preview

The 2D sketch plate is an orthographic view normal to the selected plane. Its body-reference outlines are projected silhouettes, not cross-sections, editable sketch entities, or hidden/internal mesh edges. The existing Manifold/Clipper2 engine unions the projected surfaces and retains silhouette holes and separate components. Projection affects display only, not saved model geometry.

The orbitable **3D preview** uses perspective, so it will not look identical to the 2D view. Red or source-colored bodies are existing geometry; a new feature appears when a valid sketch profile is selected. **Preparing body outlines…** means the geometry runtime is loading. If an outline cannot be calculated, a status message identifies the failure rather than drawing a misleading bounding rectangle. The separate **Project** tool below creates actual sketch geometry and has different behavior.

## Sketch Navigation

| Input | Action |
| --- | --- |
| Mouse wheel | Zoom the sketch plate. |
| Middle drag | Pan. |
| Ctrl/Command + left drag | Pan. |
| Escape | Clear the active draft, chain, and selection. |
| Delete/Backspace | Delete selected sketch entities. |
| Mod+Z | Sketch undo. |
| Mod+Shift+Z or Mod+Y | Sketch redo. |

Escape does not exit the entire sketch. Use the Finish or Cancel controls for that.

## Drawing Tools

| Tool | How to use it | Notes |
| --- | --- | --- |
| Select | Click or marquee geometry, points, images, text, and regions. | Linked projection geometry is fixed. |
| Line | Click successive points; click an existing endpoint to connect or close. | Closing a loop switches to Select. |
| Bezier Curve | Click-drag points to pull symmetric handles. | Handles can be edited later. |
| Three-point Arc | Click the start endpoint, the end endpoint, then a point at the desired height/bulge. | Shows a live circular-arc preview; stored as editable Bezier spans, like sketch circles. |
| Smooth Curve | Click points along a flowing path. | Handles are regenerated for smooth tangency. |
| Center Circle | Click center, then radius point. | Stored as four editable Bezier segments. |
| Diameter Circle | Click opposite diameter endpoints. | Stored as four editable Bezier segments. |
| Corner Rectangle | Click opposite corners. | Horizontal/vertical constraints are added. |
| Center Rectangle | Click center, then a corner. | Horizontal/vertical constraints are added. |
| Polygon | Set 3-24 sides, click center, then a vertex. | Creates a regular closed profile. |
| Text | Click, type, then press Enter or click away. | Converts text to closed line contours. |
| Refine | Click a segment to add a point; click a point to remove it. | Two neighbors are reconnected where possible. |
| Erase | Click a point, segment, or visible dimension to remove it. | Use Delete for selected entities. |
| Smart Dimension | Click a line, circle or two endpoints. | Enable **Reference only** for measurements. |
| Measure | Pick two positions for a temporary distance. | Does not constrain geometry. |

### Three-point Arc

Choose **Three-point Arc** in the sketch Draw toolbar (the arc with three round points). Click or tap the two endpoints first, then choose a third point on the desired curve to set its side and bulge. Mouse/pen movement previews the arc before placement. The third point lies on the arc; it is not a Bezier control handle.

The endpoints must be distinct, and the third point must be off the straight line between them. Invalid clicks leave the draft open so you can choose another position. Use **Cancel arc**, **Escape**, or switch tools to abandon a draft. A completed arc is one undoable action.

Click or snap to existing open endpoints to join the arc to the sketch. Shared endpoints are welded without changing the adjoining curves. Two arcs joining the same endpoints, or an arc joining the ends of a line, form a closed profile; closing a profile switches to Select.

Arcs use editable cubic Bezier spans of at most 90 degrees, following the existing circle representation. This closely approximates a circle and passes through all three chosen points; subsequent handle edits can change its circular shape. The separate **Bezier Curve** tool has an S-shaped icon with square tangent handles and still uses click-drag drawing.

## Point And Curve Editing

Select a point to change its mode:

- **Corner:** removes handles and uses straight incident segments.
- **Smooth:** creates linked opposing curve handles.
- **Split:** allows incoming and outgoing handles to move independently.
- **Fix:** locks the point at its current coordinates.

## Trim And Extend Entities

In an active sketch, use the **Create / Transform** toolbar group:

- **Trim Entities:** click the straight-line section to remove between its nearest intersections or endpoints. Clicking an outer section removes that end; without an interior intersection, the entire clicked segment is removed.
- **Extend Entities:** click near the endpoint to extend. The tool uses the nearest intersection beyond that endpoint with an existing straight-line boundary. A boundary's imaginary continuation does not count; if no boundary is found, the sketch is unchanged and a notice explains why.

Both operations use sketch **Undo** and **Redo**. Other connected geometry stays
in place. Release a fixed endpoint before extending it. Affected driving lengths
and invalidated reference dimensions can be removed; the status message reports
dimension removal. Review dimensions after editing, or undo to restore them.

This first version supports straight-line targets and boundaries only, not
arcs, circles, or Bézier curves. Linked projected geometry cannot be edited
directly; use an editable copy instead.

## Repair Sketch Inspection

1. In an active sketch, choose **Inspect → Repair Sketch**.
2. Review the counts of **open endpoints** and **possible gaps**. Orange rings mark open endpoints; dashed connectors mark nearby endpoint pairs.
3. Choose **Locate next open endpoint** to cycle through findings, or **Locate gap** to select both endpoints of a possible gap. Locate controls center and zoom the sketch view.
4. Switch to **Select**, drawing, or Trim/Extend tools to make a deliberate edit. Reopen Repair Sketch to inspect the result.

An open endpoint belongs to exactly one valid, non-linked sketch segment. The
inspection supports line and curve endpoints, ignores standalone points and
linked reference geometry, and flags separate open endpoints within **0.5 mm**
of each other. Coincident endpoints with different IDs can also be flagged;
the two ends of the same short segment are not reported as a possible gap.

Inspection and locating findings do not change geometry or add undo steps.
Results refresh when the profile changes, including sketch undo/redo. Gap
distances display in the workspace's units, while the search limit remains
0.5 mm. Choose another tool to hide the panel and markers.

Open paths can be intentional. Repair Sketch does not automatically join points,
check endpoint-to-segment gaps, detect overlaps or duplicates, or certify that a
profile can extrude. No reported gaps is not a full sketch-validity check.

## Snapping

Sketch snapping can use:

- Existing endpoints.
- Segment midpoints.
- Closed-profile centers.
- Text anchors.
- X/Z alignment guides through candidates.
- The configured Snap Grid.
- Optional visible grid-line magnetism.

Exact geometry anchors take priority. Endpoint snaps can reuse existing points and create connected topology. Midpoint and alignment snaps position geometry but do not create persistent constraints.

## Constraints

Select a straight segment to apply Horizontal or Vertical. Applying one removes the opposite constraint. Rectangles receive both automatically where appropriate.

New horizontal/vertical lines retain inferred constraints, including edges from the sketch shape menu. Clicking an edge selects that edge; dragging a closed profile's center moves the profile. Conflicting constraint edits are rejected rather than silently accepting distorted geometry.

Select a point and use Fix to hold it in place. Moving constrained geometry invokes the solver and may move connected points. Current sketch constraints do not include tangent, parallel, perpendicular, equal, angle, radius, or diameter.

## Dimensions

### Smart Dimension

In **Select** or **Smart Dimension**, drag a saved dimension box to move it without changing the geometry. The position is saved with the sketch. Double-click a driving dimension to edit its value. Blue reference boxes can move but remain read-only.

1. In an open sketch, choose **Smart Dimension** (blue double arrow).
2. Click a straight line to set its length, or click the curved edge between dots to set a circle’s **Ø diameter**. Pick two dots on the circle to save their straight-line distance (chord). Distances involving a circle dot are automatically reference-only and follow diameter changes.
3. For a distance, click two endpoints. If they share a straight segment, this edits its length. Otherwise the distance is measured directly between the points, not along an axis.
4. Enter a positive value in the workspace units. Press **Enter** or the checkmark to apply, or **Escape** to cancel. A conflicting value leaves the sketch unchanged.

You can also focus a driving label and press **Enter** to edit it. Erase a label to remove its dimension without deleting the geometry.

Green lines have both endpoints located by fixed points, horizontal/vertical alignment and driving lengths. A length alone does not fix a line's position or direction. The count is for lines, not a complete sketch freedom analysis. Newly drawn horizontal and vertical lines retain their alignment.

### Reference Distance

With **Smart Dimension** active, check **Reference only** and choose two endpoints, midpoints, or intersections. Reference dimensions update with geometry but do not drive it. Duplicate and zero-length references are rejected.

## Reference Images

1. Use Select and choose **Add Image**.
2. Choose PNG, JPEG, WebP, GIF, BMP, or SVG.
3. Drag the image or use its handles.
4. Adjust width, height, opacity, position, and aspect lock in the inspector.

Images are references only. They do not create extrusion regions.

## Sketch Text

Sketch text converts immediately to geometric line contours. It can form regions and can be refined, erased, mirrored, or patterned. There is no semantic text/font/size editor after placement.

## Project Geometry Into A Sketch

1. Choose **Project** in an active sketch.
2. Select a source sketch-derived object or 3D shape.
3. Choose **Linked reference** or **Editable copy**.
4. Apply Project.

A sketch source projects its native profile. A 3D shape creates a plane intersection, not a silhouette. Linked references refresh when the sketch reopens and cannot be directly edited.

## Offset

Select one or more non-branching connected segments, choose Offset, enter a nonzero distance, and optionally include the connected path. Positive values offset closed loops outward and open paths to their left. Bezier curves are flattened into line segments in the result.

## Sketch Mirror And Patterns

- **Mirror:** copy around Origin X, Origin Z, or a selected segment.
- **Rectangular pattern:** 1-20 rows/columns with configurable spacing and optional selected-line direction.
- **Circular pattern:** 2-40 instances around the sketch origin or a selected point, over a nonzero total angle.

These operations keep the originals and select the generated copies. Compatible constraints and dimensions are remapped where possible.

# 8. Turning Sketches Into 3D Models

## Independent sketches and reusable inputs

Draw on any supported sketch plane, name the sketch in the canvas footer, and choose **Save sketch only**. This saves local 2D geometry, including open contours, without creating a thin solid. The sketch appears as wire geometry and as an **Independent sketch** in the model browser.

Select the saved sketch to **Edit saved sketch**, **Extrude saved sketch**, rename it, or hide/show it. Extruding a saved sketch retains a stable source reference. Editing that source and choosing **Save sketch only** rebuilds its directly linked exact extrusions in one undoable transaction. If a rebuild fails, the editor keeps the previous source/solids and leaves the failed edit open for correction. Later fillets/sculpt/group/taper modifications must still be removed before rebuilding their source.

Use **Reference planes** in the model browser to create planes, or **Edit active plane** in the plane panel to adjust an existing definition. Three-point planes use world coordinates in millimeters: point 1 is the origin, points 1–2 define local X, and the third point defines the plane orientation. Repeated/collinear points and cyclic references are rejected. Changing a parent plane moves dependent sketches without changing their local dimensions. Referenced planes/sketches cannot be deleted until their dependents are removed.

Independent sketches are excluded from solid booleans, resizing, and STL/STEP solid exports. Save them in SKF. Projects containing independent sketches or three-point planes require SKF reader version 5; previous project versions remain supported.

## Extrude

1. Start Extrude Sketch.
2. Draw one or more closed regions.
3. In Select mode, click shaded regions or use All/Clear.
4. Set **Extrusion distance** and choose **One side**, **Reverse**, or **Symmetric** while reviewing the live 3D preview. Symmetric uses the total distance, half on either side of the sketch plane.
5. Finish the sketch. Use **Extrusion distance** in the shape inspector or the normal-direction handle to change its depth later.

Regions support disjoint solids, nested holes, islands, overlaps, and open dividers crossing a closed face. At least one valid region must be selected. New extrusions default to 10 mm along the positive sketch-plane normal. Distance edits preserve orientation and cross-section; they do not rotate or bake the body into a different coordinate frame.

Use **Edit sketch** to change the cross-section with driving dimensions, then finish to rebuild the same body in place. Generic footprint scaling handles are not shown for sketch extrusions, because scaling a mesh does not update its driving sketch. Distance, direction, sketch, and plane attachment are retained in saved projects. The preview keeps your orbit when dimensions change.

Automatic regeneration of downstream fillets, chamfers, sculpting, grouping, or taper is not implemented. Remove those changes before editing the base sketch; the editor blocks that edit rather than silently deleting later work. This is not a complete Fusion/SolidWorks feature-history solver.

Cadverix 3D first requests exact OpenCascade/B-Rep geometry. If that fails, it falls back to a triangulated mesh that remains sketch-editable but may not retain exact CAD edges.

## Revolve

1. Start Revolve Sketch.
2. Draw on the left side of the marked vertical revolve axis.
3. Review the live 3D preview.
4. Finish the revolve.
5. Adjust start angle, sweep angle, side count, and open-path thickness.

Closed paths create filled sections. Open paths use the Thickness setting. Geometry crossing the axis is clipped and geometry fully on the unusable side is ignored. Revolve creates Manifold mesh geometry rather than an exact OCCT B-Rep.

## Sweep

1. Draw exactly one closed section and one separate open path.
2. Use Select and marquee every segment in both paths.
3. Choose Sweep.
4. Confirm Create Sweep.

Sweep supports straight and Bezier paths. It creates the body immediately and stores section/path IDs for later sketch editing. Holes, multiple sections, multiple paths, branching, and connected section/path topology are not supported.

# 9. Import, Export, And Project Files

## Import Formats

| Format | Support | Notes |
| --- | --- | --- |
| STL | Import | Triangulated mesh. |
| 3MF | Import | Package transforms, declared units, mesh geometry, and display color. |
| STEP/STP | Import | Requires solid geometry and retains B-Rep data. |
| SVG | Import | Converts valid closed vector geometry to a shallow extrusion. |
| SKF | Open project | Restores editable project state and assets. |
| LYL | Open project | Opens compatible Layerling project state and assets. |
| OBJ | Not imported | OBJ is export-only. |

Multiple geometry files can be imported together. Importing from the dashboard creates a new local project.

## Export Formats

| Format | Best use | Behavior |
| --- | --- | --- |
| STL | Slicers and printing | Triangulated mesh. |
| 3MF | Modern print workflow | Millimeter package with object names and colors. |
| OBJ | Mesh interchange | General triangulated geometry. |
| SVG | 2D manufacturing | Top-view silhouette with holes. |
| STEP | CAD exchange | Exact supported primitives and retained STEP B-Reps. |
| SKF | Editable backup/share | Geometry, sketches, workplane notes, history, assets, settings, and CAD data. |
| LYL | Layerling interchange | Compatible editable geometry, workplane notes, assets, and selected history; unsupported Cadverix features are reported. |

If shapes are selected, direct exports use selected solids. With no selection they use all non-hole, non-construction-plane shapes. Hidden solids can be included in an all-project export, so select the intended objects when hidden content must be excluded.

Exact STEP export is currently limited to supported boxes, cylinders, spheres, cones, and imported STEP bodies that retained B-Rep data. Unsupported mesh and swept geometry is reported as skipped.

## SKF Project Packages

SKF can preserve:

- Native and imported geometry.
- Groups and boolean operands.
- Sketch profiles, constraints, dimensions, projections, images, and feature metadata.
- Construction and placement planes.
- Undo/redo history according to the chosen limit.
- Workspace settings and themes.
- Original imported source assets and exact CAD data.

Opening an SKF package creates a new local project rather than overwriting the currently open one.

Ordinary modeling packages use format/minimum reader 2, drawings use 3, and PCB-bearing packages use 4. Independent sketches, source-linked extrusions, or three-point planes in any retained state require format/minimum reader 5. Current readers accept packaged versions 1–5; older readers reject unsupported new semantics rather than dropping them. See [SKF project format](SKF_PROJECT_FORMAT.md).

Choose **LYL** in the Export dialog to create a Layerling format-2 package. Drawings, construction-plane attachments, Cadverix fasteners/threads, sculpt provenance, and extended sketch constraints, dimensions, projections, text, or sweep metadata cannot be represented safely and stop the export with an explanation. Use SKF when complete Cadverix editability is required. LYL exports are available as browser or local-folder downloads; shared project storage remains SKF-only.

## Download Destinations

- **Browser downloads:** available in normal and static deployments.
- **Local folder:** available in localhost server builds. The folder must already exist and be inside Downloads or `SKETCHFORGE_LOCAL_DOWNLOAD_ROOT`.
- **Shared storage:** SKF-only and available when configured by the server administrator.

# 10. Workspace Settings

## Appearance

- Cadverix 3D, Light, SolidWorks, Inventor, and Custom themes.
- Custom UI, background, grid, shape, selection, hole, and outline colors.
- Shadows.
- Movement dimensions.
- Camera zoom speed.
- Cruise while adding shapes setting.

## Measurement

- Metric, Imperial, or Bricks.
- Millimeters, centimeters, meters, inches, feet, or studs.
- One to three decimal places.
- Snap Grid from Off through fine millimeter steps and Brick/8 mm.

## Workplane

- Width and depth from 60 to 2000 mm.
- Grid block size from 1 to 200 mm.
- Preset or custom grid color.

## History

- 30, 50, 100, Unlimited, or a custom limit up to 5000 actions.
- There is no 64 MB undo-history cap, including in local installations. The default is 100 actions; choose Unlimited in Workspace settings → History to retain up to 5,000 entries, subject to available memory and storage. SKF/LYL export safety limits are separate.
- Lowering the limit permanently removes older history states from the current project.

## Dashboard Export Settings

Dashboard Settings chooses between normal browser downloads and an approved local-folder destination. It does not change local project autosave.

# 11. Complete Keyboard Shortcut Reference

## Modifier Names

In the tables below, **Mod** means:

- macOS: Command
- Windows/Linux: Ctrl

Application shortcuts are ignored while typing in an input, text area, select, or content-editable field. Extra modifiers are accepted by several shortcuts, so prefer the exact combinations shown.

## Project And Selection Shortcuts

| Shortcut | Context | Action |
| --- | --- | --- |
| `Mod+Z` | Geometry or Sketch | Undo in the active mode. |
| `Mod+Shift+Z` | Geometry or Sketch | Redo in the active mode. |
| `Mod+Y` | Geometry or Sketch | Alternate redo. |
| `Mod+C` | Geometry | Copy selected shapes. |
| `Mod+X` | Geometry | Cut selected shapes. |
| `Mod+V` | Geometry | Paste from available clipboard data. |
| `Mod+D` | Geometry | Duplicate selected shapes. |
| `Mod+A` | Geometry | Select all visible shapes. |
| `Mod+G` | Geometry | Group selected unlocked shapes. |
| `Mod+Shift+G` | Geometry | Ungroup selected groups. |
| `Mod+L` | Geometry | Toggle lock for the selection. |
| `Mod+H` | Geometry | Toggle selected visibility. |
| `Mod+Shift+H` | Geometry | Show all hidden shapes. |
| `Delete` or `Backspace` | Geometry | Delete selected shapes. |
| `Delete` or `Backspace` | Sketch | Delete selected sketch entities; otherwise clear a temporary measurement. |
| `Escape` | Geometry | Clear shape selection; active contextual tools may also cancel. |
| `Escape` | Sketch | Clear the active draft, chain, and selection without exiting the sketch. |

## Movement And Modeling Shortcuts

| Shortcut | Context | Action |
| --- | --- | --- |
| `Left` / `Right` | Geometry | Nudge along placement-plane X by 1. |
| `Up` / `Down` | Geometry | Nudge along placement-plane Z by 1. |
| `Shift+Arrow` | Geometry | Nudge by 5 instead of 1. |
| `Mod+Up` / `Mod+Down` | Geometry | Move by 1 along the placement-plane normal. |
| `Mod+Shift+Up` / `Mod+Shift+Down` | Geometry | Move by 5 along the placement-plane normal. |
| `D` | Geometry | Drop selected unlocked shapes to the placement workplane. |
| `H` | Geometry | Change selected unlocked shapes to holes. |
| `S` | Geometry | Change selected unlocked shapes to solids. |
| `L` | Geometry | Toggle Align mode. |
| `M` | Geometry | Toggle Mirror mode. |

> `S` is Make Solid, not Save. Projects autosave and Cadverix 3D has no manual Save shortcut. If a browser/operating-system combination such as Mod+S or Mod+M reaches the editor, the matching modeling command can run.

## Viewport And Workplane Shortcuts

| Shortcut | Context | Action |
| --- | --- | --- |
| `W` | 3D viewport | Toggle placement-workplane mode. |
| `Shift+W` | 3D viewport | Place on the selected shape's top face when exactly one visible shape is selected; otherwise toggle placement mode. |
| `F` | 3D viewport | Reset camera to Home. |
| `Home` | 3D viewport | Reset camera to Home. |
| `O` | 3D viewport | Toggle perspective/orthographic projection. |
| `=` or `+` | 3D viewport | Zoom in. |
| `-` or `_` | 3D viewport | Zoom out. |
| `Escape` | 3D viewport | Cancel workplane placement or reset active ruler modes. |

## Pointer Modifiers

| Input | Context | Action |
| --- | --- | --- |
| `Mod` + left drag | 3D viewport or Sketch | Pan. |
| Middle drag | 3D viewport or Sketch | Pan. |
| Right drag | 3D viewport | Orbit. |
| Shift + shape click | 3D viewport | Toggle shape in selection. |
| Shift + empty marquee | 3D viewport | Add marquee hits to selection. |
| Shift + edge click | Fillet/Chamfer | Toggle only one edge instead of its tangent chain. |
| Shift + face click | Workplane placement | Reverse the picked face normal. |
| Shift + corner resize | Transform | Preserve width/depth proportions. |
| Alt/Option + resize | Transform | Resize around the center. |
| Shift + Alt/Option + corner resize | Transform | Proportional center-based resize. |
| Shift + rotate drag | Transform | Snap rotation to 45-degree increments. |

Transform modifiers can be pressed or released during the drag.

## Contextual Input Keys

| Key | Context | Action |
| --- | --- | --- |
| `Enter` | Transform, movement, inspector, edge field | Commit the typed value, usually by leaving the field. |
| `Escape` | Transform or edge numeric field | Cancel or restore the prior value. |
| `Tab` / `Shift+Tab` | Movement dimensions | Move forward/backward between available movement fields. |
| `Enter` | Sketch text | Commit non-empty text. |
| `Escape` | Sketch text | Cancel text placement. |
| `Enter` or `Space` | Focused sketch region | Toggle extrusion-region selection. |
| `Enter` | Sketch driving-length field | Apply the typed straight-line length. |
| `Enter` | Sketch image property | Commit width, height, opacity, or position. |
| `Enter` | Sweep, Project, Offset, Mirror, or Pattern form | Submit the active sketch operation. |
| `Enter` | Export filename | Run the selected export when allowed. |
| `Enter` | Active Fillet/Chamfer session | Apply a valid prepared preview. |
| `Escape` | Active Fillet/Chamfer session | Cancel the modifier session. |
| `Enter` | Workspace numeric setting | Commit width, length, grid size, or custom history limit. |
| `Escape` | Grid-color popover | Close the color popover and return focus. |
| `Enter` | Dashboard rename field | Confirm the project rename. |
| `Escape` | Sketch-create or Visibility menu | Close the open toolbar menu. |

Most full dialogs do not use Escape as a universal close command. Use their visible Close or Cancel control. One Escape keypress can clear selection while also canceling an active workplane, ruler, edge, or toolbar state.

# 12. Troubleshooting And Current Limitations

## The 3D View Does Not Start

- Confirm hardware acceleration and WebGL 2 are enabled.
- Close other graphics-heavy tabs or applications.
- Use the on-screen retry control.
- Update the browser and graphics driver.
- Revolve preview can show a fallback when WebGL is unavailable.

## A Project Does Not Open Or Save

- Read the dashboard message or **Project not saved** warning; an existing project card alone is not proof its geometry was saved.
- If another tab blocks project storage, close the other Cadverix tabs and reopen the project. Do not clear site data.
- Use the same browser profile and exact site address as before; `localhost` and a LAN IP have different storage.
- Check **Storage & backups → Local recovery snapshots** and restore a snapshot **as a copy**. Also check independent SKF downloads and configured shared-storage versions.
- Before restarting an unresponsive browser, export and verify an SKF if possible. Unsaved tab state may be lost; restoring browser tabs does not restore unsaved geometry. If the tab is already frozen, recovery is not guaranteed.

## Reference Planes Obscure The Model

Turn off **Show all reference planes** in the Reference planes panel and select a solid instead of a plane. The individual planes remain in the project. Use placement mode when you need to see the active workplane.

## A Boolean, Fillet, Or Chamfer Fails

- Confirm the object is a closed solid rather than an open mesh.
- Simplify highly detailed imported geometry.
- Check that a hole actually intersects its solid.
- For edge tools, select exactly one unlocked solid.
- Try Draft preview quality before Standard or Fine.
- Undo if an empty boolean removed the operands.

## A Sketch Will Not Extrude

- Confirm at least one shaded bounded region exists and is selected.
- Close small endpoint gaps.
- Remove zero-length or duplicate segments.
- Avoid self-intersecting loops unless the intended split regions are visible.
- Open-only geometry cannot form a normal extrusion region.

## A Sweep Will Not Build

- Select exactly one closed section and one separate open path.
- Include every segment in both paths.
- Remove branches and shared endpoints between section and path.
- Holes and multiple sweep paths are not currently supported.

## A Projection Is Empty

- A 3D source must intersect the active sketch plane.
- Projection is a plane intersection, not a camera silhouette.
- Geometry perpendicular to the plane can collapse.
- Prefer a persistent construction plane for angled workflows.

These points concern the **Project** command, not the non-editable body-reference silhouettes. For missing background outlines, read the sketch status message and allow the geometry runtime to load; inspect the 3D preview without changing the source body.

## Import Or Export Issues

- OBJ is export-only.
- STEP export skips unsupported mesh/text/sweep bodies rather than faceting them.
- 3MF and SKF enforce archive and asset safety limits.
- Local-folder export works only in an eligible localhost server deployment and approved directory.
- Select intended visible objects before export when hidden objects must not be included.

## Unit Display

The model kernel uses millimeters. Inspector and edge-modifier fields support configured display units, but sketch dimensions, 3D ruler values, transform labels, and movement overlays currently display raw model/mm values.

## Shortcut Focus And Browser Conflicts

Shortcuts are suppressed while typing in standard fields. They can still act when a toolbar button has focus. Several browser combinations share letters with Cadverix 3D commands. Use the exact shortcuts in this manual and click the viewport before issuing model commands.

## Quick Recovery Checklist

1. Read the status message at the bottom of the editor.
2. Press Escape to cancel the active contextual tool.
3. Check selection count, lock state, solid/hole mode, and active plane.
4. Use Undo before trying a different operation.
5. Save an SKF package before complex booleans or imported-mesh operations.

---

Cadverix 3D is an open-source project. For installation, server deployment, and contributor information, see the repository README.
