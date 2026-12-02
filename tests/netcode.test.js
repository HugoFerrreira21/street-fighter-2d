'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const C = require('../src/constants');
const MOVES = require('../src/moves');
const { FightEngine, emptyInput } = require('../src/engine');
const {
  RollbackSession,
  WebRTCPeerTransport,
  SignalingClient,
  encodeInput,
  decodeInput,
  encodeInputPacketBinary,
  decodeInputPacketBinary,
} = require('../src/netcode');
const { createServer } = require('../tools/signaling_server');

const { PHASE } = C;

function skipIntro(engine) {
  for (let i = 0; i < C.INTRO_FRAMES + 2; i++) {
    if (engine.phase === PHASE.FIGHT) break;
    engine.step(emptyInput(), emptyInput());
  }
  assert.equal(engine.phase, PHASE.FIGHT);
}

function getScriptedPair(frame) {
  // Deterministic non-trivial combat input script covering movement, attacks, jumps, rolls & specials
  const p1 = emptyInput();
  const p2 = emptyInput();

  const phase1 = frame % 40;
  if (phase1 < 10) p1.right = true;
  else if (phase1 === 10) {
    p1.right = true;
    p1.attackA = true;
  } else if (phase1 >= 15 && phase1 < 22) p1.left = true;
  else if (phase1 === 25) {
    p1.dodge = true;
    p1.right = true;
  } else if (phase1 === 32) {
    p1.down = true;
    p1.special = true;
  }

  const phase2 = frame % 35;
  if (phase2 < 8) p2.left = true;
  else if (phase2 === 9) p2.special = true;
  else if (phase2 >= 14 && phase2 < 20) {
    p2.right = true;
    p2.down = true;
  } else if (phase2 === 22) {
    p2.up = true;
    p2.left = true;
  } else if (phase2 === 28) p2.heavy = true;

  return [p1, p2];
}

test('1. Bitmask encodeInput / decodeInput : aller-retour exact sur tous les boutons', () => {
  const sample = Object.assign(emptyInput(), {
    left: true,
    down: true,
    noUpJump: true,
    special: true,
    dodge: true,
    shield: true,
    attackA: true,
  });
  const mask = encodeInput(sample);
  assert.equal(typeof mask, 'number');
  assert.deepEqual(decodeInput(mask), sample);
  assert.deepEqual(decodeInput(0), emptyInput());
});

test('2. saveState() / loadState() : roundtrip exact (moves, projectiles, pinkClouds+ripples, spotlightAnchor, idempotence)', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  engine.p1.x = 220;
  engine.p2.x = 760;

  // Spawn Pink Cloud + ripples (Sonya)
  engine.step({ down: true, special: true }, {});
  for (let i = 0; i < 36; i++) {
    engine.step({ right: true }, {});
  }
  // Now Sonya is free in IDLE inside her Pink Cloud -> trigger Spotlight Grapple while Ryu fires Hadouken
  engine.step({ up: true, noUpJump: true, special: true }, { special: true });
  for (let i = 0; i < 15; i++) {
    engine.step({}, {});
  }

  assert.equal(engine.pinkClouds.length, 1);
  assert.ok(engine.pinkClouds[0].ripples.length > 0, 'Le nuage doit contenir des ripples');
  assert.equal(engine.projectiles.length, 1);
  assert.ok(engine.p1.spotlightAnchor !== null, 'spotlightAnchor doit etre actif');
  assert.ok(engine.p1.currentMove !== null, 'currentMove doit etre actif');

  const expectedMoveId = engine.p1.currentMove.id;
  const expectedProjMoveId = engine.projectiles[0].move.id;
  const snap = engine.saveState();

  // Advance and mutate heavily
  for (let i = 0; i < 30; i++) {
    engine.step({ left: true, heavy: true }, { right: true, heavy: true });
  }
  assert.notEqual(engine.frame, snap.frame);

  // Load snapshot twice to prove defensive cloning (idempotence)
  engine.loadState(snap);
  assert.equal(engine.p1.currentMove, MOVES[expectedMoveId], 'currentMove doit etre relie a MOVES[id]');
  assert.equal(engine.projectiles[0].move, MOVES[expectedProjMoveId], 'projectile.move doit etre relie a MOVES[id]');
  assert.deepEqual(engine.saveState(), snap, 'Le 1er roundtrip doit etre bit-a-bit exact');

  // Mutate again, then reload the SAME snapshot object a 2nd time
  engine.step({ right: true }, { left: true });
  engine.loadState(snap);
  assert.deepEqual(engine.saveState(), snap, 'Le 2e reload du meme snapshot doit rester 100% intact');
});

