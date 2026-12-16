import { strFromU8, strToU8, unzip, zip, type AsyncZippable } from "fflate";
import { editorHistoryEntry, hydrateEditorHistoryState, notesForHistoryIndex, type EditorHistoryEntry } from "@/lib/editorHistory";
import { normalizePlacementWorkplane, placementWorkplaneIsBase, type PlacementWorkplane } from "@/lib/placementWorkplane";
import { importedShapeFromObj } from "@/lib/objImport";
import { MAX_PROJECT_ASSET_BYTES, normalizeProjectAsset, sha256Hex } from "@/lib/projectAssets";
import { canonicalizeShape } from "@/lib/workplaneShapes";
import { normalizeNotes } from "@/lib/workplaneNotes";
import { importedShapeFromStl } from "@/lib/stlImport";
import { importedShapeFromSvg } from "@/lib/svgImport";
import { normalizeSnapGrid, normalizeWorkspaceSettings } from "@/lib/workplaneSettings";
import { parseDrawingSheet } from "@/lib/drawingSheet";
import { parseElectronics, type ElectronicsDocument } from "@/pcb/pcbDocument";
import { orderedSketchNodes } from "@/lib/parametricSketches";
import { threePointConstructionPlanePose } from "@/lib/constructionPlanes";
import { ENCLOSURE_ENUM_VALUES, ENCLOSURE_NUMERIC_LIMITS } from "@/lib/enclosureShapeFields";
import { MECHANICAL_NUMERIC_LIMITS } from "@/lib/mechanicalShapeFields";
import { PRACTICAL_NUMERIC_LIMITS } from "@/lib/practicalShapeSettings";
import { printedLabelTextError } from "@/lib/printedLabelPlans";
import { assertNativeLylCompatible, nativeLylPlacement, NATIVE_LYL_KINDS } from "@/lib/nativeLylSupport";
import { skadisSettings } from "@/lib/mountingGenerators";
import type { CadDisplayEdge, GridSize, ProjectAsset, ProjectAssetSourceFormat, SketchOperation, SketchRevolveSettings, WorkplaneNote, WorkplaneShape, WorkplaneWorkspaceSettings } from "@/types/sketchforge";

export const SKF_SCHEMA_ID = "com.sketchforge.project";
export const LYL_SCHEMA_ID = "com.layerling.project";
// Version 2 stores display edges as deduplicated archive assets instead of repeating
// them inside every undo state. Version 1 packages are still read and migrated.
export const SKF_FORMAT_VERSION = 2;
// Only projects with drawings require the extended reader. Plain modeling
// projects remain format 2 so existing readers can still exchange them.
export const SKF_DRAWING_FORMAT_VERSION = 3;
export const SKF_HYBRID_FORMAT_VERSION = 4;
export const SKF_PARAMETRIC_FORMAT_VERSION = 5;
export const SKF_MINIMUM_READER_VERSION = 2;
export const SKF_OLDEST_READABLE_FORMAT_VERSION = 1;
export const SKF_CREATED_WITH_VERSION = "1.40.4";
export const SKF_MEDIA_TYPE = "application/vnd.sketchforge.project+zip";
export const LYL_MEDIA_TYPE = "application/vnd.layerling.project+zip";

type ProjectPackageFlavor = "skf" | "lyl";
const PROJECT_PACKAGE_FLAVORS = {
  skf: {
    schema: SKF_SCHEMA_ID,
    meshMagic: "SKFMSH1\0",
    edgeMagic: "SKFEDG1\0",
    meshExtension: "skfmesh",
    edgeExtension: "skfedges",
    meshMediaType: "application/vnd.sketchforge.mesh",
    edgeMediaType: "application/vnd.sketchforge.edges",
    brepMediaType: "application/vnd.sketchforge.brep",
  },
  lyl: {
    schema: LYL_SCHEMA_ID,
    meshMagic: "LYLMSH1\0",
    edgeMagic: "LYLEDG1\0",
    meshExtension: "lylmesh",
    edgeExtension: "lyledges",
    meshMediaType: "application/vnd.layerling.mesh",
    edgeMediaType: "application/vnd.layerling.edges",
    brepMediaType: "application/vnd.layerling.brep",
  },
} as const;

export const SKF_LIMITS = {
  archiveBytes: 512 * 1024 * 1024,
  expandedBytes: 1024 * 1024 * 1024,
  assetBytes: MAX_PROJECT_ASSET_BYTES,
  entries: 4096,
  states: 5001,
  objectsPerState: 100_000,
  features: 300_000,
  meshNumbers: 30_000_000,
  displayEdgeNumbers: 30_000_000,
} as const;

const SHAPE_KINDS = new Set([
  "box", "cylinder", "sphere", "sketch", "scribble", "cone", "pyramid", "roof", "text", "roundRoof",
  "halfSphere", "torus", "tube", "gear", "screw", "washer", "nut", "ring", "wedge", "polygon", "icosahedron", "constructionPlane", "mesh",
  "roundedBox", "ellipse", "slot", "star", "heart", "crescent", "teardrop", "counterbore", "countersink", "dovetail", "spring", "honeycomb", "doubleCountersink", "finishingWasher", "flatSpring", "ruler",
  "bentTube", "sketchProfile", "screwBoss", "snapFit", "rib", "port", "pulley", "hirth", "knurl", "curvedCone", "paraboloid", "gridfinity", "hinge", "skadis", "latch", "loft", "vase", "tag", "qrCode",
]);

const FEATURE_TYPES = new Set([
  "group", "boolean-subtraction", "boolean-intersection", "mirror", "sketch-extrusion", "sketch-revolve", "fillet", "chamfer",
]);

type SkfAssetKind = "source" | "derived-mesh" | "brep" | "image" | "display-edges";

export type SkfAssetRecordV1 = {
  id: string;
  kind: SkfAssetKind;
  path: string;
  mediaType: string;
  byteLength: number;
  sha256: string;
  fileName?: string;
  sourceFormat?: ProjectAssetSourceFormat;
};

export type SkfImportedMeshReferenceV1 = {
  sourceAssetId?: string;
  meshAssetId?: string;
  brepStepAssetId?: string;
  baseWidth: number;
  baseDepth: number;
  baseHeight: number;
  triangleCount: number;
  sourceFormat: NonNullable<WorkplaneShape["importedMesh"]>["sourceFormat"];
};

export type SkfShapeNodeV1 = {
  nodeId: string;
  objectId: string;
  objectType: "native" | "imported" | "group" | "sketch";
  workplaneId: string;
  definition: Record<string, unknown>;
  importedMesh?: SkfImportedMeshReferenceV1;
  groupedShapeNodeIds?: string[];
  sculptSourceNodeId?: string;
  edgeTreatmentHistory?: Array<{
    id: string;
    createdAt: number;
    feature: Record<string, unknown>;
    appliedFrame?: Record<string, unknown>;
    beforeNodeId: string;
  }>;
  cadBrepAssetId?: string;
  // Format version 2 and later. Version 1 nodes keep their display edges inline
  // in `definition.cadDisplayEdges`.
  cadDisplayEdgesAssetId?: string;
};

export type SkfStateV1 = {
  electronics?: ElectronicsDocument;
  id: string;
  rootNodeIds: string[];
  nodes: SkfShapeNodeV1[];
  notes?: WorkplaneNote[];
};

export type SkfFeatureV1 = {
  id: string;
  type: string;
  outputObjectId: string;
  inputObjectIds: string[];
  dependsOnFeatureIds: string[];
  parameters?: Record<string, unknown>;
};

// The packaged graph layout is shared by V1 and V2. V2 moves display edges
// from inline definitions to assets; keep the exported type name for callers.
export type SkfProjectDocumentV1 = {
  schema: typeof SKF_SCHEMA_ID | typeof LYL_SCHEMA_ID;
  formatVersion: 1 | 2 | 3 | 4 | 5;
  minimumReaderVersion: number;
  createdWithVersion: string;
  metadata: {
    projectId?: string;
    projectName: string;
    units: string;
    createdAt: string;
    modifiedAt: string;
  };
  assets: SkfAssetRecordV1[];
  sceneStateId: string;
  states: SkfStateV1[];
  history: {
    entries: Array<{ stateId: string; selectedObjectIds: string[] }>;
    index: number;
  };
  sketches: Array<{ id: string; nodeId: string; objectId: string; operation?: SketchOperation; extrusionDepth: number; revolve?: SketchRevolveSettings }>;
  features: SkfFeatureV1[];
  groups: Array<{ id: string; nodeId: string; objectId: string; memberNodeIds: string[]; operation: string }>;
  workplanes: Array<{ id: string; kind: "base" | "offset"; elevation: number }>;
  exactCad: Array<{ nodeId: string; objectId: string; brepAssetId?: string; importedStepAssetId?: string }>;
  editor: {
    workspace: WorkplaneWorkspaceSettings;
    snapGrid: GridSize;
    selectedWorkplaneId: string;
    placementElevation: number;
    placementWorkplane?: PlacementWorkplane;
    sketchPlacementWorkplane?: PlacementWorkplane;
  };
};

export type SkfProjectExportInput = {
  projectId?: string | null;
  projectName: string;
  createdAt: number;
  modifiedAt: number;
  shapes: WorkplaneShape[];
  notes?: WorkplaneNote[];
  history: EditorHistoryEntry[];
  historyIndex: number;
  assets: ProjectAsset[];
  workspace: WorkplaneWorkspaceSettings;
  snapGrid: GridSize;
  placementElevation: number;
  placementWorkplane?: PlacementWorkplane;
  sketchPlacementWorkplane?: PlacementWorkplane;
  compressionLevel?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
};

export type SkfRestoredProject = {
  importWarnings?: string[];
  sourceProjectId?: string;
  projectName: string;
  createdAt: number;
  modifiedAt: number;
  shapes: WorkplaneShape[];
  notes?: WorkplaneNote[];
  history: EditorHistoryEntry[];
  historyIndex: number;
  assets: ProjectAsset[];
  workspace: WorkplaneWorkspaceSettings;
  snapGrid: GridSize;
  placementElevation: number;
  placementWorkplane: PlacementWorkplane;
  sketchPlacementWorkplane: PlacementWorkplane;
  migratedFromVersion?: number;
};

export type SkfProjectPackageSummary = {
  projectName: string;
  createdAt: number;
  modifiedAt: number;
  formatVersion: number;
};

export type SkfSourceImporter = (asset: ProjectAsset) => Promise<NonNullable<WorkplaneShape["importedMesh"]>>;

export type ImportSkfOptions = {
  sourceImporter?: SkfSourceImporter;
  allowLylMeshFallback?: boolean;
};

export class LylMeshFallbackAvailable extends Error {
  constructor(reason: string) {
    super(`${reason}. A saved mesh is available for geometry-only import. Generator settings will not remain editable; keep the original LYL.`);
    this.name = "LylMeshFallbackAvailable";
  }
}

type ArchiveFiles = Record<string, Uint8Array>;

