// Playing over WiFi, part 1: the connection to the host program (multiplayer/host.pl, on Windows host.cs).
// The messages are described at the top of host.pl. Part 2 is the lobby in the start menu (lobby.js),
// part 3 what happens during the game (netplay.js).
//
// The page can only play over WiFi when it was opened from the host program: `helper` is null otherwise.

const SEAT_KEY = 'sotw-seat';

/** This browser tab's secret seat number, kept when the page is reloaded. */
function seatId() {
  const make = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
  try {
    const v = sessionStorage.getItem(SEAT_KEY) || make();
    sessionStorage.setItem(SEAT_KEY, v);
    return v;
  } catch { return make(); }
}

export class Connection {
  constructor() {
    this.id = seatId();
    this.helper = null;    // { port, addr } of the host program
    this.room = null;      // last 'room' message: who is here, who is the host, the chosen world …
    this.offline = false;
    this.leaving = false;  // we left the game on purpose
    this._es = null;
    this._queue = [];
    this._busy = false;
    this._handlers = {};
    setInterval(() => { if (this.room?.you) this.send('p'); }, 5000);
    window.addEventListener('pagehide', () => this._es?.close());
  }

  /** Listen to 'room', 'start', 's', 'c', 'no', 'dup' (from the host program) and 'offline' (true / false). */
  on(type, fn) { (this._handlers[type] ??= []).push(fn); }
  _emit(type, data) { for (const fn of this._handlers[type] ?? []) fn(data); }

  get me() { return this.room?.players.find((p) => p.pid === this.room.you) ?? null; }
  get isHost() { return !!this.room?.you && this.room.host === this.room.you; }

  /** Is this page served by the host program? Then connect to it. */
  async init() {
    if (!/^https?:$/.test(location.protocol)) return false;
    try {
      const r = await fetch('./mp/info');
      const d = r.ok ? await r.json() : null;
      if (d?.settlers) this.helper = d;
    } catch { /* an ordinary web server */ }
    if (this.helper) this._connect();
    return !!this.helper;
  }

  _connect() {
    this._es?.close();
    const es = this._es = new EventSource(`./mp/events?id=${this.id}`);
    const setOffline = (v) => { if (this.offline !== v) { this.offline = v; this._emit('offline', v); } };
    es.onopen = () => setOffline(false);
    es.onerror = () => {
      setOffline(true);
      if (es.readyState === EventSource.CLOSED) setTimeout(() => { if (this._es === es) this._connect(); }, 2000);
    };
    for (const type of ['room', 'start', 's', 'c', 'no', 'dup']) {
      es.addEventListener(type, (e) => {
        let d;
        try { d = JSON.parse(e.data); } catch { return; }
        if (type === 'room') { this.room = d; if (d.phase === 'lobby') this.leaving = false; }
        if (type === 'dup') { es.close(); this._es = null; this.helper = null; this.room = null; }
        if (type === 'start' && this.leaving) return;
        this._emit(type, d);
      });
    }
  }

  /** Send a message; its parts must not contain tabs or line breaks (JSON never does). */
  send(type, ...parts) {
    if (!this.helper) return;
    this._queue.push([type, ...parts].join('\t'));
    this._pump();
  }

  async _pump() {
    if (this._busy || !this._queue.length) return;
    this._busy = true;
    const lines = this._queue;
    this._queue = [];
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 8000);
    try {
      const r = await fetch(`./mp/send?id=${this.id}`, { method: 'POST', headers: { 'X-Settlers': '1' }, body: lines.join('\n'), signal: abort.signal });
      if (!r.ok) throw new Error(r.status);
    } catch { // try again, in the same order
      this._queue = lines.filter((l) => l !== 'p').concat(this._queue);
      await new Promise((r) => setTimeout(r, 700));
    }
    clearTimeout(timer);
    this._busy = false;
    this._pump();
  }

  join(me) { this.leaving = false; this.send('j', JSON.stringify(me)); }
  leave() { this.leaving = true; this.send('l'); }
}
