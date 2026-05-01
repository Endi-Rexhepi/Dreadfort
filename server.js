// server.js
// Game server for The Dreadfort. Handles sessions, WebSocket connections,
// the main game loop, and all the combat / item / level logic.

const express   = require('express');
const http      = require('http');
const WebSocket = require('ws');
const path      = require('path');
const crypto    = require('crypto');
const os        = require('os');

const { generateDungeon, TILE, MAP_WIDTH, MAP_HEIGHT } = require('./dungeon');
const { createEnemy, createBoss }                      = require('./enemies');
const {
  LEVELS, POTION_TYPES, generateIntro,
  getSkillOptions, LEVEL_BETWEEN_TEXTS, VICTORY_TEXT,
} = require('./story');

const app    = express();
const server = http.createServer(app);
const wss    = new WebSocket.Server({ server });
app.use(express.static(path.join(__dirname, 'public')));

const sessions   = new Map();
const TICK        = 1000 / 20; // 20 Hz
const MAX_PLAYERS = 4;

// Base stats — skills and potions multiply these, never edit them directly
const BASE_SPEED        = 4.5;
const BASE_HEALTH       = 120;
const BASE_DAMAGE       = 18;
const BASE_ATK_RANGE    = 1.5;
const BASE_ATK_COOLDOWN = 400;

const MAX_INVENTORY = 5;

let nextPickupId = 1;
let nextProjId   = 1;

// Mutates a player object in place to apply the chosen skill.
function applySkill(player, skillId) {
  switch (skillId) {
    case 'titanHeart':
      player.maxHealth += 50;
      player.health = Math.min(player.health + 50, player.maxHealth);
      break;
    case 'bladeMaster':
      player.damageMult = (player.damageMult || 1) * 1.5;
      break;
    case 'battleRush':
      player.speedMult = (player.speedMult || 1) * 1.3;
      break;
    case 'ironSkin':
      player.permanentArmor = (player.permanentArmor || 1) * 0.8;
      break;
    case 'bloodLeech':
      player.lifeSteal = true;
      break;
    case 'executioner':
      player.executioner = true;
      break;
    case 'warBanner':
      player.warBanner = true;
      break;
    case 'secondWind':
      player.secondWind     = true;
      player.secondWindUsed = false;
      break;
    case 'arcaneInfusion':
      player.arcaneStun = true;
      break;
    case 'berserkerFury':
      player.berserker = true;
      break;
  }

  if (!player.skills) player.skills = [];
  player.skills.push(skillId);
}

class GameSession {
  constructor(id) {
    this.id           = id;
    this.state        = 'lobby'; // lobby | story | playing | bossDefeated | skillSelect | levelTransition | ended
    this.currentLevel = 0;
    this.dungeon      = null;
    this.players      = new Map();
    this.enemies      = [];
    this.boss         = null;
    this.bossDefeated    = false;
    this.bossKeyPickedUp = false;
    this.projectiles  = [];
    this.pickups      = [];
    this.tickInterval = null;
    this.createdAt    = Date.now();
    this.skillSelectPending = new Set(); // player IDs who haven't chosen a skill yet
    this.storyPanel   = 0;
  }

  addPlayer(ws, username) {
    if (this.players.size >= MAX_PLAYERS) return null;

    const pid = crypto.randomBytes(4).toString('hex');
    const player = {
      id:       pid,
      username: username || `Knight ${this.players.size + 1}`,
      x: 0, y: 0,
      health:    BASE_HEALTH,
      maxHealth: BASE_HEALTH,
      alive: true,
      ws,
      lastAtk:       0,
      lastPotionUsed: 0,
      color: ['#4488ff', '#ff4444', '#44ff88', '#ffaa00'][this.players.size],
      input: { dx: 0, dy: 0, attack: false, usePotion: false },

      // Permanent stat multipliers (from skills)
      damageMult:    1,
      speedMult:     1,
      permanentArmor: 1,

      // Skill flags
      lifeSteal:     false,
      executioner:   false,
      warBanner:     false,
      berserker:     false,
      arcaneStun:    false,
      secondWind:    false,
      secondWindUsed: false,
      skills:        [],

      // Timed buff state
      armorUntil: 0, armorMult:  1,
      powerUntil: 0, powerMult:  1,
      speedUntil: 0, speedBuff:  1,
      rageUntil:  0, rangeMult:  1,

      inventory:    [],
      iframesUntil: 0, // no damage taken before this timestamp
      hasKey:       false,
      skillChoice:  null,
    };

    this.players.set(pid, player);
    ws.playerId  = pid;
    ws.sessionId = this.id;
    return player;
  }

