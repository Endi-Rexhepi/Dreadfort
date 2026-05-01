// enemies.js
// Enemy class + all stat definitions (regular enemies and bosses).
// Behaviour is a simple state machine: idle → alerted → attacking, with
// a "retreating" sub-state for low-HP mobs and a "preparing" windup for bosses.

const { findPath } = require('./pathfinding');
const { TILE }     = require('./dungeon');

// --- Regular enemy stats ---
// ranged enemies fire projectiles; melee enemies use enemyAttack events.
const ENEMY_DEFS = {
  // Level 1: Upper Cells
  prisonThug: {
    name: 'Prison Thug', hp: 40, speed: 2.0, dmg: 6,
    atkRange: 1.0, detect: 5, cooldown: 1000,
    color: '#886644', size: 0.55, ranged: false, sprite: 'thug',
  },
  corruptGuard: {
    name: 'Corrupt Guard', hp: 60, speed: 2.2, dmg: 10,
    atkRange: 1.2, detect: 6, cooldown: 1200,
    color: '#556677', size: 0.65, ranged: false, sprite: 'guard',
  },

  // Level 2: Barracks
  armoredSoldier: {
    name: 'Armored Soldier', hp: 100, speed: 1.8, dmg: 14,
    atkRange: 1.2, detect: 6, cooldown: 1400,
    color: '#445566', size: 0.72, ranged: false, sprite: 'soldier',
  },
  crossbowman: {
    name: 'Crossbowman', hp: 50, speed: 1.5, dmg: 18,
    atkRange: 7, detect: 8, cooldown: 2200,
    color: '#667755', size: 0.55, ranged: true,
    projSpeed: 7, projColor: '#ffdd88', sprite: 'archer',
  },

  // Level 3: Catacombs
  skeletonWarrior: {
    name: 'Skeleton Warrior', hp: 70, speed: 2.5, dmg: 12,
    atkRange: 1.1, detect: 6, cooldown: 900,
    color: '#ccccaa', size: 0.62, ranged: false, sprite: 'skeleton',
  },
  boneArcher: {
    name: 'Bone Archer', hp: 45, speed: 1.8, dmg: 16,
    atkRange: 8, detect: 9, cooldown: 2000,
    color: '#bbbbaa', size: 0.52, ranged: true,
    projSpeed: 8, projColor: '#aaffaa', sprite: 'boneArcher',
  },

  // Level 4: Forge
  ironGolem: {
    name: 'Iron Golem', hp: 200, speed: 1.0, dmg: 25,
    atkRange: 1.3, detect: 5, cooldown: 2000,
    color: '#778899', size: 0.85, ranged: false, sprite: 'golem',
  },
  forgeImp: {
    name: 'Forge Imp', hp: 35, speed: 3.5, dmg: 10,
    atkRange: 5, detect: 7, cooldown: 1500,
    color: '#ff4400', size: 0.42, ranged: true,
    projSpeed: 9, projColor: '#ff8844', sprite: 'imp',
  },

  // Level 5: The Pit
  direWolf: {
    name: 'Dire Wolf', hp: 65, speed: 4.0, dmg: 14,
    atkRange: 0.9, detect: 7, cooldown: 700,
    color: '#554433', size: 0.6, ranged: false, sprite: 'wolf',
  },
  pitFighter: {
    name: 'Pit Fighter', hp: 110, speed: 2.8, dmg: 18,
    atkRange: 1.2, detect: 6, cooldown: 1000,
    color: '#884422', size: 0.7, ranged: false, sprite: 'pitFighter',
  },

  // Level 6: Sanctum
  darkCultist: {
    name: 'Dark Cultist', hp: 55, speed: 1.6, dmg: 22,
    atkRange: 9, detect: 9, cooldown: 2500,
    color: '#442266', size: 0.58, ranged: true,
    projSpeed: 7, projColor: '#cc44ff', sprite: 'cultist',
  },
  shadowWraith: {
    name: 'Shadow Wraith', hp: 50, speed: 5.0, dmg: 16,
    atkRange: 0.8, detect: 8, cooldown: 600,
    color: '#220033', size: 0.5, ranged: false, sprite: 'wraith',
  },

  // Level 7: The Abyss
  malacharsGuard: {
    name: "Malachar's Guard", hp: 180, speed: 2.5, dmg: 28,
    atkRange: 1.3, detect: 8, cooldown: 1100,
    color: '#1a0033', size: 0.8, ranged: false, sprite: 'abyssGuard',
  },
  shadowDemon: {
    name: 'Shadow Demon', hp: 90, speed: 4.5, dmg: 20,
    atkRange: 7, detect: 10, cooldown: 1800,
    color: '#110022', size: 0.65, ranged: true,
    projSpeed: 10, projColor: '#8800ff', sprite: 'demon',
  },

  // Spawned when certain bosses die (future use)
  smallSlime: {
    name: 'Small Slime', hp: 15, speed: 3.5, dmg: 3,
    atkRange: 0.6, detect: 4, cooldown: 600,
    color: '#66ee66', size: 0.35, ranged: false, sprite: 'slime',
  },
};

