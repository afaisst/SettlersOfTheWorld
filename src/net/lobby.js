// Playing over WiFi, part 2: the "Over WiFi" tab of the start menu. Without the host program it explains how to
// host a game; with it, it shows the address for the others, who is here, and the games saved on the host computer.
// The host uses the "Your world" section of the menu for the world and its rules, everybody else sees a summary.

import { PLAYERS } from '../pieces/pieces.js';
import { townIcon, diceIcon } from '../game/icons.js';
import { COLORS } from '../game/menu.js';
import { WEATHER_LEVELS } from '../game/game.js';
import { t, lang } from '../i18n.js';

const ME_KEY = 'sotw-netme';
const ZIP = 'https://github.com/afaisst/SettlersOfTheWorld/archive/refs/heads/main.zip';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const colorOf = (id) => PLAYERS[id]?.color ?? '#ccc';

export class Lobby {
  /** seed() -> number of the chosen world; onStart(players) creates the game (host only). */
  constructor(conn, { menu, seed, onStart }) {
    Object.assign(this, { conn, menu, seed, onStart });
    this.body = document.getElementById('netBody');
    this.actions = document.getElementById('netActions');
    this.notice = '';
    this._sig = '';
    this.mine = { name: menu.randomName(), color: COLORS[0] };
    try { Object.assign(this.mine, JSON.parse(localStorage.getItem(ME_KEY) || '{}')); } catch { /* ignore */ }

    conn.on('room', () => { this.sendSetup(); this.render(); });
    conn.on('offline', () => this.render());
    conn.on('start', () => { this.notice = ''; });
    conn.on('no', (why) => this.say(why === 'full' ? 'The game is full. Four players at most.' : 'A game is being played. Wait until it is over, or enter the name you had to take your place again.'));
    conn.on('dup', () => this.say('This game is open in another tab.'));
    this.render();
    conn.init().then((hosted) => { if (hosted && !menu.el.hidden) menu.setMode('wifi'); this.render(); });
  }

  /** Show a message at the top of the tab (an English text, translated here). */
  say(text) { this.notice = text; this.render(true); }

  /** The host tells the others which world and rules are chosen. */
  sendSetup() {
    const { conn, menu } = this;
    if (!conn.isHost || conn.room.phase !== 'lobby' || conn.room.load) return;
    const s = { seed: this.seed(), islands: menu.world.islands, size: menu.world.size, weather: menu.weatherLevel, win: menu.winPoints };
    if (Object.keys(s).every((k) => conn.room.setup[k] === s[k])) return;
    conn.send('u', JSON.stringify(s));
  }

  // ---------- drawing ----------
  render(force = false) {
    const { conn, body } = this;
    if (this.menu.el.hidden) return;
    const room = conn.room;
    const sig = JSON.stringify([conn.helper, room, conn.offline, this.notice, this.mine]);
    if (!force && sig === this._sig) return;
    this._sig = sig;
    const input = body.querySelector('input'), caret = input && document.activeElement === input ? input.selectionStart : null;
    const playing = room?.phase === 'play', host = conn.isHost && !playing && !room.load;
    this.menu.el.dataset.net = !conn.helper ? 'off' : host ? 'host' : 'guest';
    const warn = (this.notice ? `<p class="net-warn">${t(this.notice)}</p>` : '') + (conn.offline ? `<p class="net-warn">${t('No connection to the host computer. Trying again…')}</p>` : '');
    if (!conn.helper) { body.innerHTML = warn + this._howTo(); this.actions.innerHTML = ''; return; }
    if (!room) { body.innerHTML = `${warn}<p>${t('Connecting…')}</p>`; this.actions.innerHTML = ''; return; }
    body.innerHTML = warn + this._address() + (room.load && !playing ? this._saved() : playing ? this._playing() : this._players() + this._summary() + this._saves());
    this.actions.innerHTML = this._buttons(playing);
    this._wire();
    if (caret != null) { const el = body.querySelector('input'); el?.focus(); el?.setSelectionRange(caret, caret); }
  }

  _address() {
    const { room } = this.conn;
    return `<div class="section-head"><span class="section-title">${t('The others open this address')}</span></div>
      <div class="net-addr" translate="no">http://${esc(room.addr[0] ?? location.hostname)}:${room.port}</div>
      <p>${t('In any browser on the same WiFi. There is nothing to install.')}</p>`;
  }

  _row(p, extra = '', cls = '') {
    return `<div class="player-row ${cls}" style="--pc:${colorOf(p.color)}"><div class="crest">${townIcon(colorOf(p.color))}</div><b>${esc(p.name)}</b>${extra}</div>`;
  }

