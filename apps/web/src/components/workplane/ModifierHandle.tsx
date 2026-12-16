"use client";
import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { ArrowUp, MoveVertical } from "lucide-react";
import * as THREE from "three";
import type { ModifierFace } from "@/lib/layerlingModifierTypes";

type View = { camera: THREE.Camera; renderer: THREE.WebGLRenderer };
type Axis = { x: number; y: number; pixelsPerMM: number; perspective: number };
type Drag = Axis & { pointer: number; startX: number; startY: number; initial: number; moved: boolean };

export function ModifierHandle({ center, normal, edge, distance, step, view, sync, onDepth, onCancel }: {
  center: ModifierFace["center"]; normal?: ModifierFace["normal"]; distance: number; step: number;
  edge?: { kind: "fillet" | "chamfer"; min: number; max: number };
  view: RefObject<View | null>; sync: RefObject<(() => void) | null>;
  onDepth: (distance: number, dragging: boolean) => void; onCancel: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const axis = useRef<Axis | null>(null);
  const drag = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const label = edge?.kind === "fillet" ? "Fillet radius" : "Chamfer distance";
  const min = edge?.min ?? -100, max = edge?.max ?? 100;
  const value = Number.isFinite(distance) ? THREE.MathUtils.clamp(distance, min, max) : 0;

  useLayoutEffect(() => {
    const position = () => {
      const state = view.current, node = root.current;
      if (!state || !node) return;
      const { camera, renderer } = state;
      const { clientWidth: width, clientHeight: height } = renderer.domElement;
      const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const p = new THREE.Vector4(center.x, center.y, center.z, 1).applyMatrix4(matrix);
      const n = new THREE.Vector4(normal?.x ?? 0, normal?.y ?? 0, normal?.z ?? 0, 0).applyMatrix4(matrix);
      node.hidden = p.w <= 0 || !width || !height;
      if (node.hidden) return;
      const unit = height * camera.projectionMatrix.elements[5] / (2 * p.w);
      const perspective = n.w / p.w;
      const dx = (n.x - p.x * perspective) * width / (2 * p.w);
      const dy = -(n.y - p.y * perspective) * height / (2 * p.w);
      const length = Math.hypot(dx, dy);
      // Looking along the normal leaves no useful projected axis. Up means outward.
      const headOn = length < unit * 0.2;
      const a = headOn ? { x: 0, y: -1, pixelsPerMM: normal ? unit : Math.max(unit, 12), perspective: 0 }
        : { x: dx / length, y: dy / length, pixelsPerMM: length, perspective };
      axis.current = a;
      const offset = 48 + (headOn ? 0 : value * length / Math.max(0.01, 1 + value * perspective));
      node.style.setProperty("--handle-x", `${(1 + p.x / p.w) * width / 2 + a.x * offset}px`);
      node.style.setProperty("--handle-y", `${(1 - p.y / p.w) * height / 2 + a.y * offset}px`);
      node.style.setProperty("--handle-angle", `${Math.atan2(a.x, -a.y) + (value < 0 ? Math.PI : 0)}rad`);
    };
    sync.current = position;
    position();
    return () => { sync.current = null; };
  }, [center, normal, value, view, sync]);

  const move = (event: PointerEvent<HTMLButtonElement>, finish = false) => {
    const d = drag.current;
    if (!d || d.pointer !== event.pointerId) return;
    if (finish) drag.current = null;
    const delta = (event.clientX - d.startX) * d.x + (event.clientY - d.startY) * d.y;
    if (!d.moved && Math.abs(delta) < 2) return;
    const wasMoving = d.moved;
    d.moved = true;
    // Invert the perspective divide along the face normal, using the camera at grab time.
    const projected = d.initial / Math.max(0.01, 1 + d.initial * d.perspective) + delta / d.pixelsPerMM;
    const raw = projected / Math.max(0.01, 1 - projected * d.perspective);
    const snapped = step && !event.altKey ? Math.round(raw / step) * step : raw;
    const next = edge ? THREE.MathUtils.clamp(snapped, min, max)
      : Math.sign(raw || 1) * THREE.MathUtils.clamp(Math.abs(snapped), 0.2, 100);
    const depth = Number(next.toFixed(6));
    if (finish || !wasMoving || depth !== distance) onDepth(depth, !finish);
  };
  return <div className={`face-depth-overlay${edge ? " edge-size-overlay" : ""}`}>
    <div className="face-depth-handle" ref={root} onKeyDown={event => {
      event.stopPropagation();
      if (event.key === "Escape") onCancel();
    }}>
      <button type="button" aria-label={edge ? `Drag ${label.toLowerCase()}` : "Drag face depth"}
        title={edge ? "Drag up to increase or down to decrease. Hold Alt for fine control." : "Drag along the arrow. Hold Alt to ignore grid snap."}
        onPointerDown={event => {
          if (event.button !== 0 || !axis.current || drag.current) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { ...axis.current, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, initial: value, moved: false };
        }}
        onPointerMove={event => move(event)} onPointerUp={event => move(event, true)}
        onLostPointerCapture={event => {
          const d = drag.current;
          if (d?.pointer !== event.pointerId) return;
          drag.current = null;
          if (d.moved) onDepth(d.initial, false);
        }}
        onKeyDown={event => {
          if (!["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"].includes(event.key)) return;
          event.preventDefault();
          const sign = event.key === "ArrowUp" || event.key === "ArrowRight" ? 1 : -1;
          const next = value + sign * (event.altKey ? edge ? 0.01 : 0.1 : step || 0.1);
          onDepth(!edge && Math.abs(next) < 0.2 ? sign * 0.2 : THREE.MathUtils.clamp(Number(next.toFixed(6)), min, max), false);
        }}>
        {edge ? <MoveVertical size={24} aria-hidden="true" /> : <ArrowUp size={24} aria-hidden="true" />}
      </button>
      <label>{edge && (edge.kind === "fillet" ? "R" : "D")}<input type="number" step="any" min={min} max={max} required={!!edge}
        aria-label={edge ? `${label} (mm)` : "Signed face depth (mm)"}
        value={draft ?? (Number.isFinite(distance) ? distance : "")} onFocus={event => event.target.select()}
        onChange={event => {
          if (edge) setDraft(event.target.validity.valid ? null : event.target.value);
          onDepth(event.target.valueAsNumber, false);
        }}
        onBlur={() => {
          if (draft !== null) onDepth(distance, false);
          setDraft(null);
        }}
        onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />mm</label>
    </div>
  </div>;
}