// --- Boss stats ---
// phaseTwo kicks in at half HP: adjusts speed, damage, and color.
const BOSS_DEFS = {
  wardenBrutus: {
    name: 'Warden Brutus', hp: 350, speed: 1.8, dmg: 20,
    atkRange: 1.5, detect: 12, cooldown: 1200,
    color: '#8b4513', size: 1.3, ranged: false, sprite: 'bossWarden',
    phaseTwo: { hp: 175, speedMult: 1.5, color: '#cc3300' },
  },
  captainDrex: {
    name: 'Captain Drex', hp: 500, speed: 2.2, dmg: 25,
    atkRange: 6, detect: 14, cooldown: 1800,
    color: '#334455', size: 1.4, ranged: true,
    projSpeed: 8, projColor: '#88aaff', sprite: 'bossDrex',
    phaseTwo: { hp: 250, speedMult: 1.4, dmgMult: 1.5, color: '#112233' },
  },
  boneArchon: {
    name: 'The Bone Archon', hp: 700, speed: 1.5, dmg: 28,
    atkRange: 8, detect: 15, cooldown: 2000,
    color: '#ddddbb', size: 1.6, ranged: true,
    projSpeed: 7, projColor: '#aaffaa', sprite: 'bossBoneArchon',
    phaseTwo: { hp: 350, speedMult: 1.3, dmgMult: 1.6, color: '#aabb88' },
  },
  forgemasterGrimm: {
    name: 'Forgemaster Grimm', hp: 900, speed: 1.2, dmg: 40,
    atkRange: 2.0, detect: 14, cooldown: 1500,
    color: '#556677', size: 1.8, ranged: false, sprite: 'bossGrimm',
    phaseTwo: { hp: 450, speedMult: 1.6, dmgMult: 1.3, color: '#ff4400' },
  },
  beastKing: {
    name: 'The Beast King', hp: 1100, speed: 3.0, dmg: 35,
    atkRange: 1.8, detect: 15, cooldown: 900,
    color: '#664422', size: 1.7, ranged: false, sprite: 'bossBeastKing',
    phaseTwo: { hp: 550, speedMult: 1.5, dmgMult: 1.4, color: '#882200' },
  },
  highCultistVara: {
    name: 'High Cultist Vara', hp: 1300, speed: 2.0, dmg: 45,
    atkRange: 10, detect: 16, cooldown: 2200,
    color: '#660099', size: 1.5, ranged: true,
    projSpeed: 9, projColor: '#ff44ff', sprite: 'bossVara',
    phaseTwo: { hp: 650, speedMult: 1.2, dmgMult: 1.8, color: '#220044' },
  },
  harkonMalachar: {
    name: 'Lord Harkon & Malachar', hp: 2000, speed: 2.5, dmg: 55,
    atkRange: 12, detect: 20, cooldown: 1800,
    color: '#110022', size: 2.0, ranged: true,
    projSpeed: 11, projColor: '#ff00ff', sprite: 'bossFinal',
    phaseTwo: { hp: 1000, speedMult: 1.4, dmgMult: 2.0, color: '#000000' },
  },
};

let nextId = 1;