function exactArrayBuffer(bytes: Uint8Array) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function finiteNumber(value: unknown, label: string) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${label} must be a finite number`);
  return value;
}

function safeTimestamp(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function safeIsoTimestamp(value: number, fallback: number) {
  return new Date(safeTimestamp(value, fallback)).toISOString();
}

function parseIsoTimestamp(value: unknown, label: string) {
  if (typeof value !== "string") throw new Error(`${label} is missing`);
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error(`${label} is invalid`);
  return parsed;
}

function safeNodeToken(value: string) {
  return encodeURIComponent(value).replace(/%/g, "~");
}

function safeArchivePath(path: string) {
  return Boolean(path)
    && !path.startsWith("/")
    && !path.startsWith("\\")
    && !/^[a-z]:/i.test(path)
    && !path.includes("\\")
    && path.split("/").every((part) => part && part !== "." && part !== "..");
}

function extensionForAsset(flavor: ProjectPackageFlavor, kind: SkfAssetKind, mediaType: string, sourceFormat?: ProjectAssetSourceFormat) {
  if (kind === "source" && sourceFormat) return sourceFormat === "step" ? "step" : sourceFormat;
  if (kind === "derived-mesh") return PROJECT_PACKAGE_FLAVORS[flavor].meshExtension;
  if (kind === "display-edges") return PROJECT_PACKAGE_FLAVORS[flavor].edgeExtension;
  if (kind === "brep") return "brep";
  if (mediaType.includes("png")) return "png";
  if (mediaType.includes("jpeg")) return "jpg";
  if (mediaType.includes("webp")) return "webp";
  if (mediaType.includes("svg")) return "svg";
  if (mediaType.includes("gif")) return "gif";
  return "bin";
}

function encodeMeshCache(mesh: NonNullable<WorkplaneShape["importedMesh"]>, flavor: ProjectPackageFlavor) {
  if (mesh.positions.length > SKF_LIMITS.meshNumbers || (mesh.normals?.length ?? 0) > SKF_LIMITS.meshNumbers) {
    throw new Error("Imported mesh is too large for a Cadverix 3D project file");
  }
  const normalLength = mesh.normals?.length ?? 0;
  const bytes = new Uint8Array(16 + (mesh.positions.length + normalLength) * 8);
  bytes.set(strToU8(PROJECT_PACKAGE_FLAVORS[flavor].meshMagic), 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, mesh.positions.length, true);
  view.setUint32(12, normalLength, true);
  let offset = 16;
  for (const value of mesh.positions) {
    if (!Number.isFinite(value)) throw new Error("Imported mesh contains an invalid coordinate");
    view.setFloat64(offset, value, true);
    offset += 8;
  }
  for (const value of mesh.normals ?? []) {
    if (!Number.isFinite(value)) throw new Error("Imported mesh contains an invalid normal");
    view.setFloat64(offset, value, true);
    offset += 8;
  }
  return bytes;
}

function decodeMeshCache(bytes: Uint8Array) {
  const header = strFromU8(bytes.subarray(0, 8));
  if (bytes.byteLength < 16 || header !== "SKFMSH1\0" && header !== "LYLMSH1\0") {
    throw new Error("A derived mesh asset has an invalid header");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const positionLength = view.getUint32(8, true);
  const normalLength = view.getUint32(12, true);
  if (positionLength > SKF_LIMITS.meshNumbers || normalLength > SKF_LIMITS.meshNumbers) {
    throw new Error("A derived mesh asset exceeds the supported coordinate limit");
  }
  const expected = 16 + (positionLength + normalLength) * 8;
  if (expected !== bytes.byteLength) throw new Error("A derived mesh asset is truncated or malformed");
  const positions = new Array<number>(positionLength);
  const normals = normalLength ? new Array<number>(normalLength) : undefined;
  let offset = 16;
  for (let index = 0; index < positionLength; index += 1) {
    positions[index] = view.getFloat64(offset, true);
    offset += 8;
  }
  for (let index = 0; index < normalLength; index += 1) {
    (normals as number[])[index] = view.getFloat64(offset, true);
    offset += 8;
  }
  return { positions, normals };
}

function encodeDisplayEdges(edges: CadDisplayEdge[], flavor: ProjectPackageFlavor) {
  let numbers = 0;
  for (const edge of edges) {
    if (!Array.isArray(edge?.points)) throw new Error("A display edge is missing its point list");
    numbers += edge.points.length;
  }
  if (numbers > SKF_LIMITS.displayEdgeNumbers) throw new Error("Display edges are too large for a Cadverix 3D project file");
  const bytes = new Uint8Array(16 + edges.length * 4 + numbers * 8);
  bytes.set(strToU8(PROJECT_PACKAGE_FLAVORS[flavor].edgeMagic), 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, edges.length, true);
  view.setUint32(12, numbers, true);
  let offset = 16 + edges.length * 4;
  edges.forEach((edge, index) => {
    view.setUint32(16 + index * 4, edge.points.length, true);
    for (const value of edge.points) {
      if (!Number.isFinite(value)) throw new Error("A display edge contains an invalid coordinate");
      view.setFloat64(offset, value, true);
      offset += 8;
    }
  });
  return bytes;
}

function decodeDisplayEdges(bytes: Uint8Array): CadDisplayEdge[] {
  const header = strFromU8(bytes.subarray(0, 8));
  if (bytes.byteLength < 16 || header !== "SKFEDG1\0" && header !== "LYLEDG1\0") {
    throw new Error("A display edge asset has an invalid header");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const edgeCount = view.getUint32(8, true);
  const numbers = view.getUint32(12, true);
  if (numbers > SKF_LIMITS.displayEdgeNumbers) throw new Error("A display edge asset exceeds the supported coordinate limit");
  if (bytes.byteLength !== 16 + edgeCount * 4 + numbers * 8) throw new Error("A display edge asset is truncated or malformed");
  const edges = new Array<CadDisplayEdge>(edgeCount);
  let offset = 16 + edgeCount * 4;
  let counted = 0;
  for (let index = 0; index < edgeCount; index += 1) {
    const length = view.getUint32(16 + index * 4, true);
    counted += length;
    if (counted > numbers) throw new Error("A display edge asset is truncated or malformed");
    const points = new Array<number>(length);
    for (let point = 0; point < length; point += 1) {
      points[point] = view.getFloat64(offset, true);
      offset += 8;
    }
    edges[index] = { points };
  }
  if (counted !== numbers) throw new Error("A display edge asset is truncated or malformed");
  return edges;
}

function decodeDataUrl(dataUrl: string) {
  const match = dataUrl.match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/);
  if (!match) throw new Error("Embedded image has an invalid data URL");
  const mediaType = match[1] || "application/octet-stream";
  if (match[2]) {
    const binary = globalThis.atob(match[3].replace(/\s/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return { mediaType, bytes };
  }
  return { mediaType, bytes: strToU8(decodeURIComponent(match[3])) };
}

function bytesToDataUrl(bytes: Uint8Array, mediaType: string) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + 0x8000)));
  }
  return `data:${mediaType};base64,${globalThis.btoa(binary)}`;
}

// Editor geometry is immutable. Cache by the arrays themselves: restored mesh
// wrappers may differ while their coordinate buffers are shared across history.
type EncodedResource = { bytes: Uint8Array; sha256: string };
const meshEncodingCaches: Record<ProjectPackageFlavor, WeakMap<number[], WeakMap<number[], Promise<EncodedResource>>>> = {
  skf: new WeakMap(),
  lyl: new WeakMap(),
};
const absentNormals: number[] = [];
const edgeEncodingCaches: Record<ProjectPackageFlavor, WeakMap<object, Promise<EncodedResource>>> = {
  skf: new WeakMap(),
  lyl: new WeakMap(),
};
const byteEncodingCache = new WeakMap<Uint8Array, Promise<EncodedResource>>();
const textEncodingCaches = { brep: new Map<string, Promise<EncodedResource>>(), image: new Map<string, Promise<EncodedResource>>() };
const MAX_CACHED_TEXT_UNITS = 8 * 1024 * 1024;
const cachedTextUnits = { brep: 0, image: 0 };

async function encodedResource(bytes: Uint8Array): Promise<EncodedResource> {
  if (bytes.byteLength > SKF_LIMITS.assetBytes) throw new Error("Resource exceeds the per-asset size limit");
  return { bytes, sha256: await sha256Hex(bytes) };
}

function memoizedEncoding<K extends object>(
  cache: WeakMap<K, Promise<EncodedResource>>, key: K, encode: () => Uint8Array,
) {
  let pending = cache.get(key);
  if (!pending) {
    pending = encodedResource(encode());
    cache.set(key, pending);
    void pending.catch(() => cache.delete(key));
  }
  return pending;
}

// An await of an already-resolved resource only yields to microtasks. Use a
// timed task boundary to let input and paint run during long history exports.
function workBudget() {
  let started = performance.now();
  return () => {
    if (performance.now() - started < 8) return undefined;
    return new Promise<void>((resolve) => globalThis.setTimeout(() => {
      started = performance.now();
      resolve();
    }, 0));
  };
}

class SkfArchiveBuilder {
  readonly files: ArchiveFiles = {};
  readonly assets: SkfAssetRecordV1[] = [];
  readonly sourceIdMap = new Map<string, string>();
  private readonly recordByKindAndHash = new Map<string, SkfAssetRecordV1>();
  private readonly derivedMeshByResource = new WeakMap<object, Promise<SkfAssetRecordV1>>();
  private readonly textByValue = { brep: new Map<string, Promise<EncodedResource>>(), image: new Map<string, Promise<EncodedResource>>() };
  readonly yieldIfNeeded = workBudget();

  constructor(readonly flavor: ProjectPackageFlavor) {}

  async addAsset(
    kind: SkfAssetKind,
    bytes: Uint8Array,
    mediaType: string,
    options: { fileName?: string; sourceFormat?: ProjectAssetSourceFormat } = {},
  ) {
    return this.addEncodedAsset(kind, await memoizedEncoding(byteEncodingCache, bytes, () => bytes), mediaType, options);
  }

  private addEncodedAsset(
    kind: SkfAssetKind,
    { bytes, sha256 }: EncodedResource,
    mediaType: string,
    options: { fileName?: string; sourceFormat?: ProjectAssetSourceFormat } = {},
  ) {
    const key = `${kind}:${sha256}`;
    const existing = this.recordByKindAndHash.get(key);
    if (existing) return existing;
    const extension = extensionForAsset(this.flavor, kind, mediaType, options.sourceFormat);
    const id = `${kind}-${sha256.slice(0, 32)}`;
    const path = `assets/${kind}/${sha256}.${extension}`;
    const record: SkfAssetRecordV1 = {
      id,
      kind,
      path,
      mediaType,
      byteLength: bytes.byteLength,
      sha256,
      ...(options.fileName ? { fileName: options.fileName } : {}),
      ...(options.sourceFormat ? { sourceFormat: options.sourceFormat } : {}),
    };
    this.files[path] = bytes;
    this.assets.push(record);
    this.recordByKindAndHash.set(key, record);
    return record;
  }

  async addText(kind: "brep" | "image", value: string, mediaType: string, fileName?: string) {
    // Keep all text used in this save; retain only a bounded working set between saves.
    const key = value;
    const textEncodingCache = textEncodingCaches[kind];
    let pending = this.textByValue[kind].get(key) ?? textEncodingCache.get(key);
    if (!pending) {
      pending = encodedResource(kind === "image" ? decodeDataUrl(value).bytes : strToU8(value));
      if (key.length <= MAX_CACHED_TEXT_UNITS) {
        while (cachedTextUnits[kind] + key.length > MAX_CACHED_TEXT_UNITS) {
          const oldest = textEncodingCache.keys().next().value;
          if (oldest === undefined) break;
          cachedTextUnits[kind] -= oldest.length;
          textEncodingCache.delete(oldest);
        }
        textEncodingCache.set(key, pending);
        cachedTextUnits[kind] += key.length;
        void pending.catch(() => {
          if (textEncodingCache.get(key) === pending) {
            textEncodingCache.delete(key);
            cachedTextUnits[kind] -= key.length;
          }
        });
      }
    }
    this.textByValue[kind].set(key, pending);
    if (kind === "image") mediaType = value.match(/^data:([^;,]+)/)?.[1] ?? "application/octet-stream";
    return this.addEncodedAsset(kind, await pending, mediaType, { fileName });
  }

  async addDisplayEdges(edges: NonNullable<WorkplaneShape["cadDisplayEdges"]>) {
    return this.addEncodedAsset("display-edges", await memoizedEncoding(edgeEncodingCaches[this.flavor], edges,
      () => encodeDisplayEdges(edges, this.flavor)), PROJECT_PACKAGE_FLAVORS[this.flavor].edgeMediaType);
  }

  async addSources(assets: ProjectAsset[], referencedIds: Set<string>) {
    const referenced = assets
      .filter((asset) => referencedIds.has(asset.id))
      .map((asset) => asset.bytes instanceof Uint8Array ? asset : normalizeProjectAsset(asset))
      .sort((a, b) => a.id.localeCompare(b.id));
    for (const asset of referenced) {
      const options = { fileName: asset.name, sourceFormat: asset.sourceFormat };
      const record = await this.addAsset("source", asset.bytes, asset.mediaType, options);
      this.sourceIdMap.set(asset.id, record.id);
    }
  }

  addDerivedMesh(mesh: NonNullable<WorkplaneShape["importedMesh"]>) {
    const cached = this.derivedMeshByResource.get(mesh);
    if (cached) return cached;
    const meshEncodingCache = meshEncodingCaches[this.flavor];
    let byNormals = meshEncodingCache.get(mesh.positions);
    if (!byNormals) {
      byNormals = new WeakMap();
      meshEncodingCache.set(mesh.positions, byNormals);
    }
    const encoded = memoizedEncoding(byNormals, mesh.normals ?? absentNormals, () => encodeMeshCache(mesh, this.flavor));
    const pending = encoded.then((resource) => this.addEncodedAsset("derived-mesh", resource, PROJECT_PACKAGE_FLAVORS[this.flavor].meshMediaType));
    this.derivedMeshByResource.set(mesh, pending);
    return pending;
  }
}

function assertUniqueRuntimeObjectIds(shapes: WorkplaneShape[], stateLabel: string) {
  const ids = new Set<string>();
  const visit = (shape: WorkplaneShape) => {
    if (!shape.id || ids.has(shape.id)) throw new Error(`${stateLabel} contains duplicate object ID '${shape.id || "(empty)"}'`);
    ids.add(shape.id);
    shape.groupedShapes?.forEach(visit);
  };
  shapes.forEach(visit);
}

function repairDuplicateGroupedObjectIds(shapes: WorkplaneShape[]) {
  const rootIds = new Set<string>();
  for (const shape of shapes) {
    if (!shape.id || rootIds.has(shape.id)) {
      throw new Error(`Project state contains duplicate root object ID '${shape.id || "(empty)"}'`);
    }
    rootIds.add(shape.id);
  }

  const reservedIds = new Set<string>();
  const collectIds = (shape: WorkplaneShape) => {
    if (shape.id) reservedIds.add(shape.id);
    shape.groupedShapes?.forEach(collectIds);
  };
  shapes.forEach(collectIds);

  const seenIds = new Set(rootIds);
  let repairedIndex = 0;
  const freshRepairId = (shape: WorkplaneShape) => {
    let candidate = "";
    do {
      repairedIndex += 1;
      candidate = `${shape.kind || "object"}-repaired-${repairedIndex}`;
    } while (reservedIds.has(candidate) || seenIds.has(candidate));
    reservedIds.add(candidate);
    return candidate;
  };

  const repairChild = (shape: WorkplaneShape): WorkplaneShape => {
    const id = shape.id && !seenIds.has(shape.id) ? shape.id : freshRepairId(shape);
    seenIds.add(id);
    const groupedShapes = shape.groupedShapes?.map(repairChild);
    const childrenChanged = groupedShapes?.some((child, index) => child !== shape.groupedShapes?.[index]) ?? false;
    if (id === shape.id && !childrenChanged) {
      return shape;
    }
    return { ...shape, id, ...(groupedShapes ? { groupedShapes } : {}) };
  };

  const repaired = shapes.map((shape) => {
    const groupedShapes = shape.groupedShapes?.map(repairChild);
    const childrenChanged = groupedShapes?.some((child, index) => child !== shape.groupedShapes?.[index]) ?? false;
    return childrenChanged ? { ...shape, groupedShapes } : shape;
  });
  return repaired.every((shape, index) => shape === shapes[index]) ? shapes : repaired;
}

function referencedSourceAssetIds(states: WorkplaneShape[][]) {
  const ids = new Set<string>();
  const visit = (shape: WorkplaneShape) => {
    if (shape.importedMesh?.assetId) ids.add(shape.importedMesh.assetId);
    shape.groupedShapes?.forEach(visit);
    shape.edgeTreatmentHistory?.forEach((entry) => visit(entry.before));
    if (shape.sculptSource) visit(shape.sculptSource);
  };
  states.forEach((shapes) => shapes.forEach(visit));
  return ids;
}

async function serializeShapeNode(
  shape: WorkplaneShape,
  nodeId: string,
  nodes: SkfShapeNodeV1[],
  builder: SkfArchiveBuilder,
  sourceAssetsByArchiveId: Map<string, SkfAssetRecordV1>,
): Promise<string> {
  await builder.yieldIfNeeded();
  const {
    importedMesh,
    groupedShapes,
    sculptSource,
    edgeTreatmentHistory,
    cadBrep,
    cadDisplayEdges,
    imagePlate,
    sketchProfile,
    ...baseDefinition
  } = canonicalizeShape(shape);
  const definition: Record<string, unknown> = { ...baseDefinition };
  if (builder.flavor === "lyl") Object.assign(definition, nativeLylPlacement(shape));
  if (builder.flavor === "lyl" && shape.kind === "screwBoss") definition.screwBossDiameter = shape.width;
  // Display edges are the largest part of a CAD object and stay identical across
  // undo states, so they live in a deduplicated asset instead of in every state.
  const cadDisplayEdgesAssetId = cadDisplayEdges?.length ? (await builder.addDisplayEdges(cadDisplayEdges)).id : undefined;
  if (cadDisplayEdges && !cadDisplayEdges.length) definition.cadDisplayEdges = [];

  if (imagePlate) {
    const { dataUrl, ...plateDefinition } = imagePlate;
    const asset = await builder.addText("image", dataUrl, "", `${shape.name}-image`);
    definition.imagePlate = { ...plateDefinition, assetId: asset.id };
  }

  if (sketchProfile) {
    const images = await Promise.all((sketchProfile.images ?? []).map(async (image) => {
      const { dataUrl, ...imageDefinition } = image;
      const asset = await builder.addText("image", dataUrl, "", image.name);
      return { ...imageDefinition, assetId: asset.id };
    }));
    definition.sketchProfile = {
      points: sketchProfile.points,
      segments: sketchProfile.segments,
      ...((sketchProfile.constraints?.length ?? 0) > 0 ? { constraints: sketchProfile.constraints } : {}),
      ...((sketchProfile.dimensions?.length ?? 0) > 0 ? { dimensions: sketchProfile.dimensions } : {}),
      ...((sketchProfile.texts?.length ?? 0) > 0 ? { texts: sketchProfile.texts } : {}),
      ...((sketchProfile.projections?.length ?? 0) > 0 ? { projections: sketchProfile.projections } : {}),
      ...(images.length ? { images } : {}),
    };
  }

  let importedReference: SkfImportedMeshReferenceV1 | undefined;
  if (importedMesh) {
    const archiveSourceId = importedMesh.assetId ? builder.sourceIdMap.get(importedMesh.assetId) : undefined;
    const archiveSource = archiveSourceId ? sourceAssetsByArchiveId.get(archiveSourceId) : undefined;
    const canRegenerate = Boolean(
      archiveSource
      && importedMesh.sourceFormat !== "json"
      && archiveSource?.sourceFormat === importedMesh.sourceFormat,
    );
    let meshAssetId: string | undefined;
    let brepStepAssetId: string | undefined;
    if (!canRegenerate) {
      meshAssetId = (await builder.addDerivedMesh(importedMesh)).id;
      if (importedMesh.brepStep) {
        brepStepAssetId = (await builder.addText("brep", importedMesh.brepStep, "application/step")).id;
      }
    }
    importedReference = {
      ...(canRegenerate && archiveSourceId ? { sourceAssetId: archiveSourceId } : {}),
      ...(meshAssetId ? { meshAssetId } : {}),
      ...(brepStepAssetId ? { brepStepAssetId } : {}),
      baseWidth: importedMesh.baseWidth,
      baseDepth: importedMesh.baseDepth,
      baseHeight: importedMesh.baseHeight,
      triangleCount: importedMesh.triangleCount,
      sourceFormat: importedMesh.sourceFormat,
    };
  }

  let cadBrepAssetId: string | undefined;
  if (cadBrep) cadBrepAssetId = (await builder.addText("brep", cadBrep, PROJECT_PACKAGE_FLAVORS[builder.flavor].brepMediaType)).id;

  const groupedShapeNodeIds: string[] = [];
  for (const child of groupedShapes ?? []) {
    const childNodeId = `${nodeId}/group/${safeNodeToken(child.id)}`;
    groupedShapeNodeIds.push(await serializeShapeNode(child, childNodeId, nodes, builder, sourceAssetsByArchiveId));
  }

  const serializedEdgeHistory: NonNullable<SkfShapeNodeV1["edgeTreatmentHistory"]> = [];
  for (const entry of edgeTreatmentHistory ?? []) {
    const beforeNodeId = `${nodeId}/edge/${safeNodeToken(entry.id)}/before`;
    await serializeShapeNode(entry.before, beforeNodeId, nodes, builder, sourceAssetsByArchiveId);
    serializedEdgeHistory.push({
      id: entry.id,
      createdAt: entry.createdAt,
      feature: { ...entry.feature },
      ...(entry.appliedFrame ? { appliedFrame: { ...entry.appliedFrame } } : {}),
      beforeNodeId,
    });
  }
  const sculptSourceNodeId = sculptSource
    ? await serializeShapeNode(sculptSource, `${nodeId}/sculpt/source`, nodes, builder, sourceAssetsByArchiveId)
    : undefined;

  const objectType = groupedShapeNodeIds.length
    ? "group"
    : sketchProfile
      ? "sketch"
    : importedReference
      ? "imported"
      : shape.kind === "sketch"
        ? "sketch"
        : "native";
  nodes.push({
    nodeId,
    objectId: shape.id,
    objectType,
    workplaneId: "base",
    definition,
    ...(importedReference ? { importedMesh: importedReference } : {}),
    ...(groupedShapeNodeIds.length ? { groupedShapeNodeIds } : {}),
    ...(sculptSourceNodeId ? { sculptSourceNodeId } : {}),
    ...(serializedEdgeHistory.length ? { edgeTreatmentHistory: serializedEdgeHistory } : {}),
    ...(cadBrepAssetId ? { cadBrepAssetId } : {}),
    ...(cadDisplayEdgesAssetId ? { cadDisplayEdgesAssetId } : {}),
  });
  return nodeId;
}

async function serializeState(
  id: string,
  shapes: WorkplaneShape[],
  builder: SkfArchiveBuilder,
  sourceAssetsByArchiveId: Map<string, SkfAssetRecordV1>,
  notes: WorkplaneNote[] = [],
): Promise<SkfStateV1> {
  assertUniqueRuntimeObjectIds(shapes, id);
  const nodes: SkfShapeNodeV1[] = [];
  const rootNodeIds: string[] = [];
  for (const shape of shapes) {
    const nodeId = `${id}/object/${safeNodeToken(shape.id)}`;
    rootNodeIds.push(await serializeShapeNode(shape, nodeId, nodes, builder, sourceAssetsByArchiveId));
  }
  nodes.sort((a, b) => a.nodeId.localeCompare(b.nodeId));
  const state: SkfStateV1 = { id, rootNodeIds, nodes };
  if (notes.length > 0) state.notes = notes;
  return state;
}

function nodeGroupOperation(node: SkfShapeNodeV1, nodeById: Map<string, SkfShapeNodeV1>) {
  if (node.definition.groupOperation === "intersection") return "boolean-intersection";
  const children = (node.groupedShapeNodeIds ?? []).map((id) => nodeById.get(id)).filter(Boolean) as SkfShapeNodeV1[];
  const hasHole = children.some((child) => child.definition.hole === true);
  const hasSolid = children.some((child) => child.definition.hole !== true);
  return hasHole && hasSolid ? "boolean-subtraction" : "group";
}

function activeProjectIndexes(state: SkfStateV1) {
  const nodeById = new Map(state.nodes.map((node) => [node.nodeId, node]));
  const features: SkfFeatureV1[] = [];
  const groups: SkfProjectDocumentV1["groups"] = [];
  const sketches: SkfProjectDocumentV1["sketches"] = [];
  const exactCad: SkfProjectDocumentV1["exactCad"] = [];
  const lastFeatureByNode = new Map<string, string>();
  const visited = new Set<string>();

  const visit = (nodeId: string) => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    const node = nodeById.get(nodeId);
    if (!node) return;
    (node.groupedShapeNodeIds ?? []).forEach(visit);
    let previous: string | undefined;
    if (node.definition.kind === "sketchProfile") {
      sketches.push({ id: `sketch/${safeNodeToken(node.objectId)}`, nodeId: node.nodeId, objectId: node.objectId, extrusionDepth: 0 });
    } else if (node.definition.sketchProfile && (node.definition.sketchFeature as { kind?: unknown } | undefined)?.kind !== "sweep") {
      const operation = node.definition.sketchOperation === "revolve" ? "revolve" : "extrude";
      const featureType = operation === "revolve" ? "sketch-revolve" : "sketch-extrusion";
      const featureId = `feature/${safeNodeToken(node.nodeId)}/${featureType}`;
      const sourceSketchId = (node.definition.sketchFeature as { sketchId?: string } | undefined)?.sketchId;
      features.push({
        id: featureId,
        type: featureType,
        outputObjectId: node.objectId,
        inputObjectIds: sourceSketchId ? [sourceSketchId] : [],
        dependsOnFeatureIds: [],
        parameters: operation === "revolve"
          ? { ...(node.definition.sketchRevolve as Record<string, unknown> | undefined), axis: "vertical-sketch-axis", mode: "create" }
           : { depth: node.definition.height, direction: (node.definition.sketchFeature as Extract<WorkplaneShape["sketchFeature"], { kind: "extrusion" }> | undefined)?.direction ?? "positive", axis: "sketch-plane-normal", mode: "create" },
      });
      if (!sourceSketchId) sketches.push({
        id: `sketch/${safeNodeToken(node.objectId)}`,
        nodeId: node.nodeId,
        objectId: node.objectId,
        operation,
        extrusionDepth: operation === "extrude" ? Number(node.definition.height) : 0,
        ...(operation === "revolve" && node.definition.sketchRevolve ? { revolve: node.definition.sketchRevolve as SketchRevolveSettings } : {}),
      });
      previous = featureId;
    }
    if (node.groupedShapeNodeIds?.length) {
      const operation = nodeGroupOperation(node, nodeById);
      const featureId = `feature/${safeNodeToken(node.nodeId)}/${operation}`;
      const dependencies = node.groupedShapeNodeIds.flatMap((childId) => {
        const dependency = lastFeatureByNode.get(childId);
        return dependency ? [dependency] : [];
      });
      features.push({
        id: featureId,
        type: operation,
        outputObjectId: node.objectId,
        inputObjectIds: node.groupedShapeNodeIds.map((childId) => nodeById.get(childId)?.objectId ?? ""),
        dependsOnFeatureIds: dependencies,
      });
      groups.push({
        id: `group/${safeNodeToken(node.objectId)}`,
        nodeId: node.nodeId,
        objectId: node.objectId,
        memberNodeIds: [...node.groupedShapeNodeIds],
        operation,
      });
      previous = featureId;
    }
    const treatments = Array.isArray(node.definition.edgeTreatments) ? node.definition.edgeTreatments as Array<Record<string, unknown>> : [];
    treatments.forEach((treatment, index) => {
      const type = treatment.kind === "fillet" ? "fillet" : "chamfer";
      const featureId = `feature/${safeNodeToken(node.nodeId)}/${type}/${index}`;
      features.push({
        id: featureId,
        type,
        outputObjectId: node.objectId,
        inputObjectIds: [node.objectId],
        dependsOnFeatureIds: previous ? [previous] : [],
        parameters: { ...treatment },
      });
      previous = featureId;
    });
    if (node.definition.mirrorX || node.definition.mirrorY || node.definition.mirrorZ) {
      const featureId = `feature/${safeNodeToken(node.nodeId)}/mirror`;
      features.push({
        id: featureId,
        type: "mirror",
        outputObjectId: node.objectId,
        inputObjectIds: [node.objectId],
        dependsOnFeatureIds: previous ? [previous] : [],
        parameters: { x: Boolean(node.definition.mirrorX), y: Boolean(node.definition.mirrorY), z: Boolean(node.definition.mirrorZ) },
      });
      previous = featureId;
    }
    if (previous) lastFeatureByNode.set(node.nodeId, previous);
    if (node.cadBrepAssetId || node.importedMesh?.sourceAssetId && node.importedMesh.sourceFormat === "step") {
      exactCad.push({
        nodeId: node.nodeId,
        objectId: node.objectId,
        ...(node.cadBrepAssetId ? { brepAssetId: node.cadBrepAssetId } : {}),
        ...(node.importedMesh?.sourceAssetId && node.importedMesh.sourceFormat === "step" ? { importedStepAssetId: node.importedMesh.sourceAssetId } : {}),
      });
    }
  };
  state.rootNodeIds.forEach(visit);
  return { features, groups, sketches, exactCad };
}

const LYL_SHAPE_KINDS = new Set([
  ...NATIVE_LYL_KINDS,
  "box", "roundedBox", "cylinder", "slot", "ellipse", "sphere", "sketch", "scribble", "cone", "pyramid", "roof", "text", "roundRoof",
  "halfSphere", "torus", "tube", "bentTube", "star", "heart", "crescent", "gear", "honeycomb", "dovetail", "counterbore", "countersink",
  "teardrop", "spring", "ring", "wedge", "polygon", "icosahedron", "mesh",
]);

function assertLylShapeCompatible(shape: WorkplaneShape) {
  assertNativeLylCompatible(shape);
  if (shape.pcbInstance) throw new Error("Linked PCB references require a combined SKF project");
  if (!LYL_SHAPE_KINDS.has(shape.kind)) {
    throw new Error(`Layerling export does not support '${shape.name}' (${shape.kind}). Export SKF to preserve it.`);
  }
  if (shape.constructionPlane || shape.sketchPlane) {
    throw new Error(`Layerling export cannot preserve the construction-plane attachment on '${shape.name}'. Export SKF instead.`);
  }
  if (shape.sculpted || shape.sculptSource || shape.disabledFeatures?.length) {
    throw new Error(`Layerling export cannot preserve the reversible feature state on '${shape.name}'. Export SKF instead.`);
  }
  if (shape.sketchFeature) {
    throw new Error(`Layerling export cannot preserve the extended sketch feature on '${shape.name}'. Export SKF instead.`);
  }
  if (shape.threadMode || shape.threadFamily || shape.threadPreset || shape.threadPitch || shape.threadDepth || shape.threadHandedness) {
    throw new Error(`Layerling uses a different thread model and cannot preserve '${shape.name}' as editable geometry. Export SKF instead.`);
  }
  const profile = shape.sketchProfile;
  if (profile && (
    profile.constraints?.length || profile.dimensions?.length || profile.texts?.length || profile.projections?.length
    || profile.points.some((point) => point.projectionId)
    || profile.segments.some((segment) => segment.projectionId || segment.dimensionLabelOffset)
  )) {
    throw new Error(`Layerling export cannot preserve extended sketch data on '${shape.name}'. Export SKF instead.`);
  }
  shape.groupedShapes?.forEach(assertLylShapeCompatible);
  shape.edgeTreatmentHistory?.forEach((entry) => assertLylShapeCompatible(entry.before));
}

function assertLylProjectCompatible(input: SkfProjectExportInput, entries: EditorHistoryEntry[]) {
  if (entries.some((entry) => entry.electronics?.boards.length)) throw new Error("Combined PCB projects require SKF format 4. Export individual boards from PCB, or an independent mechanical-only project for Layerling.");
  if (input.workspace.drawing !== undefined) {
    throw new Error("Layerling export does not support Cadverix drawing sheets. Export SKF instead.");
  }
  entries.forEach((entry) => entry.shapes.forEach(assertLylShapeCompatible));
}

function zipAsync(files: AsyncZippable, level: NonNullable<SkfProjectExportInput["compressionLevel"]> = 6) {
  return new Promise<Uint8Array>((resolve, reject) => {
    // fflate encodes the ZIP entry mtime as a DOS date using local-time getters and
    // rejects years outside 1980-2099. A UTC-pinned "1980-01-01T00:00:00Z" rolls back
    // to 1979 in any timezone west of UTC, so build the epoch from local components to
    // keep the year at exactly 1980 everywhere.
    zip(files, { level, mtime: new Date(1980, 0, 1) }, (error, data) => {
      if (error) reject(error);
      else resolve(data);
    });
  });
}

function unzipAsync(bytes: Uint8Array) {
  return new Promise<ArchiveFiles>((resolve, reject) => {
    unzip(bytes, (error, files) => {
      if (error) reject(error);
      else resolve(files);
    });
  });
}

async function exportProjectPackage(input: SkfProjectExportInput, flavor: ProjectPackageFlavor) {
  const hydrated = hydrateEditorHistoryState(input.shapes, input.history, input.historyIndex, "unlimited", normalizeNotes(input.notes));
  if (flavor === "lyl") assertLylProjectCompatible(input, hydrated.entries);
  if (hydrated.entries.length > SKF_LIMITS.states) throw new Error(`Project has too many undo states for the .${flavor} format`);
  const exportEntries = hydrated.entries.map((entry) => {
    const shapes = repairDuplicateGroupedObjectIds(entry.shapes);
    return shapes === entry.shapes ? entry : editorHistoryEntry(shapes, entry.selectedIds, normalizeNotes(entry.notes), entry.electronics);
  });
  for (const entry of exportEntries) {
    if (entry.shapes.some((shape) => shape.kind === "sketchProfile" || shape.sketchFeature?.kind === "extrusion" && shape.sketchFeature.sketchId || shape.constructionPlane?.kind === "threePoint")) orderedSketchNodes(entry.shapes);
    for (const shape of entry.shapes) if (shape.pcbInstance && !entry.electronics?.boards.some((board) => board.id === shape.pcbInstance!.boardId)) throw new Error("PCB instance is missing its board document; use Ctrl/Cmd+S in the PCB workspace to save a combined SKF");
  }
  const builder = new SkfArchiveBuilder(flavor);
  const stateShapes = exportEntries.map((entry) => entry.shapes);
  await builder.addSources(input.assets, referencedSourceAssetIds(stateShapes));
  const sourceAssetsByArchiveId = new Map(builder.assets.filter((asset) => asset.kind === "source").map((asset) => [asset.id, asset]));
  const states: SkfStateV1[] = [];
  const stateIdByFingerprint = new Map<string, string>();
  const historyEntries: SkfProjectDocumentV1["history"]["entries"] = [];

  for (const entry of exportEntries) {
    let stateId = stateIdByFingerprint.get(entry.fingerprint);
    if (!stateId) {
      stateId = `state-${states.length + 1}`;
      const state = await serializeState(stateId, entry.shapes, builder, sourceAssetsByArchiveId, normalizeNotes(entry.notes));
      if (entry.electronics?.boards.length) state.electronics = parseElectronics(entry.electronics);
      states.push(state);
      stateIdByFingerprint.set(entry.fingerprint, stateId);
    }
    historyEntries.push({ stateId, selectedObjectIds: [...entry.selectedIds] });
  }

  const sceneStateId = historyEntries[hydrated.index]?.stateId;
  const activeState = states.find((state) => state.id === sceneStateId);
  if (!activeState) throw new Error("Could not identify the active project state");
  const indexes = activeProjectIndexes(activeState);
  const now = Date.now();
  const placementElevation = Number.isFinite(input.placementElevation) ? input.placementElevation : 0;
  const placementWorkplane = normalizePlacementWorkplane(input.placementWorkplane, placementElevation);
  const sketchPlacementWorkplane = normalizePlacementWorkplane(input.sketchPlacementWorkplane);
  const selectedWorkplaneId = placementWorkplaneIsBase(placementWorkplane) ? "workplane-base" : "workplane-active";
  const workspace = normalizeWorkspaceSettings(input.workspace);
  if (input.workspace.drawing !== undefined) workspace.drawing = parseDrawingSheet(input.workspace.drawing);
  const hybrid = states.some((state) => state.electronics?.boards.length);
  const parametric = states.some((state) => state.nodes.some((node) => node.definition.kind === "sketchProfile" || (node.definition.sketchFeature as { sketchId?: string } | undefined)?.sketchId || (node.definition.constructionPlane as { kind?: string } | undefined)?.kind === "threePoint"));
  const document: SkfProjectDocumentV1 = {
    schema: PROJECT_PACKAGE_FLAVORS[flavor].schema,
    formatVersion: parametric ? SKF_PARAMETRIC_FORMAT_VERSION : hybrid ? SKF_HYBRID_FORMAT_VERSION : flavor === "skf" && workspace.drawing ? SKF_DRAWING_FORMAT_VERSION : SKF_FORMAT_VERSION,
    minimumReaderVersion: parametric ? SKF_PARAMETRIC_FORMAT_VERSION : hybrid ? SKF_HYBRID_FORMAT_VERSION : flavor === "skf" && workspace.drawing ? SKF_DRAWING_FORMAT_VERSION : SKF_MINIMUM_READER_VERSION,
    createdWithVersion: SKF_CREATED_WITH_VERSION,
    metadata: {
      ...(input.projectId ? { projectId: input.projectId } : {}),
      projectName: input.projectName.trim() || "Cadverix 3D design",
      units: normalizeWorkspaceSettings(input.workspace).units,
      createdAt: safeIsoTimestamp(input.createdAt, now),
      modifiedAt: safeIsoTimestamp(input.modifiedAt, now),
    },
    assets: builder.assets.sort((a, b) => a.id.localeCompare(b.id)),
    sceneStateId,
    states,
    history: { entries: historyEntries, index: hydrated.index },
    sketches: indexes.sketches,
    features: indexes.features,
    groups: indexes.groups,
    workplanes: [
      { id: "workplane-base", kind: "base", elevation: 0 },
      ...(selectedWorkplaneId === "workplane-active" ? [{ id: "workplane-active" as const, kind: "offset" as const, elevation: placementElevation }] : []),
    ],
    exactCad: indexes.exactCad,
    editor: {
      workspace,
      snapGrid: normalizeSnapGrid(input.snapGrid),
      selectedWorkplaneId,
      placementElevation,
      placementWorkplane,
      sketchPlacementWorkplane,
    },
  };
  builder.files["project.json"] = strToU8(JSON.stringify(document));
  const expandedBytes = Object.values(builder.files).reduce((total, bytes) => total + bytes.byteLength, 0);
  if (expandedBytes > SKF_LIMITS.expandedBytes) {
    throw new Error(`Project exceeds the 1 GB .${flavor} expanded-data safety limit. Export with fewer history steps or simplify the project.`);
  }
  if (Object.keys(builder.files).length > SKF_LIMITS.entries) {
    throw new Error(`Project has too many stored assets for the .${flavor} format. Export with fewer history steps.`);
  }
  const archive = await zipAsync(Object.fromEntries(Object.entries(builder.files).sort(([a], [b]) => a.localeCompare(b))), input.compressionLevel);
  inspectZipBeforeExpansion(archive);
  return archive;
}

export function exportSkfProject(input: SkfProjectExportInput) {
  return exportProjectPackage(input, "skf");
}

export function exportLylProject(input: SkfProjectExportInput) {
  return exportProjectPackage(input, "lyl");
}

function inspectZipBeforeExpansion(bytes: Uint8Array) {
  if (bytes.byteLength > SKF_LIMITS.archiveBytes) throw new Error(".skf file exceeds the 512 MB archive limit");
  if (bytes.byteLength < 22) throw new Error(".skf file is not a valid package");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const minimum = Math.max(0, bytes.byteLength - 65_557);
  for (let offset = bytes.byteLength - 22; offset >= minimum; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error(".skf package is missing its ZIP directory");
  const entryCount = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error("ZIP64 .skf packages are not supported");
  }
  if (entryCount === 0 || entryCount > SKF_LIMITS.entries) throw new Error(".skf package has an invalid number of files");
  if (centralOffset + centralSize > bytes.byteLength) throw new Error(".skf package directory is truncated");
  let offset = centralOffset;
  let expandedBytes = 0;
  let hasProject = false;
  const names = new Set<string>();
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > bytes.byteLength || view.getUint32(offset, true) !== 0x02014b50) throw new Error(".skf package directory is malformed");
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const expanded = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const end = offset + 46 + nameLength + extraLength + commentLength;
    if (end > bytes.byteLength) throw new Error(".skf package directory entry is truncated");
    if (flags & 1) throw new Error("Encrypted .skf packages are not supported");
    if (method !== 0 && method !== 8) throw new Error(".skf package uses an unsupported compression method");
    const name = strFromU8(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (!safeArchivePath(name) || names.has(name)) throw new Error(".skf package contains an unsafe or duplicate file path");
    names.add(name);
    if (expanded > SKF_LIMITS.assetBytes && name !== "project.json") throw new Error(`Asset '${name}' exceeds the expansion limit`);
    if (name === "project.json") hasProject = true;
    expandedBytes += expanded;
    if (expandedBytes > SKF_LIMITS.expandedBytes) throw new Error(".skf package expands beyond the 1 GB safety limit");
    offset = end;
  }
  if (!hasProject) throw new Error(".skf package is missing project.json");
}

function objectRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object`);
  return value as Record<string, unknown>;
}

