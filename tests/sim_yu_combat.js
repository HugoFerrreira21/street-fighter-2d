// Simulation headless d'un combat Yu pour voir ce qui se passe
const C = require('../src/constants');
const MOVES = require('../src/moves');
const CHARACTERS = require('../src/characters');
const { FightEngine, emptyInput } = require('../src/engine');

const engine = new FightEngine({ p1Char: 'yu', p2Char: 'sonya' });
console.log('=== COMBAT YU vs SONYA ===');
console.log('P1:', engine.p1.name, 'PV:', engine.p1.health, 'mask:', engine.p1.yuMask);
console.log('P2:', engine.p2.name, 'PV:', engine.p2.health);

// Skip intro
for (let i = 0; i < C.INTRO_FRAMES + 2; i++) engine.step(emptyInput(), emptyInput());
console.log('Phase:', engine.phase);

// Yu tire une flèche (normal)
console.log('\n--- Tir normal (attackA) ---');
engine.p1.x = 300; engine.p2.x = 600;
engine.step({ attackA: true }, {});
for (let i = 0; i < 20; i++) engine.step({}, {});
console.log('Projectiles:', engine.projectiles.map(p => ({ kind: p.kind, mask: p.yuMask, x: Math.round(p.x), vx: p.vx })));
console.log('P1 state:', engine.p1.state, 'move:', engine.p1.currentMove?.id);

// Change de masque
console.log('\n--- Change masque (special+right) ---');
console.log('Mask avant:', engine.p1.yuMask);
engine.step({ special: true, right: true }, {});
for (let i = 0; i < 25; i++) engine.step({}, {});
console.log('Mask après:', engine.p1.yuMask, '(1=wolf)');

// Flèche masquée wolf
console.log('\n--- Special neutre (flèche wolf) ---');
engine.step({ special: true }, {});
for (let i = 0; i < 25; i++) engine.step({}, {});
const arrows = engine.projectiles.filter(p => p.kind.startsWith('arrow'));
console.log('Fleches:', arrows.map(p => ({ kind: p.kind, mask: p.yuMask, unblockable: p.unblockable })));

// Eagle mask + multi-fleches
console.log('\n--- Masque eagle (2x switch) ---');
engine.p1.yuMask = 2;
engine.step({ special: true }, {});
for (let i = 0; i < 25; i++) engine.step({}, {});
const eagleArrows = engine.projectiles.filter(p => p.kind.includes('eagle'));
console.log('Fleches eagle:', eagleArrows.length, eagleArrows.map(p => p.kind));

// Fox mask + illusions
console.log('\n--- Masque fox (illusions) ---');
engine.p1.yuMask = 3;
engine.step({ special: true }, {});
for (let i = 0; i < 25; i++) engine.step({}, {});
const foxArrows = engine.projectiles.filter(p => p.kind.includes('fox'));
console.log('Fleches fox:', foxArrows.map(p => ({ kind: p.kind, isIllusion: p.isIllusion })));

// Super
console.log('\n--- Super (100% jauge) ---');
engine.p1.meter = 100;
engine.step({ super: true }, {});
for (let i = 0; i < 60; i++) engine.step({}, {});
console.log('Super timer:', engine.p1.yuSuperMaskTimer, 'frames restantes');
console.log('Projectiles super:', engine.projectiles.filter(p => p.isSuper).length);

// Test touche flèche wolf (slow)
console.log('\n--- Test slow wolf ---');
const e2 = new FightEngine({ p1Char: 'yu', p2Char: 'ryu' });
for (let i = 0; i < C.INTRO_FRAMES + 2; i++) e2.step(emptyInput(), emptyInput());
e2.p1.x = 300; e2.p2.x = 420;
e2.p1.yuMask = 1; // wolf
e2.step({ special: true }, {});
let slowed = false;
for (let i = 0; i < 80; i++) {
  e2.step({}, {});
  if (e2.p2.yuSlowFrames > 0) { slowed = true; console.log('P2 slowed à frame', i, '- slowFrames:', e2.p2.yuSlowFrames); break; }
}
if (!slowed) console.log('P2 JAMAIS slowed!');

console.log('\n=== FIN SIMULATION ===');