test('3. RollbackSession : recuperation de misprediction identique frame-par-frame a la simulation de reference', () => {
  const TOTAL_FRAMES = 120;
  const LATENCY_FRAMES = 3;
  const INPUT_DELAY = 1;

  // Ground-truth engine (applies delayed local inputs matching what each peer schedules)
  const truth = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(truth);

  // Two networked peer engines
  const eng1 = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  const eng2 = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(eng1);
  skipIntro(eng2);

  // Simulated network queues with fixed 3-frame latency
  const inFlightToP2 = []; // { deliverAt, packet }
  const inFlightToP1 = [];

  let simFrame = 0;

  const s1 = new RollbackSession({
    engine: eng1,
    localPlayer: 'p1',
    inputDelay: INPUT_DELAY,
    maxRollback: 8,
    autoPing: false,
    sendPacket: (pkt) => {
      inFlightToP2.push({ deliverAt: simFrame + LATENCY_FRAMES, packet: JSON.stringify(pkt) });
    },
  });

  const s2 = new RollbackSession({
    engine: eng2,
    localPlayer: 'p2',
    inputDelay: INPUT_DELAY,
    maxRollback: 8,
    autoPing: false,
    sendPacket: (pkt) => {
      inFlightToP1.push({ deliverAt: simFrame + LATENCY_FRAMES, packet: JSON.stringify(pkt) });
    },
  });

  // Track exact scheduled inputs per frame for ground truth
  const truthP1 = new Map();
  const truthP2 = new Map();
  for (let d = 0; d < INPUT_DELAY; d++) {
    truthP1.set(d, emptyInput());
    truthP2.set(d, emptyInput());
  }

  for (simFrame = 0; simFrame < TOTAL_FRAMES; simFrame++) {
    // Deliver packets scheduled for this frame
    while (inFlightToP1.length > 0 && inFlightToP1[0].deliverAt <= simFrame) {
      s1.receivePacket(inFlightToP1.shift().packet);
    }
    while (inFlightToP2.length > 0 && inFlightToP2[0].deliverAt <= simFrame) {
      s2.receivePacket(inFlightToP2.shift().packet);
    }

    const [in1, in2] = getScriptedPair(simFrame);
    truthP1.set(simFrame + INPUT_DELAY, in1);
    truthP2.set(simFrame + INPUT_DELAY, in2);

    s1.tick(in1);
    s2.tick(in2);
    truth.step(truthP1.get(simFrame), truthP2.get(simFrame));
  }

  // Drain all remaining in-flight packets so both peers confirm all inputs up to TOTAL_FRAMES - 1
  while (inFlightToP1.length > 0) s1.receivePacket(inFlightToP1.shift().packet);
  while (inFlightToP2.length > 0) s2.receivePacket(inFlightToP2.shift().packet);

  const truthState = truth.saveState();
  assert.deepEqual(eng1.saveState(), truthState, 'Peer 1 doit converger exactement vers la simulation de reference');
  assert.deepEqual(eng2.saveState(), truthState, 'Peer 2 doit converger exactement vers la simulation de reference');

  const stats1 = s1.getStats();
  const stats2 = s2.getStats();
  assert.ok(stats1.rollbackCount > 0, `Peer 1 doit avoir effectue des rollbacks (count=${stats1.rollbackCount})`);
  assert.ok(stats2.rollbackCount > 0, `Peer 2 doit avoir effectue des rollbacks (count=${stats2.rollbackCount})`);
  assert.equal(stats1.connected, true);
  assert.equal(stats1.localFrame, TOTAL_FRAMES);
  assert.ok(stats1.lastRollbackFrames <= 8);
});

