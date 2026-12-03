import { describe, it, expect } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error -- module JS legacy (tools/signaling_server.js) sans declarations TS (allowJs: false)
import { createServer } from '../tools/signaling_server.js';

// ---------------------------------------------------------------------------
// Chargement des modules UMD legacy (src/*.js) : equivalent aux require() CJS
// d'origine. Les imports ESM directs ne fonctionnent pas car les require()
// internes de ces fichiers UMD ne sont pas resolus par le runner Vitest.
// ---------------------------------------------------------------------------
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const legacyCache = new Map<string, any>();

function loadLegacy(rel: string): any {
  const abs = path.join(ROOT, rel);
  if (legacyCache.has(abs)) return legacyCache.get(abs);
  const module = { exports: {} as any };
  legacyCache.set(abs, module.exports);
  const localRequire = (p: string): any => {
    let resolved = path.posix.normalize(path.posix.join(path.posix.dirname(rel), p));
    if (!resolved.endsWith('.js')) resolved += '.js';
    return loadLegacy(resolved);
  };
  const src = fs.readFileSync(abs, 'utf8');
  const fn = new Function('module', 'exports', 'require', src);
  fn(module, module.exports, localRequire);
  legacyCache.set(abs, module.exports);
  return module.exports;
}

const C = loadLegacy('src/constants.js');
const MOVES = loadLegacy('src/moves.js');
const { FightEngine, emptyInput } = loadLegacy('src/engine.js');
const {
  RollbackSession,
  WebRTCPeerTransport,
  SignalingClient,
  encodeInput,
  decodeInput,
  encodeInputPacketBinary,
  decodeInputPacketBinary,
} = loadLegacy('src/netcode.js');

const { PHASE } = C;

function skipIntro(engine: any): void {
  for (let i = 0; i < C.INTRO_FRAMES + 2; i++) {
    if (engine.phase === PHASE.FIGHT) break;
    engine.step(emptyInput(), emptyInput());
  }
  expect(engine.phase).toBe(PHASE.FIGHT);
}