class Enemy {
  constructor(x, y, type, level, isBoss) {
    this.id     = nextId++;
    this.x      = x;
    this.y      = y;
    this.type   = type;
    this.isBoss = !!isBoss;
    this.level  = level;

    const def = isBoss ? BOSS_DEFS[type] : ENEMY_DEFS[type];
    if (!def) throw new Error(`Unknown enemy type: ${type}`);

    this.name      = def.name;
    this.hp        = def.hp;
    this.maxHp     = def.hp;
    this.speed     = def.speed;
    this.dmg       = def.dmg;
    this.atkRange  = def.atkRange;
    this.detect    = def.detect;
    this.cooldown  = def.cooldown;
    this.color     = def.color;
    this.size      = def.size;
    this.ranged    = !!def.ranged;
    this.projSpeed = def.projSpeed || 0;
    this.projColor = def.projColor || '#fff';
    this.sprite    = def.sprite    || 'basic';
    this.phaseTwo  = def.phaseTwo  || null;
    this.inPhaseTwo = false;

    // State machine
    this.state    = 'idle';
    this.targetId = null;

    // Patrol state
    this.patrolX   = x;
    this.patrolY   = y;
    this.patrolDir = Math.random() > 0.5 ? 1 : -1;
    this.patrolTimer = 0;
    // Bounds are calculated lazily on the first _patrol() call once we have the map
    this.patrolLimitL    = 2.5;
    this.patrolLimitR    = 2.5;
    this.patrolBoundsInit = false;

    // Pathfinding state
    this.path         = [];
    this.pathIdx      = 0;
    this.pathTimer    = 0;
    this.pathInterval = isBoss ? 300 : 500; // bosses recalculate paths more often

    this.lastAtk   = 0;
    this.hitFlash  = 0;
    this.stunUntil = 0;
    this.alive     = true;

    // Boss-specific: the "preparing" state adds a visible windup before each strike
    this.preparingUntil  = 0;    // timestamp when the windup ends
    this.preparingTarget = null; // player ID we committed to hitting
    this.preparingDanger = null; // {x, y, r} sent to the client to draw the danger circle
  }

  update(dt, map, players, allEnemies) {
    if (!this.alive) return null;
    if (this.hitFlash > 0) this.hitFlash -= dt;

    const now = Date.now();
    if (now < this.stunUntil) return null;

    // Phase 2 transition — fires exactly once when HP crosses the threshold
    if (this.phaseTwo && !this.inPhaseTwo && this.hp <= this.phaseTwo.hp) {
      this.inPhaseTwo = true;
      this.speed *= this.phaseTwo.speedMult || 1;
      if (this.phaseTwo.dmgMult) this.dmg = Math.floor(this.dmg * this.phaseTwo.dmgMult);
      if (this.phaseTwo.color)   this.color = this.phaseTwo.color;
      return { type: 'phaseTwo', enemyId: this.id, name: this.name };
    }

    // Find the closest living player
    let nearest  = null;
    let nearDist = Infinity;
    for (const p of players) {
      if (!p.alive) continue;
      const d = Math.sqrt((p.x - this.x) ** 2 + (p.y - this.y) ** 2);
      if (d < nearDist) { nearDist = d; nearest = p; }
    }

    // Low-HP retreat — regular enemies back off briefly instead of charging to their death
    if (!this.isBoss && nearest && this.hp / this.maxHp < 0.2 && this.state !== 'retreating') {
      this.state = 'retreating';
      this.retreatUntil = now + 1400;
    }

    if (this.state === 'retreating') {
      if (!nearest || now > this.retreatUntil || nearDist > this.detect) {
        this.state = nearest ? 'alerted' : 'idle';
      } else {
        this._backOff(dt, map, nearest);
        return null;
      }
    }

    // Boss windup — the boss freezes in place while "preparing", giving the player
    // time to dodge before the hit actually resolves
    if (this.state === 'preparing') {
      if (now >= this.preparingUntil) {
        const target = players.find(p => p.id === this.preparingTarget && p.alive) || nearest;
        this.state = 'attacking';
        this.preparingTarget = null;
        this.preparingDanger = null;

        if (target) {
          const tdx   = target.x - this.x;
          const tdy   = target.y - this.y;
          const tDist = Math.sqrt(tdx * tdx + tdy * tdy);
          if (tDist <= this.atkRange * 1.4) {
            this.lastAtk = now;
            return this._attackResolved(target, now);
          }
        }
      }
      // Stay frozen while charging
      return null;
    }

    // Main state machine
    switch (this.state) {
      case 'idle':
        if (nearest && nearDist <= this.detect) {
          this.state    = 'alerted';
          this.targetId = nearest.id;
        } else {
          this._patrol(dt, map);
        }
        break;

      case 'alerted':
        if (!nearest || nearDist > this.detect * 2.2) {
          this.state    = 'idle';
          this.targetId = null;
          this.path     = [];
        } else if (nearDist <= this.atkRange) {
          this.state    = 'attacking';
          this.targetId = nearest.id;
        } else {
          this.targetId = nearest.id;
          this._chase(dt, map, nearest, allEnemies);
        }
        break;

      case 'attacking':
        if (!nearest || !nearest.alive) {
          this.state    = 'idle';
          this.targetId = null;
        } else if (nearDist > this.atkRange * 1.4) {
          this.state = 'alerted';
        } else {
          // Ranged enemies try to keep their distance
          if (this.ranged && nearDist < 2.5) this._backOff(dt, map, nearest);

          // Boss attacks always go through the "preparing" windup
          if (this.isBoss && (now - this.lastAtk) >= this.cooldown) {
            this.state           = 'preparing';
            this.preparingUntil  = now + 450;
            this.preparingTarget = nearest.id;
            this.preparingDanger = { x: nearest.x, y: nearest.y, r: this.atkRange };
            return null;
          }

          return this._attack(nearest, now);
        }
        break;
    }

    return null;
  }