  removePlayer(pid) {
    this.players.delete(pid);
    if (this.players.size === 0) {
      this.stop();
      sessions.delete(this.id);
    }
  }

  startStory() {
    if (this.state !== 'lobby') return;
    this.state = 'story';
    const panels = generateIntro([...this.players.values()]);
    this.broadcast({ type: 'storyStart', panels });
  }

  startLevel(levelIndex) {
    this.currentLevel    = levelIndex;
    this.state           = 'playing';
    this.bossDefeated    = false;
    this.bossKeyPickedUp = false;
    this.enemies     = [];
    this.boss        = null;
    this.projectiles = [];
    this.pickups     = [];

    const levelCfg = LEVELS[levelIndex];

    // Retry generation until we get a layout where start and exit are connected.
    // generateDungeon() returns null on disconnected layouts (rare BSP edge case).
    let dungeon = null;
    for (let attempt = 0; attempt < 10 && !dungeon; attempt++) {
      dungeon = generateDungeon(levelCfg);
    }
    // Last-resort fallbacks if all 10 attempts fail somehow
    if (!dungeon) dungeon = generateDungeon(levelCfg) || generateDungeon(levelCfg);
    this.dungeon = dungeon;

    // Spread players out slightly around the start tile
    let offset = 0;
    for (const p of this.players.values()) {
      p.x = this.dungeon.startPos.x + (offset % 2) - 0.5;
      p.y = this.dungeon.startPos.y + Math.floor(offset / 2) - 0.5;
      p.alive          = true;
      p.health         = p.maxHealth;
      p.hasKey         = false;
      p.secondWindUsed = false;
      p.iframesUntil   = 0;
      offset++;
    }

    // Spawn regular enemies
    for (const sp of this.dungeon.enemySpawns) {
      this.enemies.push(createEnemy(sp, levelIndex + 1));
    }

    // Spawn the boss near the exit
    const bx = this.dungeon.exitPos.x + (Math.random() > 0.5 ? 2 : -2);
    const by = this.dungeon.exitPos.y + (Math.random() > 0.5 ? 2 : -2);
    this.boss = createBoss(Math.floor(bx), Math.floor(by), levelCfg.bossType, levelIndex + 1);

    // Spawn potions from the dungeon's pre-selected pickup positions
    const potionKinds = Object.keys(POTION_TYPES);
    for (const sp of this.dungeon.pickupSpawns) {
      const kind = potionKinds[Math.floor(Math.random() * potionKinds.length)];
      this.pickups.push({
        id: nextPickupId++,
        x: sp.x, y: sp.y,
        kind, alive: true,
        ...POTION_TYPES[kind],
      });
    }

    this.broadcast({
      type: 'levelStart',
      levelIndex,
      levelCfg,
      dungeon: {
        map:      this.dungeon.map,
        width:    this.dungeon.width,
        height:   this.dungeon.height,
        startPos: this.dungeon.startPos,
        exitPos:  this.dungeon.exitPos,
      },
      boss:        this.boss.serialize(),
      betweenText: LEVEL_BETWEEN_TEXTS[levelIndex] || null,
    });

    if (!this.tickInterval) {
      this.tickInterval = setInterval(() => this.tick(), TICK);
    }
  }

