// Playing over WiFi, part 3: the game itself (part 1: connection.js, part 2: lobby.js).
//
// Every computer runs the whole game. Only the browser "in control" (ctl) may move: that of the player whose
// turn it is or, while they are away, the host's, who can then play the turn for them. After every move it sends
//   ev  what happened, so that the others can show it (dice, flying resources, sailing ships …)
//   st  the complete state of the game afterwards, which the others simply take over
// so the computers can never drift apart, whatever gets lost on the way. Moves of others are shown one after the
// other; a browser that is far behind (hidden tab, reconnected) skips the show and jumps to the latest state.
// The camera is never sent: everybody looks around on their own.

import { t } from '../i18n.js';

const TITLE = document.title;

export class NetPlay {
  constructor(controller, conn) {
    this.c = controller;
    this.conn = conn;
    this.on = false;
    this._reset();
    conn.on('start', (d) => this._start(d));
    conn.on('s', (d) => this._push(d));
    conn.on('c', (d) => this._push(d));
    conn.on('room', () => this._room());
    conn.on('offline', () => this._changed());
  }

  _reset() {
    this.rid = 0;
    this.me = null;          // my player id (colour)
    this.ctl = 0;            // who may move (pid of the host program)
    this.helping = false;    // we have agreed to play this turn for somebody who is away
    this.rev = 0; this.by = 0;
    this.known = new Map();  // every state we have seen: number -> who made it
    this.queue = [];
    this.busy = false;
    this._sig = '';
  }

  // ---------- who may do what ----------
  /** Does this browser play the current turn? (always true on one computer) */
  get acting() {
    if (!this.on) return true;
    return this.ctl === this.conn.room?.you && (this.c.game.player.id === this.me || this.helping);
  }
  _online(pid) { return !!this.conn.room?.players.find((p) => p.color === pid)?.online; }
  /** The current player is away and it is up to us to play for them, if we like. */
  get canHelp() { return this.on && !this.helping && !this.c.game.winner && this.ctl === this.conn.room?.you && !this._online(this.c.game.player.id); }

  /** How the HUD shows the game on this computer (null = everybody on one computer). */
  perspective() {
    if (!this.on) return null;
    const cur = this.c.game.player.id, acting = this.acting;
    return { me: this.me, pid: acting ? cur : this.me, acting, helping: this.helping && acting, canHelp: this.canHelp, away: !this._online(cur), isAway: (pid) => !this._online(pid) };
  }

  /** May the user move now? Says why not. */
  mayAct() {
    if (!this.on) return true;
    if (this.conn.offline) { this.c.hud.toast(t('No connection to the host computer. Trying again…')); return false; }
    if (this.acting) return true;
    if (!this.c.game.winner) this.c.hud.toast(t("It's {name}'s turn.", { name: this.c.game.player.name }));
    return false;
  }

  help(v) {
    if (v && !this.canHelp) return;
    this.helping = v;
    this._changed();
  }

  // ---------- sending ----------
  /** Tell the others about a move that has just been made here. */
  publish(ev) {
    if (!this.on) return;
    const g = this.c.game;
    this.rev++; this.by = this.conn.room.you; this.known.set(this.rev, this.by);
    this.conn.send('s', `${this.by}-${this.rev}-${Math.random().toString(36).slice(2, 8)}`, g.current, g.winner ? 1 : 0,
      JSON.stringify(NetPlay.card(g)), JSON.stringify(ev), JSON.stringify({ ...g.serialize(), rev: this.rev, by: this.by }));
  }

  /** The few facts about a game shown in the list of saved games. */
  static card(g) {
    return { turn: g.turn, round: g.round, islands: g.islands.length, winPoints: g.winPoints, players: g.players.map((p) => ({ name: p.name, color: p.id, points: g.points(p.id) })) };
  }

  // ---------- receiving ----------
  _start(d) {
    if (this.on && d.rid === this.rid) { // only the connection was renewed, or our move came too late
      if (d.st.rev === this.rev && d.st.by === this.by) return this._push({ ctl: d.ctl });
      if (d.ctl === this.conn.room.you && d.st.rev < this.rev && this.known.get(d.st.rev) === d.st.by) { // our last moves are still on their way
        this.ctl = d.ctl; this.publish({ k: 'sync' }); return;
      }
      return this._push({ ctl: d.ctl, st: d.st, full: true });
    }
    const me = this.conn.me;
    if (!me) return;
    this._reset();
    this.on = true; this.rid = d.rid; this.me = me.color; this.ctl = d.ctl; this.rev = d.st.rev ?? 0; this.by = d.st.by ?? 0;
    this.known.set(this.rev, this.by);
    this.busy = true; // moves that arrive while the world is being built have to wait
    this.c.startNet(d.world, d.st, () => { this._changed(true); this.busy = false; this._pump(); });
  }

  _push(it) { if (this.on) { this.queue.push(it); this._pump(); } }

  async _pump() {
    if (this.busy) return;
    this.busy = true;
    const rid = this.rid;
    while (this.on && this.rid === rid && this.queue.length) {
      const it = this.queue.shift();
      if (!it.st) { this.ctl = it.ctl; this._changed(); continue; }
      this.ctl = it.ctl;
      this.helping = false;
      this.rev = it.st.rev; this.by = it.st.by; this.known.set(this.rev, this.by);
      const skip = it.full || document.hidden || this.queue.filter((q) => q.st).length > 4;
      try { await this.c.applyRemote(it.st, skip ? null : it.ev, () => this.on && this.rid === rid); } catch (e) { console.error(e); }
      if (this.on && this.rid === rid) this._changed();
    }
    if (this.rid === rid) this.busy = false;
  }

  _room() {
    if (!this.on) return;
    if (this.conn.room.phase === 'lobby') {
      if (this.c.game?.winner) return;       // let everybody enjoy the fireworks; the button leads back to the menu
      const restarted = !this.conn.room.you; // the host program knows nobody: it was started again
      this.c.showMenu();
      this.c.lobby.say(restarted ? 'The host program was restarted. The host can continue the game under “Saved games”.' : 'The host has ended the game. It is saved on the host computer.');
      return;
    }
    this._changed();
  }

  /** Something about who may move has changed: refresh what depends on it. */
  _changed(force = false) {
    this._bar();
    const g = this.c.game;
    if (!this.on || !g) return;
    const cur = g.player.id, acting = this.acting;
    if (this.helping && (!acting || cur === this.me || this._online(cur))) { this.helping = false; return this._changed(force); }
    document.title = acting && !g.winner ? `● ${t('Your turn')} · ${TITLE}` : TITLE;
    const sig = [g.turn, acting, this.canHelp, g.players.map((p) => this._online(p.id))].join();
    if (sig === this._sig && !force) return;
    const was = this._sig.split(',');
    this._sig = sig;
    this.c.controlChanged(acting && (was[1] !== 'true' || was[0] !== String(g.turn)));
  }

  /** Warning across the top while the host computer cannot be reached. */
  _bar() {
    let el = document.getElementById('netBar');
    if (!el) { el = document.createElement('div'); el.id = 'netBar'; document.body.appendChild(el); }
    el.hidden = !(this.on && this.conn.offline);
    el.textContent = t('No connection to the host computer. Trying again…');
  }

  stop() {
    this.on = false;
    this._reset();
    this._bar();
    document.title = TITLE;
  }
}
