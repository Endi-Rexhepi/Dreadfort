// story.js
// All the narrative content, level configs, skill definitions, and potion data.
// Keeping everything in one place makes it easy to tweak numbers and story text
// without digging through the game logic.

// Skills you can earn after killing a boss. Three random ones get offered each time.
const SKILL_POOL = [
  { id: 'titanHeart',     name: "Titan's Heart",    desc: 'Maximum HP +50',                          color: '#ff4444', icon: 'H' },
  { id: 'bladeMaster',    name: 'Blade Master',      desc: 'Attack damage +50%',                      color: '#ffaa00', icon: 'B' },
  { id: 'battleRush',     name: 'Battle Rush',       desc: 'Movement speed +30%',                     color: '#44aaff', icon: 'R' },
  { id: 'ironSkin',       name: 'Iron Skin',         desc: 'Permanent 20% damage reduction',          color: '#aaaaaa', icon: 'S' },
  { id: 'bloodLeech',     name: 'Blood Leech',       desc: 'Attacks restore 15% of damage as HP',     color: '#cc2244', icon: 'V' },
  { id: 'executioner',    name: 'Executioner',       desc: '+60% damage to enemies below 30% HP',     color: '#aa44ff', icon: 'E' },
  { id: 'warBanner',      name: 'War Banner',        desc: 'Nearby allies deal +20% damage',          color: '#ffcc44', icon: 'W' },
  { id: 'secondWind',     name: 'Second Wind',       desc: 'Auto-revive once per level with 30% HP',  color: '#44ffaa', icon: '2' },
  { id: 'arcaneInfusion', name: 'Arcane Infusion',   desc: '25% chance to stun enemies on hit',       color: '#4444ff', icon: 'A' },
  { id: 'berserkerFury',  name: "Berserker's Fury",  desc: 'Attacks hit ALL enemies in range',        color: '#ff6600', icon: 'F' },
];

// The five potion types. duration=0 means it's instant (health potion).
const POTION_TYPES = {
  health: { name: 'Health Draught',  color: '#ff3355', glowColor: '#ff6688', desc: 'Restore 40 HP',             duration: 0,     healAmount: 40  },
  shield: { name: 'Shield Potion',   color: '#3366ff', glowColor: '#6699ff', desc: '50% damage reduction 12s',   duration: 12000, armorMult: 0.5  },
  power:  { name: 'Rage Potion',     color: '#ff8800', glowColor: '#ffaa44', desc: '2x damage for 10s',          duration: 10000, damageMult: 2.0 },
  speed:  { name: 'Swift Potion',    color: '#44ff88', glowColor: '#88ffaa', desc: '1.8x speed for 8s',          duration: 8000,  speedMult: 1.8  },
  rage:   { name: 'Berserker Brew',  color: '#aa00ff', glowColor: '#cc44ff', desc: 'Attack range +100% for 8s',  duration: 8000,  rangeMult: 2.0  },
};

