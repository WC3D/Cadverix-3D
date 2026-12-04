"use client";
import { useEffect, useRef, useState } from "react";
import { modifierWorkerRequest } from "@/lib/modifierWorkerRequest";
import { CLEARANCE_MAX_SOURCES, CLEARANCE_SEARCH_MM, clearancePairStatus, clearanceSources, validClearanceThreshold, type ClearanceMeshInput, type ClearancePair, type ClearanceResult, type ClearanceScope } from "@/lib/clearanceTypes";
import type { WorkplaneShape } from "@/types/sketchforge";

export type ClearancePanelProps = {
  shapes: WorkplaneShape[]; selectedIds: string[];
  readMeshes: (sources: WorkplaneShape[]) => ClearanceMeshInput[];
  onLocate: (ids: string[]) => void;
};

export function ClearancePanel({ shapes, selectedIds, readMeshes, onLocate }: ClearancePanelProps) {
  const [scope, setScope] = useState<ClearanceScope>(selectedIds.length ? "selection" : "visible");
  const [thresholdText, setThresholdText] = useState("0.3");
  const [splitParts, setSplitParts] = useState(true);
  const [result, setResult] = useState<ClearanceResult | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const runRef = useRef(0), abortRef = useRef<AbortController | null>(null);
  const threshold = Number(thresholdText), validThreshold = validClearanceThreshold(threshold);
  const sources = clearanceSources(shapes, selectedIds, scope);

  useEffect(() => {
    setResult(null); setError(null); setBusy(false);
    return () => { runRef.current++; abortRef.current?.abort(); abortRef.current = null; };
  }, [shapes, scope, splitParts]);

  const cancel = () => {
    runRef.current++; abortRef.current?.abort(); abortRef.current = null;
    setBusy(false); setError("Clearance check cancelled. No geometry changed.");
  };
  const check = async () => {
    if (busy || !validThreshold) return;
    const run = ++runRef.current, controller = new AbortController();
    abortRef.current?.abort(); abortRef.current = controller;
    setBusy(true); setError(null); setResult(null);
    try {
      if (!sources.length || sources.length > CLEARANCE_MAX_SOURCES) throw new Error(`Choose between 1 and ${CLEARANCE_MAX_SOURCES} visible solid objects`);
      const meshes = readMeshes(sources);
      const worker = new Worker(new URL("../workers/clearance.worker.ts", import.meta.url), { type: "module" });
      const response = await modifierWorkerRequest<ClearanceResult>(worker, { meshes, splitParts, assetBase: new URL(".", window.location.href).href }, controller.signal, "Clearance check");
      if (run === runRef.current) setResult(response);
    } catch (failure) {
      if (run === runRef.current) setError(failure instanceof Error ? failure.message : "Clearance check failed");
    } finally {
      if (run === runRef.current) { setBusy(false); abortRef.current = null; }
    }
  };
  const rank = (pair: ClearancePair) => ({ Overlap: 0, Touching: 1, "Too tight": 2, Unchecked: 3, "Enough gap": 4 })[clearancePairStatus(pair, threshold)];
  const pairs = [...(result?.pairs ?? [])].sort((a, b) => rank(a) - rank(b) || (a.gapMm ?? 0) - (b.gapMm ?? 0));
  const byKey = new Map(result?.parts.map((part) => [part.key, part]));
  const counts = pairs.reduce<Record<string, number>>((counts, pair) => {
    const status = clearancePairStatus(pair, threshold);
    counts[status] = (counts[status] ?? 0) + 1; return counts;
  }, {});

  return <fieldset data-modeling-section="clearance" className="clearance-panel" aria-busy={busy}>
    <legend>Check clearance</legend>
    <label>Check objects<select aria-label="Clearance scope" value={scope} onChange={(event) => setScope(event.target.value as ClearanceScope)}><option value="selection">Selected visible solids</option><option value="visible">All visible solids</option></select></label>
    <label>Minimum gap (mm)<input aria-label="Minimum clearance" type="number" min="0.01" max={CLEARANCE_SEARCH_MM} step="0.05" value={thresholdText} aria-invalid={!validThreshold} onChange={(event) => setThresholdText(event.target.value)} /></label>
    {!validThreshold ? <p role="alert">Enter a minimum gap from 0.01 to {CLEARANCE_SEARCH_MM} mm.</p> : null}
    <label><input type="checkbox" checked={splitParts} onChange={(event) => setSplitParts(event.target.checked)} />Check separate parts inside each object</label>
    <p>{sources.length} visible solid object{sources.length === 1 ? "" : "s"} in the current scope. Hidden objects, holes, sketches, planes and images are excluded; locked solids are included.</p>
    {sources.length > CLEARANCE_MAX_SOURCES ? <p role="alert">Choose at most {CLEARANCE_MAX_SOURCES} objects using the selection scope.</p> : null}
    <button type="button" disabled={busy || !validThreshold || !sources.length || sources.length > CLEARANCE_MAX_SOURCES} onClick={() => { void check(); }}>Check clearance</button>
    {busy ? <button type="button" onClick={cancel}>Cancel clearance check</button> : null}
    {busy ? <p role="status">Checking surface distances in a background worker…</p> : null}
    {error ? <p role="alert">{error}</p> : null}
    {result && validThreshold ? <>
      <p role="status">{result.parts.length} parts · {Object.entries(counts).map(([label, count]) => `${count} ${label.toLowerCase()}`).join(" · ") || "no nearby pairs"} · {result.clearCount} pairs at least {CLEARANCE_SEARCH_MM} mm apart.</p>
      {result.parts.length < 2 ? <p>At least two valid separate parts are needed to compare clearances.</p> : null}
      <p>Results are a snapshot of the last check. Changing the model clears them. Changing the minimum gap reclassifies measured gaps without rerunning.</p>
      {result.skipped.length ? <div role="alert"><strong>{result.skipped.length} objects were NOT checked:</strong><ul>{result.skipped.map((item) => <li key={item.id}>{item.name}: {item.reason}</li>)}</ul></div> : null}
      {counts.Unchecked ? <p role="alert">Unchecked pairs are not clearance passes. Simplify or check a smaller selection.</p> : null}
      <ul aria-label="Clearance results">{pairs.slice(0, 100).map((pair) => {
        const a = byKey.get(pair.a)!, b = byKey.get(pair.b)!;
        const gap = pair.gapMm;
        const direction = pair.pointA && pair.pointB && gap && Math.abs(pair.pointB[1] - pair.pointA[1]) / gap >= Math.SQRT1_2 ? "between layers" : "side to side";
        return <li key={`${pair.a}\0${pair.b}`}>
          <strong>{clearancePairStatus(pair, threshold)}</strong>: {a.name} / {b.name}
          {pair.volumeMm3 !== undefined ? <span> · {pair.volumeMm3.toPrecision(4)} mm³ common volume</span> : null}
          {gap !== undefined ? <span> · {gap.toFixed(4)} mm{pair.kind === "gap" ? ` (${direction})` : ""}</span> : null}
          {pair.reason ? <span> · {pair.reason}</span> : null}
          <button type="button" aria-label={`Select pair: ${a.name} / ${b.name}`} onClick={() => onLocate([...new Set([a.id, b.id])])}>Select pair</button>
        </li>;
      })}</ul>
      {pairs.length > 100 ? <p>Showing the first 100 of {pairs.length} nearby/unchecked pairs, problems first. Check a smaller selection for the rest.</p> : null}
    </> : null}
    <p>Read-only mesh inspection, not a guarantee of printability. Touching means less than 0.001 mm, including tiny overlaps below 0.01 mm³. Calibrate clearance for your printer and material.</p>
  </fieldset>;
}