  /** Lobby: everybody who is here; the own row can be edited like those of a game on one computer. */
  _players() {
    const { room, me, isHost } = this.conn;
    const taken = room.players.filter((p) => p.pid !== room.you).map((p) => p.color);
    const color = me?.color ?? (taken.includes(this.mine.color) ? COLORS.find((c) => !taken.includes(c)) ?? this.mine.color : this.mine.color);
    const own = `<div class="player-row" style="--pc:${colorOf(color)}"><div class="crest">${townIcon(colorOf(color))}</div>
      <input maxlength="18" spellcheck="false" value="${esc(this.mine.name)}" aria-label="${t('Settlement name')}" />
      <div class="swatches">${COLORS.map((c) => `<button type="button" class="swatch ${c === color ? 'on' : ''}" data-c="${c}" title="${t(PLAYERS[c].name)}" style="background:${colorOf(c)}" ${taken.includes(c) ? 'disabled' : ''}></button>`).join('')}</div>
      <button type="button" class="icon-btn reroll" title="${t('Random name')}">${diceIcon()}</button></div>`;
    const rows = room.players.map((p) => (p.pid === room.you ? own : this._row(p,
      `${p.pid === room.host ? `<em>${t('host')}</em>` : ''}${p.online ? '' : `<em>${t('away')}</em>`}${isHost ? `<button type="button" class="icon-btn remove" data-kick="${p.pid}" title="${t('Remove')}">×</button>` : ''}`, p.online ? '' : 'away'))).join('');
    const full = !me && room.players.length >= 4;
    return `<div class="section-head"><span class="section-title">${t('Players')}</span><span class="hint">${t('{n} of 4', { n: room.players.length })}</span></div>
      ${rows}${me || full ? '' : `<p>${t('Choose the name of your settlement and a colour:')}</p>${own}`}`;
  }

  /** What the host has chosen, for the others. */
  _summary() {
    const { room, isHost } = this.conn, s = room.setup;
    if (isHost || s?.seed == null) return '';
    const size = s.islands > 1 ? ` (${t(cap(String(s.size)))})` : '';
    return `<div class="net-world"><b>${t('World no. {n}', { n: esc(s.seed) })}</b><br>${t('Islands')}: ${esc(s.islands)}${esc(size)} · ${t('Bad weather')}: ${WEATHER_LEVELS[s.weather] != null ? t(cap(s.weather)) : ''} · ${t('Points to win')}: ${esc(s.win)}</div>`;
  }

  /** Games saved on the host computer (only the host gets the list). */
  _saves() {
    const { saves } = this.conn.room;
    if (!saves?.length) return '';
    return `<div class="net-saves"><div class="section-head"><span class="section-title">${t('Saved games')}</span></div>${saves.map((v) => `<div class="net-save">${this._save(v)}
      <button type="button" class="btn btn-tiny btn-sun" data-load="${esc(v.id)}">${t('Continue')}</button><button type="button" class="icon-btn" data-del="${esc(v.id)}" title="${t('Delete')}">×</button></div>`).join('')}</div>`;
  }
  _save(v) {
    const when = new Date(v.date * 1000).toLocaleString(lang === 'de' ? 'de-DE' : [], { dateStyle: 'medium', timeStyle: 'short' });
    return `<div>${esc(when)} · ${t('turn {n}', { n: esc(v.card.turn) })}<small>${(v.card.players ?? []).map((p) => `<span class="dot" style="background:${colorOf(p.color)}"></span> ${esc(p.name)} ${esc(p.points)}`).join(' &nbsp; ')}</small></div>`;
  }

  /** A saved game was picked: everybody says who they are (the right name is recognised by itself). */
  _saved() {
    const { room, me } = this.conn, v = room.load;
    const rows = v.card.players.map((p, i) => {
      const who = room.players.find((q) => q.seat === i);
      return this._row(p, who ? `<em>${t(who.pid === room.you ? 'you' : 'is here')}</em>` : me?.seat != null ? `<em>${t('not here yet')}</em>` : `<button type="button" class="btn btn-tiny btn-sun" data-seat="${i}">${t("That's me")}</button>`);
    }).join('');
    return `<div class="section-head"><span class="section-title">${t('Continue a saved game')}</span></div><div class="net-save">${this._save(v)}</div>${rows}`;
  }

  /** A game is being played, and we are not (or no longer) in it. */
  _playing() {
    const { room, me } = this.conn;
    const away = room.players.filter((p) => !p.online);
    const back = me ? '' : away.length ? `<p>${t('Take your place again:')}</p>` : `<p>${t('Nobody is missing. Wait until the game is over.')}</p>`;
    return `<div class="section-head"><span class="section-title">${t('A game is being played')}</span></div>${back}
      ${room.players.map((p) => this._row(p, p.pid === room.you ? `<em>${t('you')}</em>` : p.online ? '' : me ? `<em>${t('away')}</em>` : `<button type="button" class="btn btn-tiny btn-sun" data-back="${p.pid}">${t("That's me")}</button>`)).join('')}`;
  }

