// Ties everything together: start menu -> island -> turns.
// On one computer (hot seat) each player has a "seat" around the table; at the start of their turn the
// camera swings round to it. Over WiFi everybody has their own camera, which only they move; every move made
// here is published to the other computers and theirs are shown here (applyRemote, see net/netplay.js).

import * as THREE from 'three';
import { buildBoardGraph } from '../board/graph.js';
import { axialToWorld } from '../board/layout.js';
import { buildPieces } from '../pieces/placement.js';
import { PLAYERS, HARBOUR } from '../pieces/pieces.js';
import { generateWorld, packWorld, unpackWorld } from './mapgen.js';
import { createFog } from './fog.js';
import { ShipsView } from './shipsView.js';
import { Dolphins } from './dolphins.js';
import { TornadoView } from './tornado.js';
import { Minimap } from './minimap.js';
import { TurnRings } from './highlights.js';
import { Fireworks } from './fireworks.js';
import { t as T, lang } from '../i18n.js';
import { createTokens } from './tokens.js';
import { createWeatherFX } from './weather.js';
import { Game, COSTS, BANK_RATE, BUILD_WORKERS, TILE_RESOURCE } from './game.js';
import { Placer } from './interaction.js';
import { Menu } from './menu.js';
import { Hud } from './hud.js';
import { Connection } from '../net/connection.js';
import { NetPlay } from '../net/netplay.js';
import { Lobby } from '../net/lobby.js';
import { RESOURCE_INFO, workerIcon, cityIcon as castleIcon } from './icons.js';