test('4. RollbackSession : paquets desordonnes (out-of-order) et pertes recuperees par redondance', () => {
  const FRAMES = 50;
  const truth = new FightEngine({ p1Char: 'ryu', p2Char: 'sonya' });
  const eng1 = new FightEngine({ p1Char: 'ryu', p2Char: 'sonya' });
  const eng2 = new FightEngine({ p1Char: 'ryu', p2Char: 'sonya' });
  skipIntro(truth);
  skipIntro(eng1);
  skipIntro(eng2);

  const p2Packets = [];
  const p1Packets = [];

  const s1 = new RollbackSession({
    engine: eng1,
    localPlayer: 'p1',
    inputDelay: 0,
    maxRollback: 8,
    redundancy: 6,
    autoPing: false,
    sendPacket: (pkt) => p1Packets.push(pkt),
  });
  const s2 = new RollbackSession({
    engine: eng2,
    localPlayer: 'p2',
    inputDelay: 0,
    maxRollback: 8,
    redundancy: 6,
    autoPing: false,
    sendPacket: (pkt) => p2Packets.push(pkt),
  });

  for (let f = 0; f < FRAMES; f++) {
    const [in1, in2] = getScriptedPair(f);
    s1.tick(in1);
    s2.tick(in2);
    truth.step(in1, in2);

    // Every 4 frames, drop 1 packet and deliver the rest in REVERSE (out-of-order)
    if (f % 4 === 3) {
      const batch2 = p2Packets.splice(0);
      // Drop index 1 (packet loss) and reverse order
      const delivered2 = [batch2[3], batch2[2], batch2[0]].filter(Boolean);
      for (const pkt of delivered2) s1.receivePacket(pkt);

      const batch1 = p1Packets.splice(0);
      const delivered1 = [batch1[3], batch1[0], batch1[2]].filter(Boolean);
      for (const pkt of delivered1) s2.receivePacket(pkt);
    }
  }

  // Deliver tail packets
  for (const pkt of p2Packets.splice(0).reverse()) s1.receivePacket(pkt);
  for (const pkt of p1Packets.splice(0).reverse()) s2.receivePacket(pkt);

  assert.deepEqual(eng1.saveState(), truth.saveState(), 'Peer 1 recupere parfaitement des paquets perdus/desordonnes');
  assert.deepEqual(eng2.saveState(), truth.saveState(), 'Peer 2 recupere parfaitement des paquets perdus/desordonnes');
});

test('5. RollbackSession : plafond maxRollback strictement respecte meme sur tres gros retard', () => {
  const MAX_RB = 6;
  const eng = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(eng);

  const rollbackDepths = [];
  const session = new RollbackSession({
    engine: eng,
    localPlayer: 'p1',
    inputDelay: 0,
    maxRollback: MAX_RB,
    autoPing: false,
    onRollback: (_from, _to, depth) => rollbackDepths.push(depth),
  });

  // Advance 15 frames with zero packets from P2 (prediction = neutral)
  for (let f = 0; f < 15; f++) {
    session.tick({ right: true });
  }
  assert.equal(session.localFrame, 15);

  // Now a very late packet arrives claiming P2 attacked starting at frame 0 (15 frames ago > maxRollback)
  const attackMask = encodeInput({ left: true, heavy: true });
  const lateMasks = new Array(15).fill(attackMask);
  session.receivePacket({ t: 'in', f: 14, m: lateMasks, ack: -1, lf: 14 });

  const stats = session.getStats();
  assert.equal(stats.rollbackCount, 1);
  assert.equal(stats.lastRollbackFrames, MAX_RB, `Rollback doit etre plafonne exactement a maxRollback (${MAX_RB})`);
  assert.ok(rollbackDepths.every((d) => d <= MAX_RB), 'Aucun rollback ne doit depasser maxRollback');
  assert.equal(eng.frame, C.INTRO_FRAMES + 15, 'La frame globale du moteur doit rester coherente apres rollback');
});

test('6. RollbackSession : ping/pong RTT et stats (pingMs, frameAdvantage, connected)', () => {
  const eng1 = new FightEngine();
  const eng2 = new FightEngine();
  let s2Ref = null;
  let s1Ref = null;

  s1Ref = new RollbackSession({
    engine: eng1,
    localPlayer: 'p1',
    autoPing: false,
    sendPacket: (pkt) => {
      if (s2Ref) s2Ref.receivePacket(pkt);
    },
  });
  s2Ref = new RollbackSession({
    engine: eng2,
    localPlayer: 'p2',
    autoPing: false,
    sendPacket: (pkt) => {
      if (s1Ref) s1Ref.receivePacket(pkt);
    },
  });

  // Simulate a pong arriving 24ms after ping
  s1Ref.receivePacket({ t: 'pong', ts: Date.now() - 24 });
  const stats = s1Ref.getStats();
  assert.equal(stats.connected, true);
  assert.ok(stats.pingMs >= 20 && stats.pingMs <= 60, `pingMs attendu ~24ms (obtenu=${stats.pingMs})`);

  // Verify ping -> pong roundtrip automatically fires
  s1Ref.sendPing();
  assert.equal(s2Ref.getStats().connected, true);
});