// One entry per floor. enemyTypes maps to keys in ENEMY_DEFS, bossType to BOSS_DEFS.
// enemyDensity and difficulty scale enemy count and strength in dungeon.js.
const LEVELS = [
  {
    number: 1, name: 'The Upper Cells', subtitle: 'Level I',
    description: 'Fresh prisoners. Lazy guards. Torch smoke and rot.\nThis should be manageable.',
    bossName: 'Warden Brutus',
    bossDesc: 'A corrupt warden who grew fat on bribes and cruelty.\nHe carries the master key to every door in the prison.',
    completionText: 'Brutus falls. His keys hit the stone floor.\nThe guards below don\'t know yet.\nMove deeper.',
    enemyTypes: ['prisonThug', 'corruptGuard'],
    bossType: 'wardenBrutus',
    enemyDensity: 0.5, difficulty: 1,
    colors: { floor: '#2a2318', wall: '#1a1510', torch: '#ff6622', accent: '#cc4411' },
  },
  {
    number: 2, name: 'The Barracks', subtitle: 'Level II',
    description: 'The guards live here. Organized. Armed.\nThey\'re expecting trouble — just not from you.',
    bossName: 'Captain Drex',
    bossDesc: 'Elite guard captain. Twenty years of loyal service to Harkon.\nHis longsword has ended thirty lives. Tonight, he adds to the count.',
    completionText: 'Drex\'s last words: "You don\'t know what Harkon promised us."\nYou don\'t need to. Move.',
    enemyTypes: ['armoredSoldier', 'crossbowman'],
    bossType: 'captainDrex',
    enemyDensity: 0.65, difficulty: 2,
    colors: { floor: '#222028', wall: '#161422', torch: '#4466ff', accent: '#2233aa' },
  },
  {
    number: 3, name: 'The Catacombs', subtitle: 'Level III',
    description: 'The old burial grounds beneath the prison.\nSomething has disturbed the dead here.\nThey don\'t rest anymore.',
    bossName: 'The Bone Archon',
    bossDesc: 'A skeleton king risen from a three-century sleep.\nWears a crown of finger bones.\nCommands the dead with a single gesture.',
    completionText: 'The Bone Archon crumbles to dust.\nFor the first time in centuries, the dead of Grimhall are still.',
    enemyTypes: ['skeletonWarrior', 'boneArcher'],
    bossType: 'boneArchon',
    enemyDensity: 0.75, difficulty: 3,
    colors: { floor: '#1e1e16', wall: '#141410', torch: '#88ff44', accent: '#446622' },
  },
  {
    number: 4, name: 'The Forge', subtitle: 'Level IV',
    description: 'Dark iron hammered day and night.\nThe heat is unbearable.\nWhatever they\'re building — it\'s not for human hands.',
    bossName: 'Forgemaster Grimm',
    bossDesc: 'Seven feet of muscle and molten iron.\nGrimm stopped being fully human three years ago\nwhen he fell into his own forge and survived.',
    completionText: 'Grimm\'s hammer falls.\nYou see what they were building — weapons. Thousands.\nFor an army that hasn\'t risen yet.',
    enemyTypes: ['ironGolem', 'forgeImp'],
    bossType: 'forgemasterGrimm',
    enemyDensity: 0.8, difficulty: 4,
    colors: { floor: '#2a1a0a', wall: '#1a0f08', torch: '#ff4400', accent: '#aa2200' },
  },
  {
    number: 5, name: 'The Pit', subtitle: 'Level V',
    description: 'Prisoners fight here for sport.\nThe beasts haven\'t been fed in three days.\nThey\'re hungry.',
    bossName: 'The Beast King',
    bossDesc: 'A former pit champion who drank cursed blood and lost his humanity.\nHe commands the beasts as brothers.\nHe hasn\'t lost in seven years.',
    completionText: 'The Beast King howls his last.\nA caged monk whispers: "Harkon completes the ritual tonight.\nYou must hurry."',
    enemyTypes: ['direWolf', 'pitFighter'],
    bossType: 'beastKing',
    enemyDensity: 0.85, difficulty: 5,
    colors: { floor: '#1a1a0e', wall: '#111108', torch: '#ffaa00', accent: '#886600' },
  },
  {
    number: 6, name: 'The Sanctum', subtitle: 'Level VI',
    description: 'Harkon\'s cultists chant in the dark.\nThe walls pulse with ancient magic.\nThe ritual is almost complete.',
    bossName: 'High Cultist Vara',
    bossDesc: 'Harkon\'s right hand. She gave up her name, her past, and her humanity for power.\nShe\'s nearly as dangerous as Malachar himself.',
    completionText: 'Vara burns. The chanting stops.\nYou see Harkon\'s silhouette descending ahead.\nHe knows you\'re coming.',
    enemyTypes: ['darkCultist', 'shadowWraith'],
    bossType: 'highCultistVara',
    enemyDensity: 0.9, difficulty: 6,
    colors: { floor: '#1a0a2a', wall: '#11071a', torch: '#aa44ff', accent: '#6622aa' },
  },
  {
    number: 7, name: 'The Abyss', subtitle: 'Level VII',
    description: 'The deepest chamber.\nMalachar stirs in his chains.\nHarkon waits at the center of a circle of runes.\nThis ends now.',
    bossName: 'Lord Harkon & Malachar',
    bossDesc: 'Harkon stands at the ritual circle.\nBehind him, Malachar rises from three centuries of chains.\nThey are not separate enemies. They are one purpose.',
    completionText: 'The chains hold. Malachar sleeps again.\nHarkon falls. The runes go dark.\nThe Dreadfort is silent for the first time in three hundred years.',
    enemyTypes: ['malacharsGuard', 'shadowDemon'],
    bossType: 'harkonMalachar',
    enemyDensity: 1.0, difficulty: 7,
    colors: { floor: '#08080f', wall: '#050508', torch: '#4400ff', accent: '#220088' },
  },
];

