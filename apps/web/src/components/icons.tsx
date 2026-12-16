import { createLucideIcon } from "lucide-react";

export {
  House as ToolbarHomeIcon, Copy as ToolbarCopyIcon, ClipboardPaste as ToolbarPasteIcon,
  CopyPlus as ToolbarDuplicateIcon, Trash2 as ToolbarTrashIcon, Undo2 as ToolbarUndoIcon,
  Redo2 as ToolbarRedoIcon, FileInput as ToolbarImportIcon, FileOutput as ToolbarVectorExportIcon,
  Settings as ToolbarSettingsIcon, StickyNote as ToolbarNoteIcon,
  Shapes as ToolbarShapeAddIcon, EyeOff as ToolbarHideSelectedIcon, ChevronDown as ToolbarCaretDownIcon,
  Group as ToolbarGroupIcon, Ungroup as ToolbarUngroupIcon, SquaresIntersect as ToolbarIntersectionIcon,
  AlignStartVertical as ToolbarAlignIcon, FlipHorizontal2 as ToolbarMirrorIcon,
  Grid3X3 as ToolbarSnapGridIcon, ArrowDownToLine as ToolbarDropToWorkplaneIcon,
  Crosshair as ToolbarCenterOnWorkplaneIcon,
} from "lucide-react";

// CAD symbols use the same 24-unit grid, rounded strokes and currentColor as Lucide.
export const ToolbarBodiesSplitIcon = createLucideIcon("BodiesSplit", [
  ["path", { d: "M9 5H2v14h7zm6 0h7v14h-7zM12 2v2m0 4v2m0 4v2m0 4v2", key: "bodies" }],
]);
export const ToolbarSplitIcon = createLucideIcon("SplitByPlane", [
  ["path", { d: "m4 6 8-4 8 4-8 4zM4 6v3m16-3v3M4 15v3l8 4 8-4v-3m-8 1v6", key: "body" }],
  ["path", { d: "M2 12h20", strokeDasharray: "3 3", key: "cut" }],
]);
export const ToolbarChamferIcon = createLucideIcon("Chamfer", [
  ["path", { d: "M3 21V4h9l9 9v8z", key: "bevel" }],
  ["path", { d: "M16 4h5v5", strokeDasharray: "2 3", key: "corner" }],
]);
export const ToolbarFilletIcon = createLucideIcon("Fillet", [
  ["path", { d: "M3 21V4h6a12 12 0 0 1 12 12v5z", key: "round" }],
  ["path", { d: "M15 4h6v6", strokeDasharray: "2 4", key: "corner" }],
]);
export const ToolbarWorkplaneIcon = createLucideIcon("Workplane", [
  ["path", { d: "m2 16 7-10h13l-7 10zM6 11h12m-3-5-7 10M5 20h12l4-6", key: "plane" }],
]);
export const ShellIcon = createLucideIcon("HollowBody", [
  ["path", { d: "m3 7 9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M8 7l4-2 4 2-4 2z", key: "shell" }],
]);
export const SketchLineIcon = createLucideIcon("SketchLine", [
  ["path", { d: "M6 18 18 6", key: "line" }],
  ["circle", { cx: 4.5, cy: 19.5, r: 2, key: "start" }],
  ["circle", { cx: 19.5, cy: 4.5, r: 2, key: "end" }],
]);
export const SketchArcIcon = createLucideIcon("ThreePointArc", [
  ["path", { d: "M3 16a10 10 0 0 1 7-9m4 0a10 10 0 0 1 7 9", key: "curve" }],
  ["circle", { cx: 3, cy: 18, r: 1.75, key: "start" }],
  ["circle", { cx: 12, cy: 6.5, r: 1.75, key: "mid" }],
  ["circle", { cx: 21, cy: 18, r: 1.75, key: "end" }],
]);
export const SketchDiameterIcon = createLucideIcon("Diameter", [
  ["circle", { cx: 12, cy: 12, r: 9, key: "circle" }],
  ["path", { d: "M4 20 20 4", key: "diameter" }],
]);
export const SketchCenterRectangleIcon = createLucideIcon("CenterRectangle", [
  ["rect", { x: 2, y: 5, width: 20, height: 14, rx: 2, key: "rect" }],
  ["path", { d: "M9 12h6m-3-3v6", key: "center" }],
]);
export const SmartDimensionIcon = createLucideIcon("SmartDimension", [
  ["path", { d: "M2 4v16M22 4v16M5 12h14m-11-3-3 3 3 3m8-6 3 3-3 3", key: "dimension" }],
]);