  _buttons(playing) {
    const { room, me, isHost } = this.conn;
    const btn = (id, label, cls = 'btn-play', off = false) => `<button type="button" class="btn ${cls}" data-a="${id}" ${off ? 'disabled' : ''}>${t(label)}</button>`;
    const link = (id, label) => `<button type="button" class="net-link" data-a="${id}">${t(label)}</button>`;
    const wait = (label) => `<p class="hint">${t(label)}</p>`;
    if (playing) return (me ? btn('join', 'Back to the game') : '') + (isHost ? link('end', 'End the game for everybody') : '');
    if (room.load) {
      const missing = room.load.card.players.some((_, i) => !room.players.some((q) => q.seat === i));
      return (me?.seat == null ? wait('Which player are you?') : isHost ? btn('go', 'Continue the game') + (missing ? wait('Whoever is not here yet can join later. You can play their turns meanwhile.') : '') : wait('Waiting for the host to continue the game…'))
        + (isHost ? link('new', 'Start a new game instead') : me ? link('leave', 'Leave') : '');
    }
    if (!me) return room.players.length >= 4 ? wait('The game is full. Four players at most.') : btn('join', 'Join');
    if (isHost) return btn('go', room.players.length < 2 ? 'Waiting for players…' : 'Start the game', 'btn-play', room.players.length < 2) + link('leave', 'Leave');
    return wait('Waiting for the host to start the game…') + link('leave', 'Leave');
  }

  _howTo() {
    const web = location.protocol === 'https:'; // the published page; the host program and a local copy use http
    return `<div class="section-head"><span class="section-title">${t('Host a game over WiFi')}</span></div>
      ${web ? `<p class="net-warn">${t('On this web page only “Same computer” works. For a game over WiFi, one of you downloads the game and hosts it.')}</p>` : ''}
      <p>${t('Two to four people play together, each on their own computer in the same WiFi. One computer is the host:')}</p>
      <ol>${web ? `<li><a href="${ZIP}">${t('Download the game')}</a> ${t('on the host computer (Mac, Windows or Linux) and unpack it.')}</li>` : ''}
        <li>${t('In the game folder on the host computer, double-click <b>start_wifi_game.command</b> (Mac) or <b>start_wifi_game.bat</b> (Windows). The game opens in the browser.')}</li>
        <li>${t('The others open the address it shows in their browser. They need no files and no internet.')}</li>
        <li>${t('Everybody joins with a name, and the host starts the game.')}</li></ol>
      <p>${t('If macOS blocks the file the first time, allow it in System Settings → Privacy & Security → Open Anyway. If Windows asks about the firewall, click “Allow access”.')}</p>
      <p>${t('The host computer has to stay on while you play. Some guest and office networks do not let computers reach each other; a phone hotspot works as well.')}</p>`;
  }

  // ---------- clicks ----------
  _wire() {
    const { conn, body } = this;
    const each = (sel, fn) => body.querySelectorAll(sel).forEach((b) => { b.onclick = () => fn(b); });
    const input = body.querySelector('input');
    if (input) {
      input.oninput = () => { this.mine.name = input.value; this._keep(); };
      input.onchange = () => this._changed();
      input.onkeydown = (e) => { if (e.key === 'Enter') { if (conn.me) input.blur(); else this._join(); } };
    }
    each('.swatch', (b) => { this.mine.color = b.dataset.c; this._changed(); });
    each('.reroll', () => { this.mine.name = this.menu.randomName(); this._changed(); });
    each('[data-kick]', (b) => conn.send('k', b.dataset.kick));
    each('[data-load]', (b) => { if (!conn.me) this._join(); conn.send('load', b.dataset.load); });
    each('[data-del]', (b) => { if (this._sure(b, '?')) { if (!conn.me) this._join(); conn.send('x', b.dataset.del); } });
    each('[data-seat]', (b) => {
      if (!conn.me) this._join(conn.room.load.card.players[b.dataset.seat].name);
      conn.send('a', b.dataset.seat);
    });
    each('[data-back]', (b) => this._join(conn.room.players.find((p) => p.pid === +b.dataset.back)?.name));
    const act = {
      join: () => this._join(conn.room.phase === 'play' ? conn.me?.name : undefined),
      leave: () => conn.send('l'),
      new: () => conn.send('load'),
      end: (b) => { if (this._sure(b, t('Click again to end it. The game stays saved.'))) conn.send('end'); },
      go: () => {
        if (conn.room.load) conn.send('go');
        else this.onStart(conn.room.players.map((p) => ({ id: p.color, name: p.name })));
      },
    };
    this.actions.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => act[b.dataset.a](b); });
  }

  _keep() { try { localStorage.setItem(ME_KEY, JSON.stringify(this.mine)); } catch { /* ignore */ } }
  _changed() {
    this._keep();
    if (this.conn.me) this.conn.send('j', JSON.stringify(this.mine));
    this.render(true);
  }
  _join(name = this.mine.name) {
    this.notice = '';
    this._keep();
    this.conn.join({ ...this.mine, name });
  }

  /** Ask once more on the button itself. */
  _sure(b, text) {
    if (b.classList.contains('sure')) return true;
    const old = b.textContent;
    b.classList.add('sure');
    b.textContent = text;
    setTimeout(() => { if (b.isConnected) { b.classList.remove('sure'); b.textContent = old; } }, 4000);
    return false;
  }
}