  tick() {
    if (this.state !== 'playing') return;

    const dt  = TICK;
    const now = Date.now();
    const map = this.dungeon.map;
    const alivePlayers = [...this.players.values()].filter(p => p.alive);

    // Expire timed buffs
    for (const p of this.players.values()) {
      if (p.armorUntil && now > p.armorUntil) { p.armorMult  = 1; p.armorUntil = 0; }
      if (p.powerUntil && now > p.powerUntil) { p.powerMult  = 1; p.powerUntil = 0; }
      if (p.speedUntil && now > p.speedUntil) { p.speedBuff  = 1; p.speedUntil = 0; }
      if (p.rageUntil  && now > p.rageUntil)  { p.rangeMult  = 1; p.rageUntil  = 0; }
    }

    // War Banner: collect players who are broadcasting the aura
    const bannerPlayers = alivePlayers.filter(p => p.warBanner);

    // --- Player update ---
    for (const p of this.players.values()) {
      if (!p.alive) continue;

      const speed = BASE_SPEED * (p.speedMult || 1) * (p.speedBuff || 1);
      const mx    = p.input.dx * speed * (dt / 1000);
      const my    = p.input.dy * speed * (dt / 1000);

      // Sub-step collision so fast players (Swift Potion etc.) can't clip through walls
      const STEP      = 0.15;
      const totalDist = Math.abs(mx) + Math.abs(my);
      const steps     = Math.max(1, Math.ceil(totalDist / STEP));
      const sx        = mx / steps;
      const sy        = my / steps;

      for (let s = 0; s < steps; s++) {
        if (sx !== 0) {
          const nx = p.x + sx;
          if (this._canMove(nx, p.y, map)) p.x = nx; else break;
        }
        if (sy !== 0) {
          const ny = p.y + sy;
          if (this._canMove(p.x, ny, map)) p.y = ny; else break;
        }
      }

      // Check for level exit (only open after boss key is picked up)
      if (this.bossDefeated && this.bossKeyPickedUp) {
        const ex = this.dungeon.exitPos.x;
        const ey = this.dungeon.exitPos.y;
        if (Math.sqrt((p.x - ex) ** 2 + (p.y - ey) ** 2) < 1.0) {
          this._levelComplete();
          return;
        }
      }

      // Pickup collection
      for (const pk of this.pickups) {
        if (!pk.alive) continue;
        if (Math.sqrt((p.x - pk.x) ** 2 + (p.y - pk.y) ** 2) >= 0.8) continue;

        if (pk.kind === 'bossKey') {
          pk.alive            = false;
          p.hasKey            = true;
          this.bossKeyPickedUp = true;
          this.broadcast({ type: 'keyPickedUp', playerId: p.id, username: p.username });
          continue;
        }

        if (p.inventory.length < MAX_INVENTORY) {
          pk.alive = false;
          p.inventory.push(pk.kind);
          this._sendTo(p, { type: 'potionPickedUp', kind: pk.kind, name: pk.name, inventory: p.inventory });
        }
      }

      // Use potion from inventory (slot index, or 0 if just `true`)
      if (p.input.usePotion !== false && p.input.usePotion !== undefined && p.inventory.length > 0) {
        const slot = typeof p.input.usePotion === 'number' ? p.input.usePotion : 0;
        p.input.usePotion = false;
        if (slot < p.inventory.length) {
          const kind = p.inventory.splice(slot, 1)[0];
          this._applyPotion(p, kind, now);
          this._sendTo(p, { type: 'potionUsed', kind, inventory: p.inventory });
        }
      }

      // Attack
      if (p.input.attack) {
        p.input.attack = false;
        const cooldown = BASE_ATK_COOLDOWN / (p.speedMult || 1);
        if (now - p.lastAtk >= cooldown) {
          p.lastAtk = now;
          this._playerAttack(p, bannerPlayers);
        }
      }
    }

    // --- Enemy update ---
    const allLiving = [
      ...this.enemies,
      ...(this.boss && this.boss.alive ? [this.boss] : []),
    ];

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const ev = e.update(dt, map, alivePlayers, allLiving);
      if (ev) this._handleEnemyEvent(ev, e, alivePlayers, now);
    }
    this.enemies = this.enemies.filter(e => e.alive);

