// Adapted from henmedia/layerling gridWeld.ts, c1ffa83c7177 (AGPL-3.0).
/** Assign first-seen IDs to rounded coordinate triples without allocating string keys. */
export class GridWelder {
  private readonly grid: Float64Array;
  private readonly table: Int32Array;
  private readonly mask: number;
  count = 0;
  added = false;

  constructor(most: number) {
    let capacity = 1;
    while (capacity < most * 2) capacity *= 2;
    this.mask = capacity - 1;
    this.table = new Int32Array(capacity).fill(-1);
    this.grid = new Float64Array(most * 3);
  }

  id(rawX: number, rawY: number, rawZ: number) {
    // String keys treated -0 as 0 and matched NaN to itself.
    const x = rawX + 0, y = rawY + 0, z = rawZ + 0;
    let hash = Math.imul(hashPart(x), 0x9e3779b1);
    hash = Math.imul(hash ^ hashPart(y), 0x85ebca6b);
    hash = Math.imul(hash ^ hashPart(z), 0xc2b2ae35);
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x85ebca6b);
    hash ^= hash >>> 13;
    hash &= this.mask;
    for (;;) {
      const entry = this.table[hash];
      if (entry === -1) {
        if (this.count * 3 >= this.grid.length) throw new Error("Vertex table capacity exceeded");
        const id = this.count++;
        this.table[hash] = id;
        this.grid[id * 3] = x;
        this.grid[id * 3 + 1] = y;
        this.grid[id * 3 + 2] = z;
        this.added = true;
        return id;
      }
      if (sameNumber(this.grid[entry * 3], x) && sameNumber(this.grid[entry * 3 + 1], y) && sameNumber(this.grid[entry * 3 + 2], z)) {
        this.added = false;
        return entry;
      }
      hash = (hash + 1) & this.mask;
    }
  }
}

export function weldFlatOnGrid(positions: ArrayLike<number>, step: number) {
  const total = Math.floor(positions.length / 3);
  const welder = new GridWelder(total);
  const ids = new Int32Array(total);
  for (let i = 0; i < total; i++) {
    ids[i] = welder.id(Math.round(positions[i * 3] / step), Math.round(positions[i * 3 + 1] / step), Math.round(positions[i * 3 + 2] / step));
  }
  return { ids, count: welder.count };
}

function hashPart(value: number) {
  return Number.isNaN(value) ? 0x7fc00000 : (value | 0) ^ ((value / 4294967296) | 0);
}

function sameNumber(a: number, b: number) {
  return a === b || (Number.isNaN(a) && Number.isNaN(b));
}
