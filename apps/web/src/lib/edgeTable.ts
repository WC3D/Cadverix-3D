// Adapted from henmedia/layerling edgeTable.ts, c1ffa83c7177 (AGPL-3.0).
/** Undirected vertex pairs, with caller-owned data indexed by slot. */
export class EdgeTable {
  readonly capacity: number;
  private readonly mask: number;
  private readonly low: Int32Array;
  private readonly high: Int32Array;
  added = false;

  constructor(edges: number) {
    let capacity = 4;
    while (capacity < edges * 2) capacity *= 2;
    this.capacity = capacity;
    this.mask = capacity - 1;
    this.low = new Int32Array(capacity).fill(-1);
    this.high = new Int32Array(capacity);
  }

  slot(a: number, b: number) {
    const low = Math.min(a, b), high = Math.max(a, b);
    let slot = (Math.imul(low, 73856093) ^ Math.imul(high, 19349663)) & this.mask;
    while (this.low[slot] !== -1 && (this.low[slot] !== low || this.high[slot] !== high)) slot = (slot + 1) & this.mask;
    this.added = this.low[slot] === -1;
    if (this.added) {
      this.low[slot] = low;
      this.high[slot] = high;
    }
    return slot;
  }
}
