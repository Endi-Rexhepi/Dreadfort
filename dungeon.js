// dungeon.js
// BSP dungeon generator. Splits the map into a binary tree of rectangular
// "leaves", carves a room into each leaf, then connects siblings with
// L-shaped corridors. Result is a reasonably organic layout every run.

const TILE = { WALL: 0, FLOOR: 1, START: 3, EXIT: 4 };

const MAP_WIDTH  = 80;
const MAP_HEIGHT = 60;

// BSP tuning — play with MIN_LEAF / MAX_ROOM to get bigger or smaller rooms
const MIN_LEAF = 8;
const MAX_ROOM = 14;
const MIN_ROOM = 6;
const CORR     = 2; // corridor width in tiles

class Leaf {
  constructor(x, y, w, h) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.left  = null;
    this.right = null;
    this.room  = null;
  }

  // Tries to split this leaf along a random axis.
  // Returns false if the leaf is already too small to split.
  split() {
    if (this.left || this.right) return false;

    // Bias the split direction toward whichever axis is longer
    let horizontal = Math.random() > 0.5;
    if (this.w > this.h && this.w / this.h >= 1.25) horizontal = false;
    else if (this.h > this.w && this.h / this.w >= 1.25) horizontal = true;

    const maxSplit = (horizontal ? this.h : this.w) - MIN_LEAF;
    if (maxSplit < MIN_LEAF) return false;

    const splitAt = Math.floor(Math.random() * (maxSplit - MIN_LEAF + 1)) + MIN_LEAF;

    if (horizontal) {
      this.left  = new Leaf(this.x, this.y,            this.w, splitAt);
      this.right = new Leaf(this.x, this.y + splitAt,  this.w, this.h - splitAt);
    } else {
      this.left  = new Leaf(this.x,           this.y, splitAt,          this.h);
      this.right = new Leaf(this.x + splitAt, this.y, this.w - splitAt, this.h);
    }

    return true;
  }

  // Recursively creates one room per leaf node (leaf = no children).
  createRooms() {
    if (this.left || this.right) {
      this.left?.createRooms();
      this.right?.createRooms();
      return;
    }

    const rw = rnd(MIN_ROOM, Math.min(this.w - 2, MAX_ROOM));
    const rh = rnd(MIN_ROOM, Math.min(this.h - 2, MAX_ROOM));

    this.room = {
      x: this.x + Math.floor(Math.random() * (this.w - rw - 1)) + 1,
      y: this.y + Math.floor(Math.random() * (this.h - rh - 1)) + 1,
      w: rw,
      h: rh,
    };
  }

  // Returns any room reachable from this leaf (used for corridor connection).
  getRoom() {
    if (this.room) return this.room;
    const l = this.left?.getRoom();
    const r = this.right?.getRoom();
    if (l && r) return Math.random() > 0.5 ? l : r;
    return l || r;
  }
}

function rnd(a, b) {
  return Math.floor(Math.random() * (b - a + 1)) + a;
}

// BFS reachability check — makes sure the exit isn't stranded behind a wall.
// generateDungeon() returns null if this fails so the caller can retry.
function isReachable(map, sx, sy, ex, ey) {
  if (map[sy][sx] === TILE.WALL || map[ey][ex] === TILE.WALL) return false;

  const visited = new Uint8Array(MAP_WIDTH * MAP_HEIGHT);
  const queue = [{ x: sx, y: sy }];
  visited[sy * MAP_WIDTH + sx] = 1;

  while (queue.length) {
    const { x, y } = queue.shift();
    if (x === ex && y === ey) return true;

    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= MAP_WIDTH || ny < 0 || ny >= MAP_HEIGHT) continue;
      if (visited[ny * MAP_WIDTH + nx] || map[ny][nx] === TILE.WALL) continue;
      visited[ny * MAP_WIDTH + nx] = 1;
      queue.push({ x: nx, y: ny });
    }
  }

  return false;
}