    // --- Boss update ---
    if (this.boss && this.boss.alive) {
      const ev = this.boss.update(dt, map, alivePlayers, allLiving);
      if (ev) {
        if (ev.type === 'phaseTwo') {
          this.broadcast({ type: 'bossPhaseTwo', bossName: this.boss.name });
        } else {
          this._handleEnemyEvent(ev, this.boss, alivePlayers, now);
        }
      }
    } else if (this.boss && !this.boss.alive && !this.bossDefeated) {
      this._bossDefeated();
    }

    // --- Projectile update ---
    // Sub-stepped so fast projectiles don't pass through thin walls
    for (const proj of this.projectiles) {
      if (proj.dead) continue;

      const dxp      = proj.vx * (dt / 1000);
      const dyp      = proj.vy * (dt / 1000);
      const subSteps = Math.max(1, Math.ceil((Math.abs(dxp) + Math.abs(dyp)) / 0.3));
      const stepX    = dxp / subSteps;
      const stepY    = dyp / subSteps;

      let hitWall   = false;
      let hitPlayer = null;

      for (let i = 0; i < subSteps; i++) {
        proj.x += stepX;
        proj.y += stepY;

        const tx = Math.floor(proj.x);
        const ty = Math.floor(proj.y);
        if (tx < 0 || tx >= MAP_WIDTH || ty < 0 || ty >= MAP_HEIGHT || map[ty][tx] === TILE.WALL) {
          hitWall = true;
          break;
        }

        for (const p of this.players.values()) {
          if (!p.alive) continue;
          if (Math.sqrt((p.x - proj.x) ** 2 + (p.y - proj.y) ** 2) < 0.5) {
            hitPlayer = p;
            break;
          }
        }
        if (hitPlayer) break;
      }

      proj.life -= dt;

      if (hitWall) {
        proj.dead = true;
        proj.life = 0;
        this.broadcast({ type: 'projectileHit', x: proj.x, y: proj.y, color: proj.color });
        continue;
      }

      if (hitPlayer) {
        const armorMult = (hitPlayer.armorMult || 1) * (hitPlayer.permanentArmor || 1);
        this._damagePlayer(hitPlayer, proj.damage * armorMult, now);
        proj.dead = true;
        proj.life = 0;
        this.broadcast({ type: 'projectileHit', x: proj.x, y: proj.y, color: proj.color });
      }
    }

    this.projectiles = this.projectiles.filter(p => !p.dead && p.life > 0);
    this.pickups     = this.pickups.filter(p => p.alive);

    // Lose condition: all players dead
    if (!alivePlayers.some(p => p.alive)) {
      this._lose();
      return;
    }