function stringValue(value: unknown, label: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${label} must be a non-empty string`);
  return value;
}

function stringArray(value: unknown, label: string) {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string" || !entry)) throw new Error(`${label} must be a string array`);
  return value as string[];
}

function finiteTuple(value: unknown, length: number, label: string) {
  if (!Array.isArray(value) || value.length !== length) throw new Error(`${label} must contain ${length} numbers`);
  value.forEach((entry, index) => finiteNumber(entry, `${label}[${index}]`));
}

function validateConstructionPlanePose(value: unknown, label: string) {
  const pose = objectRecord(value, label);
  finiteTuple(pose.origin, 3, `${label}.origin`);
  finiteTuple(pose.quaternion, 4, `${label}.quaternion`);
  if (Math.hypot(...pose.quaternion as number[]) < 1e-12) throw new Error(`${label}.quaternion is degenerate`);
}

function validateSketchProfile(value: unknown, label: string) {
  const profile = objectRecord(value, label);
  if (!Array.isArray(profile.points) || !Array.isArray(profile.segments)) throw new Error(`${label} is missing points or segments`);
  const pointIds = new Set<string>();
  profile.points.forEach((rawPoint, index) => {
    const point = objectRecord(rawPoint, `${label}.points[${index}]`);
    const id = stringValue(point.id, `${label}.points[${index}].id`);
    if (pointIds.has(id)) throw new Error(`${label} contains duplicate point ID '${id}'`);
    pointIds.add(id);
    finiteNumber(point.x, `${label}.points[${index}].x`);
    finiteNumber(point.z, `${label}.points[${index}].z`);
    for (const key of ["handleIn", "handleOut"]) {
      if (point[key] !== undefined) {
        const handle = objectRecord(point[key], `${label}.points[${index}].${key}`);
        finiteNumber(handle.x, `${label}.points[${index}].${key}.x`);
        finiteNumber(handle.z, `${label}.points[${index}].${key}.z`);
      }
    }
  });
  const segmentIds = new Set<string>();
  profile.segments.forEach((rawSegment, index) => {
    const segment = objectRecord(rawSegment, `${label}.segments[${index}]`);
    const id = stringValue(segment.id, `${label}.segments[${index}].id`);
    if (segmentIds.has(id)) throw new Error(`${label} contains duplicate segment ID '${id}'`);
    segmentIds.add(id);
    const startId = stringValue(segment.startId, `${label}.segments[${index}].startId`);
    const endId = stringValue(segment.endId, `${label}.segments[${index}].endId`);
    if (!pointIds.has(startId) || !pointIds.has(endId)) throw new Error(`${label} contains a segment with a missing point reference`);
    if (segment.dimensionLabelOffset !== undefined) {
      const offset = objectRecord(segment.dimensionLabelOffset, `${label}.segments[${index}].dimensionLabelOffset`);
      finiteNumber(offset.x, `${label}.segments[${index}].dimensionLabelOffset.x`);
      finiteNumber(offset.z, `${label}.segments[${index}].dimensionLabelOffset.z`);
    }
    if (segment.projectionId !== undefined) stringValue(segment.projectionId, `${label}.segments[${index}].projectionId`);
  });
  const parameterIds = new Set<string>();
  if (profile.constraints !== undefined && !Array.isArray(profile.constraints)) throw new Error(`${label}.constraints must be an array`);
  (profile.constraints as unknown[] | undefined)?.forEach((rawConstraint, index) => {
    const constraint = objectRecord(rawConstraint, `${label}.constraints[${index}]`);
    const id = stringValue(constraint.id, `${label}.constraints[${index}].id`);
    if (parameterIds.has(id)) throw new Error(`${label} contains duplicate parameter ID '${id}'`);
    parameterIds.add(id);
    if (constraint.kind === "fixed") {
      const pointId = stringValue(constraint.pointId, `${label}.constraints[${index}].pointId`);
      if (!pointIds.has(pointId)) throw new Error(`${label} contains a fixed constraint with a missing point reference`);
      finiteNumber(constraint.x, `${label}.constraints[${index}].x`);
      finiteNumber(constraint.z, `${label}.constraints[${index}].z`);
    } else if (constraint.kind === "horizontal" || constraint.kind === "vertical") {
      const segmentId = stringValue(constraint.segmentId, `${label}.constraints[${index}].segmentId`);
      if (!segmentIds.has(segmentId)) throw new Error(`${label} contains a constraint with a missing segment reference`);
    } else {
      throw new Error(`${label}.constraints[${index}] has an unknown constraint kind`);
    }
  });
  if (profile.dimensions !== undefined && !Array.isArray(profile.dimensions)) throw new Error(`${label}.dimensions must be an array`);
  (profile.dimensions as unknown[] | undefined)?.forEach((rawDimension, index) => {
    const dimension = objectRecord(rawDimension, `${label}.dimensions[${index}]`);
    if (dimension.labelOffset !== undefined) {
      const key = `${label}.dimensions[${index}].labelOffset`;
      const offset = objectRecord(dimension.labelOffset, key);
      finiteNumber(offset.x, `${key}.x`);
      finiteNumber(offset.z, `${key}.z`);
    }
    const id = stringValue(dimension.id, `${label}.dimensions[${index}].id`);
    if (parameterIds.has(id)) throw new Error(`${label} contains duplicate parameter ID '${id}'`);
    parameterIds.add(id);
    if (dimension.kind === "length" || dimension.kind === "diameter") {
      const segmentId = stringValue(dimension.segmentId, `${label}.dimensions[${index}].segmentId`);
      if (!segmentIds.has(segmentId)) throw new Error(`${label} contains a dimension with a missing segment reference`);
      if (finiteNumber(dimension.value, `${label}.dimensions[${index}].value`) <= 0) throw new Error(`${label} contains a non-positive dimension`);
    } else if (dimension.kind === "distance") {
      const validateAnchor = (rawAnchor: unknown, anchorLabel: string) => {
        const anchor = objectRecord(rawAnchor, anchorLabel);
        if (anchor.kind === "point") {
          const pointId = stringValue(anchor.pointId, `${anchorLabel}.pointId`);
          if (!pointIds.has(pointId)) throw new Error(`${label} contains a dimension with a missing point reference`);
        } else if (anchor.kind === "midpoint") {
          const segmentId = stringValue(anchor.segmentId, `${anchorLabel}.segmentId`);
          if (!segmentIds.has(segmentId)) throw new Error(`${label} contains a dimension with a missing segment reference`);
        } else if (anchor.kind === "intersection") {
          const firstSegmentId = stringValue(anchor.firstSegmentId, `${anchorLabel}.firstSegmentId`);
          const secondSegmentId = stringValue(anchor.secondSegmentId, `${anchorLabel}.secondSegmentId`);
          if (!segmentIds.has(firstSegmentId) || !segmentIds.has(secondSegmentId)) throw new Error(`${label} contains a dimension with a missing intersection segment reference`);
          const intersectionIndex = finiteNumber(anchor.index, `${anchorLabel}.index`);
          if (!Number.isInteger(intersectionIndex) || intersectionIndex < 0) throw new Error(`${anchorLabel}.index must be a non-negative integer`);
        } else {
          throw new Error(`${anchorLabel} has an unknown anchor kind`);
        }
      };
      validateAnchor(dimension.start, `${label}.dimensions[${index}].start`);
      validateAnchor(dimension.end, `${label}.dimensions[${index}].end`);
      if (dimension.value !== undefined && (finiteNumber(dimension.value, `${label}.dimensions[${index}].value`) <= 0 ||
          objectRecord(dimension.start, label).kind !== "point" || objectRecord(dimension.end, label).kind !== "point")) {
        throw new Error(`${label} requires a positive driving distance between endpoints`);
      }
    } else {
      throw new Error(`${label}.dimensions[${index}] has an unknown dimension kind`);
    }
  });
  if (profile.texts !== undefined && !Array.isArray(profile.texts)) throw new Error(`${label}.texts must be an array`);
  (profile.texts as unknown[] | undefined)?.forEach((rawText, index) => {
    const text = objectRecord(rawText, `${label}.texts[${index}]`);
    stringValue(text.id, `${label}.texts[${index}].id`);
    if (typeof text.text !== "string") throw new Error(`${label}.texts[${index}].text must be a string`);
    finiteNumber(text.x, `${label}.texts[${index}].x`);
    finiteNumber(text.z, `${label}.texts[${index}].z`);
    if (finiteNumber(text.fontSize, `${label}.texts[${index}].fontSize`) <= 0) throw new Error(`${label} contains text with a non-positive font size`);
  });
  if (profile.projections !== undefined && !Array.isArray(profile.projections)) throw new Error(`${label}.projections must be an array`);
  const projectionIds = new Set<string>();
  (profile.projections as unknown[] | undefined)?.forEach((rawProjection, index) => {
    const projection = objectRecord(rawProjection, `${label}.projections[${index}]`);
    const id = stringValue(projection.id, `${label}.projections[${index}].id`);
    if (projectionIds.has(id)) throw new Error(`${label} contains duplicate projection ID '${id}'`);
    projectionIds.add(id);
    stringValue(projection.sourceShapeId, `${label}.projections[${index}].sourceShapeId`);
    stringValue(projection.sourceName, `${label}.projections[${index}].sourceName`);
    if (projection.sourceKind !== "sketch" && projection.sourceKind !== "intersection") throw new Error(`${label}.projections[${index}] has an unknown source kind`);
  });
  profile.points.forEach((rawPoint, index) => {
    const point = rawPoint as Record<string, unknown>;
    if (point.projectionId !== undefined) stringValue(point.projectionId, `${label}.points[${index}].projectionId`);
  });
}

function validateShapeDefinition(definition: Record<string, unknown>, label: string) {
  if (definition.kind === "rib" && definition.ribFoot === true && definition.ribStyle === "gusset") throw new Error(`${label}: gusset feet are not supported; no foot was discarded`);
  if (definition.tagIcon !== undefined && !["none", "star", "heart"].includes(String(definition.tagIcon))) throw new Error(`${label}.tagIcon is invalid`);
  if (definition.kind === "tag" || definition.kind === "qrCode") {
    const error = printedLabelTextError(String(definition.kind), typeof definition.text === "string" ? definition.text : "");
    if (typeof definition.text !== "string" || error) throw new Error(`${label}.text: ${error || "text is required"}`);
  }
  for (const field of ["loftBottom", "loftTop"]) if (definition[field] !== undefined && definition[field] !== "rectangle" && definition[field] !== "round") throw new Error(`${label}.${field} is invalid`);
  for (const field of ["ribFoot", "hirthReverse"]) if (definition[field] !== undefined && typeof definition[field] !== "boolean") throw new Error(`${label}.${field} must be boolean`);
  for (const [field, [min, max]] of Object.entries(PRACTICAL_NUMERIC_LIMITS)) {
    if (definition[field] === undefined) continue;
    const value = finiteNumber(definition[field], `${label}.${field}`);
    if (value < min || value > max || ["hingeKnuckles", "gridfinityCompartmentsX", "gridfinityCompartmentsZ", "hingeScrewHoles"].includes(field) && !Number.isInteger(value)) throw new Error(`${label}.${field} is outside its supported range`);
  }
  if (definition.gridfinityType !== undefined && definition.gridfinityType !== "bin" && definition.gridfinityType !== "baseplate") throw new Error(`${label}.gridfinityType is invalid`);
  for (const field of ["gridfinityLip", "gridfinityMagnets"]) if (definition[field] !== undefined && typeof definition[field] !== "boolean") throw new Error(`${label}.${field} must be boolean`);
  for (const [field, [min, max]] of Object.entries(MECHANICAL_NUMERIC_LIMITS)) {
    if (definition[field] === undefined) continue;
    const value = finiteNumber(definition[field], `${label}.${field}`);
    if (value < min || value > max || field === "knurlCount" && !Number.isInteger(value)) throw new Error(`${label}.${field} is outside its supported range`);
  }
  if (definition.knurlPattern !== undefined && definition.knurlPattern !== "straight" && definition.knurlPattern !== "diamond") throw new Error(`${label}.knurlPattern is invalid`);
  for (const [field, [min, max]] of Object.entries(ENCLOSURE_NUMERIC_LIMITS)) {
    if (definition[field] === undefined) continue;
    const value = finiteNumber(definition[field], `${label}.${field}`);
    if (value < min || value > max) throw new Error(`${label}.${field} must be between ${min} and ${max}`);
  }
  for (const [field, values] of Object.entries(ENCLOSURE_ENUM_VALUES)) {
    if (definition[field] !== undefined && (typeof definition[field] !== "string" || !(values as readonly string[]).includes(definition[field] as string))) throw new Error(`${label}.${field} is invalid`);
  }
  const id = stringValue(definition.id, `${label}.id`);
  if (definition.rotationPivot !== undefined) finiteTuple(definition.rotationPivot, 3, `${label}.rotationPivot`);
  stringValue(definition.name, `${label}.name`);
  const kind = stringValue(definition.kind, `${label}.kind`);
  if (kind === "pulley" || kind === "hirth") {
    if (definition.teeth !== undefined) {
      const teeth = finiteNumber(definition.teeth, `${label}.teeth`);
      if (!Number.isInteger(teeth) || teeth < (kind === "pulley" ? 10 : 6) || teeth > (kind === "pulley" ? 200 : 90)) throw new Error(`${label}.teeth is outside its supported range`);
    }
    for (const field of ["centerHoleSize", "toothSize"]) if (definition[field] !== undefined && finiteNumber(definition[field], `${label}.${field}`) < 0) throw new Error(`${label}.${field} must not be negative`);
  }
  if (!SHAPE_KINDS.has(kind)) throw new Error(`${label} has unknown shape type '${kind}'`);
  stringValue(definition.color, `${label}.color`);
  ["x", "z", "size", "width", "depth", "height", "rotation"].forEach((field) => finiteNumber(definition[field], `${label}.${field}`));
  if ((definition.width as number) <= 0 || (definition.depth as number) <= 0 || (definition.height as number) <= 0) {
    throw new Error(`${label} has non-positive dimensions`);
  }
  if ([definition.width, definition.depth, definition.height].some((value) => Math.abs(value as number) > 1e9)) {
    throw new Error(`${label} dimensions exceed the supported range`);
  }
  if (kind === "skadis") {
    const m = skadisSettings(definition as unknown as WorkplaneShape);
    if (Math.abs(m.width - (definition.width as number)) > 1e-7 || Math.abs(m.height - (definition.height as number)) > 1e-7 || Math.abs(m.depth - (definition.depth as number)) > 1e-7) throw new Error(`${label}: Skådis dimensions exceed the supported range`);
    if (m.fillet !== (definition.skadisFillet ?? 0)) throw new Error(`${label}: Skådis rounding obstructs the slot`);
  }
  [
    "cornerFillet", "topBottomFillet", "roundedBoxQuality", "starPoints", "starInnerSize", "starOuterFillet", "starInnerFillet", "starQuality",
    "heartTipFillet", "heartQuality", "crescentThickness", "crescentTipFillet", "crescentQuality", "screwHoleShaft", "screwHoleHeadDepth",
    "screwHoleAngle", "dovetailNeckWidth", "dovetailClearance", "springTurns", "springWire", "springQuality", "honeycombCellSize",
    "honeycombWallThickness", "honeycombFrameWidth",
    "bentTubeSize", "bentTubeWall", "bentTubeQuality",
  ].forEach((field) => {
    if (definition[field] !== undefined) finiteNumber(definition[field], `${label}.${field}`);
  });
  if (definition.bentTubeSegments !== undefined) {
    if (!Array.isArray(definition.bentTubeSegments) || definition.bentTubeSegments.length < 1 || definition.bentTubeSegments.length > 12) throw new Error(`${label}.bentTubeSegments is invalid`);
    definition.bentTubeSegments.forEach((rawSegment, index) => {
      const segment = objectRecord(rawSegment, `${label}.bentTubeSegments[${index}]`);
      ["length", "bendAngle", "bendRadius", "roll"].forEach((field) => finiteNumber(segment[field], `${label}.bentTubeSegments[${index}].${field}`));
    });
  }
  if (definition.importedMesh || definition.groupedShapes || definition.edgeTreatmentHistory || definition.cadBrep) {
    throw new Error(`${label} contains inline package-only geometry fields`);
  }
  if (definition.sketchProfile) validateSketchProfile(definition.sketchProfile, `${label}.sketchProfile`);
  if (definition.kind === "sketchProfile" && (!definition.sketchProfile || !definition.sketchPlane)) throw new Error(`${label} is missing its independent sketch geometry or frame`);
  if (definition.sketchFeature) {
    const feature = objectRecord(definition.sketchFeature, `${label}.sketchFeature`);
    if (feature.sketchId !== undefined) {
      if (feature.kind !== "extrusion") throw new Error(`${label} has an unsupported saved-sketch feature`);
      stringValue(feature.sketchId, `${label}.sketchFeature.sketchId`);
    }
    if (feature.kind === "extrusion" && feature.direction !== undefined && !["positive", "negative", "symmetric"].includes(String(feature.direction))) throw new Error(`${label} has an invalid extrusion direction`);
    if (feature.kind === "extrusion" && feature.regionIds !== undefined) stringArray(feature.regionIds, `${label}.sketchFeature.regionIds`);
  }
  if (definition.constructionPlane) {
    const plane = objectRecord(definition.constructionPlane, `${label}.constructionPlane`);
    validateConstructionPlanePose(plane.pose, `${label}.constructionPlane.pose`);
    if (plane.kind === "threePoint") {
      if (!Array.isArray(plane.points) || plane.points.length !== 3) throw new Error(`${label}.constructionPlane requires three points`);
      plane.points.forEach((point, index) => finiteTuple(point, 3, `${label}.constructionPlane.points[${index}]`));
      threePointConstructionPlanePose(...plane.points as [[number, number, number], [number, number, number], [number, number, number]]);
    } else if (plane.kind === "principal") {
      if (plane.principal !== "xy" && plane.principal !== "xz" && plane.principal !== "yz") throw new Error(`${label}.constructionPlane has an unknown principal plane`);
      finiteNumber(plane.offset, `${label}.constructionPlane.offset`);
      if (plane.angle !== undefined) finiteNumber(plane.angle, `${label}.constructionPlane.angle`);
      if (plane.flipped !== undefined && typeof plane.flipped !== "boolean") throw new Error(`${label}.constructionPlane.flipped must be a boolean`);
    } else if (plane.kind === "face") {
      stringValue(plane.sourceShapeId, `${label}.constructionPlane.sourceShapeId`);
      const attachment = objectRecord(plane.attachment, `${label}.constructionPlane.attachment`);
      finiteTuple(attachment.normalizedOrigin, 3, `${label}.constructionPlane.attachment.normalizedOrigin`);
      finiteTuple(attachment.localQuaternion, 4, `${label}.constructionPlane.attachment.localQuaternion`);
      if (plane.offset !== undefined) finiteNumber(plane.offset, `${label}.constructionPlane.offset`);
      if (plane.angle !== undefined) finiteNumber(plane.angle, `${label}.constructionPlane.angle`);
      if (plane.flipped !== undefined && typeof plane.flipped !== "boolean") throw new Error(`${label}.constructionPlane.flipped must be a boolean`);
    } else if (plane.kind === "angle") {
      stringValue(plane.referencePlaneId, `${label}.constructionPlane.referencePlaneId`);
      finiteNumber(plane.angle, `${label}.constructionPlane.angle`);
      if (plane.offset !== undefined) finiteNumber(plane.offset, `${label}.constructionPlane.offset`);
      if (plane.flipped !== undefined && typeof plane.flipped !== "boolean") throw new Error(`${label}.constructionPlane.flipped must be a boolean`);
    } else if (plane.kind === "midplane") {
      stringValue(plane.firstPlaneId, `${label}.constructionPlane.firstPlaneId`);
      stringValue(plane.secondPlaneId, `${label}.constructionPlane.secondPlaneId`);
      if (plane.offset !== undefined) finiteNumber(plane.offset, `${label}.constructionPlane.offset`);
    } else {
      throw new Error(`${label}.constructionPlane has an unknown kind`);
    }
  }
  if (definition.sketchPlane) {
    const attachment = objectRecord(definition.sketchPlane, `${label}.sketchPlane`);
    stringValue(attachment.constructionPlaneId, `${label}.sketchPlane.constructionPlaneId`);
    validateConstructionPlanePose(attachment.pose, `${label}.sketchPlane.pose`);
    finiteTuple(attachment.localCenter, 3, `${label}.sketchPlane.localCenter`);
  }
  if (definition.sketchOperation !== undefined && definition.sketchOperation !== "extrude" && definition.sketchOperation !== "revolve") {
    throw new Error(`${label}.sketchOperation is invalid`);
  }
  if (definition.sketchRevolve !== undefined) {
    const settings = objectRecord(definition.sketchRevolve, `${label}.sketchRevolve`);
    ["startAngle", "sweepAngle", "sides", "quality"].forEach((field) => finiteNumber(settings[field], `${label}.sketchRevolve.${field}`));
  }
  if (kind === "gear") {
    const teeth = finiteNumber(definition.teeth, `${label}.teeth`);
    if (!Number.isInteger(teeth) || teeth < 6 || teeth > 64) throw new Error(`${label}.teeth is outside the supported range`);
    const toothSize = finiteNumber(definition.toothSize, `${label}.toothSize`);
    if (toothSize <= 0) throw new Error(`${label}.toothSize must be positive`);
    if (definition.toothWidth !== undefined) {
      const toothWidth = finiteNumber(definition.toothWidth, `${label}.toothWidth`);
      if (toothWidth <= 0) throw new Error(`${label}.toothWidth must be positive`);
    }
    if (definition.centerHoleSize !== undefined) {
      const centerHoleSize = finiteNumber(definition.centerHoleSize, `${label}.centerHoleSize`);
      if (centerHoleSize < 0) throw new Error(`${label}.centerHoleSize cannot be negative`);
    }
    if (!["spur", "helical", "bevel"].includes(definition.gearType as string)) throw new Error(`${label}.gearType is invalid`);
    if (definition.helixAngle !== undefined) {
      const helixAngle = finiteNumber(definition.helixAngle, `${label}.helixAngle`);
      if (helixAngle < -45 || helixAngle > 45) throw new Error(`${label}.helixAngle is outside the supported range`);
    }
    if (definition.helixQuality !== undefined) {
      const helixQuality = finiteNumber(definition.helixQuality, `${label}.helixQuality`);
      if (!Number.isInteger(helixQuality) || helixQuality < 4 || helixQuality > 32) {
        throw new Error(`${label}.helixQuality is outside the supported range`);
      }
    }
  }
  if (["screw", "nut"].includes(kind) || kind === "cylinder" && definition.threadMode !== undefined) {
    if (!["none", "external", "internal"].includes(definition.threadMode as string)) throw new Error(`${label}.threadMode is invalid`);
    if (definition.threadFamily !== undefined && !["metric", "unc", "unf", "custom"].includes(definition.threadFamily as string)) throw new Error(`${label}.threadFamily is invalid`);
    if (definition.threadPreset !== undefined) stringValue(definition.threadPreset, `${label}.threadPreset`);
    if (definition.threadPitch !== undefined && finiteNumber(definition.threadPitch, `${label}.threadPitch`) <= 0) throw new Error(`${label}.threadPitch must be positive`);
    if (definition.threadDepth !== undefined && finiteNumber(definition.threadDepth, `${label}.threadDepth`) < 0) throw new Error(`${label}.threadDepth cannot be negative`);
    if (definition.threadHandedness !== undefined && !["right", "left"].includes(definition.threadHandedness as string)) throw new Error(`${label}.threadHandedness is invalid`);
    if (definition.threadQuality !== undefined) {
      const quality = finiteNumber(definition.threadQuality, `${label}.threadQuality`);
      if (!Number.isInteger(quality) || quality < 12 || quality > 96) throw new Error(`${label}.threadQuality is outside the supported range`);
    }
  }
  if (["nut", "washer"].includes(kind) || kind === "cylinder" && definition.threadMode === "internal") {
    if (finiteNumber(definition.boreDiameter, `${label}.boreDiameter`) <= 0) throw new Error(`${label}.boreDiameter must be positive`);
  }
  if (kind === "screw") {
    if (finiteNumber(definition.shaftDiameter, `${label}.shaftDiameter`) <= 0) throw new Error(`${label}.shaftDiameter must be positive`);
    if (finiteNumber(definition.headHeight, `${label}.headHeight`) <= 0) throw new Error(`${label}.headHeight must be positive`);
  }
  return id;
}

function validateFeatureGraph(features: unknown, activeObjectIds: Set<string>) {
  if (!Array.isArray(features) || features.length > SKF_LIMITS.features) throw new Error("features is invalid or too large");
  const byId = new Map<string, Record<string, unknown>>();
  features.forEach((rawFeature, index) => {
    const feature = objectRecord(rawFeature, `features[${index}]`);
    const id = stringValue(feature.id, `features[${index}].id`);
    if (byId.has(id)) throw new Error(`Duplicate feature ID '${id}'`);
    const type = stringValue(feature.type, `features[${index}].type`);
    if (!FEATURE_TYPES.has(type)) throw new Error(`Unknown operation type '${type}'`);
    const output = stringValue(feature.outputObjectId, `features[${index}].outputObjectId`);
    if (!activeObjectIds.has(output)) throw new Error(`Feature '${id}' references missing output object '${output}'`);
    stringArray(feature.inputObjectIds, `features[${index}].inputObjectIds`).forEach((input) => {
      if (!activeObjectIds.has(input)) throw new Error(`Feature '${id}' references missing input object '${input}'`);
    });
    stringArray(feature.dependsOnFeatureIds, `features[${index}].dependsOnFeatureIds`);
    byId.set(id, feature);
  });
  byId.forEach((feature, id) => {
    (feature.dependsOnFeatureIds as string[]).forEach((dependency) => {
      if (!byId.has(dependency)) throw new Error(`Feature '${id}' references missing dependency '${dependency}'`);
    });
  });
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string) => {
    if (visiting.has(id)) throw new Error(`Cyclic feature dependency detected at '${id}'`);
    if (visited.has(id)) return;
    visiting.add(id);
    ((byId.get(id)?.dependsOnFeatureIds as string[] | undefined) ?? []).forEach(visit);
    visiting.delete(id);
    visited.add(id);
  };
  byId.forEach((_feature, id) => visit(id));
}

function lylCompatibilityIssue(definition: Record<string, unknown>, node: SkfShapeNodeV1): string | undefined {
  stringValue(definition.kind, "Layerling shape kind");
  if (!SHAPE_KINDS.has(String(definition.kind))) return `Layerling has unknown shape type '${definition.kind}'`;
  if (["loft", "vase", "flatSpring", "ruler", "tag", "qrCode"].includes(String(definition.kind)) || definition.kind === "spring" && definition.springForm === "flat") return `Layerling '${definition.kind}' generator parameters are not compatible`;
  const unsupported = ["extrudeTwist", "extrudeTopOffsetX", "extrudeTopOffsetZ", "textCurved", "textRadius", "textSize", "textInward", "textFlipped", "topWidth", "topDepth", "transparent",
    "nameTag", "iconTag", "qrCode", "toolInsert", "sbcBoard", "fan", "foldingHandle", "planter", "lampshade", "surfaceTexture", "surfaceTextureLayers", "surfaceTextureMask", "slope", "narrow"];
  const field = unsupported.find((key) => definition[key] !== undefined);
  if (field) return `Layerling object '${node.objectId}' uses unsupported feature '${field}'`;
  if (NATIVE_LYL_KINDS.has(definition.kind as WorkplaneShape["kind"])) {
    if (node.importedMesh || node.cadBrepAssetId || node.edgeTreatmentHistory?.length) return `Layerling modified generator '${node.objectId}' needs retained geometry`;
    try { assertNativeLylCompatible(definition as unknown as WorkplaneShape, "read"); }
    catch (error) { return error instanceof Error ? error.message : "Incompatible Layerling generator"; }
  }
}

function lylMeshDefinition(definition: Record<string, unknown>) {
  const mesh: Record<string, unknown> = { kind: "mesh", name: `${stringValue(definition.name, "Layerling object name")} (LYL geometry only)` };
  for (const field of ["elevation", "rotationX", "rotationZ"]) if (definition[field] !== undefined) finiteNumber(definition[field], `Layerling object ${field}`);
  for (const field of ["mirrorX", "mirrorY", "mirrorZ", "hole", "hidden", "locked"]) {
    if (definition[field] !== undefined && typeof definition[field] !== "boolean") throw new Error(`Layerling object ${field} must be boolean`);
  }
  const tapers = ["taperTopWidth", "taperTopDepth", "taperBottomWidth", "taperBottomDepth", "taperTopScale", "taperBottomScale"];
  for (const field of tapers) if (definition[field] !== undefined && finiteNumber(definition[field], `Layerling object ${field}`) <= 0) throw new Error("Layerling mesh taper must be positive");
  for (const field of ["id", "color", "x", "z", "elevation", "size", "width", "depth", "height", "rotation", "rotationX", "rotationZ", "mirrorX", "mirrorY", "mirrorZ", "hole", "hidden", "locked", "rotationPivot", ...tapers]) {
    if (definition[field] !== undefined) mesh[field] = definition[field];
  }
  return mesh;
}

async function validateDocumentAndAssets(raw: unknown, files: ArchiveFiles, options: ImportSkfOptions = {}) {
  const document = objectRecord(raw, "project.json") as unknown as SkfProjectDocumentV1;
  if (document.schema !== SKF_SCHEMA_ID && document.schema !== LYL_SCHEMA_ID) throw new Error("This file is not a supported Cadverix 3D (.skf) or Layerling project");
  const layerlingProject = document.schema === LYL_SCHEMA_ID;
  if (!Number.isInteger(document.formatVersion)) throw new Error("Cadverix 3D project formatVersion is missing");
  if (document.formatVersion > (layerlingProject ? SKF_DRAWING_FORMAT_VERSION : SKF_PARAMETRIC_FORMAT_VERSION)) {
    throw new Error(`This project uses .skf format ${document.formatVersion}, which requires a newer Cadverix 3D version`);
  }
  if (document.formatVersion < SKF_OLDEST_READABLE_FORMAT_VERSION) {
    throw new Error(`Packaged .skf format ${document.formatVersion} requires migration support that is not available`);
  }
  if (!Number.isInteger(document.minimumReaderVersion) || document.minimumReaderVersion > (layerlingProject ? SKF_DRAWING_FORMAT_VERSION : SKF_PARAMETRIC_FORMAT_VERSION)) {
    throw new Error("This project requires a newer Cadverix 3D reader and was not opened");
  }
  const metadata = objectRecord(document.metadata, "metadata");
  stringValue(metadata.projectName, "metadata.projectName");
  parseIsoTimestamp(metadata.createdAt, "metadata.createdAt");
  parseIsoTimestamp(metadata.modifiedAt, "metadata.modifiedAt");
  if (!Array.isArray(document.assets) || !Array.isArray(document.states) || !Array.isArray(document.history?.entries)) {
    throw new Error("project.json is missing assets, states, or history");
  }
  if (document.states.length === 0 || document.states.length > SKF_LIMITS.states) throw new Error("Project contains an invalid number of states");

  const assetById = new Map<string, SkfAssetRecordV1>();
  const assetPaths = new Set<string>();
  for (let index = 0; index < document.assets.length; index += 1) {
    const asset = document.assets[index];
    const id = stringValue(asset?.id, `assets[${index}].id`);
    if (assetById.has(id)) throw new Error(`Duplicate asset ID '${id}'`);
    if (!asset || !["source", "derived-mesh", "brep", "image", "display-edges"].includes(asset.kind)) throw new Error(`Asset '${id}' has an unknown type`);
    if (!safeArchivePath(asset.path) || assetPaths.has(asset.path)) throw new Error(`Asset '${id}' has an unsafe or duplicate path`);
    assetPaths.add(asset.path);
    const bytes = files[asset.path];
    if (!bytes) throw new Error(`Missing asset '${asset.path}'`);
    if (bytes.byteLength !== asset.byteLength) throw new Error(`Asset '${asset.path}' has an invalid size`);
    const hash = await sha256Hex(bytes);
    if (hash !== asset.sha256) throw new Error(`Asset '${asset.path}' failed its integrity check`);
    if (asset.kind === "source" && !["stl", "3mf", "obj", "svg", "step"].includes(asset.sourceFormat ?? "")) {
      throw new Error(`Source asset '${id}' has an unknown source format`);
    }
    assetById.set(id, asset);
  }

  const stateById = new Map<string, SkfStateV1>();
  const activeObjectIds = new Set<string>();
  const fallbackWarnings = new Map<string, string>();
  const fallbackMeshCounts = new Map<string, number>();
  for (let stateIndex = 0; stateIndex < document.states.length; stateIndex += 1) {
    const state = document.states[stateIndex];
    if (state.electronics !== undefined) {
      if (layerlingProject || document.formatVersion < SKF_HYBRID_FORMAT_VERSION || document.minimumReaderVersion < SKF_HYBRID_FORMAT_VERSION) throw new Error("PCB data requires SKF format and reader version 4");
      state.electronics = parseElectronics(state.electronics);
    }
    const stateId = stringValue(state?.id, `states[${stateIndex}].id`);
    if (stateById.has(stateId)) throw new Error(`Duplicate state ID '${stateId}'`);
    if (!Array.isArray(state.nodes) || state.nodes.length > SKF_LIMITS.objectsPerState) throw new Error(`State '${stateId}' has too many objects`);
    const nodeById = new Map<string, SkfShapeNodeV1>();
    state.nodes.forEach((node, nodeIndex) => {
      const nodeId = stringValue(node?.nodeId, `states[${stateIndex}].nodes[${nodeIndex}].nodeId`);
      if (nodeById.has(nodeId)) throw new Error(`State '${stateId}' contains duplicate node ID '${nodeId}'`);
      let definition = objectRecord(node.definition, `node '${nodeId}'.definition`);
      if (definition.pcbInstance !== undefined) {
        const link = objectRecord(definition.pcbInstance, "PCB instance");
        if (!state.electronics?.boards.some((board) => board.id === link.boardId)) throw new Error("PCB instance references a missing board design");
        stringValue(link.revision, "PCB instance revision");
        if (!Array.isArray(link.originOffset) || link.originOffset.length !== 3) throw new Error("Invalid PCB instance origin");
        link.originOffset.forEach((value, index) => finiteNumber(value, `PCB origin ${index}`));
        if (link.unmodeledComponents !== undefined && (!Number.isInteger(link.unmodeledComponents) || Number(link.unmodeledComponents) < 0 || Number(link.unmodeledComponents) > 2000)) throw new Error("Invalid PCB model-availability count");
      }
      if (layerlingProject) {
        const issue = lylCompatibilityIssue(definition, node);
        if (issue) {
          const unbaked = ["extrudeTwist", "extrudeTopOffsetX", "extrudeTopOffsetZ", "topWidth", "topDepth", "slope", "narrow", "surfaceTexture", "surfaceTextureLayers", "surfaceTextureMask"].find((key) => definition[key] !== undefined && definition[key] !== 0 && definition[key] !== false);
          if (unbaked) throw new Error(`${issue}; '${unbaked}' is not known to be baked into the saved mesh. Export STEP or 3MF from Layerling instead.`);
          const mesh = node.importedMesh;
          const asset = mesh?.meshAssetId ? assetById.get(mesh.meshAssetId) : undefined;
          if (!asset || asset.kind !== "derived-mesh" || node.groupedShapeNodeIds?.length) throw new Error(`${issue}; no standalone saved mesh is available. Export STEP or 3MF from Layerling instead.`);
          if (!options.allowLylMeshFallback) throw new LylMeshFallbackAvailable(issue);
          definition = lylMeshDefinition(definition);
          validateShapeDefinition(definition, `node '${nodeId}'`);
          for (const key of ["baseWidth", "baseDepth", "baseHeight"] as const) {
            if (finiteNumber(mesh![key], `object '${node.objectId}'.${key}`) <= 0) throw new Error("Saved fallback mesh has non-positive base dimensions");
          }
          let count = fallbackMeshCounts.get(asset.id);
          if (count === undefined) {
            const decoded = decodeMeshCache(files[asset.path]);
            if (!decoded.positions.length || decoded.positions.length % 9 || decoded.positions.some((v) => !Number.isFinite(v))
              || decoded.normals && (decoded.normals.length !== decoded.positions.length || decoded.normals.some((v) => !Number.isFinite(v)))) throw new Error("Saved fallback mesh contains invalid triangles or normals");
            count = decoded.positions.length / 9;
            fallbackMeshCounts.set(asset.id, count);
          }
          if (mesh!.triangleCount !== count) throw new Error("Saved fallback mesh triangle count does not match its asset");
          node.definition = definition;
          node.objectType = "imported";
          node.importedMesh = { meshAssetId: asset.id, baseWidth: mesh!.baseWidth, baseDepth: mesh!.baseDepth, baseHeight: mesh!.baseHeight, triangleCount: count, sourceFormat: "json" };
          delete node.cadBrepAssetId;
          delete node.cadDisplayEdgesAssetId;
          fallbackWarnings.set(`${node.objectId}:${String(node.definition.name)}`, `${definition.name}: ${issue}. Saved mesh imported without generator settings.`);
        }
      }
      const objectId = validateShapeDefinition(definition, `node '${nodeId}'`);
      if (layerlingProject && NATIVE_LYL_KINDS.has(definition.kind as WorkplaneShape["kind"])) {
        assertNativeLylCompatible(definition as unknown as WorkplaneShape, "read");
        Object.assign(definition, nativeLylPlacement(definition as unknown as WorkplaneShape));
      }
      if (definition.kind === "sketchProfile" || (definition.sketchFeature as { sketchId?: unknown } | undefined)?.sketchId || (definition.constructionPlane as { kind?: string } | undefined)?.kind === "threePoint") {
        if (layerlingProject || document.formatVersion < SKF_PARAMETRIC_FORMAT_VERSION || document.minimumReaderVersion < SKF_PARAMETRIC_FORMAT_VERSION) throw new Error("Independent sketches require SKF format and reader version 5");
        if (definition.kind === "sketchProfile" && (node.importedMesh || node.cadBrepAssetId || node.groupedShapeNodeIds?.length)) throw new Error("Independent sketches cannot contain solid geometry");
      }
      if (node.objectId !== objectId) throw new Error(`Node '${nodeId}' objectId does not match its shape definition`);
      if (node.importedMesh) {
        const source = node.importedMesh.sourceAssetId ? assetById.get(node.importedMesh.sourceAssetId) : undefined;
        const mesh = node.importedMesh.meshAssetId ? assetById.get(node.importedMesh.meshAssetId) : undefined;
        if (!source && !mesh) throw new Error(`Imported object '${objectId}' is missing its source or mesh asset`);
        if (source && source.kind !== "source" || mesh && mesh.kind !== "derived-mesh") throw new Error(`Imported object '${objectId}' has an invalid asset reference`);
        if (node.importedMesh.brepStepAssetId && assetById.get(node.importedMesh.brepStepAssetId)?.kind !== "brep") throw new Error(`Imported object '${objectId}' has a missing STEP B-Rep asset`);
        ["baseWidth", "baseDepth", "baseHeight", "triangleCount"].forEach((field) => finiteNumber(node.importedMesh?.[field as keyof SkfImportedMeshReferenceV1], `object '${objectId}'.${field}`));
      }
      if (node.cadBrepAssetId && assetById.get(node.cadBrepAssetId)?.kind !== "brep") throw new Error(`Object '${objectId}' has a missing exact B-Rep asset`);
      if (node.cadDisplayEdgesAssetId && assetById.get(node.cadDisplayEdgesAssetId)?.kind !== "display-edges") {
        throw new Error(`Object '${objectId}' has a missing display edge asset`);
      }
      nodeById.set(nodeId, node);
    });
    const roots = stringArray(state.rootNodeIds, `state '${stateId}'.rootNodeIds`);
    const pcbNodes = state.nodes.filter((node) => node.definition.pcbInstance !== undefined);
    if (pcbNodes.length > 128 || pcbNodes.some((node) => !roots.includes(node.nodeId))) throw new Error("PCB references must be root instances, with at most 128 per project state");
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const primaryObjectIds = new Set<string>();
    const walk = (nodeId: string, primary: boolean) => {
      if (visiting.has(nodeId)) throw new Error(`Cyclic group or history reference detected at '${nodeId}'`);
      if (visited.has(`${primary ? "primary" : "history"}:${nodeId}`)) return;
      const node = nodeById.get(nodeId);
      if (!node) throw new Error(`State '${stateId}' references missing node '${nodeId}'`);
      visiting.add(nodeId);
      if (primary) {
        if (primaryObjectIds.has(node.objectId)) throw new Error(`State '${stateId}' contains duplicate object ID '${node.objectId}'`);
        primaryObjectIds.add(node.objectId);
      }
      (node.groupedShapeNodeIds ?? []).forEach((child) => walk(child, primary));
      (node.edgeTreatmentHistory ?? []).forEach((entry) => walk(entry.beforeNodeId, false));
      if (node.sculptSourceNodeId) walk(node.sculptSourceNodeId, false);
      visiting.delete(nodeId);
      visited.add(`${primary ? "primary" : "history"}:${nodeId}`);
    };
    roots.forEach((root) => walk(root, true));
    if (document.formatVersion >= SKF_PARAMETRIC_FORMAT_VERSION) orderedSketchNodes(roots.map((id) => nodeById.get(id)!.definition as WorkplaneShape));
    if (stateId === document.sceneStateId) primaryObjectIds.forEach((id) => activeObjectIds.add(id));
    stateById.set(stateId, state);
  }
  if (!stateById.has(document.sceneStateId)) throw new Error("Active scene state is missing");
  if (!Number.isInteger(document.history.index) || document.history.index < 0 || document.history.index >= document.history.entries.length) {
    throw new Error("Undo history index is invalid");
  }
  document.history.entries.forEach((entry, index) => {
    if (!stateById.has(entry.stateId)) throw new Error(`History entry ${index} references missing state '${entry.stateId}'`);
    stringArray(entry.selectedObjectIds, `history.entries[${index}].selectedObjectIds`);
    if (layerlingProject && (entry as typeof entry & { workplane?: unknown }).workplane !== undefined) {
      throw new Error("This Layerling project contains history-specific workplanes, which this Cadverix 3D version cannot import");
    }
  });
  if (document.history.entries[document.history.index]?.stateId !== document.sceneStateId) throw new Error("Active scene and undo history index do not match");
  validateFeatureGraph(document.features, activeObjectIds);
  const editor = objectRecord(document.editor, "editor");
  const drawing = (editor.workspace as Partial<WorkplaneWorkspaceSettings> | undefined)?.drawing;
  if (drawing !== undefined) {
    if (document.formatVersion < SKF_DRAWING_FORMAT_VERSION || document.minimumReaderVersion < SKF_DRAWING_FORMAT_VERSION) throw new Error("Drawing sheets require SKF format and reader version 3");
    parseDrawingSheet(drawing);
  }
  finiteNumber(editor.placementElevation, "editor.placementElevation");
  for (const fieldName of ["placementWorkplane", "sketchPlacementWorkplane"] as const) {
    if (editor[fieldName] === undefined) continue;
    const workplane = objectRecord(editor[fieldName], `editor.${fieldName}`);
    for (const field of ["origin", "normal", "xAxis", "zAxis"] as const) {
      const coordinates = objectRecord(workplane[field], `editor.${fieldName}.${field}`);
      finiteNumber(coordinates.x, `editor.${fieldName}.${field}.x`);
      finiteNumber(coordinates.y, `editor.${fieldName}.${field}.y`);
      finiteNumber(coordinates.z, `editor.${fieldName}.${field}.z`);
    }
  }
  return { document, assetById, stateById, importWarnings: [...fallbackWarnings.values()] };
}

async function defaultSourceImporter(asset: ProjectAsset) {
  if (asset.sourceFormat === "stl") return importedShapeFromStl(asset.name, exactArrayBuffer(asset.bytes)).importedMesh as NonNullable<WorkplaneShape["importedMesh"]>;
  if (asset.sourceFormat === "3mf") {
    const { importedShapeFrom3mf } = await import("@/lib/threeMf");
    return importedShapeFrom3mf(asset.name, exactArrayBuffer(asset.bytes)).importedMesh as NonNullable<WorkplaneShape["importedMesh"]>;
  }
  if (asset.sourceFormat === "obj") return importedShapeFromObj(asset.name, strFromU8(asset.bytes)).importedMesh as NonNullable<WorkplaneShape["importedMesh"]>;
  if (asset.sourceFormat === "svg") return importedShapeFromSvg(asset.name, strFromU8(asset.bytes)).importedMesh as NonNullable<WorkplaneShape["importedMesh"]>;
  if (asset.sourceFormat === "step") {
    const { importedShapeFromStep } = await import("@/lib/stepImport");
    return (await importedShapeFromStep(asset.name, exactArrayBuffer(asset.bytes))).importedMesh as NonNullable<WorkplaneShape["importedMesh"]>;
  }
  throw new Error("Cadverix 3D cannot reconstruct this source asset format");
}

class RestoredResourceCache {
  readonly meshes = new Map<string, NonNullable<WorkplaneShape["importedMesh"]>>();
  private readonly texts = new Map<string, string>();
  private readonly edges = new Map<string, NonNullable<WorkplaneShape["cadDisplayEdges"]>>();
  readonly yieldIfNeeded = workBudget();

  text(record: SkfAssetRecordV1, files: ArchiveFiles) {
    let value = this.texts.get(record.id);
    if (value === undefined) {
      value = record.kind === "image" ? bytesToDataUrl(files[record.path], record.mediaType) : strFromU8(files[record.path]);
      this.texts.set(record.id, value);
    }
    return value;
  }

  displayEdges(record: SkfAssetRecordV1 | undefined, inline: unknown, files: ArchiveFiles) {
    // V1 stored a fresh copy in each node. Intern those copies during migration
    // so later fingerprints and exports see the same immutable resource.
    const key = record ? record.id : JSON.stringify(inline);
    let edges = this.edges.get(key);
    if (!edges) {
      // Earlier format-2 saves on this branch used JSON edge assets. Accept
      // those alongside the upstream binary representation and inline V1 data.
      const value: unknown = record
        ? record.mediaType === "application/vnd.sketchforge.display-edges+json"
          ? JSON.parse(this.text(record, files))
          : decodeDisplayEdges(files[record.path])
        : inline;
      if (!Array.isArray(value) || value.length > SKF_LIMITS.meshNumbers) throw new Error("Invalid display-edge resource");
      let coordinates = 0;
      for (const edge of value) {
        if (!edge || !Array.isArray(edge.points) || edge.points.length % 3 !== 0) throw new Error("Invalid display-edge points");
        coordinates += edge.points.length;
        if (coordinates > SKF_LIMITS.meshNumbers || edge.points.some((point: unknown) => typeof point !== "number" || !Number.isFinite(point))) {
          throw new Error("Invalid display-edge coordinates");
        }
      }
      edges = value;
      this.edges.set(key, edges);
    }
    return edges;
  }
}

async function restoreShapeFromNode(
  nodeId: string,
  nodeById: Map<string, SkfShapeNodeV1>,
  assetById: Map<string, SkfAssetRecordV1>,
  files: ArchiveFiles,
  runtimeAssetByArchiveId: Map<string, ProjectAsset>,
  sourceMeshCache: Map<string, Promise<NonNullable<WorkplaneShape["importedMesh"]>>>,
  derivedMeshCache: Map<string, ReturnType<typeof decodeMeshCache>>,
  sourceImporter: SkfSourceImporter,
  resources: RestoredResourceCache,
  restoring = new Set<string>(),
): Promise<WorkplaneShape> {
  await resources.yieldIfNeeded();
  if (restoring.has(nodeId)) throw new Error(`Cyclic shape dependency detected at '${nodeId}'`);
  const node = nodeById.get(nodeId);
  if (!node) throw new Error(`Missing shape node '${nodeId}'`);
  restoring.add(nodeId);
  const definition = { ...node.definition } as Record<string, unknown>;
  if (node.cadDisplayEdgesAssetId || definition.cadDisplayEdges !== undefined) {
    definition.cadDisplayEdges = resources.displayEdges(
      node.cadDisplayEdgesAssetId ? assetById.get(node.cadDisplayEdgesAssetId) : undefined, definition.cadDisplayEdges, files,
    );
  }
  const serializedPlate = definition.imagePlate as (Record<string, unknown> & { assetId?: string }) | undefined;
  if (serializedPlate?.assetId) {
    const record = assetById.get(serializedPlate.assetId);
    if (!record || record.kind !== "image") throw new Error(`Object '${node.objectId}' has a missing image asset`);
    const { assetId: _assetId, ...plate } = serializedPlate;
    definition.imagePlate = { ...plate, dataUrl: resources.text(record, files) };
  }
  const serializedProfile = definition.sketchProfile as (Record<string, unknown> & { images?: Array<Record<string, unknown> & { assetId?: string }> }) | undefined;
  if (serializedProfile?.images) {
    definition.sketchProfile = {
      ...serializedProfile,
      images: serializedProfile.images.map((image) => {
        const record = image.assetId ? assetById.get(image.assetId) : undefined;
        if (!record || record.kind !== "image") throw new Error(`Sketch '${node.objectId}' has a missing image asset`);
        const { assetId: _assetId, ...rest } = image;
        return { ...rest, dataUrl: resources.text(record, files) };
      }),
    };
  }

  let importedMesh: WorkplaneShape["importedMesh"];
  const meshKey = node.importedMesh ? JSON.stringify(node.importedMesh) : undefined;
  if (meshKey && resources.meshes.has(meshKey)) {
    importedMesh = resources.meshes.get(meshKey);
  } else if (node.importedMesh?.sourceAssetId) {
    const sourceAsset = runtimeAssetByArchiveId.get(node.importedMesh.sourceAssetId);
    if (!sourceAsset) throw new Error(`Object '${node.objectId}' is missing its imported source asset`);
    let promise = sourceMeshCache.get(sourceAsset.id);
    if (!promise) {
      promise = sourceImporter(sourceAsset);
      sourceMeshCache.set(sourceAsset.id, promise);
    }
    const regenerated = await promise;
    importedMesh = resources.meshes.get(meshKey!) ?? { ...regenerated, assetId: sourceAsset.id };
  } else if (node.importedMesh?.meshAssetId) {
    const meshRecord = assetById.get(node.importedMesh.meshAssetId);
    if (!meshRecord) throw new Error(`Object '${node.objectId}' is missing its derived mesh`);
    let decoded = derivedMeshCache.get(meshRecord.id);
    if (!decoded) {
      decoded = decodeMeshCache(files[meshRecord.path]);
      derivedMeshCache.set(meshRecord.id, decoded);
    }
    const brepRecord = node.importedMesh.brepStepAssetId ? assetById.get(node.importedMesh.brepStepAssetId) : undefined;
    importedMesh = {
      ...decoded,
      baseWidth: node.importedMesh.baseWidth,
      baseDepth: node.importedMesh.baseDepth,
      baseHeight: node.importedMesh.baseHeight,
      triangleCount: node.importedMesh.triangleCount,
      sourceFormat: node.importedMesh.sourceFormat,
      ...(brepRecord ? { brepStep: resources.text(brepRecord, files) } : {}),
    };
  }
  if (meshKey && importedMesh) resources.meshes.set(meshKey, importedMesh);

  const groupedShapes = node.groupedShapeNodeIds?.length
    ? await Promise.all(node.groupedShapeNodeIds.map((childId) => restoreShapeFromNode(childId, nodeById, assetById, files, runtimeAssetByArchiveId, sourceMeshCache, derivedMeshCache, sourceImporter, resources, new Set(restoring))))
    : undefined;
  const edgeTreatmentHistory = node.edgeTreatmentHistory?.length
    ? await Promise.all(node.edgeTreatmentHistory.map(async (entry) => ({
        id: entry.id,
        createdAt: entry.createdAt,
        feature: entry.feature as NonNullable<WorkplaneShape["edgeTreatmentHistory"]>[number]["feature"],
        before: await restoreShapeFromNode(entry.beforeNodeId, nodeById, assetById, files, runtimeAssetByArchiveId, sourceMeshCache, derivedMeshCache, sourceImporter, resources, new Set(restoring)),
        ...(entry.appliedFrame ? { appliedFrame: entry.appliedFrame as NonNullable<WorkplaneShape["edgeTreatmentHistory"]>[number]["appliedFrame"] } : {}),
      })))
    : undefined;
  const sculptSource = node.sculptSourceNodeId
    ? await restoreShapeFromNode(node.sculptSourceNodeId, nodeById, assetById, files, runtimeAssetByArchiveId, sourceMeshCache, derivedMeshCache, sourceImporter, resources, new Set(restoring))
    : undefined;
  const cadBrepRecord = node.cadBrepAssetId ? assetById.get(node.cadBrepAssetId) : undefined;
  restoring.delete(nodeId);
  return canonicalizeShape({
    ...(definition as WorkplaneShape),
    ...(importedMesh ? { importedMesh } : {}),
    ...(groupedShapes ? { groupedShapes } : {}),
    ...(edgeTreatmentHistory ? { edgeTreatmentHistory } : {}),
    ...(sculptSource ? { sculptSource } : {}),
    ...(cadBrepRecord ? { cadBrep: resources.text(cadBrepRecord, files) } : {}),
  });
}

async function restoreV1(document: SkfProjectDocumentV1, assetById: Map<string, SkfAssetRecordV1>, stateById: Map<string, SkfStateV1>, files: ArchiveFiles, options: ImportSkfOptions) {
  const runtimeAssetByArchiveId = new Map<string, ProjectAsset>();
  for (const record of document.assets.filter((asset) => asset.kind === "source")) {
    const bytes = new Uint8Array(files[record.path]);
    const asset: ProjectAsset = normalizeProjectAsset({
      id: record.id,
      name: record.fileName ?? `Imported ${record.sourceFormat?.toUpperCase() ?? "asset"}`,
      mediaType: record.mediaType,
      sourceFormat: record.sourceFormat as ProjectAssetSourceFormat,
      bytes,
      byteLength: bytes.byteLength,
      sha256: record.sha256,
    });
    runtimeAssetByArchiveId.set(record.id, asset);
  }
  const sourceMeshCache = new Map<string, Promise<NonNullable<WorkplaneShape["importedMesh"]>>>();
  const derivedMeshCache = new Map<string, ReturnType<typeof decodeMeshCache>>();
  const sourceImporter = options.sourceImporter ?? defaultSourceImporter;
  const resources = new RestoredResourceCache();
  const restoredStates = new Map<string, WorkplaneShape[]>();
  const restoredNotes = new Map<string, WorkplaneNote[]>();
  for (const state of document.states) {
    const nodeById = new Map(state.nodes.map((node) => [node.nodeId, node]));
    const shapes = await Promise.all(state.rootNodeIds.map((nodeId) => restoreShapeFromNode(
      nodeId,
      nodeById,
      assetById,
      files,
      runtimeAssetByArchiveId,
      sourceMeshCache,
      derivedMeshCache,
      sourceImporter,
      resources,
    )));
    restoredStates.set(state.id, shapes);
    restoredNotes.set(state.id, normalizeNotes(state.notes));
  }
  const history = document.history.entries.map((entry) => editorHistoryEntry(
    restoredStates.get(entry.stateId) ?? [],
    entry.selectedObjectIds,
    restoredNotes.get(entry.stateId) ?? [],
    stateById.get(entry.stateId)?.electronics,
  ));
  const shapes = restoredStates.get(document.sceneStateId) ?? [];
  const notes = restoredNotes.get(document.sceneStateId) ?? [];
  const hydrated = hydrateEditorHistoryState(shapes, history, document.history.index, "unlimited", notes);
  if (hydrated.entries.length !== history.length || hydrated.index !== document.history.index) throw new Error("Undo history could not be restored without data loss");
  return {
    sourceProjectId: document.metadata.projectId,
    projectName: document.metadata.projectName,
    createdAt: parseIsoTimestamp(document.metadata.createdAt, "metadata.createdAt"),
    modifiedAt: parseIsoTimestamp(document.metadata.modifiedAt, "metadata.modifiedAt"),
    shapes: hydrated.entries[hydrated.index]?.shapes ?? shapes,
    notes: hydrated.entries[hydrated.index]?.notes ?? notes,
    history: hydrated.entries,
    historyIndex: hydrated.index,
    assets: [...runtimeAssetByArchiveId.values()],
    workspace: normalizeWorkspaceSettings(document.editor.workspace),
    snapGrid: normalizeSnapGrid(document.editor.snapGrid),
    placementElevation: document.editor.placementElevation,
    placementWorkplane: normalizePlacementWorkplane(document.editor.placementWorkplane, document.editor.placementElevation),
    sketchPlacementWorkplane: normalizePlacementWorkplane(document.editor.sketchPlacementWorkplane),
    ...(document.formatVersion < SKF_FORMAT_VERSION ? { migratedFromVersion: document.formatVersion } : {}),
  } satisfies SkfRestoredProject;
}

function migrateV0(raw: Record<string, unknown>): SkfRestoredProject {
  const project = objectRecord(raw.project, "project");
  const shapes = Array.isArray(raw.shapes) ? raw.shapes as WorkplaneShape[] : [];
  assertUniqueRuntimeObjectIds(shapes, "Legacy project");
  shapes.forEach((shape, index) => validateLegacyRuntimeShape(shape, `shapes[${index}]`));
  const historyRaw = Array.isArray(raw.history) ? raw.history as EditorHistoryEntry[] : undefined;
  const requestedIndex = typeof raw.historyIndex === "number" ? raw.historyIndex : undefined;
  const notes = notesForHistoryIndex(historyRaw, requestedIndex);
  const hydrated = hydrateEditorHistoryState(shapes.map(canonicalizeShape), historyRaw, requestedIndex, "unlimited", notes);
  const now = Date.now();
  return {
    sourceProjectId: typeof project.id === "string" ? project.id : undefined,
    projectName: typeof project.name === "string" && project.name.trim() ? project.name : "Imported Cadverix 3D project",
    createdAt: safeTimestamp(typeof project.createdAt === "number" ? project.createdAt : now, now),
    modifiedAt: safeTimestamp(typeof project.modifiedAt === "number" ? project.modifiedAt : now, now),
    shapes: hydrated.entries[hydrated.index]?.shapes ?? shapes,
    notes: hydrated.entries[hydrated.index]?.notes ?? notes,
    history: hydrated.entries,
    historyIndex: hydrated.index,
    assets: [],
    workspace: normalizeWorkspaceSettings(raw.workspace),
    snapGrid: normalizeSnapGrid(raw.snapGrid),
    placementElevation: typeof raw.placementElevation === "number" && Number.isFinite(raw.placementElevation) ? raw.placementElevation : 0,
    placementWorkplane: normalizePlacementWorkplane(
      raw.placementWorkplane,
      typeof raw.placementElevation === "number" && Number.isFinite(raw.placementElevation) ? raw.placementElevation : 0,
    ),
    sketchPlacementWorkplane: normalizePlacementWorkplane(raw.sketchPlacementWorkplane),
    migratedFromVersion: 0,
  };
}

function validateLegacyRuntimeShape(shape: WorkplaneShape, label: string) {
  const definition = { ...shape } as Record<string, unknown>;
  const importedMesh = definition.importedMesh;
  const groupedShapes = definition.groupedShapes;
  const edgeHistory = definition.edgeTreatmentHistory;
  const cadBrep = definition.cadBrep;
  delete definition.importedMesh;
  delete definition.groupedShapes;
  delete definition.edgeTreatmentHistory;
  delete definition.cadBrep;
  validateShapeDefinition(definition, label);
  if (importedMesh) {
    const mesh = objectRecord(importedMesh, `${label}.importedMesh`);
    if (!Array.isArray(mesh.positions) || mesh.positions.length > SKF_LIMITS.meshNumbers || mesh.positions.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
      throw new Error(`${label}.importedMesh has invalid positions`);
    }
  }
  if (Array.isArray(groupedShapes)) groupedShapes.forEach((child, index) => validateLegacyRuntimeShape(child as WorkplaneShape, `${label}.groupedShapes[${index}]`));
  if (Array.isArray(edgeHistory)) edgeHistory.forEach((entry, index) => validateLegacyRuntimeShape((entry as { before: WorkplaneShape }).before, `${label}.edgeTreatmentHistory[${index}].before`));
  if (cadBrep !== undefined && typeof cadBrep !== "string") throw new Error(`${label}.cadBrep is invalid`);
}

function skfInputBytes(input: ArrayBuffer | Uint8Array) {
  const bytes = input instanceof Uint8Array ? new Uint8Array(input) : new Uint8Array(input.slice(0));
  if (!bytes.byteLength) throw new Error(".skf file is empty");
  return bytes;
}

async function readPackagedSkf(bytes: Uint8Array, options: ImportSkfOptions = {}) {
  inspectZipBeforeExpansion(bytes);
  let files: ArchiveFiles;
  try {
    files = await unzipAsync(bytes);
  } catch (error) {
    throw new Error(`Could not expand .skf package: ${error instanceof Error ? error.message : "corrupt ZIP data"}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(strFromU8(files["project.json"]));
  } catch {
    throw new Error("project.json is malformed");
  }
  return { files, validated: await validateDocumentAndAssets(raw, files, options) };
}