const SHADOW_EXTENT = 7;
const SAVE_KEY = 'sotw-save';
// TEMPORARY test switches — set both to false for normal play
// "Debug game" (start menu): the whole world revealed and this many of each resource for everyone
const DEBUG_RESOURCES = 100;
const resText = (items) => Object.entries(items).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${lang === 'de' ? RESOURCE_INFO[r].label : RESOURCE_INFO[r].label.toLowerCase()}`).join(', ');

const randomSeed = () => Math.floor(Math.random() * 99999) + 1;
const worldKey = (seed, { islands, size } = {}) => [seed, islands, size].join();

export class GameController {
  constructor(engine, { onWorkshop }) {
    this.engine = engine;
    this.game = null;
    this.tool = null;
    this.piecesRoot = null;
    this.weatherFX = new Map(); // cellIndex -> active effect
    this.shipsView = new ShipsView(engine.board);
    this.dolphins = new Dolphins(engine.board, { pickCell: () => this.dolphinSpot() });
    this.tornadoViews = new Map(); // tornado id -> TornadoView
    this.turnRings = new TurnRings(engine.board);
    this.fireworks = new Fireworks(engine.board);
    // hovering a town, city or ship names its empire, a number token tells what its tile makes
    this._mouse = null; // last mouse position over the map (the map may move under a resting mouse)
    engine.canvas.addEventListener('pointermove', (e) => { this._mouse = e.buttons ? null : { clientX: e.clientX, clientY: e.clientY }; this.hoverPiece(e); });
    for (const ev of ['pointerleave', 'pointerdown']) engine.canvas.addEventListener(ev, () => { this._mouse = null; this.hud.pieceTag(null); });
    this.minimap = new Minimap(engine, { onPan: (x, z) => { engine.rig._tween = null; engine.rig.lookAt(x, z); } });
    this.selectedShip = null;
    this._focusT = 0;
    engine.onUpdate((t, dt) => {
      this.tokens?.update(t);
      this.fog?.update(t, { still: engine.quality === 'fast' });
      this.shipsView.update(t, dt);
      this.turnRings.update(dt);
      this.fireworks.update(dt);
      if (this.cells) this.dolphins.update(t, dt);
      for (const v of this.tornadoViews.values()) v.update(t, dt);
      if (this.game) this.minimap.update(dt, this.game, this.cells, this.world.radius);
      for (const fx of this.weatherFX.values()) fx.update(t, dt);
      if (this.game) { this.placeOverlays(); if ((this._focusT += dt) > 0.3) { this._focusT = 0; this.trackFocus(); if (this._mouse && !this.hud.el.hidden) this.hoverPiece(this._mouse); } }
    });
    this.placer = new Placer(engine, { onPlace: (tool, id) => { if (this.net.mayAct()) tool === 'sail' ? this.sail(id) : this.place(tool, id); } });
    this.placer.onCancel = () => this.setTool(null);
    this.placer.onHover = (tool, id, pos) => this.showPrice(tool, id, pos);
    this.placer.onBoardClick = (pt, ev) => {
      const id = this.shipsView.pick(pt);
      if (!this.net.acting) { this.openTile(this.tokenAt(ev)); return; } // (over WiFi: looking is always allowed)
      if (this.robbingShip != null) { if (id != null && this.game.robTargets(this.robbingShip).includes(id)) this.rob(id); return; }
      if (id != null && this.game?.ships.get(id)?.player === this.game.player.id) this.selectShip(id);
      else this.openTile(this.tokenAt(ev));
    };
    const conn = new Connection();
    this.net = new NetPlay(this, conn);
    const act = (fn) => (...a) => { if (this.net.mayAct()) fn(...a); }; // over WiFi: only on your own turn
    this.hud = new Hud({
      perspective: () => this.net.perspective(),
      onTool: (t) => { if (t == null || this.net.mayAct()) this.setTool(t); },
      onRoll: act(() => this.roll()),
      onUndo: act(() => this.undo()),
      onTrade: act((from, to, island) => this.trade(from, to, island)),
      onOffer: act((pid, res, island) => this.offer(pid, res, island)),
      onLoad: act((ship, res) => this.load(ship, res, 1)),
      onUnload: act((ship, res) => this.load(ship, res, -1)),
      onSelectShip: act((id) => this.selectShip(id)),
      onBuildShip: act((vi) => this.buildShip(vi)),
      onRob: act((id) => this.startRob(id)),
      onRobTarget: act((tid) => this.rob(tid)),
      onFill: act((res, island) => this.fill(res, island)),
      onWorker: act((ci, n) => this.moveWorker(ci, n)),
      onWinOver: act((ci, pid) => this.winOver(ci, pid)),
      onCloseTile: () => this.openTile(-1),
      onWorkerHint: (on) => this.showWorkers(on),
      workerSpotAt: (e) => { const ci = this.tokenAt(e); return this.game?.workerSpots().includes(ci) ? ci : -1; },
      onEndTurn: act(() => this.endTurn()),
      onHelp: (v) => this.net.help(v),
      onMenu: () => this.openGameMenu(),
      onEscape: () => this.escape(),
    });
    this.menu = new Menu({
      quality: engine.quality,
      // the world is built right away for a game on this computer; over WiFi only once the game starts
      onShuffle: () => { if (this.menu.mode === 'wifi') this.pickSeed(); else this.newIsland(); },
      onWorld: () => { if (this.menu.mode !== 'wifi') this.newIsland(this.seed); },
      onOptions: () => this.lobby?.sendSetup(),
      onMode: () => this.lobby?.render(true),
      onContinue: () => this.loadGame(),
      onPlay: (players, opts = {}) => this.start(players, null, opts),
      onWorkshop: () => { this.menu.hide(); onWorkshop(); },
      onQuality: (q) => engine.applyQuality(q),
    });
    this.lobby = new Lobby(conn, { menu: this.menu, seed: () => this.seed, onStart: (players) => this.hostNetGame(players) });
  }

  // ---------- world ----------
  /** Choose a (random) world number without building the world yet. */
  pickSeed(seed = randomSeed()) {
    this.seed = seed;
    this.menu.setSeed(seed);
  }

  newIsland(seed = randomSeed(), worldOpts = this.menu?.world ?? {}, world = null) {
    this.seed = seed;
    this.worldOpts = { ...worldOpts };
    this.builtFor = world ? null : worldKey(seed, worldOpts);
    HARBOUR.boats = false; // real ships sail in the game
    this.world = world ?? generateWorld(seed, worldOpts);
    this.cells = this.world.cells;
    this.shipsView.clear();
    this.dolphins.clear();
    this.turnRings.clear();
    this.fireworks.stop();
    for (const v of this.tornadoViews.values()) v.hide();
    const tiles = this.engine.buildMap(this.cells, { seed });
    this.tokens?.dispose();
    this.fog?.dispose();
    for (const fx of this.weatherFX?.values() ?? []) fx.dispose();
    this.weatherFX?.clear();
    this.tokens = createTokens(this.engine.scene, this.cells, tiles, { zoom: () => this.engine.rig.zoom });
    const revealed = new Set(this.world.revealed);
    this.fog = createFog(this.engine.board, this.cells, revealed, { extra: 2, seed });
    this.showRevealed(revealed);
    this.discovered = new Set([0]);
    this.graph = buildBoardGraph(this.cells);
    this.piecesRoot = null;
    this.engine.fitShadowCamera(SHADOW_EXTENT);
    // bigger worlds: allow zooming further out and panning across all islands
    const extent = (this.world.radius + 1) * 1.75;
    const far = Math.max(26, extent * 2.4);
    this.engine.rig.setRange(2, far, Math.max(4, extent - 3)); // min distance 2 = close-ups of towns & ships
    this.engine.setDepthFog(far * 0.85, far * 1.75);
    this.menu.setSeed(seed);
  }

  /** Show tiles & tokens of revealed cells, hide the rest (fog covers them). */
  showRevealed(revealed) {
    this.engine.tiles.forEach((t, ci) => { t.group.visible = revealed.has(ci); });
    this.engine.trimSea();
    this.tokens.setRevealed(revealed);
  }

  /** Newly discovered cells: lift the fog, celebrate new islands. */
  applyReveal(cis) {
    if (!cis?.length) return;
    const g = this.game;
    this.fog.reveal(cis);
    for (const ci of cis) this.engine.tiles[ci].group.visible = true;
    this.engine.trimSea();
    this.tokens.setRevealed(g.revealed);
    this.syncTornados();
    const isl = [...new Set(cis.map((ci) => this.cells[ci].island).filter((i) => i != null && !this.discovered.has(i)))];
    for (const i of isl) this.discovered.add(i);
    if (isl.length) this.hud.toast(T('Land ho! {name} discovered {islands}!', { name: g.player.name, islands: isl.map((i) => g.islandName(i)).join(T(' and ')) }));
  }

  /** Tornado views follow the game; only those over explored hexes are shown (and animated). */
  syncTornados({ instant = false } = {}) {
    const g = this.game;
    for (const [id, v] of this.tornadoViews) if (!g?.tornados.some((t) => t.id === id)) v.hide();
    for (const t of g?.tornados ?? []) {
      let v = this.tornadoViews.get(t.id);
      if (!v) { v = new TornadoView(this.engine.board); this.tornadoViews.set(t.id, v); }
      const visible = g.revealed.has(t.ci);
      if (instant || v.ci == null) v.setCell(this.cells, t.ci, { instant: true, visible });
      else if (v.ci !== t.ci) v.setCell(this.cells, t.ci, { visible, wasVisible: g.revealed.has(v.ci) && v.group.visible });
      else if (visible && !v.group.visible) v.setCell(this.cells, t.ci, { instant: true, visible });
      v.ci = t.ci;
    }
  }

  /** Fireworks over every town & city of the winner; the camera backs off a little to watch. */
  celebrate(pid) {
    const g = this.game;
    const sites = [...g.settlements].filter(([, s]) => s.player === pid).map(([vi]) => this.graph.vertices[vi]);
    this.fireworks.start(sites.map((v) => ({ x: v.x, z: v.z })), PLAYERS[pid].color);
    const rig = this.engine.rig;
    rig.turnTo(rig.targetAzimuth, 2.2, Math.max(rig.targetZoom, 0.5), { x: rig.goal.x, z: rig.goal.z });
  }

  /** Tag at the mouse: what a number token's tile makes, or the empire owning the town / city / ship. */
  hoverPiece(e) {
    const g = this.game;
    if (!g || e.buttons) { this.hud.pieceTag(null); return; }
    const pt = this.placer._boardPoint(e);
    const placing = !!pt && !!this.placer.tool && this.placer._nearest(pt) >= 0; // the price tag shows there
    const ci = placing ? -1 : this.tokenAt(e);
    const at = { x: e.clientX, y: e.clientY };
    if (ci >= 0 && !this.tokens.faint) { this.tileTag(at, ci); return; }
    if (!pt) { this.hud.pieceTag(null); return; }
    let best = null, bd = 0.3;
    for (const [vi, s] of g.settlements) {
      const v = this.graph.vertices[vi];
      const d = Math.hypot(v.x - pt.x, v.z - pt.z);
      if (d < bd) { bd = d; best = { pid: s.player, what: s.kind === 'city' ? 'city' : 'town' }; }
    }
    if (!best) {
      const sid = this.shipsView.pick(pt, 0.25);
      const ship = sid != null && g.ships.get(sid);
      if (ship) best = { pid: ship.player, what: 'ship' };
    }
    if (!best) { if (ci >= 0) this.tileTag(at, ci); else this.hud.pieceTag(null); return; }
    this.hud.pieceTag(at, g.playerById(best.pid).name, PLAYERS[best.pid].color, best.what);
  }

  tileTag(at, ci) {
    if (ci === this.hud.openTile) { this.hud.pieceTag(null); return; } // (its card says more)
    const g = this.game, w = g.weather.get(ci);
    const crews = g.players.map((p) => ({ name: p.name, color: PLAYERS[p.id].color, n: g.workersAt(ci, p.id) })).filter((x) => x.n);
    this.hud.tileTag(at, this.cells[ci].type, w ? Math.ceil(w.turnsLeft / g.players.length) : 0, crews);
  }

  // ---------- workers ----------
  /** Cell whose number token is under the mouse (-1 = none). */
  tokenAt(e) { return this.tokens?.pick(e.clientX, e.clientY, this.engine.camera, this.engine.canvas.getBoundingClientRect()) ?? -1; }

  /** Open the worker card of a tile (again = close it; -1 = close). */
  openTile(ci) {
    const g = this.game;
    if (!g || g.phase === 'setup' || !TILE_RESOURCE[this.cells[ci]?.type] || ci === this.hud.openTile) ci = -1;
    if (ci === this.hud.openTile) return;
    this.hud.openTile = ci;
    this.hud.pieceTag(null);
    this.hud.update(g, this.tool);
  }

  /** The small numbers on the tokens: the workers of the player who looks at this screen, and only theirs. */
  showWorkers(spots = false) {
    const g = this.game;
    if (!g) return;
    const p = this.hud.viewer(g);
    this.tokens?.setWorkers(p.workers.at, PLAYERS[p.id].color, spots && this.net.acting ? g.workerSpots() : []);
  }

  moveWorker(ci, n) {
    const g = this.game;
    if (this._rolling || !g) return;
    if (!g.moveWorker(ci, n)) { if (n > 0) this.hud.toast(g.workerBlocker(ci)); return; }
    this.net.publish({ k: 'worker' });
    this.refresh();
  }

  /** A product dropped on the food basket or the loyalty chest. */
  fill(res, island) {
    const g = this.game;
    if (this._rolling || !g) return;
    const no = g.basketBlocker(res, island);
    if (no) { this.hud.toast(no); return; }
    const r = res === 'ore' ? g.fillChest(island) : g.feed(res, island);
    this.net.publish({ k: 'fill' });
    if (r.born) this.hud.toast(T('A new worker has joined you! Click a number on the map to put them to work.'));
    this.refresh();
  }

  winOver(ci, pid) {
    const g = this.game;
    if (this._rolling || !g) return;
    const no = g.winOverBlocker(ci, pid);
    if (no) { this.hud.toast(no); return; }
    g.winOver(ci, pid);
    this.net.publish({ k: 'winover', from: pid });
    this.showWonOver(g.player, pid);
    this.refresh();
  }

  showWonOver(actor, from) { this.hud.toast(T('{a} has won over a worker of {b}!', { a: actor.name, b: this.game.playerById(from).name })); }

  /** A random open-sea hex the player can see (for the dolphins). */
  dolphinSpot() {
    const revealed = this.game?.revealed ?? new Set(this.world.revealed);
    const shipCells = new Set([...(this.game?.ships.values() ?? [])].map((s) => s.ci));
    const byKey = this._cellKey ??= new Map();
    if (byKey.cells !== this.cells) { byKey.clear(); byKey.cells = this.cells; this.cells.forEach((c, i) => byKey.set(`${c.q},${c.r}`, i)); }
    const open = (ci) => { const c = this.cells[ci]; return [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]].every(([a, b]) => { const n = byKey.get(`${c.q + a},${c.r + b}`); return n === undefined || this.cells[n].type === 'water'; }); };
    let spots = [...revealed].filter((ci) => this.cells[ci].type === 'water' && !shipCells.has(ci));
    spots = spots.filter(open); // only out at sea: at least one hex away from any shore
    if (!spots.length) return null;
    const c = this.cells[spots[Math.floor(Math.random() * spots.length)]];
    return axialToWorld(c.q, c.r);
  }

  /** Price tag next to the build spot under the mouse. */
  showPrice(tool, id, pos) {
    const g = this.game;
    if (!g || id < 0 || !pos || tool === 'sail') { this.hud.priceTag(null); return; }
    const p = new THREE.Vector3(pos.x, 0.42, pos.z).project(this.engine.camera);
    const at = { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight };
    if (g.phase === 'setup') { this.hud.priceTag(at, null, T('Free')); return; }
    const src = g.paySource(tool, id);
    const cost = src?.kind === 'cargo' ? COSTS.town : g.costAt(tool, id);
    const isl = src?.island ?? 0;
    let note = g.islands.length > 1 ? T('from {src}', { src: src?.kind === 'cargo' ? T('ship cargo') : g.islandName(isl) }) : '';
    this.hud.priceTag(at, cost, note);
  }

  // ---------- in-game menu, save & load ----------
  snapshot() { return JSON.stringify({ seed: this.seed, world: this.worldOpts, game: this.game.serialize() }); }
  isSaved() { return !!this.game && this.lastSaved === this.snapshot(); }

  saveGame() {
    const data = this.snapshot();
    try {
      localStorage.setItem(SAVE_KEY, data);
      localStorage.setItem(`${SAVE_KEY}-info`, JSON.stringify({ at: Date.now(), turn: this.game.turn, round: this.game.round, players: this.game.players.map((p) => p.name) }));
    } catch (e) { this.hud.toast(T('Could not save — browser storage is unavailable.')); return false; }
    this.lastSaved = data;
    this.hud.toast(T('Game saved (turn {n}).', { n: this.game.turn }));
    this.menu.refreshSave();
    return true;
  }

  loadGame() {
    let data;
    try { data = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { data = null; }
    if (!data) { this.hud.toast(T('No saved game found.')); return; }
    this.newIsland(data.seed, data.world);
    this.resume(data.game);
    this.hud.toast(T('Welcome back! Turn {t}, round {r}.', { t: this.game.turn, r: this.game.round }));
  }

  /** Go on with a serialized game in the world that has just been built. */
  resume(data) {
    const g = Game.restore(data, this.world, this.graph, this.seed);
    this.showExplored(g.revealed);
    this.start(null, g);
    this.restoreWeather();
  }

  /** Lift the fog over everything explored so far (no animation, no "Land ho!"). */
  showExplored(revealed) {
    this.fog.reveal([...revealed], { instant: true });
    this.showRevealed(revealed);
    for (const ci of revealed) { const i = this.cells[ci].island; if (i != null) this.discovered.add(i); }
  }

  /** Recreate missing weather effects of a loaded game (no banner, no losses). */
  restoreWeather() {
    for (const [ci, w] of this.game.weather) {
      if (this.weatherFX.has(ci)) continue;
      const { x, z } = axialToWorld(this.cells[ci].q, this.cells[ci].r);
      const fx = createWeatherFX(w.kind, { x, z }, this.sampler(ci), { target: this.engine.tiles[ci].group });
      this.engine.scene.add(fx.group);
      this.weatherFX.set(ci, fx);
      this.engine.tiles[ci].setWeather?.(w.kind);
    }
    this.syncWorks({ instant: true });
    this.tokens.setWeather(this.game.weather, this.game.players.length);
  }

  async openGameMenu() {
    const g = this.game;
    if (!g) return;
    if (g.winner) { this.leaveWonGame(); return; }
    if (this.net.on) return this.openNetMenu();
    const info = localStorage.getItem(`${SAVE_KEY}-info`);
    const savedInfo = T(this.isSaved() ? 'All progress is saved.'
      : this.lastSaved ? 'You have unsaved progress since your last save.' : 'This game has not been saved yet.');
    const choice = await this.hud.gameMenu({
      quality: this.engine.quality,
      onQuality: (q) => { this.engine.applyQuality(q); document.getElementById('menuQuality').value = q; },
      savedInfo: savedInfo + (info && !this.lastSaved ? ' ' + T('Saving replaces the previously saved game.') : ''),
    });
    if (choice === 'save') this.saveGame();
    if (choice === 'help') window.open('./help.html', '_blank'); // own tab: the game keeps running here
    if (choice === 'exit') this.exitGame();
  }

  /** In-game menu over WiFi: the host program saves by itself, and leaving keeps your place free. */
  async openNetMenu() {
    const choice = await this.hud.gameMenu({
      quality: this.engine.quality, net: true,
      onQuality: (q) => { this.engine.applyQuality(q); document.getElementById('menuQuality').value = q; },
      savedInfo: T('The game is saved on the host computer after every move. If you leave, your place stays free until you come back.'),
    });
    if (choice === 'help') window.open('./help.html', '_blank');
    if (choice === 'exit' && this.net.on) { this.net.conn.leave(); this.showMenu(); }
  }

  /** Escape: drop what the player picked, else open the menu (a tool the setup picks by itself doesn't count). */
  escape() {
    const g = this.game;
    if (!g || g.winner) return; // (the victory card has its own button, and it leaves the game)
    const auto = g.phase === 'setup' && this.tool === this.defaultTool();
    if ((this.tool && !auto) || this.selectedShip != null || this.robbingShip != null) this.setTool(null);
    else if (this.hud.openTile >= 0) this.openTile(-1);
    else this.openGameMenu();
  }

  leaveWonGame() {
    if (this.net.on && this.net.conn.room?.phase === 'play') this.net.conn.send('end'); // everybody may go back to the lobby now
    this.showMenu();
  }

  async exitGame() {
    if (!this.isSaved()) {
      const c = await this.hud.choose({
        icon: castleIcon(PLAYERS[this.game.player.id].color),
        title: T('Leave the realm?'),
        text: T(this.lastSaved ? 'You have unsaved progress. Save before leaving?' : "This game hasn't been saved yet. Save it before leaving?"),
        buttons: [
          { id: 'cancel', label: T('Keep playing'), cls: 'btn-ghost' },
          { id: 'save', label: T('Save & exit'), cls: 'btn-mint' },
          { id: 'exit', label: T('Exit without saving'), cls: 'btn-play' },
        ],
      });
      if (c === 'cancel') return;
      if (c === 'save' && !this.saveGame()) return;
    }
    this.showMenu();
  }

  showMenu() {
    const wasNet = this.net.on;
    this.net.stop();
    clearTimeout(this._ringTimer);
    clearInterval(this._spin);
    this._rolling = false;
    this.hud.closeModal();
    document.getElementById('splash').innerHTML = '';
    this.game = null;
    this.deselectShip();
    this.turnRings.clear();
    this.fireworks.stop();
    this.hud.pieceTag(null);
    for (const v of this.tornadoViews.values()) v.hide();
    this.hud.focusIsland = 0;
    this.hud.openTile = -1;
    this.setTool(null);
    this.placer.setGame(null);
    this.hud.hide();
    if (wasNet) { this.builtFor = null; this.pickSeed(); } // (built when it is needed)
    else if (!this.cells || this.piecesRoot || this.debug) this.newIsland(); // fresh world (pieces leave clearings; debug lifted the fog)
    this.debug = false;
    this.menu.refreshSave();
    this.menu.show();
    this.lobby.render(true);
    const rig = this.engine.rig;
    rig.autoRotate = false;
    rig._tween = null;
    this.engine.paused = true; // the menu has its own static backdrop: no 3D rendering meanwhile
  }

  // ---------- game flow ----------
  start(players, restored = null, { debug = false, winPoints, weatherLevel } = {}) {
    if (!restored && this.builtFor !== worldKey(this.seed, this.menu.world)) this.newIsland(this.seed); // chosen in the WiFi lobby
    if (debug && !restored) { // debug game: no fog of war
      const all = this.cells.map((c, i) => i);
      this.world.revealed = all;
      this.fog.reveal(all, { instant: true });
      this.showRevealed(new Set(all));
      for (const i of this.world.islands) this.discovered.add(i.id);
    }
    this.game = restored ?? new Game(players, this.world, this.graph, this.seed, { winPoints, weatherLevel });
    this.lastSaved = restored ? this.snapshot() : null;
    this.camMemory = {}; // pid -> camera view at the end of their last turn
    if (debug && !restored) for (const p of this.game.players) for (const r of Object.keys(p.resources)) p.resources[r] = DEBUG_RESOURCES;
    this.debug = debug && !restored;
    window.sotw.game = this.game;
    this.engine.paused = false;
    this.baseAz = this.engine.rig.targetAzimuth;
    this.menu.hide();
    this.hud.show();
    this.engine.rig.autoRotate = false;
    this.placer.setGame(this.game);
    this.syncTornados({ instant: true });
    this.rebuildPieces();
    if (this.net.on) this.engine.rig.turnTo(this.seatAzimuth(this.game.players.findIndex((p) => p.id === this.net.me)), 1.8, 0.42);
    this.startTurn();
    if (this.game.winner) this.showWinner();
  }

  // ---------- over WiFi ----------
  /** The host pressed "Start": create the world and the game, and hand them to the host program. */
  hostNetGame(players) {
    const world = generateWorld(this.seed, this.menu.world);
    const g = new Game(players, world, buildBoardGraph(world.cells), this.seed, { winPoints: this.menu.winPoints, weatherLevel: this.menu.weatherLevel });
    this.net.conn.send('go', JSON.stringify(NetPlay.card(g)), JSON.stringify(packWorld(world, this.seed)), JSON.stringify({ ...g.serialize(), rev: 0, by: 0 }));
  }

  /** A game over WiFi starts, or we come back to it. */
  startNet(world, st, done) {
    this.hud.closeModal();
    this.menu.hide();
    document.getElementById('splash').innerHTML = `<div class="splash-card wait"><h2>${T('Building the world…')}</h2></div>`;
    setTimeout(() => { // (lets the browser draw the card first)
      document.getElementById('splash').innerHTML = '';
      if (!this.net.on) return;
      this.newIsland(world.seed, {}, unpackWorld(world));
      this.resume(st);
      done();
    }, 60);
  }

  /** The right to move has come to this browser, or left it (over WiFi). */
  controlChanged(gained) {
    if (!this.game) return;
    if (!this.net.acting) this.hud.closeModal('offer');
    if (this._rolling) return; // the HUD follows once the resources have landed
    this.setTool(gained ? this.defaultTool() : this.net.acting ? this.tool : null);
    if (gained) this.answerOffers();
  }

  /**
   * A move made on another computer: show what happened (`ev`, null = just catch up) and take over the
   * state of the game after it (`st`). `still()` tells whether we are still in that game.
   */
  async applyRemote(st, ev, still) {
    const g = this.game, explored = new Set(g.revealed), wasSetup = g.phase === 'setup', round = g.setupRound, won = !!g.winner;
    const actor = g.player;
    // --- before the state changes ---
    clearInterval(this._spin);
    this._rolling = false;
    if (ev?.k === 'roll') { this._rolling = true; await this.spinDice(); if (!still()) return; this._rolling = false; }
    else if (ev?.k === 'sail' && ev.sunk) this.shipsView.moveThenSink(ev.ship, this.cells[ev.ci]);
    else if (ev?.k === 'rob') this.shipsView.burn(ev.target);
    else if (ev?.k === 'turn') for (const h of ev.te?.hits ?? []) this.shipsView.doom(h.ship);
    g.adopt(st);
    const fresh = [...g.revealed].filter((ci) => !explored.has(ci));
    // --- after it ---
    if (!ev || ev.k === 'sync') {
      this.showExplored(g.revealed);
      this.syncWeather();
      this.restoreWeather();
      this.syncTornados({ instant: true });
      this.rebuildPieces();
      document.getElementById('dice').innerHTML = '';
      this.startTurn();
      if (g.winner && !won) this.showWinner();
      return;
    }
    if (ev.k === 'place' || ev.k === 'undo') this.rebuildPieces();
    else this.shipsView.sync(g);
    this.applyReveal(fresh);
    if (ev.k === 'roll') { await this.showRoll(ev.r); return; }
    if (ev.k === 'turn') { this.afterTurn(ev.te, wasSetup, round); return; }
    if (ev.k === 'place') { this.showPlaced(ev.tool, ev.id, ev.e, actor); if (g.winner) return; }
    if (ev.k === 'rob') this.showRob(ev.ship, ev, actor);
    if (ev.k === 'sail' && ev.sunk) this.showSunk(ev.lost);
    if (ev.k === 'trade') this.hud.toast(T('{name}: {a} for {b}', { name: actor.name, a: resText({ [ev.from]: BANK_RATE }), b: resText({ [ev.to]: 1 }) }));
    if (ev.k === 'winover') this.showWonOver(actor, ev.from);
    if (ev.k === 'offer' && ev.to === this.net.me) this.hud.toast(T('{name} offers you {what}. You decide on your turn.', { name: actor.name, what: resText(ev.items) }));
    if (ev.k === 'answer' && ev.from === this.net.me) this.hud.toast(T(ev.ok ? '{name} has accepted your gift.' : '{name} has returned your gift.', { name: g.playerById(ev.to).name }));
    this.setTool(null);
  }

  /** The tool that is ready by itself: during setup first the town, then the roads. */
  defaultTool() {
    const g = this.game;
    if (g.phase !== 'setup') return null;
    return ['town', 'road'].find((x) => g.toolAllowed(x) && g.validSpots(x).length) ?? null;
  }

  seatAzimuth(i) { return this.baseAz + (i / this.game.players.length) * Math.PI * 2; }

  startTurn() {
    if (!this.net.on) this.hud.openTile = -1;
    if (!this.net.on) {
      // the camera returns to where this player left it last turn (first turn: their seat)
      const m = this.camMemory?.[this.game.player.id];
      if (m) this.engine.rig.turnTo(m.az, 1.6, m.zoom, { x: m.x, z: m.z });
      else this.engine.rig.turnTo(this.seatAzimuth(this.game.current), 1.8, 0.42);
    }
    if (!this.net.acting) { // over WiFi, somebody else's turn: nothing to announce, the turn bar says who it is
      this.turnRings.clear();
      this.setTool(null);
      return;
    }
    // point out this player's towns & cities once the turn card has popped up
    const g0 = this.game, pid0 = g0.player.id;
    this.turnRings.clear();
    clearTimeout(this._ringTimer);
    this._ringTimer = setTimeout(() => { if (this.game === g0 && g0.player.id === pid0) this.turnRings.show(g0, pid0); }, 900);
    if (!this.game.winner) this.hud.splash(this.game);
    this.setTool(this.defaultTool());
    this.answerOffers();
  }

  /** Trade offers waiting for the current player: accept / reject, one by one. */
  async answerOffers() {
    const g = this.game, pid = g.player.id;
    if (this._answering || !g.pendingOffersFor(pid).length) return;
    this._answering = true;
    try { await this._answerOffers(g, pid); } finally { this._answering = false; }
  }

  async _answerOffers(g, pid) {
    await new Promise((r) => setTimeout(r, 1500)); // let the turn splash play first
    const stillMine = () => this.game === g && g.player.id === pid && this.net.acting;
    for (let o; stillMine() && (o = g.pendingOffersFor(pid)[0]);) {
      const ok = await this.hud.askOffer(g, o);
      if (ok == null || !stillMine()) return; // (over WiFi: somebody else has taken over)
      g.resolveOffer(o, ok);
      this.net.publish({ k: 'answer', from: o.from, to: o.to, ok });
      const giver = g.playerById(o.from).name;
      this.hud.toast(T(ok ? 'Thank you, {name}! The goods arrive on your main island.' : 'Gift returned to {name}.', { name: giver }));
      this.setTool(this.tool);
    }
  }

  setTool(tool) {
    if (!this.game) { this.tool = null; return; }
    const g = this.game;
    if (!this.net.acting) tool = null;
    if (tool !== 'sail') this.deselectShip();
    this.stopRob();
    if (tool === 'sail') tool = this.selectedShip != null && g.shipMoves(this.selectedShip).length ? 'sail' : null;
    else if (tool && g.validSpots(tool).length === 0) {
      let msg = 'No free spot for that right now.';
      if (g.phase === 'setup') msg = g.placedThisTurn('town') ? 'Place your two roads next to your town.' : 'Place your town first.';
      else if (!g.rolled) msg = 'Roll the dice first!';
      else if (g.validSpots(tool, g.player.id, { ignoreCost: true }).length) msg = 'Not enough goods on that island yet.';
      else if (tool === 'city') msg = 'Build a town first, then upgrade it to a city.';
      this.hud.toast(T(msg));
      tool = null;
    }
    this.tool = tool;
    this.placer.setTool(tool, tool === 'sail' ? { spots: g.shipMoves(this.selectedShip) } : {});
    this.hud.selectedShip = this.selectedShip;
    if (tool) this.hud.openTile = -1;
    this.hud.update(this.game, tool);
    this.showWorkers();
  }

  /** Refresh HUD, markers and ship models after any change to the state. */
  refresh() {
    this.shipsView.sync(this.game);
    this.setTool(this.tool && this.tool !== 'sail' && this.game.validSpots(this.tool).length ? this.tool : null);
  }

  // ---------- ships ----------
  selectShip(id) {
    const g = this.game;
    if (!g || this._rolling) return;
    if (this.selectedShip === id) { this.setTool(null); return; }
    const s = g.ships.get(id);
    if (!s || s.player !== g.player.id) return;
    if (!g.shipMoves(id).length) {
      this.hud.toast(T(g.phase !== 'main' ? 'Ships sail once the game has begun.' : !g.rolled ? 'Roll the dice first, then set sail!' : 'This ship has already sailed this turn.'));
      return;
    }
    this.selectedShip = id;
    this.shipsView.select(id);
    this.setTool('sail');
  }

  deselectShip() { this.selectedShip = null; this.shipsView.select(null); }

  // ---------- piracy ----------
  startRob(id) {
    const g = this.game;
    if (!g || this._rolling) return;
    if (this.robbingShip === id) { this.setTool(null); return; }
    const targets = g.robTargets(id);
    if (!targets.length) return;
    this.setTool(null);
    this.robbingShip = id;
    this.hud.robbingShip = id;
    this.shipsView.setTargets(targets);
    this.hud.update(g, null);
    this.hud.toast(T(targets.length > 1 ? 'Pick the ship to rob!' : 'Click the enemy ship to rob it!'));
  }

  stopRob() {
    if (this.robbingShip == null) return;
    this.robbingShip = null;
    this.hud.robbingShip = null;
    this.shipsView.setTargets([]);
  }

  rob(targetId) {
    const g = this.game, id = this.robbingShip;
    if (id == null) return;
    const r = g.rob(id, targetId);
    if (!r) return;
    this.net.publish({ k: 'rob', ship: id, target: targetId, ...r });
    this.shipsView.burn(targetId);
    this.showRob(id, r, g.player);
    this.setTool(null);
    this.shipsView.sync(g);
  }

  showRob(id, r, actor) {
    const g = this.game, victim = g.playerById(r.victim).name;
    const loot = resText(r.loot);
    this.hud.toast(T(loot ? "Arr! {a} plundered {b}'s ship: {loot}. It burns and sinks!" : "{a} sank {b}'s ship — but its hold was empty!", { a: actor.name, b: victim, loot }));
    const pos = this.shipsView.screenPos(id, this.engine.camera, 0.5);
    if (pos) Object.entries(r.loot).forEach(([res, n], k) => this.hud.popup(pos.x + (k - (Object.keys(r.loot).length - 1) / 2) * 60, pos.y, `+${n}${RESOURCE_INFO[res].svg}`, PLAYERS[actor.id].color, 0.3 + k * 0.15));
  }

  showSunk(lost) {
    const what = resText(lost);
    this.hud.toast(what ? T('Into a tornado! The ship sinks with {what}.', { what }) : T('Into a tornado! The ship sinks.'));
  }

  sail(ci) {
    const g = this.game, id = this.selectedShip;
    const r = g.moveShip(id, ci);
    if (!r) return;
    this.net.publish({ k: 'sail', ship: id, ci, sunk: !!r.sunk, lost: r.lost });
    if (r.sunk) { // sailed into the tornado: glide in, then spin down
      this.shipsView.moveThenSink(id, this.cells[ci]);
      this.shipsView.sync(g);
      this.showSunk(r.lost);
    } else this.shipsView.sync(g);
    this.applyReveal(r.revealed);
    this.setTool(null);
  }

  buildShip(vi) {
    const g = this.game;
    if (this._rolling) return;
    const ship = g.buildShip(vi);
    if (!ship) {
      this.hud.toast(g.player.supply.ship <= 0 ? T('You have no ships left.') : T('A ship costs {what} from this island.', { what: resText(COSTS.ship) }));
      return;
    }
    this.net.publish({ k: 'ship' });
    this.hud.toast(T('A new ship is launched! Load it at your harbour, then set sail.'));
    this.refresh();
  }

  load(id, res, n) {
    const g = this.game;
    if (this._rolling || !g?.load(id, res, n)) return;
    this.net.publish({ k: 'load' });
    this.refresh();
  }

  offer(pid, res, island) {
    const g = this.game;
    if (this._rolling || !g?.offer(pid, res, island)) return;
    const o = g.offerFrom(g.player.id, pid);
    const tot = {}; for (const it of Object.values(o.items)) for (const [r, n] of Object.entries(it)) tot[r] = (tot[r] || 0) + n;
    this.net.publish({ k: 'offer', to: pid, items: tot });
    this.hud.toast(T('Offer for {name}: {what} — they decide on their turn.', { name: g.playerById(pid).name, what: resText(tot) }));
    this.refresh();
  }

  /** Overlay buttons follow their ship / harbour on screen. */
  placeOverlays() {
    const g = this.game, cam = this.engine.camera, v3 = this._v3 ??= new THREE.Vector3();
    this.hud.placeOverlays((key) => {
      const [kind, id] = key.split(':');
      if (kind === 'ship') return this.shipsView.screenPos(+id, cam);
      if (kind === 'tile') {
        const w = axialToWorld(this.cells[+id].q, this.cells[+id].r);
        v3.set(w.x, 0.9, w.z).project(cam);
        return v3.z > 1 ? null : { x: (v3.x + 1) / 2 * innerWidth, y: (1 - v3.y) / 2 * innerHeight };
      }
      const v = this.graph.vertices[+id];
      let sx = 0, sz = 0;
      for (const ci of g.waterAt(+id)) { const c = axialToWorld(this.cells[ci].q, this.cells[ci].r); sx += c.x - v.x; sz += c.z - v.z; }
      const d = Math.hypot(sx, sz) || 1;
      v3.set(v.x + (sx / d) * 0.3, 0.02, v.z + (sz / d) * 0.3).project(cam); // just below the harbour (ships float above theirs)
      if (v3.z > 1) return null;
      return { x: (v3.x + 1) / 2 * innerWidth, y: (1 - v3.y) / 2 * innerHeight };
    });
  }

  /** Which island is the camera looking at? Its resources show under the main ones. */
  trackFocus() {
    const f = this.engine.rig._focus;
    if (!f || !this.game) return;
    let best = 0, bd = 3.2;
    for (const isl of this.game.islands) {
      if (isl.id === 0 || !this.discovered.has(isl.id)) continue;
      const d = Math.hypot(isl.x - f.x, isl.z - f.z);
      if (d < bd) { bd = d; best = isl.id; }
    }
    if (best !== this.hud.focusIsland) { this.hud.focusIsland = best; this.hud.update(this.game, this.tool); }
  }

  place(tool, id) {
    const g = this.game;
    const entry = g.place(tool, id);
    if (!entry) return;
    this.net.publish({ k: 'place', tool, id, e: { src: { kind: entry.src.kind }, island: entry.island, gained: entry.gained, unloaded: entry.unloaded } });
    this.rebuildPieces();
    this.applyReveal(entry.revealed);
    this.showPlaced(tool, id, entry, g.player);
    if (g.winner) return;
    // setup: town -> roads automatically; otherwise keep the tool while it still works
    let next = null;
    if (g.phase === 'setup') next = this.defaultTool();
    else if (tool !== 'city' && g.validSpots(tool).length) next = tool;
    this.setTool(next);
  }

  /** What `actor` gets for a new piece: goods popping up, a landing on a new island, or the victory. */
  showPlaced(tool, id, entry, actor) {
    const g = this.game;
    const v0 = tool === 'road' ? null : this.graph.vertices[id];
    if (entry.src?.kind === 'cargo') {
      this.hud.toast(T('{name} settles on {island}!', { name: actor.name, island: g.islandName(entry.island) }) + (Object.keys(entry.unloaded).length ? ' ' + T('The rest of the cargo is unloaded.') : ''));
      Object.entries(entry.unloaded).forEach(([res, n], k) => this.popupAt(v0.x, v0.z, res, n, actor.id, 0.3 + k * 0.2, k));
    }
    // starting town pays out: show the resources popping up from the town
    const gained = Object.entries(entry.gained);
    if (gained.length) {
      const v = this.graph.vertices[id];
      gained.forEach(([res, n], k) => this.popupAt(v.x, v.z, res, n, actor.id, k * 0.25, k));
    }
    if (v0) { // every town and city brings a worker
      const p = new THREE.Vector3(v0.x, 0.45, v0.z).project(this.engine.camera);
      this.hud.popup((p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight + 34, `+${BUILD_WORKERS}${workerIcon(PLAYERS[actor.id].color)}`, PLAYERS[actor.id].color, 0.2);
    }
    if (g.winner) this.showWinner();
  }

  showWinner() {
    const g = this.game;
    this.setTool(null);
    this.hud.winner(g.winner, () => this.leaveWonGame(), g.winPoints);
    this.celebrate(g.winner.id);
  }

  /** Floating "+n resource" bubble above a board point. */
  popupAt(x, z, res, n, pid, delay = 0, stack = 0) {
    const p = new THREE.Vector3(x, 0.45, z).project(this.engine.camera);
    const sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight - stack * 30;
    this.hud.popup(sx, sy, `+${n}${RESOURCE_INFO[res].svg}`, PLAYERS[pid].color, delay);
  }

  trade(from, to, island = 0) {
    if (this._rolling || !this.game?.trade(from, to, island)) return;
    this.net.publish({ k: 'trade', from, to });
    this.hud.toast(T('Traded {a} for {b}', { a: resText({ [from]: BANK_RATE }), b: resText({ [to]: 1 }) }));
    this.refresh(); // refresh HUD & build options
  }

  undo() {
    if (this._rolling || !this.game?.undo()) return;
    this.net.publish({ k: 'undo' });
    this.rebuildPieces();
    this.deselectShip();
    this.setTool(this.defaultTool());
  }

  endTurn() {
    const g = this.game;
    if (this._rolling) return;
    const blocker = g.endTurnBlocker();
    if (blocker) { this.hud.toast(blocker); return; }
    const wasSetup = g.phase === 'setup';
    const round = g.setupRound;
    const rig = this.engine.rig;
    this.camMemory[g.player.id] = { az: rig.targetAzimuth, zoom: rig.targetZoom, x: rig.goal.x, z: rig.goal.z };
    g.endTurn();
    this.net.helping = false;
    this.net.publish({ k: 'turn', te: wasSetup ? null : g.tornadoEvent });
    this.afterTurn(wasSetup ? null : g.tornadoEvent, wasSetup, round);
  }

  /** The turn has passed on: weather wears off, tornados move on, the next player begins. */
  afterTurn(te, wasSetup, round) {
    const g = this.game;
    if (wasSetup && g.phase === 'setup' && round === 1 && g.setupRound === 2) this.hud.toast(T('Second setup round — now in reverse order!'));
    this.syncWeather();
    document.getElementById('dice').innerHTML = '';
    this.hud.update(g, null);
    this.startTurn();
    if (wasSetup && g.phase === 'main') this.hud.toast(T('Setup complete — let the rolling begin!'));
    if (te) {
      this.syncTornados();
      if (te.hits.length) {
        for (const h of te.hits) this.shipsView.doom(h.ship);
        setTimeout(() => {
          for (const h of te.hits) this.shipsView.burn(h.ship, { fire: false });
          this.hud.toast(T('A tornado struck!') + ' ' + te.hits.map((h) => (Object.keys(h.lost).length ? T("{name}'s ship sank with {what}", { name: g.playerById(h.player).name, what: resText(h.lost) }) : T("{name}'s ship sank", { name: g.playerById(h.player).name }))).join('; ') + '.');
        }, 2000);
      }
    }
  }

  roll() {
    const g = this.game;
    if (!g?.canRoll() || this._rolling) return;
    this._rolling = true;
    document.getElementById('rollBtn').disabled = true;
    this.spinDice().then(() => {
      if (this.game !== g) return;
      this._rolling = false;
      if (!this.net.acting) { document.getElementById('dice').innerHTML = ''; this.setTool(null); return; } // (over WiFi: somebody else has taken over)
      const r = g.roll();
      this.net.publish({ k: 'roll', r });
      this.showRoll(r);
    });
  }

  /** Let the dice tumble for a moment. */
  spinDice() {
    return new Promise((resolve) => {
      let ticks = 0;
      clearInterval(this._spin);
      this._spin = setInterval(() => {
        this.hud.dice(1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6), true);
        if (++ticks >= 9) { clearInterval(this._spin); resolve(); }
      }, 70);
    });
  }

  /** Reveal a roll and pay out; resolves once everything has landed. */
  showRoll(r) {
    const g = this.game;
    this.hud.dice(r.a, r.b, false); // just the two dice; the weather check stays hidden
    this.tokens?.flash(r.sum);
    if (r.weather && r.weather.ci >= 0) this.strikeWeather(r.weather);
    else if (!r.events.length) this.hud.toast(T('{n} — nobody gets anything this time.', { n: r.sum }));
    // resources fly from each producing settlement (one at a time) to its owner's name tag
    const bySettlement = new Map();
    r.events.forEach((e) => bySettlement.set(e.vi, [...(bySettlement.get(e.vi) || []), e]));
    const flights = [];
    let k = 0;
    for (const [vi, evs] of bySettlement) {
      const v = this.graph.vertices[vi];
      const p = new THREE.Vector3(v.x, 0.4, v.z).project(this.engine.camera);
      const sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight;
      evs.forEach((e, j) => flights.push(this.hud.fly(sx + j * 22 - (evs.length - 1) * 11, sy, e.pid, e.res, e.n, 0.5 + k * 0.55 + j * 0.12)));
      k++;
    }
    this._rolling = true; // keep buttons locked until everything has landed
    const landed = flights.length ? Promise.race([Promise.all(flights), new Promise((ok) => setTimeout(ok, 3000 + k * 550))]) : Promise.resolve(); // (a hidden tab doesn't animate)
    return landed.then(() => { if (this.game !== g) return; this._rolling = false; this.setTool(null); });
  }

  // ---------- weather ----------
  /** Height (world y) of the terrain of tile `ci` under world point (x, z). */
  sampler(ci) {
    const tile = this.engine.tiles[ci];
    tile.group.updateMatrixWorld(true);
    const meshes = [];
    for (const o of tile.group.children) if (o.isMesh && !o.isInstancedMesh && o.visible) meshes.push(o); // the ground and old huts, not the production building
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
    return (x, z) => {
      ray.set(o.set(x, 5, z), down);
      const hit = ray.intersectObjects(meshes, false)[0];
      return hit ? hit.point.y : 0.16;
    };
  }

  strikeWeather(w) {
    const { x, z } = axialToWorld(this.cells[w.ci].q, this.cells[w.ci].r);
    this.weatherFX.get(w.ci)?.dispose();
    const fx = createWeatherFX(w.kind, { x, z }, this.sampler(w.ci), { target: this.engine.tiles[w.ci].group });
    this.engine.scene.add(fx.group);
    this.weatherFX.set(w.ci, fx);
    this.engine.tiles[w.ci].setWeather?.(w.kind);
    this.syncWorks();
    this.tokens?.setWeather(this.game.weather, this.game.players.length);
    this.hud.weatherBanner(w, (pid) => this.game.playerById(pid).name);
    // losses: red "-n" bubbles over the struck tile
    const p = new THREE.Vector3(x, 0.6, z).project(this.engine.camera);
    const sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight;
    w.losses.forEach((l, i) => { if (l.n) this.hud.popup(sx + (i - (w.losses.length - 1) / 2) * 70, sy, `−${l.n}${RESOURCE_INFO[l.res].svg}`, PLAYERS[l.pid].color, 0.4 + i * 0.2); });
    w.deaths?.forEach((pid, i) => this.hud.popup(sx + (i - (w.deaths.length - 1) / 2) * 70, sy + 44, `−1${workerIcon(PLAYERS[pid].color)}`, PLAYERS[pid].color, 0.8 + i * 0.2));
    this.showWorkers();
  }

  /** Remove effects whose weather has worn off; refresh badges. */
  syncWeather() {
    for (const [ci, fx] of this.weatherFX) {
      if (this.game?.weather.has(ci)) continue;
      fx.dispose();
      this.weatherFX.delete(ci);
      this.engine.tiles[ci]?.setWeather?.(null);
    }
    this.syncWorks();
    if (this.game) this.tokens?.setWeather(this.game.weather, this.game.players.length);
  }

  /**
   * Production buildings: one on every tile that a town or castle touches; they stand still in bad weather.
   * Always worked out from the game state, so loading, undo and moves from other computers need nothing extra.
   */
  syncWorks({ instant = false } = {}) {
    const g = this.game;
    if (!g) return;
    this.engine.tiles.forEach((t, ci) => {
      t.setWorked?.(g.isWorked(ci), { instant });
      t.setStopped?.(g.weather.has(ci));
    });
  }

  /** Re-render all pieces from the game state (gates/junctions adapt to new roads). */
  rebuildPieces() {
    const board = this.engine.board;
    const first = !this.piecesRoot;
    if (this.piecesRoot) {
      board.remove(this.piecesRoot);
      this.piecesRoot.traverse((o) => { if ((o.isMesh || o.isLineSegments) && !o.geometry.userData.shared) o.geometry.dispose(); });
    }
    this.piecesRoot = new THREE.Group();
    this.piecesRoot.name = 'pieces';
    board.add(this.piecesRoot);
    buildPieces(this.piecesRoot, this.engine.tiles, this.graph, this.game, this.cells, { cleared: this.game.cleared });
    this.syncWorks({ instant: first }); // (a loaded game shows its buildings right away)
    this.shipsView.sync(this.game);
  }
}

export { PLAYERS };