    this._broadcastState();
  }

  _handleEnemyEvent(ev, enemy, players, now) {
    if (ev.type === 'enemyAttack') {
      const target = this.players.get(ev.playerId);
      if (target && target.alive) {
        const armorMult = (target.armorMult || 1) * (target.permanentArmor || 1);
        this._damagePlayer(target, ev.damage * armorMult, now);
      }
    } else if (ev.type === 'spawnProjectile') {
      this.projectiles.push({
        id: nextProjId++,
        x: ev.x, y: ev.y,
        vx: ev.vx, vy: ev.vy,
        damage: ev.damage,
        color:  ev.color,
        life:   4000,
      });
    }
  }

  _damagePlayer(player, amount, now) {
    // Invincibility frames — prevents getting shredded by 5 enemies in one tick
    if (player.iframesUntil && now < player.iframesUntil) return;
    player.iframesUntil = now + 450;

    player.health -= Math.ceil(amount);

    if (player.health <= 0) {
      // Second Wind: auto-revive once per level at 30% HP
      if (player.secondWind && !player.secondWindUsed) {
        player.secondWindUsed = true;
        player.health = Math.floor(player.maxHealth * 0.3);
        this.broadcast({ type: 'secondWind', playerId: player.id, username: player.username });
        return;
      }

      player.health = 0;
      player.alive  = false;
      this._sendTo(player, { type: 'youDied' });
      this.broadcast({ type: 'playerDied', playerId: player.id, username: player.username });
    }
  }

  _playerAttack(player, bannerPlayers) {
    const dmg   = BASE_DAMAGE * (player.damageMult || 1) * (player.powerMult || 1);
    const range = BASE_ATK_RANGE * (player.rangeMult || 1);

    // War Banner: +20% damage if a banner-carrier is within 4 tiles
    const warBonus = bannerPlayers.some(b => {
      const d = Math.sqrt((b.x - player.x) ** 2 + (b.y - player.y) ** 2);
      return d < 4 && b.id !== player.id;
    }) ? 1.2 : 1.0;

    // Berserker's Fury: hit everything in range instead of just the nearest enemy
    const targets = player.berserker
      ? [...this.enemies.filter(e => e.alive), ...(this.boss && this.boss.alive ? [this.boss] : [])]
          .filter(e => Math.sqrt((e.x - player.x) ** 2 + (e.y - player.y) ** 2) <= range)
      : this._findNearestEnemy(player, range);

    let hit = false;
    for (const e of (Array.isArray(targets) ? targets : [targets]).filter(Boolean)) {
      const execMult = (player.executioner && e.hp / e.maxHp < 0.3) ? 1.6 : 1;
      const stun     = player.arcaneStun && Math.random() < 0.25;
      e.takeDamage(Math.ceil(dmg * warBonus * execMult), stun);
      hit = true;

      if (player.lifeSteal) {
        player.health = Math.min(player.maxHealth, player.health + Math.ceil(dmg * 0.15));
      }
    }

    this.broadcast({ type: 'playerAttack', playerId: player.id, x: player.x, y: player.y, hit });
  }

  _findNearestEnemy(player, range) {
    const all = [...this.enemies, ...(this.boss && this.boss.alive ? [this.boss] : [])];
    let nearest  = null;
    let nearDist = Infinity;

    for (const e of all) {
      if (!e.alive) continue;
      const d = Math.sqrt((e.x - player.x) ** 2 + (e.y - player.y) ** 2);
      if (d <= range && d < nearDist) {
        nearDist = d;
        nearest  = e;
      }
    }

    return nearest;
  }

  _applyPotion(player, kind, now) {
    // Small debounce — prevents accidentally consuming multiple potions from one click
    if (now - player.lastPotionUsed < 250) return;
    player.lastPotionUsed = now;

    const def = POTION_TYPES[kind];
    if (!def) return;

    switch (kind) {
      case 'health':
        player.health = Math.min(player.maxHealth, player.health + def.healAmount);
        break;
      case 'shield':
        player.armorMult  = def.armorMult;
        player.armorUntil = now + def.duration;
        break;
      case 'power':
        player.powerMult  = def.damageMult;
        player.powerUntil = now + def.duration;
        break;
      case 'speed':
        player.speedBuff  = def.speedMult;
        player.speedUntil = now + def.duration;
        break;
      case 'rage':
        player.rangeMult = def.rangeMult;
        player.rageUntil = now + def.duration;
        break;
    }

    this.broadcast({ type: 'potionEffect', playerId: player.id, kind, username: player.username });
  }

  _bossDefeated() {
    this.bossDefeated = true;
    const levelCfg = LEVELS[this.currentLevel];

    this.broadcast({
      type:    'bossDefeated',
      bossName: levelCfg.bossName,
      message:  levelCfg.completionText,
    });

    // Drop the dungeon key at the boss's position
    this.pickups.push({
      id: nextPickupId++,
      x: this.boss.x, y: this.boss.y,
      kind: 'bossKey', alive: true,
      name: 'Dungeon Key', color: '#ffdd44',
    });

    // Offer each surviving player a skill choice
    this.skillSelectPending = new Set();
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const options  = getSkillOptions();
      p.skillChoice  = null;
      this._sendTo(p, { type: 'chooseSkill', options });
      this.skillSelectPending.add(p.id);
    }
  }

  _levelComplete() {
    this.state = 'levelTransition';

    if (this.currentLevel >= LEVELS.length - 1) {
      this._win();
    } else {
      this.broadcast({
        type:         'levelComplete',
        nextLevel:    this.currentLevel + 1,
        nextLevelCfg: LEVELS[this.currentLevel + 1],
      });

      // Auto-advance after a short pause so players can read the completion text
      setTimeout(() => {
        if (this.state === 'levelTransition') this.startLevel(this.currentLevel + 1);
      }, 4000);
    }
  }

  _win() {
    this.state = 'ended';
    this.broadcast({ type: 'gameWon', victoryText: VICTORY_TEXT });
    this.stop();
  }

  _lose() {
    // Restart the current level rather than ending the run — keeps skills but
    // resets HP to 60% so it's still a meaningful penalty
    this.state = 'levelTransition';
    this.broadcast({ type: 'levelFailed', level: this.currentLevel + 1 });

    setTimeout(() => {
      if (this.state !== 'levelTransition') return;

      for (const p of this.players.values()) {
        p.alive   = true;
        p.health  = Math.floor(p.maxHealth * 0.6);
        p.armorUntil = 0;
        p.powerUntil = 0;
        p.speedUntil = 0;
        p.rageUntil  = 0;
      }

      this.bossDefeated    = false;
      this.bossKeyPickedUp = false;
      this.exitUnlocked    = false;
      this.startLevel(this.currentLevel);
    }, 3500);
  }

  // Returns true if the given world position is walkable (4-corner AABB against walls)
  _canMove(x, y, map) {
    const r = 0.3;
    const corners = [
      { cx: x - r, cy: y - r },
      { cx: x + r, cy: y - r },
      { cx: x - r, cy: y + r },
      { cx: x + r, cy: y + r },
    ];

    for (const c of corners) {
      const tx = Math.floor(c.cx);
      const ty = Math.floor(c.cy);
      if (tx < 0 || tx >= MAP_WIDTH || ty < 0 || ty >= MAP_HEIGHT || map[ty][tx] === TILE.WALL) {
        return false;
      }
    }

    return true;
  }

  stop() {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  _broadcastState() {
    const now = Date.now();

    const players = [...this.players.values()].map(p => ({
      id:        p.id,
      username:  p.username,
      x:         p.x,
      y:         p.y,
      health:    p.health,
      maxHealth: p.maxHealth,
      alive:     p.alive,
      color:     p.color,
      hasKey:    p.hasKey,
      hasArmor:  p.armorUntil > now,
      hasPower:  p.powerUntil > now,
      hasSpeed:  p.speedUntil > now,
      hasRage:   p.rageUntil  > now,
      skills:    p.skills || [],
      inventory: p.inventory,
    }));

    const enemies     = this.enemies.filter(e => e.alive).map(e => e.serialize());
    const boss        = this.boss ? this.boss.serialize() : null;
    const projectiles = this.projectiles.map(p => ({ id: p.id, x: p.x, y: p.y, vx: p.vx, vy: p.vy, color: p.color }));
    const pickups     = this.pickups.filter(p => p.alive).map(p => ({ id: p.id, x: p.x, y: p.y, kind: p.kind, color: p.color, name: p.name }));

    this.broadcast({
      type: 'state',
      players, enemies, boss, projectiles, pickups,
      bossDefeated:  this.bossDefeated,
      exitUnlocked:  this.bossDefeated && this.bossKeyPickedUp,
    });
  }

  broadcastLobby() {
    const players = [...this.players.values()].map(p => ({ id: p.id, username: p.username, color: p.color }));
    this.broadcast({ type: 'lobbyUpdate', sessionId: this.id, players, maxPlayers: MAX_PLAYERS });
  }

  broadcast(msg) {
    const data = JSON.stringify(msg);
    for (const p of this.players.values()) {
      if (p.ws.readyState === WebSocket.OPEN) p.ws.send(data);
    }
  }

  _sendTo(player, msg) {
    if (player.ws.readyState === WebSocket.OPEN) player.ws.send(JSON.stringify(msg));
  }
}