  // Resolves the hit that was committed to during the "preparing" state.
  // Shares the same return shape as _attack() but skips the cooldown check.
  _attackResolved(player, now) {
    if (this.ranged) {
      const dx = player.x - this.x;
      const dy = player.y - this.y;
      const d  = Math.sqrt(dx * dx + dy * dy) || 1;
      return {
        type: 'spawnProjectile', enemyId: this.id,
        x: this.x, y: this.y,
        vx: (dx / d) * this.projSpeed,
        vy: (dy / d) * this.projSpeed,
        damage: this.dmg, color: this.projColor,
      };
    }
    return { type: 'enemyAttack', enemyId: this.id, playerId: player.id, damage: this.dmg };
  }

  _patrol(dt, map) {
    // Calculate walkable bounds on the first call so enemies stay inside their room
    if (!this.patrolBoundsInit && map && map.length) {
      this.patrolBoundsInit = true;
      const sy = Math.floor(this.patrolY);
      const sx = Math.floor(this.patrolX);
      const W  = map[0].length;
      let left = 0, right = 0;

      for (let i = 1; i <= 6; i++) {
        if (sx - i < 0 || !map[sy] || map[sy][sx - i] === TILE.WALL) break;
        left = i;
      }
      for (let i = 1; i <= 6; i++) {
        if (sx + i >= W || !map[sy] || map[sy][sx + i] === TILE.WALL) break;
        right = i;
      }

      // Leave half a tile of buffer so we don't clip into walls
      this.patrolLimitL = Math.max(0.5, left  - 0.5);
      this.patrolLimitR = Math.max(0.5, right - 0.5);
    }

    this.patrolTimer += dt;
    if (this.patrolTimer > 2000 + Math.random() * 2000) {
      this.patrolDir   *= -1;
      this.patrolTimer  = 0;
    }

    const moveX  = this.patrolDir * this.speed * 0.3 * (dt / 1000);
    const nextX  = this.x + moveX;
    const offset = nextX - this.patrolX;
    const limit  = this.patrolDir > 0 ? this.patrolLimitR : this.patrolLimitL;

    if (Math.abs(offset) < limit) {
      const tx = Math.floor(nextX);
      const ty = Math.floor(this.y);
      if (tx >= 0 && tx < map[0].length && ty >= 0 && ty < map.length && map[ty][tx] !== TILE.WALL) {
        this.x = nextX;
      } else {
        this.patrolDir *= -1;
      }
    } else {
      this.patrolDir *= -1;
    }
  }