function getScriptedPair(frame: number): [any, any] {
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

// =========================================================
// ENCODAGE DES INPUTS & SNAPSHOTS saveState()/loadState()
// =========================================================
describe('Encodage des inputs & snapshots saveState()/loadState()', () => {
  it('1. Bitmask encodeInput / decodeInput : aller-retour exact sur tous les boutons', () => {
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
    expect(typeof mask).toBe('number');
    expect(decodeInput(mask)).toEqual(sample);
    expect(decodeInput(0)).toEqual(emptyInput());
  });

  it('2. saveState() / loadState() : roundtrip exact (moves, projectiles, pinkClouds+ripples, spotlightAnchor, idempotence)', () => {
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

    expect(engine.pinkClouds).toHaveLength(1);
    expect(engine.pinkClouds[0].ripples.length).toBeGreaterThan(0); // Le nuage doit contenir des ripples
    expect(engine.projectiles).toHaveLength(1);
    expect(engine.p1.spotlightAnchor).not.toBeNull(); // spotlightAnchor doit etre actif
    expect(engine.p1.currentMove).not.toBeNull(); // currentMove doit etre actif

    const expectedMoveId = engine.p1.currentMove.id;
    const expectedProjMoveId = engine.projectiles[0].move.id;
    const snap = engine.saveState();

    // Advance and mutate heavily
    for (let i = 0; i < 30; i++) {
      engine.step({ left: true, heavy: true }, { right: true, heavy: true });
    }
    expect(engine.frame).not.toBe(snap.frame);

    // Load snapshot twice to prove defensive cloning (idempotence)
    engine.loadState(snap);
    expect(engine.p1.currentMove).toBe(MOVES[expectedMoveId]); // currentMove doit etre relie a MOVES[id]
    expect(engine.projectiles[0].move).toBe(MOVES[expectedProjMoveId]); // projectile.move doit etre relie a MOVES[id]
    expect(engine.saveState()).toEqual(snap); // Le 1er roundtrip doit etre bit-a-bit exact

    // Mutate again, then reload the SAME snapshot object a 2nd time
    engine.step({ right: true }, { left: true });
    engine.loadState(snap);
    expect(engine.saveState()).toEqual(snap); // Le 2e reload du meme snapshot doit rester 100% intact
  });

  it('8. Encodage binaire compact des paquets d inputs + reception binaire RollbackSession', () => {
    const pkt = {
      t: 'in',
      f: 142,
      m: [0x1fff, 0x0045, 0x0000, 0x0301, 0x0402, 0x0800],
      ack: 138,
      lf: 140,
    };
    const bin = encodeInputPacketBinary(pkt);
    expect(bin instanceof Uint8Array).toBeTruthy();
    expect(bin.byteLength).toBe(14 + pkt.m.length * 2); // Taille binaire compacte (26 octets)
    expect(decodeInputPacketBinary(bin)).toEqual(pkt);
    expect(decodeInputPacketBinary(bin.buffer)).toEqual(pkt);

    // Verification dans RollbackSession.receivePacket(Uint8Array)
    const eng = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    const session = new RollbackSession({ engine: eng, localPlayer: 'p1', inputDelay: 2 });
    for (let i = 0; i < 4; i++) session.tick(emptyInput());
    session.receivePacket(encodeInputPacketBinary({ t: 'in', f: 3, m: [1, 1, 0, 0], ack: 2, lf: 3 }));
    expect(session.remoteFrame).toBe(3);
    expect(session.getStats().connected).toBe(true);
  });
});

// =========================================================
// ROLLBACK SESSION
// =========================================================
describe('RollbackSession', () => {
  it('3. RollbackSession : recuperation de misprediction identique frame-par-frame a la simulation de reference', () => {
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
    const inFlightToP2: any[] = []; // { deliverAt, packet }
    const inFlightToP1: any[] = [];

    let simFrame = 0;

    const s1 = new RollbackSession({
      engine: eng1,
      localPlayer: 'p1',
      inputDelay: INPUT_DELAY,
      maxRollback: 8,
      autoPing: false,
      sendPacket: (pkt: any) => {
        inFlightToP2.push({ deliverAt: simFrame + LATENCY_FRAMES, packet: JSON.stringify(pkt) });
      },
    });

    const s2 = new RollbackSession({
      engine: eng2,
      localPlayer: 'p2',
      inputDelay: INPUT_DELAY,
      maxRollback: 8,
      autoPing: false,
      sendPacket: (pkt: any) => {
        inFlightToP1.push({ deliverAt: simFrame + LATENCY_FRAMES, packet: JSON.stringify(pkt) });
      },
    });

    // Track exact scheduled inputs per frame for ground truth
    const truthP1 = new Map<number, any>();
    const truthP2 = new Map<number, any>();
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
    expect(eng1.saveState()).toEqual(truthState); // Peer 1 doit converger exactement vers la simulation de reference
    expect(eng2.saveState()).toEqual(truthState); // Peer 2 doit converger exactement vers la simulation de reference

    const stats1 = s1.getStats();
    const stats2 = s2.getStats();
    expect(stats1.rollbackCount).toBeGreaterThan(0); // Peer 1 doit avoir effectue des rollbacks
    expect(stats2.rollbackCount).toBeGreaterThan(0); // Peer 2 doit avoir effectue des rollbacks
    expect(stats1.connected).toBe(true);
    expect(stats1.localFrame).toBe(TOTAL_FRAMES);
    expect(stats1.lastRollbackFrames).toBeLessThanOrEqual(8);
  }, 30000);

  it('4. RollbackSession : paquets desordonnes (out-of-order) et pertes recuperees par redondance', () => {
    const FRAMES = 50;
    const truth = new FightEngine({ p1Char: 'ryu', p2Char: 'sonya' });
    const eng1 = new FightEngine({ p1Char: 'ryu', p2Char: 'sonya' });
    const eng2 = new FightEngine({ p1Char: 'ryu', p2Char: 'sonya' });
    skipIntro(truth);
    skipIntro(eng1);
    skipIntro(eng2);

    const p2Packets: any[] = [];
    const p1Packets: any[] = [];

    const s1 = new RollbackSession({
      engine: eng1,
      localPlayer: 'p1',
      inputDelay: 0,
      maxRollback: 8,
      redundancy: 6,
      autoPing: false,
      sendPacket: (pkt: any) => p1Packets.push(pkt),
    });
    const s2 = new RollbackSession({
      engine: eng2,
      localPlayer: 'p2',
      inputDelay: 0,
      maxRollback: 8,
      redundancy: 6,
      autoPing: false,
      sendPacket: (pkt: any) => p2Packets.push(pkt),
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

    expect(eng1.saveState()).toEqual(truth.saveState()); // Peer 1 recupere parfaitement des paquets perdus/desordonnes
    expect(eng2.saveState()).toEqual(truth.saveState()); // Peer 2 recupere parfaitement des paquets perdus/desordonnes
  });

  it('5. RollbackSession : plafond maxRollback strictement respecte meme sur tres gros retard', () => {
    const MAX_RB = 6;
    const eng = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
    skipIntro(eng);

    const rollbackDepths: number[] = [];
    const session = new RollbackSession({
      engine: eng,
      localPlayer: 'p1',
      inputDelay: 0,
      maxRollback: MAX_RB,
      autoPing: false,
      onRollback: (_from: any, _to: any, depth: number) => rollbackDepths.push(depth),
    });

    // Advance 15 frames with zero packets from P2 (prediction = neutral)
    for (let f = 0; f < 15; f++) {
      session.tick({ right: true });
    }
    expect(session.localFrame).toBe(15);

    // Now a very late packet arrives claiming P2 attacked starting at frame 0 (15 frames ago > maxRollback)
    const attackMask = encodeInput({ left: true, heavy: true });
    const lateMasks = new Array(15).fill(attackMask);
    session.receivePacket({ t: 'in', f: 14, m: lateMasks, ack: -1, lf: 14 });

    const stats = session.getStats();
    expect(stats.rollbackCount).toBe(1);
    expect(stats.lastRollbackFrames).toBe(MAX_RB); // Rollback doit etre plafonne exactement a maxRollback
    expect(rollbackDepths.every((d) => d <= MAX_RB)).toBeTruthy(); // Aucun rollback ne doit depasser maxRollback
    expect(eng.frame).toBe(C.INTRO_FRAMES + 15); // La frame globale du moteur doit rester coherente apres rollback
  });

  it('6. RollbackSession : ping/pong RTT et stats (pingMs, frameAdvantage, connected)', () => {
    const eng1 = new FightEngine();
    const eng2 = new FightEngine();
    let s2Ref: any = null;
    let s1Ref: any = null;

    s1Ref = new RollbackSession({
      engine: eng1,
      localPlayer: 'p1',
      autoPing: false,
      sendPacket: (pkt: any) => {
        if (s2Ref) s2Ref.receivePacket(pkt);
      },
    });
    s2Ref = new RollbackSession({
      engine: eng2,
      localPlayer: 'p2',
      autoPing: false,
      sendPacket: (pkt: any) => {
        if (s1Ref) s1Ref.receivePacket(pkt);
      },
    });

    // Simulate a pong arriving 24ms after ping
    s1Ref.receivePacket({ t: 'pong', ts: Date.now() - 24 });
    const stats = s1Ref.getStats();
    expect(stats.connected).toBe(true);
    expect(stats.pingMs).toBeGreaterThanOrEqual(20);
    expect(stats.pingMs).toBeLessThanOrEqual(60); // pingMs attendu ~24ms

    // Verify ping -> pong roundtrip automatically fires
    s1Ref.sendPing();
    expect(s2Ref.getStats().connected).toBe(true);
  });
});

// =========================================================
// WEBRTC SDP & SERVEUR DE SIGNALISATION HTTP/SSE
// =========================================================
describe('WebRTC SDP & serveur de signalisation HTTP/SSE', () => {
  it('7. WebRTCPeerTransport SDP Base64 + Serveur de signalisation HTTP/SSE (create, join, send, health)', async () => {
    // 7a. Base64 SDP encode/decode
    const fakeDesc = { type: 'offer', sdp: 'v=0\r\no=- 12345 2 IN IP4 127.0.0.1\r\ns=sf2d\r\n' };
    const code = WebRTCPeerTransport.encodeSDP(fakeDesc);
    expect(typeof code).toBe('string');
    expect(WebRTCPeerTransport.decodeSDP(code)).toEqual(fakeDesc);
    expect(typeof SignalingClient).toBe('function');

    // 7b. Ephemeral signaling server smoke test
    const server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const healthRes = await fetch(`${baseUrl}/api/signal/health`);
      const health = await healthRes.json();
      expect(health.ok).toBe(true);

      // Host creates a room
      const createRes = await fetch(`${baseUrl}/api/signal/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const hostData = await createRes.json();
      expect(hostData.ok).toBe(true);
      expect(hostData.role).toBe('host');
      expect(hostData.roomCode).toHaveLength(4);

      // Open SSE stream for host and collect messages
      const hostEvents: any[] = [];
      const sseReq = http.get(
        `${baseUrl}/api/signal/events?room=${hostData.roomCode}&peerId=${hostData.peerId}`,
        (res) => {
          res.setEncoding('utf8');
          let buf = '';
          res.on('data', (chunk) => {
            buf += chunk;
            const parts = buf.split('\n\n');
            buf = parts.pop() ?? '';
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
      expect(guestData.ok).toBe(true);
      expect(guestData.role).toBe('guest');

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
      expect((await sendRes.json()).ok).toBe(true);

      // Wait briefly for SSE flush
      await new Promise((r) => setTimeout(r, 80));
      sseReq.destroy();

      expect(hostEvents.some((e) => e.type === 'peer_joined')).toBeTruthy(); // L hote doit recevoir peer_joined
      expect(
        hostEvents.some((e) => e.type === 'answer' && e.payload && e.payload.sdp === 'dummy-answer')
      ).toBeTruthy(); // L hote doit recevoir le message relaye via SSE
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }, 20000);
});

// =========================================================
// SERVEUR STATIQUE : COMPRESSION, ETAG, CACHE
// =========================================================
describe('Serveur statique : compression gzip/brotli, ETag 304 et Cache-Control', () => {
  it('9. Serveur statique : compression gzip/brotli, ETag 304 Not Modified et Cache-Control binaire', async () => {
    const server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Requete HTTP brute pour verifier les en-tetes Content-Encoding, ETag et 304
      const getRaw = (reqPath: string, headers: Record<string, string> = {}): Promise<any> =>
        new Promise<any>((resolve, reject) => {
          const req = http.get(`${baseUrl}${reqPath}`, { headers }, (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () =>
              resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) })
            );
          });
          req.on('error', reject);
        });

      const jsRes = await getRaw('/src/engine.js', { 'Accept-Encoding': 'br, gzip' });
      expect(jsRes.status).toBe(200);
      expect(jsRes.headers['content-encoding']).toBe('br');
      expect(jsRes.headers.etag).toBeTruthy(); // ETag doit etre present
      expect(jsRes.headers['cache-control']).toBe('no-cache');

      // Revalidation 304 via If-None-Match
      const notMod = await getRaw('/src/engine.js', {
        'Accept-Encoding': 'br, gzip',
        'If-None-Match': jsRes.headers.etag,
      });
      expect(notMod.status).toBe(304);
      expect(notMod.body).toHaveLength(0);

      // Asset binaire optimise (.glb) -> cache long terme sans recompression
      // (assets deplaces sous public/ depuis la migration Vite : servis via /public/... depuis PROJECT_ROOT)
      const glbRes = await getRaw('/public/assets/animations/ual_combat.glb', {
        'Accept-Encoding': 'br, gzip',
      });
      expect(glbRes.status).toBe(200);
      expect(glbRes.headers['content-encoding']).toBeUndefined();
      expect(glbRes.headers['cache-control']).toMatch(/max-age=86400/);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }, 20000);
});

// =========================================================
// ROLLBACK AVEC PROJECTILES YU
// =========================================================
describe('Rollback projectiles Yu', () => {
  it('10. Rollback Yu : projectiles (homing, gravity, groundBurst, antiair, heavy, knockbackCorner) preserves exactement', () => {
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
    expect(eng.projectiles.length).toBeGreaterThanOrEqual(1); // Fleche guidee Aigle active
    expect(eng.projectiles[0].homing && eng.projectiles[0].homing.frames > 0).toBeTruthy(); // homing actif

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
    const launcherProj = snap.projectiles.find((p: any) => p.kind === 'arrow_launcher' || p.kind === 'arrow_shockwave');
    const guidedProj = snap.projectiles.find((p: any) => p.kind === 'arrow_guided');
    expect(guidedProj && guidedProj.homing).toBeTruthy(); // Snapshot doit contenir homing
    expect(launcherProj && launcherProj.groundBurst).toBeTruthy(); // Snapshot doit contenir groundBurst

    // Avancer puis rollback (loadState) deux fois
    for (let i = 0; i < 25; i++) {
      eng.step({ right: true }, { left: true });
    }
    eng.loadState(snap);
    expect(eng.saveState()).toEqual(snap); // Roundtrip projectiles Yu exact

    // Simuler la suite apres reload et verifier convergence exacte avec truth
    for (let i = 0; i < 30; i++) {
      truth.step({}, {});
      eng.step({}, {});
    }
    expect(eng.saveState()).toEqual(truth.saveState()); // Simulation apres reload identique a truth
  }, 30000);
});