// --- WebSocket message handling ---
wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {
      case 'createSession': {
        const id = crypto.randomBytes(3).toString('hex');
        const s  = new GameSession(id);
        sessions.set(id, s);
        const p = s.addPlayer(ws, msg.username);
        if (p) {
          ws.send(JSON.stringify({ type: 'sessionCreated', sessionId: id, playerId: p.id }));
          s.broadcastLobby();
        }
        break;
      }

      case 'joinSession': {
        const s = sessions.get(msg.sessionId);
        if (!s) { ws.send(JSON.stringify({ type: 'error', message: 'Session not found.' })); return; }
        if (s.state !== 'lobby') { ws.send(JSON.stringify({ type: 'error', message: 'Game already started.' })); return; }
        const p = s.addPlayer(ws, msg.username);
        if (!p) { ws.send(JSON.stringify({ type: 'error', message: 'Session full.' })); return; }
        ws.send(JSON.stringify({ type: 'sessionJoined', sessionId: s.id, playerId: p.id }));
        s.broadcastLobby();
        break;
      }

      case 'startGame': {
        const s = sessions.get(ws.sessionId);
        if (s && s.state === 'lobby') s.startStory();
        break;
      }

      case 'storyDone': {
        const s = sessions.get(ws.sessionId);
        if (s && s.state === 'story') s.startLevel(0);
        break;
      }

      case 'input': {
        const s = sessions.get(ws.sessionId);
        if (!s) return;
        const p = s.players.get(ws.playerId);
        if (!p || !p.alive) return;
        if (msg.dx !== undefined) p.input.dx = Math.max(-1, Math.min(1, msg.dx));
        if (msg.dy !== undefined) p.input.dy = Math.max(-1, Math.min(1, msg.dy));
        if (msg.attack) p.input.attack = true;
        if (msg.usePotion !== undefined && msg.usePotion !== false) {
          p.input.usePotion = typeof msg.usePotion === 'number' ? msg.usePotion : 0;
        }
        break;
      }

      case 'selectSkill': {
        const s = sessions.get(ws.sessionId);
        if (!s) return;
        const p = s.players.get(ws.playerId);
        if (!p || !s.skillSelectPending.has(p.id)) return;
        applySkill(p, msg.skillId);
        s.skillSelectPending.delete(p.id);
        s.broadcast({ type: 'skillSelected', playerId: p.id, username: p.username, skillId: msg.skillId });
        break;
      }

      case 'restartGame': {
        const s = sessions.get(ws.sessionId);
        if (!s || s.state !== 'ended') return;

        s.state        = 'lobby';
        s.currentLevel = 0;

        for (const p of s.players.values()) {
          p.alive         = true;
          p.health        = BASE_HEALTH;
          p.maxHealth     = BASE_HEALTH;
          p.damageMult    = 1;
          p.speedMult     = 1;
          p.permanentArmor = 1;
          p.lifeSteal     = false;
          p.executioner   = false;
          p.warBanner     = false;
          p.berserker     = false;
          p.arcaneStun    = false;
          p.secondWind    = false;
          p.secondWindUsed = false;
          p.skills        = [];
          p.inventory     = [];
          p.armorUntil    = 0;
          p.powerUntil    = 0;
          p.speedUntil    = 0;
          p.rageUntil     = 0;
        }

        s.broadcastLobby();
        break;
      }
    }
  });

  ws.on('close', () => {
    if (ws.sessionId && ws.playerId) {
      const s = sessions.get(ws.sessionId);
      if (s) {
        s.removePlayer(ws.playerId);
        if (s.players.size > 0) s.broadcastLobby();
      }
    }
  });
});

// Heartbeat — terminates zombie connections that didn't respond to the last ping
setInterval(() => {
  wss.clients.forEach(ws => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

// Clean up sessions that have been empty for over a minute
setInterval(() => {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (s.players.size === 0 && now - s.createdAt > 60000) {
      s.stop();
      sessions.delete(id);
    }
  }
}, 60000);

function getLanIP() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return 'localhost';
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  const ip = getLanIP();
  console.log('\n  ╔══════════════════════════════════════╗');
  console.log('  ║        THE  DREADFORT               ║');
  console.log('  ╚══════════════════════════════════════╝');
  console.log(`  Local:   http://localhost:${PORT}`);
  console.log(`  Network: http://${ip}:${PORT}`);
  console.log('  Share the Network URL with friends!');
  console.log('  ══════════════════════════════════════\n');
});