test('7. WebRTCPeerTransport SDP Base64 + Serveur de signalisation HTTP/SSE (create, join, send, health)', async () => {
  // 7a. Base64 SDP encode/decode
  const fakeDesc = { type: 'offer', sdp: 'v=0\r\no=- 12345 2 IN IP4 127.0.0.1\r\ns=sf2d\r\n' };
  const code = WebRTCPeerTransport.encodeSDP(fakeDesc);
  assert.equal(typeof code, 'string');
  assert.deepEqual(WebRTCPeerTransport.decodeSDP(code), fakeDesc);
  assert.equal(typeof SignalingClient, 'function');

  // 7b. Ephemeral signaling server smoke test
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/signal/health`);
    const health = await healthRes.json();
    assert.equal(health.ok, true);

    // Host creates a room
    const createRes = await fetch(`${baseUrl}/api/signal/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const hostData = await createRes.json();
    assert.equal(hostData.ok, true);
    assert.equal(hostData.role, 'host');
    assert.equal(hostData.roomCode.length, 4);

    // Open SSE stream for host and collect messages
    const hostEvents = [];
    const sseReq = http.get(
      `${baseUrl}/api/signal/events?room=${hostData.roomCode}&peerId=${hostData.peerId}`,
      (res) => {
        res.setEncoding('utf8');
        let buf = '';
        res.on('data', (chunk) => {
          buf += chunk;
          const parts = buf.split('\n\n');
          buf = parts.pop();
          for (const part of parts) {
            if (part.startsWith('data: ')) {
              hostEvents.push(JSON.parse(part.slice(6)));
            }
          }
        });
      }
    );

    // Guest joins the room
    const joinRes = await fetch(`${baseUrl}/api/signal/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: hostData.roomCode }),
    });
    const guestData = await joinRes.json();
    assert.equal(guestData.ok, true);
    assert.equal(guestData.role, 'guest');

    // Guest relays an answer payload to host
    const sendRes = await fetch(`${baseUrl}/api/signal/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode: hostData.roomCode,
        peerId: guestData.peerId,
        type: 'answer',
        payload: { sdp: 'dummy-answer' },
      }),
    });
    assert.equal((await sendRes.json()).ok, true);

    // Wait briefly for SSE flush
    await new Promise((r) => setTimeout(r, 80));
    sseReq.destroy();

    assert.ok(hostEvents.some((e) => e.type === 'peer_joined'), 'L hote doit recevoir peer_joined');
    assert.ok(
      hostEvents.some((e) => e.type === 'answer' && e.payload && e.payload.sdp === 'dummy-answer'),
      'L hote doit recevoir le message relaye via SSE'
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('8. Encodage binaire compact des paquets d inputs + reception binaire RollbackSession', () => {
  const pkt = {
    t: 'in',
    f: 142,
    m: [0x1fff, 0x0045, 0x0000, 0x0301, 0x0402, 0x0800],
    ack: 138,
    lf: 140,
  };
  const bin = encodeInputPacketBinary(pkt);
  assert.ok(bin instanceof Uint8Array);
  assert.equal(bin.byteLength, 14 + pkt.m.length * 2, 'Taille binaire compacte (26 octets)');
  assert.deepEqual(decodeInputPacketBinary(bin), pkt);
  assert.deepEqual(decodeInputPacketBinary(bin.buffer), pkt);

  // Verification dans RollbackSession.receivePacket(Uint8Array)
  const eng = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
  const session = new RollbackSession({ engine: eng, localPlayer: 'p1', inputDelay: 2 });
  for (let i = 0; i < 4; i++) session.tick(emptyInput());
  session.receivePacket(encodeInputPacketBinary({ t: 'in', f: 3, m: [1, 1, 0, 0], ack: 2, lf: 3 }));
  assert.equal(session.remoteFrame, 3);
  assert.equal(session.getStats().connected, true);
});

test('9. Serveur statique : compression gzip/brotli, ETag 304 Not Modified et Cache-Control binaire', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Requete HTTP brute pour verifier les en-tetes Content-Encoding, ETag et 304
    const getRaw = (reqPath, headers = {}) =>
      new Promise((resolve, reject) => {
        const req = http.get(`${baseUrl}${reqPath}`, { headers }, (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () =>
            resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) })
          );
        });
        req.on('error', reject);
      });

    const jsRes = await getRaw('/src/engine.js', { 'Accept-Encoding': 'br, gzip' });
    assert.equal(jsRes.status, 200);
    assert.equal(jsRes.headers['content-encoding'], 'br');
    assert.ok(jsRes.headers.etag, 'ETag doit etre present');
    assert.equal(jsRes.headers['cache-control'], 'no-cache');

    // Revalidation 304 via If-None-Match
    const notMod = await getRaw('/src/engine.js', {
      'Accept-Encoding': 'br, gzip',
      'If-None-Match': jsRes.headers.etag,
    });
    assert.equal(notMod.status, 304);
    assert.equal(notMod.body.length, 0);

    // Asset binaire optimise (.glb) -> cache long terme sans recompression
    const glbRes = await getRaw('/assets/animations/ual_combat.glb', {
      'Accept-Encoding': 'br, gzip',
    });
    assert.equal(glbRes.status, 200);
    assert.equal(glbRes.headers['content-encoding'], undefined);
    assert.match(glbRes.headers['cache-control'], /max-age=86400/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('10. Rollback Yu : projectiles (homing, gravity, groundBurst, antiair, heavy, knockbackCorner) preserves exactement', () => {
  const truth = new FightEngine({ p1Char: 'yu', p2Char: 'ryu' });
  const eng = new FightEngine({ p1Char: 'yu', p2Char: 'ryu' });
  skipIntro(truth);
  skipIntro(eng);

  truth.p1.x = -200;
  truth.p2.x = 1000;
  eng.p1.x = -200;
  eng.p2.x = 1000;

  // Equiper Aigle (2) et tirer fleche guidee (homing), puis Ours (0) pour launcher (groundBurst) et anti-air
  truth.p1.yuMask = 2;
  truth.p1.yuMaskTimer = C.YU_MASK_DURATION_FRAMES;
  eng.p1.yuMask = 2;
  eng.p1.yuMaskTimer = C.YU_MASK_DURATION_FRAMES;

  truth.step({ special: true }, {});
  eng.step({ special: true }, {});
  for (let i = 0; i < 30; i++) {
    truth.step({}, {});
    eng.step({}, {});
  }
  assert.ok(eng.projectiles.length >= 1, 'Fleche guidee Aigle active');
  assert.ok(eng.projectiles[0].homing && eng.projectiles[0].homing.frames > 0, 'homing actif');

  // Ajouter aussi une fleche Ours au sol + anti-air via masque Ours
  truth.p1.yuMask = 0;
  truth.p1.yuMaskTimer = C.YU_MASK_DURATION_FRAMES;
  eng.p1.yuMask = 0;
  eng.p1.yuMaskTimer = C.YU_MASK_DURATION_FRAMES;

  truth.step({ down: true, special: true }, {});
  eng.step({ down: true, special: true }, {});
  for (let i = 0; i < 16; i++) {
    truth.step({}, {});
    eng.step({}, {});
  }

  const snap = eng.saveState();
  const launcherProj = snap.projectiles.find((p) => p.kind === 'arrow_launcher' || p.kind === 'arrow_shockwave');
  const guidedProj = snap.projectiles.find((p) => p.kind === 'arrow_guided');
  assert.ok(guidedProj && guidedProj.homing, 'Snapshot doit contenir homing');
  assert.ok(launcherProj && launcherProj.groundBurst, 'Snapshot doit contenir groundBurst');

  // Avancer puis rollback (loadState) deux fois
  for (let i = 0; i < 25; i++) {
    eng.step({ right: true }, { left: true });
  }
  eng.loadState(snap);
  assert.deepEqual(eng.saveState(), snap, 'Roundtrip projectiles Yu exact');

  // Simuler la suite apres reload et verifier convergence exacte avec truth
  for (let i = 0; i < 30; i++) {
    truth.step({}, {});
    eng.step({}, {});
  }
  assert.deepEqual(eng.saveState(), truth.saveState(), 'Simulation apres reload identique a truth');
});