function generateDungeon(levelCfg) {
  const map = Array.from({ length: MAP_HEIGHT }, () => Array(MAP_WIDTH).fill(TILE.WALL));

  // BSP split phase — keep splitting until nothing is large enough to split again
  const root = new Leaf(0, 0, MAP_WIDTH, MAP_HEIGHT);
  const leaves = [root];
  let didSplit = true;

  while (didSplit) {
    didSplit = false;
    for (const leaf of [...leaves]) {
      if (!leaf.left && !leaf.right) {
        if (leaf.w > MAX_ROOM + 2 || leaf.h > MAX_ROOM + 2 || Math.random() > 0.25) {
          if (leaf.split()) {
            leaves.push(leaf.left, leaf.right);
            didSplit = true;
          }
        }
      }
    }
  }

  // Room placement
  root.createRooms();
  const rooms = [];
  (function collect(l) {
    if (l.room) rooms.push(l.room);
    if (l.left)  collect(l.left);
    if (l.right) collect(l.right);
  })(root);

  // Carve rooms into the map
  for (const r of rooms) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        if (x > 0 && x < MAP_WIDTH - 1 && y > 0 && y < MAP_HEIGHT - 1) {
          map[y][x] = TILE.FLOOR;
        }
      }
    }
  }

  // Connect sibling rooms with L-shaped corridors
  (function connectAll(l) {
    if (l.left && l.right) {
      const a = l.left.getRoom();
      const b = l.right.getRoom();
      if (a && b) connect(map, a, b);
      connectAll(l.left);
      connectAll(l.right);
    }
  })(root);

  // Pick start (closest to top-left) and exit (farthest from start)
  let startRoom = rooms[0];
  let minDist = Infinity;
  for (const r of rooms) {
    const d = cx(r) + cy(r);
    if (d < minDist) { minDist = d; startRoom = r; }
  }

  const scx = cx(startRoom);
  const scy = cy(startRoom);
  let exitRoom = rooms[rooms.length - 1];
  let maxDist = 0;
  for (const r of rooms) {
    const d = dist(cx(r), cy(r), scx, scy);
    if (d > maxDist) { maxDist = d; exitRoom = r; }
  }

  // Tag each room with a normalised depth value (0 = start, 1 = exit).
  // Used by the enemy spawner to scale enemy density per room.
  for (const r of rooms) {
    r.depth = dist(cx(r), cy(r), scx, scy) / (maxDist || 1);
  }

  const startPos = { x: Math.floor(scx), y: Math.floor(scy) };
  const exitPos  = { x: Math.floor(cx(exitRoom)), y: Math.floor(cy(exitRoom)) };
  map[startPos.y][startPos.x] = TILE.START;
  map[exitPos.y][exitPos.x]   = TILE.EXIT;

  // Enemy spawns — skip the starting room and the immediate safe zone around spawn
  const SAFE_BUFFER = 3; // tiles radius around the player start tile, nothing spawns here
  const inSafeZone  = (x, y) =>
    Math.sqrt((x + 0.5 - startPos.x) ** 2 + (y + 0.5 - startPos.y) ** 2) < SAFE_BUFFER;

  const enemyTypes  = levelCfg?.enemyTypes  || ['prisonThug', 'corruptGuard'];
  const density     = levelCfg?.enemyDensity || 0.5;
  const difficulty  = levelCfg?.difficulty   || 1;
  const enemySpawns = [];

  for (const room of rooms) {
    if (room === startRoom) continue;

    const count = Math.floor(room.depth * difficulty * 3 * density) + (Math.random() < 0.4 ? 1 : 0);

    for (let i = 0; i < count; i++) {
      const type = enemyTypes[Math.floor(Math.random() * enemyTypes.length)];

      // Try up to 6 positions in the room before giving up
      let placed = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        const ex = room.x + 1 + Math.floor(Math.random() * (room.w - 2));
        const ey = room.y + 1 + Math.floor(Math.random() * (room.h - 2));
        if (inSafeZone(ex, ey)) continue;
        placed = { x: ex, y: ey };
        break;
      }

      if (!placed) continue;
      enemySpawns.push({ x: placed.x, y: placed.y, type, roomDepth: room.depth });
    }
  }

  // Potion spawns — one per room, ~35% chance
  const pickupSpawns = [];
  for (const room of rooms) {
    if (room === startRoom) continue;
    if (Math.random() >= 0.35) continue;

    let placed = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      const px = room.x + 1 + Math.floor(Math.random() * (room.w - 2));
      const py = room.y + 1 + Math.floor(Math.random() * (room.h - 2));
      if (inSafeZone(px, py)) continue;
      placed = { x: px, y: py };
      break;
    }

    if (placed) pickupSpawns.push(placed);
  }

  // Bail out if the exit isn't reachable — caller will retry
  if (!isReachable(map, startPos.x, startPos.y, exitPos.x, exitPos.y)) return null;

  return {
    map,
    rooms,
    startPos,
    exitPos,
    enemySpawns,
    pickupSpawns,
    width:  MAP_WIDTH,
    height: MAP_HEIGHT,
  };
}

// Helpers
function cx(r)                        { return r.x + r.w / 2; }
function cy(r)                        { return r.y + r.h / 2; }
function dist(ax, ay, bx, by)        { return Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2); }

function connect(map, a, b) {
  const ax = Math.floor(cx(a)), ay = Math.floor(cy(a));
  const bx = Math.floor(cx(b)), by = Math.floor(cy(b));
  // Randomly pick which bend direction so corridors feel more varied
  if (Math.random() > 0.5) {
    carveH(map, ax, bx, ay);
    carveV(map, ay, by, bx);
  } else {
    carveV(map, ay, by, ax);
    carveH(map, ax, bx, by);
  }
}

function carveH(map, x1, x2, y) {
  for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
    for (let d = 0; d < CORR; d++) {
      const ty = y + d;
      if (inBounds(x, ty) && map[ty][x] === TILE.WALL) map[ty][x] = TILE.FLOOR;
    }
  }
}

function carveV(map, y1, y2, x) {
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
    for (let d = 0; d < CORR; d++) {
      const tx = x + d;
      if (inBounds(tx, y) && map[y][tx] === TILE.WALL) map[y][tx] = TILE.FLOOR;
    }
  }
}

function inBounds(x, y) {
  return x > 0 && x < MAP_WIDTH - 1 && y > 0 && y < MAP_HEIGHT - 1;
}

module.exports = { generateDungeon, TILE, MAP_WIDTH, MAP_HEIGHT };