  _chase(dt, map, player, allEnemies) {
    // Recalculate path periodically rather than every tick
    this.pathTimer += dt;
    if (this.path.length === 0 || this.pathTimer >= this.pathInterval) {
      this.pathTimer = 0;
      const newPath = findPath(
        map,
        Math.floor(this.x), Math.floor(this.y),
        Math.floor(player.x), Math.floor(player.y)
      );
      if (newPath && newPath.length > 0) {
        this.path    = newPath;
        this.pathIdx = 0;
      }
    }

    // Step along the current path
    if (this.path.length > 0 && this.pathIdx < this.path.length) {
      const target = this.path[this.pathIdx];
      const dx     = (target.x + 0.5) - this.x;
      const dy     = (target.y + 0.5) - this.y;
      const d      = Math.sqrt(dx * dx + dy * dy);

      if (d < 0.3) {
        this.pathIdx++;
      } else {
        const moveSpeed = this.speed * (dt / 1000);
        this.x += (dx / d) * moveSpeed;
        this.y += (dy / d) * moveSpeed;
      }
    }

    // Push overlapping enemies apart so they don't stack into a single "super-enemy"
    if (allEnemies) {
      const SEP_RADIUS = 0.85;
      const SEP_FORCE  = 0.018;
      let sepX = 0, sepY = 0;

      for (const other of allEnemies) {
        if (other === this || !other.alive) continue;
        const odx = this.x - other.x;
        const ody = this.y - other.y;
        const od  = Math.sqrt(odx * odx + ody * ody);
        if (od > 0 && od < SEP_RADIUS) {
          const push = (SEP_RADIUS - od) / SEP_RADIUS;
          sepX += (odx / od) * push * SEP_FORCE * (dt / 16);
          sepY += (ody / od) * push * SEP_FORCE * (dt / 16);
        }
      }

      if (sepX !== 0 || sepY !== 0) {
        const nx = this.x + sepX;
        const ny = this.y + sepY;
        const tx = Math.floor(nx);
        const ty = Math.floor(ny);
        if (tx >= 0 && tx < map[0].length && ty >= 0 && ty < map.length && map[ty][tx] !== TILE.WALL) {
          this.x = nx;
          this.y = ny;
        }
      }
    }
  }

  _backOff(dt, map, player) {
    const dx = this.x - player.x;
    const dy = this.y - player.y;
    const d  = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = this.x + (dx / d) * this.speed * 0.4 * (dt / 1000);
    const ny = this.y + (dy / d) * this.speed * 0.4 * (dt / 1000);
    const tx = Math.floor(nx);
    const ty = Math.floor(ny);
    if (tx >= 0 && tx < map[0].length && ty >= 0 && ty < map.length && map[ty][tx] !== TILE.WALL) {
      this.x = nx;
      this.y = ny;
    }
  }

  _attack(player, now) {
    if (now - this.lastAtk < this.cooldown) return null;
    this.lastAtk = now;

    if (this.ranged) {
      const dx = player.x - this.x;
      const dy = player.y - this.y;
      const d  = Math.sqrt(dx * dx + dy * dy) || 1;
      return {
        type: 'spawnProjectile', enemyId: this.id,
        x: this.x, y: this.y,
        vx: (dx / d) * this.projSpeed,
        vy: (dy / d) * this.projSpeed,
        damage: this.dmg, color: this.projColor,
      };
    }

    return { type: 'enemyAttack', enemyId: this.id, playerId: player.id, damage: this.dmg };
  }

  takeDamage(amount, stun) {
    this.hp -= amount;
    this.hitFlash = 180;
    if (stun) this.stunUntil = Date.now() + 1000;
    if (this.hp <= 0) {
      this.alive = false;
      return 'dead';
    }
    return null;
  }

  serialize() {
    return {
      id:         this.id,
      x:          this.x,
      y:          this.y,
      type:       this.type,
      sprite:     this.sprite,
      name:       this.name,
      hp:         this.hp,
      maxHp:      this.maxHp,
      color:      this.color,
      size:       this.size,
      state:      this.state,
      alive:      this.alive,
      hitFlash:   this.hitFlash > 0,
      ranged:     this.ranged,
      isBoss:     this.isBoss,
      inPhaseTwo: this.inPhaseTwo,
      // Used by the client to draw the danger zone circle during boss windup
      preparing:  this.state === 'preparing',
      danger:     this.state === 'preparing' ? this.preparingDanger : null,
    };
  }
}

function createEnemy(spawn, levelNum) {
  return new Enemy(spawn.x, spawn.y, spawn.type, levelNum, false);
}

function createBoss(x, y, bossType, levelNum) {
  return new Enemy(x, y, bossType, levelNum, true);
}

module.exports = { Enemy, createEnemy, createBoss, ENEMY_DEFS, BOSS_DEFS };