// Builds the opening story slides based on who's actually playing.
// The accusation text changes depending on party size — solo vs group.
function generateIntro(players) {
  const count = players.length;
  const names = players.map(p => p.username);

  let nameStr;
  if (count === 1)      nameStr = names[0];
  else if (count === 2) nameStr = `${names[0]} and ${names[1]}`;
  else if (count === 3) nameStr = `${names[0]}, ${names[1]}, and ${names[2]}`;
  else                  nameStr = `${names[0]}, ${names[1]}, ${names[2]}, and ${names[3]}`;

  const accusedLine = count === 1
    ? `${names[0]} — knight of the Crimson Order — refused to surrender the sacred shard when Lord Harkon came for it. For loyalty, accused of treason, stripped of blade and armor, thrown into the Dreadfort to be forgotten.`
    : `${nameStr} — knights of the Crimson Order — stood together when Lord Harkon demanded the shards. All of them refused. All of them were accused of treason. All of them were thrown into the Dreadfort.`;

  const awakeStr = count === 1 ? 'But you are not an ordinary prisoner.' : 'But you are not ordinary prisoners.';
  const fightStr = count === 1 ? 'Fight through all seven levels.' : 'Fight through all seven levels together.';

  return [
    {
      title: 'THE DREADFORT',
      text: 'In the kingdom of Valdris, there are two kinds of men.',
      sub: 'Those who hold power. And those consumed by it.',
    },
    {
      title: 'THE PRISON',
      text: 'The Dreadfort. Seven levels carved into Mount Grimhall.',
      sub: 'Built to hold the worst of men — and something far older than men.',
    },
    {
      title: 'THE ANCIENT EVIL',
      text: 'In its deepest chamber, sealed by the Order of the Crimson Shield, sleeps Malachar.',
      sub: 'An ancient dark lord. Bound by chains and blood sacrifice. Sleeping — not dead.',
    },
    {
      title: 'THE BETRAYER',
      text: 'Lord Harkon Vael found Malachar\'s prison twenty years ago.',
      sub: 'He has whispered to it through the stones every night since. He made it a promise:\nfreedom, in exchange for absolute power.',
    },
    {
      title: 'THE ACCUSED',
      text: accusedLine,
      sub: 'That was yesterday.',
    },
    {
      title: 'TODAY',
      text: 'You wake in a cold cell. Torchlight. The smell of rot. Other prisoners watch from the dark.',
      sub: awakeStr,
    },
    {
      title: 'THE MISSION',
      text: `${fightStr} Find Harkon. Stop Malachar.`,
      sub: 'Save the kingdom that threw you away.',
    },
  ];
}

// Short text shown between floors, after the previous boss dies.
// Index corresponds to the level you just completed (so index 0 is never shown).
const LEVEL_BETWEEN_TEXTS = [
  null,
  'The Warden is dead. His keys jingle at your belt.\nThe guards below will know soon.',
  'Captain Drex falls. Deeper still, something old stirs.\nThe stone walls grow colder the further down you go.',
  'The Bone Archon is dust. The dead are still at last.\nYou find scratched into the wall: "Harkon feeds it every night."',
  'The Forgemaster\'s hammer is silent.\nThousands of black-iron weapons — for an army not yet summoned.',
  'The Beast King howls his last. A caged monk whispers:\n"Harkon completes the ritual tonight. You must hurry."',
  'High Cultist Vara burns. The chanting stops.\nYou see Harkon\'s silhouette descending ahead.\nHe knows you\'re coming.',
];

// Final victory screen text, shown line by line.
const VICTORY_TEXT = [
  'The chains hold.',
  'Malachar sleeps again.',
  'Harkon falls.',
  'The runes go dark.',
  '',
  'You climb back through seven levels of silence and stone.',
  'When you emerge from the Dreadfort, dawn breaks over Mount Grimhall.',
  '',
  'You have no proof of what happened below.',
  'Harkon\'s allies still hold power at court.',
  '',
  'But Malachar sleeps.',
  'The kingdom is safe.',
  'For now.',
  '',
  '⚔  THE ORDER OF THE CRIMSON SHIELD ENDURES  ⚔',
];

// Returns 3 random skills from the pool. Called after each boss kill.
function getSkillOptions() {
  const shuffled = [...SKILL_POOL].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, 3);
}

module.exports = { LEVELS, SKILL_POOL, POTION_TYPES, generateIntro, getSkillOptions, LEVEL_BETWEEN_TEXTS, VICTORY_TEXT };
