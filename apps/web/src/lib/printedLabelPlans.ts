import * as THREE from "three";
import { FontLoader, type FontData } from "three/examples/jsm/loaders/FontLoader.js";
import fontData from "three/examples/fonts/droid/droid_sans_bold.typeface.json";
import qrcode from "qrcode-generator";
import type { WorkplaneShape } from "@/types/sketchforge";
import type { PracticalBody, ProfilePiece } from "@/lib/practicalShapePlans";

const font = new FontLoader().parse(fontData as unknown as FontData);
qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s));
export function qrMatrix(text: string) {
  const error = printedLabelTextError("qrCode", text); if (error) throw new Error(error);
  const code = qrcode(0, "M"); code.addData(text, "Byte"); code.make();
  const n = code.getModuleCount();
  return Array.from({ length: n }, (_, row) => Array.from({ length: n }, (_, col) => code.isDark(row, col)));
}
export function tagUnsupportedCharacters(text: string) {
  return [...new Set([...text].filter((c) => !font.data.glyphs[c] && c !== "\n"))].join("");
}
export function printedLabelTextError(kind: string, text: string) {
  if (kind === "qrCode" && (!text.trim() || new TextEncoder().encode(text).length > 120)) return "QR text must contain 1–120 UTF-8 bytes";
  if (kind === "tag" && (text.length > 48 || tagUnsupportedCharacters(text))) return "Tag text must use at most 48 characters supported by the font";
  return "";
}
const rectangle = (width: number, depth: number, y0: number, y1: number, x = 0, z = 0, radius = 0): ProfilePiece => ({ kind: "profile", width, depth, radius, x, z, levels: [[0, y0], [0, y1]] });

export function printedLabelPlan(s: WorkplaneShape): PracticalBody[] {
  const base = s.height * 0.65;
  const body: PracticalBody = { add: [rectangle(s.width, s.depth, 0, base, 0, 0, s.kind === "tag" ? 2 : 0)], cut: [] };
  if (s.kind === "qrCode") {
    const matrix = qrMatrix(s.text ?? "https://example.com"), n = matrix.length, cell = s.width / (n + 8);
    // Mandatory four-module quiet zone, with connected row runs instead of thousands of separate cubes.
    for (let row = 0; row < n; row++) for (let col = 0; col < n;) {
      if (!matrix[row][col]) { col++; continue; }
      const start = col; while (col < n && matrix[row][col]) col++;
      body.add.push(rectangle((col - start) * cell, cell, base - 0.01, s.height, (4 + (start + col) / 2) * cell - s.width / 2, (4 + row + 0.5) * cell - s.depth / 2));
    }
    return [body];
  }
  const text = s.text ?? "NAME", unsupported = tagUnsupportedCharacters(text);
  if (unsupported) throw new Error(`Tag font does not support: ${unsupported}`);
  const glyphs = font.generateShapes(text, 10), box = new THREE.Box2();
  glyphs.forEach((glyph) => glyph.getPoints(12).forEach((p) => box.expandByPoint(p)));
  const icon = s.tagIcon && s.tagIcon !== "none", iconSize = Math.min(10, s.depth - 4, s.width - 18);
  if (!box.isEmpty()) {
    const scale = Math.min((s.width - 14 - (icon ? iconSize + 2 : 0)) / Math.max(0.01, box.max.x - box.min.x), (s.depth - 4) / Math.max(0.01, box.max.y - box.min.y));
    const center = box.getCenter(new THREE.Vector2());
    glyphs.forEach((path) => body.add.push({ kind: "planar", path, scale, height: s.height - base + 0.01, at: [4 - (icon ? (iconSize + 2) / 2 : 0) - center.x * scale, base - 0.01, center.y * scale] }));
  }
  if (icon) {
    const path = new THREE.Shape();
    if (s.tagIcon === "heart") {
      path.moveTo(0, -0.5); path.bezierCurveTo(-1, 0.1, -0.6, 0.8, 0, 0.3); path.bezierCurveTo(0.6, 0.8, 1, 0.1, 0, -0.5);
    } else {
      const points = Array.from({ length: 10 }, (_, i) => { const angle = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.23 : 0.5; return new THREE.Vector2(Math.cos(angle) * r, Math.sin(angle) * r); });
      path.setFromPoints(points); path.closePath();
    }
    body.add.push({ kind: "planar", path, scale: iconSize, height: s.height - base + 0.01, at: [s.width / 2 - iconSize / 2 - 2, base - 0.01, 0] });
  }
  body.cut.push({ kind: "round", axis: "y", radius: 2, length: s.height + 0.2, center: [-s.width / 2 + 4, s.height / 2, 0] });
  return [body];
}
