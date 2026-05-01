// pathfinding.js
// A* pathfinding used by enemy AI to navigate to the player.
// Uses a min-heap for the open set so we're not doing O(n) array scans every step.

const { TILE } = require('./dungeon');

class MinHeap {
  constructor() {
    this.h = [];
  }

  push(item) {
    this.h.push(item);
    let i = this.h.length - 1;
    // Bubble up
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2);
      if (this.h[parent].f <= this.h[i].f) break;
      [this.h[parent], this.h[i]] = [this.h[i], this.h[parent]];
      i = parent;
    }
  }

  pop() {
    const top  = this.h[0];
    const last = this.h.pop();

    if (this.h.length > 0) {
      this.h[0] = last;
      // Sink down
      let i = 0;
      while (true) {
        let smallest = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < this.h.length && this.h[l].f < this.h[smallest].f) smallest = l;
        if (r < this.h.length && this.h[r].f < this.h[smallest].f) smallest = r;
        if (smallest === i) break;
        [this.h[smallest], this.h[i]] = [this.h[i], this.h[smallest]];
        i = smallest;
      }
    }

    return top;
  }

  get size() { return this.h.length; }
}

// Returns an array of {x, y} tile steps from (sx,sy) to (tx,ty), or [] if unreachable.
// maxSteps caps pathfinding cost — enemies don't need perfect paths across the whole map.
function findPath(map, sx, sy, tx, ty, maxSteps = 500) {
  sx = Math.floor(sx); sy = Math.floor(sy);
  tx = Math.floor(tx); ty = Math.floor(ty);

  if (!map[ty] || !map[sy]) return [];
  if (map[ty][tx] === TILE.WALL) return [];
  if (sx === tx && sy === ty) return [];

  const H = map.length;
  const W = map[0].length;

  const key    = (x, y) => y * W + x;
  const open   = new MinHeap();
  const gScore = new Map();
  const came   = new Map();

  gScore.set(key(sx, sy), 0);
  open.push({ f: 0, x: sx, y: sy });

  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  let steps = 0;

  while (open.size > 0 && steps++ < maxSteps) {
    const cur = open.pop();

    if (cur.x === tx && cur.y === ty) {
      // Reconstruct path
      const path = [];
      let k = key(tx, ty);
      while (came.has(k)) {
        path.unshift({ x: k % W, y: Math.floor(k / W) });
        k = came.get(k);
      }
      return path;
    }

    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      if (map[ny][nx] === TILE.WALL) continue;

      const ng = (gScore.get(key(cur.x, cur.y)) || 0) + 1;
      const nk = key(nx, ny);

      if (ng < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, ng);
        came.set(nk, key(cur.x, cur.y));
        const h = Math.abs(nx - tx) + Math.abs(ny - ty); // Manhattan heuristic
        open.push({ f: ng + h, x: nx, y: ny });
      }
    }
  }

  return []; // no path found within budget
}

module.exports = { findPath };