export async function inspectSkfProjectPackage(input: ArrayBuffer | Uint8Array): Promise<SkfProjectPackageSummary> {
  const bytes = skfInputBytes(input);
  const prefix = strFromU8(bytes.subarray(0, Math.min(bytes.length, 64))).trimStart();
  if (prefix.startsWith("{")) throw new Error("Shared storage accepts packaged .skf files, not legacy JSON projects");
  const { validated } = await readPackagedSkf(bytes);
  return {
    projectName: validated.document.metadata.projectName,
    createdAt: Date.parse(validated.document.metadata.createdAt),
    modifiedAt: Date.parse(validated.document.metadata.modifiedAt),
    formatVersion: validated.document.formatVersion,
  };
}

export async function importSkfProject(input: ArrayBuffer | Uint8Array, options: ImportSkfOptions = {}): Promise<SkfRestoredProject> {
  const bytes = skfInputBytes(input);
  const prefix = strFromU8(bytes.subarray(0, Math.min(bytes.length, 64))).trimStart();
  if (prefix.startsWith("{")) {
    if (bytes.byteLength > SKF_LIMITS.expandedBytes) throw new Error("Legacy .skf JSON exceeds the 1 GB safety limit");
    let raw: unknown;
    try {
      raw = JSON.parse(strFromU8(bytes));
    } catch {
      throw new Error("Legacy .skf JSON is malformed");
    }
    const document = objectRecord(raw, "Legacy .skf project");
    if (document.schema !== SKF_SCHEMA_ID && document.schema !== LYL_SCHEMA_ID) throw new Error("This file is not a supported Cadverix 3D (.skf) or Layerling project");
    if (document.formatVersion === 0) return migrateV0(document);
    if (typeof document.formatVersion === "number" && document.formatVersion > SKF_PARAMETRIC_FORMAT_VERSION) {
      throw new Error(`This project uses .skf format ${document.formatVersion}, which requires a newer Cadverix 3D version`);
    }
    throw new Error("This legacy .skf version is not supported");
  }

  const { files, validated } = await readPackagedSkf(bytes, options);
  const restored = await restoreV1(validated.document, validated.assetById, validated.stateById, files, options);
  return { ...restored, ...(validated.importWarnings.length ? { importWarnings: validated.importWarnings } : {}) };
}
