// Help page ("How to play"), in English and German. The text explains every
// rule; all numbers come straight from the game's rule constants (game.js,
// mapgen.js), so costs, points, chances and supplies always match the game.
// When a rule itself changes, update the matching section below — in BOTH languages.

import {
  SUPPLY, COSTS, WIN_POINTS, WIN_RANGE, BANK_RATE, WEATHER, WEATHER_LEVELS, WEATHER_DEFAULT, WEATHER_ROUNDS,
  LONGEST_ROAD_MIN, LONGEST_ROAD_POINTS, ISLAND_POINTS, TILE_RESOURCE,
  WORKER_ROOM, WORKERS_PER_TILE, BUILD_WORKERS, FOOD, WORKER_FOOD, LOYALTY_CRYSTALS, WORKER_DEATH,
} from './game/game.js';
import { ISLAND_SIZES } from './game/mapgen.js';
import { applyMenuBackground } from './game/menuBackground.js';
import { roadIcon, townIcon, cityIcon, diceIcon, shipIcon, giftIcon, pirateIcon, wifiIcon, workerIcon, basketIcon, chestIcon, RESOURCE_INFO } from './game/icons.js';
import { t, tr, lang, LANGS, setLang, translatePage } from './i18n.js';

const C = '#b8322a'; // icon colour on this page
const res = (r) => `<span class="ri" title="${RESOURCE_INFO[r].label}">${RESOURCE_INFO[r].svg}</span>`;
const cost = (c) => `<span class="cost-line">${Object.entries(c).map(([r, n]) => `<b>${n}</b>${res(r)}`).join(' ')}</span>`;
const icon = (svg) => `<span class="hi">${svg}</span>`;
const TILE_LABEL = { forest: t('Forest'), hills: t('Hills'), pasture: t('Pasture'), field: t('Field'), mountains: t('Mountains') };
const sizes = Object.entries(ISLAND_SIZES).map(([k, [a, b]]) => `<b>${t(k[0].toUpperCase() + k.slice(1))}</b> ${a === b ? `${a}` : `${a}–${b}`} ${t('tiles')}`).join(', ');
const levels = Object.entries(WEATHER_LEVELS).map(([k, v]) => `<b>${t(k[0].toUpperCase() + k.slice(1))}</b> ${Math.round(v * 100)}%`).join(' · ');
const defLevel = t(WEATHER_DEFAULT[0].toUpperCase() + WEATHER_DEFAULT.slice(1));

const SECTIONS = [
  {
    id: 'goal', title: tr({ en: 'The goal', de: 'Das Ziel' }), icon: icon(cityIcon(C)), html: tr({ en: `
      <p>Build towns and castles, lay roads, sail to new islands — the first settlement to reach
      the target score wins the game. You choose the target in the start menu (<b>Points to win</b>,
      ${WIN_RANGE[0]}–${WIN_RANGE[1]}); the default is <b class="big">${WIN_POINTS} points</b>.</p>
      <p>When someone wins, fireworks go up over all of their towns and cities.</p>
      <p>2 to 4 players take turns as red, blue, white or purple, either at one computer ("hot seat") or each on their own
      (see <a href="#h-wifi">Playing over WiFi</a>). At one computer the camera swings to the current player's last view at the start of every turn.</p>`, de: `
      <p>Baut Dörfer und Burgen, legt Straßen an, segelt zu neuen Inseln — wer zuerst die Zielpunktzahl erreicht,
      gewinnt. Das Ziel wählt ihr im Startmenü (<b>Punkte zum Sieg</b>, ${WIN_RANGE[0]}–${WIN_RANGE[1]});
      voreingestellt sind <b class="big">${WIN_POINTS} Punkte</b>.</p>
      <p>Wer gewinnt, bekommt ein Feuerwerk über all seinen Dörfern und Burgen.</p>
      <p>2 bis 4 Spieler spielen abwechselnd als Rot, Blau, Weiß oder Lila, entweder an einem Computer oder jeder am eigenen
      (siehe <a href="#h-wifi">Spielen über WLAN</a>). An einem Computer schwenkt die Kamera zu Beginn jedes Zuges zur letzten Ansicht des Spielers, der dran ist.</p>` }),
  },
  {
    id: 'world', title: tr({ en: 'The world', de: 'Die Welt' }), icon: icon(`<svg viewBox="0 0 64 64" class="icon"><polygon points="32,4 56,18 56,46 32,60 8,46 8,18" fill="#94c45a" stroke="#4a3628" stroke-width="3"/><path d="M20 40 l8-14 8 14z M32 38 l7-12 7 12z" fill="#2f6a32"/></svg>`), html: tr({ en: `
      <p>The <b>main island</b> has 19 land tiles. Every land tile makes one product and carries a
      number token (2–12, the 7 included — there is no robber):</p>`, de: `
      <p>Die <b>Hauptinsel</b> hat 19 Landfelder. Jedes Landfeld liefert ein Produkt und trägt einen
      Zahlenchip (2–12, auch die 7 — es gibt keinen Räuber):</p>` }) + `
      <table class="t"><tr>${Object.entries(TILE_RESOURCE).map(([tt, r]) => `<td>${TILE_LABEL[tt]}<br>${res(r)}<small>${RESOURCE_INFO[r].label}</small></td>`).join('')}</tr></table>` + tr({ en: `
      <p>At first the land is untouched nature. As soon as a town or castle (no matter whose) touches a tile, a
      <b>production building</b> appears on it: a sawmill in the forest, a pottery in the hills, a dairy with its flock on the pasture,
      a windmill and bakery in the field, a crystal mine in the mountains. It belongs to nobody: everyone with a town or castle at the tile gets goods from it.</p>
      <p>Red numbers (6, 7, 8) are rolled most often; the dots under a number show how likely it is.
      The same number never sits on two neighbouring tiles.</p>
      <p>In the start menu choose how many <b>islands</b> (1 = just the main island) and their <b>size</b>:
      ${sizes}. Extra islands lie two sea hexes off the main island, each with random land and at least one good number (5–9).</p>`, de: `
      <p>Am Anfang ist das Land unberührte Natur. Sobald ein Dorf oder eine Burg (egal von wem) an ein Feld grenzt, entsteht dort
      ein <b>Betrieb</b>: ein Sägewerk im Wald, eine Töpferei in den Hügeln, eine Käserei mit ihrer Herde auf der Weide,
      eine Windmühle mit Bäckerei auf dem Acker, eine Kristallmine im Gebirge. Er gehört niemandem: Alle mit einem Dorf oder einer Burg am Feld bekommen Waren von dort.</p>
      <p>Rote Zahlen (6, 7, 8) werden am häufigsten gewürfelt; die Punkte unter einer Zahl zeigen, wie wahrscheinlich sie ist.
      Gleiche Zahlen liegen nie nebeneinander.</p>
      <p>Im Startmenü wählt ihr die Anzahl der <b>Inseln</b> (1 = nur die Hauptinsel) und ihre <b>Größe</b>:
      ${sizes}. Weitere Inseln liegen zwei Meeresfelder vor der Hauptinsel, mit zufälligem Land und mindestens einer guten Zahl (5–9).</p>` }),
  },
  {
    id: 'fog', title: tr({ en: 'Fog of war', de: 'Nebel' }), icon: icon(`<svg viewBox="0 0 64 64" class="icon"><g fill="#fbfaf7" stroke="#8a6f5a" stroke-width="2.5"><circle cx="22" cy="36" r="12"/><circle cx="36" cy="28" r="14"/><circle cx="46" cy="40" r="10"/><rect x="18" y="38" width="30" height="12" stroke="none"/></g></svg>`), html: tr({ en: `
      <p>At the start you only see the main island and the first ring of sea; everything else is hidden in clouds.</p>
      <ul>
        <li>A <b>ship</b> clears the fog from its hex and the six hexes around it.</li>
        <li>A <b>road</b> or <b>town</b> clears the tiles touching its corners.</li>
        <li>Discoveries are permanent — and they can't be undone.</li>
      </ul>
      <p>Only explored tiles can be built on, be hit by bad weather, or show tornados.</p>`, de: `
      <p>Am Anfang seht ihr nur die Hauptinsel und den ersten Meeresring; alles andere liegt unter Wolken.</p>
      <ul>
        <li>Ein <b>Schiff</b> lichtet den Nebel auf seinem Feld und den sechs Feldern drumherum.</li>
        <li>Eine <b>Straße</b> oder ein <b>Dorf</b> lichtet die Felder an ihren Ecken.</li>
        <li>Entdeckungen bleiben — und lassen sich nicht rückgängig machen.</li>
      </ul>
      <p>Nur erkundete Felder können bebaut, von Unwetter getroffen werden oder Tornados zeigen.</p>` }),
  },
  {
    id: 'setup', title: tr({ en: 'Setting up', de: 'Aufbau' }), icon: icon(townIcon(C)), html: tr({ en: `
      <p>Before the dice start rolling, everyone places <b>2 towns</b> and <b>2 roads</b> on the main island, for free:</p>
      <ol>
        <li>Round 1 goes 1 → 2 → 3 → 4; round 2 goes back 4 → 3 → 2 → 1 (the last player places twice in a row).</li>
        <li>Each setup turn: one town on a free corner, then two roads leading away from it.</li>
        <li>Your <b>second</b> town brings one product from every tile it touches.</li>
      </ol>`, de: `
      <p>Bevor gewürfelt wird, setzt jeder kostenlos <b>2 Dörfer</b> und <b>2 Straßen</b> auf die Hauptinsel:</p>
      <ol>
        <li>Runde 1 geht 1 → 2 → 3 → 4; Runde 2 zurück 4 → 3 → 2 → 1 (der Letzte setzt zweimal hintereinander).</li>
        <li>Jeder Aufbauzug: ein Dorf auf eine freie Ecke, dann zwei Straßen davon weg.</li>
        <li>Euer <b>zweites</b> Dorf bringt sofort ein Produkt von jedem angrenzenden Feld.</li>
      </ol>` }),
  },
  {
    id: 'turn', title: tr({ en: 'Your turn', de: 'Dein Zug' }), icon: icon(diceIcon()), html: tr({ en: `
      <ol>
        <li><b>Roll the dice</b> (once, always first).</li>
        <li><b>Collect</b>: every tile showing the rolled number produces — each town or castle next to it gets 1 of its product, and every <a href="#h-workers">worker</a> there brings 1 more.
          The goods fly to the owner's name tag.</li>
        <li><b>Build, trade, sail and send out workers</b> as much as you like and can afford.</li>
        <li><b>End turn</b>.</li>
      </ol>
      <p>When your turn starts, a turning ring in your colour briefly circles each of your towns and cities, so you can spot them quickly.</p>
      <p>Changed your mind? <b>Undo</b> takes back building, trades, loading, sailing and everything you did with workers this turn
      (but not discoveries, robberies or sinkings).</p>`, de: `
      <ol>
        <li><b>Würfeln</b> (einmal, immer zuerst).</li>
        <li><b>Ernten</b>: jedes Feld mit der gewürfelten Zahl liefert — jedes Dorf und jede Burg daran bekommt 1 seines Produkts, und jeder <a href="#h-workers">Arbeiter</a> dort bringt 1 mehr.
          Die Waren fliegen zum Namensschild des Besitzers.</li>
        <li><b>Bauen, handeln, segeln und Arbeiter einsetzen</b>, so viel ihr wollt und bezahlen könnt.</li>
        <li><b>Zug beenden</b>.</li>
      </ol>
      <p>Wenn dein Zug beginnt, kreist kurz ein drehender Ring in deiner Farbe um jedes deiner Dörfer und jede Burg, damit du sie schnell findest.</p>
      <p>Anders überlegt? <b>Rückgängig</b> nimmt Bauen, Handel, Beladen, Segeln und alles mit Arbeitern aus diesem Zug zurück
      (aber keine Entdeckungen, Überfälle oder Untergänge).</p>` }),
  },
  {
    id: 'build', title: tr({ en: 'Building', de: 'Bauen' }), icon: icon(roadIcon(C)), html: `
      <table class="t costs">
        <tr><th></th><th>${t('Cost')}</th><th>${t('Supply')}</th><th>${t('Rules')}</th></tr>
        <tr><td>${icon(roadIcon(C))}${t('Road')}</td><td>${cost(COSTS.road)}</td><td>${SUPPLY.road}</td><td>${tr({ en: "On a land edge connected to your own road, town or castle. An opponent's town blocks the way.", de: 'Auf eine Landkante, die an deine Straße, dein Dorf oder deine Burg anschließt. Ein fremdes Dorf versperrt den Weg.' })}</td></tr>
        <tr><td>${icon(townIcon(C))}${t('Town')}</td><td>${cost(COSTS.town)}</td><td>${SUPPLY.town}</td><td>${tr({ en: 'On a free corner touching one of your roads (or next to your ship, see Settling). No other town or castle may be on a neighbouring corner.', de: 'Auf eine freie Ecke an einer deiner Straßen (oder neben deinem Schiff, siehe Besiedeln). Auf den Nachbarecken darf kein anderes Dorf und keine Burg stehen.' })}</td></tr>
        <tr><td>${icon(cityIcon(C))}${tr({ en: 'City (castle)', de: 'Burg' })}</td><td>${cost(COSTS.city)}</td><td>${SUPPLY.city}</td><td>${tr({ en: 'Upgrades one of your towns (the town goes back to your supply). It has room for ' + WORKER_ROOM.city + ' workers instead of ' + WORKER_ROOM.town + '.', de: 'Baut eines deiner Dörfer aus (das Dorf geht in deinen Vorrat zurück). Sie hat Platz für ' + WORKER_ROOM.city + ' statt ' + WORKER_ROOM.town + ' Arbeiter.' })}</td></tr>
        <tr><td>${icon(shipIcon(C))}${t('Ship')}</td><td>${cost(COSTS.ship)}</td><td>${SUPPLY.ship}</td><td>${tr({ en: 'Built with the little ship button at one of your coastal towns or castles. See Ships.', de: 'Wird mit dem kleinen Schiffsknopf an einem deiner Küstendörfer oder einer Küstenburg gebaut. Siehe Schiffe.' })}</td></tr>
      </table>` + tr({ en: `
      <p>Pick a piece in the Build panel (or press <kbd>R</kbd> <kbd>T</kbd> <kbd>C</kbd>), then click a glowing spot.
      Point at a piece in the panel to see which goods it needs and how many you are missing. Hovering a spot shows what it costs and which island pays. Right-click or <kbd>Esc</kbd> cancels.</p>`, de: `
      <p>Wähle ein Teil im Bau-Feld (oder drücke <kbd>R</kbd> <kbd>T</kbd> <kbd>C</kbd>) und klicke auf einen leuchtenden Platz.
      Zeige im Bau-Feld auf ein Teil, um zu sehen, welche Waren es braucht und wie viele dir fehlen.
      Zeigst du auf einen Platz, siehst du den Preis und welche Insel bezahlt. Rechtsklick oder <kbd>Esc</kbd> bricht ab.</p>` }),
  },
  {
    id: 'workers', title: tr({ en: 'Workers', de: 'Arbeiter' }), icon: icon(workerIcon(C)), html: tr({ en: `
      <p>Workers make a tile bring more: each one adds <b>1</b> to what that tile gives you when its number is rolled.
      Your workers belong to your whole empire, not to one island.</p>
      <h3>${icon(basketIcon())} New workers</h3>
      <p>New settlements attract <b>immigrants</b>: every town you build brings <b>${BUILD_WORKERS}</b> new worker, and so does every upgrade to a castle. Your two starting towns count too, so you begin with ${2 * BUILD_WORKERS}.</p>
      <p>You can also feed new ones: after rolling, drag bread or cheese from any island onto the <b>food basket</b>: ${res('grain')} counts ${FOOD.grain}, ${res('wool')} counts ${FOOD.wool}.
      At <b>${WORKER_FOOD}</b> a new worker joins you, and what is left over stays in the basket.</p>
      <h3>Sending them to work</h3>
      <ul>
        <li>On your turn, click a number on the map and press <b>+</b>, or drag a free worker there. <b>−</b> takes one back, so you can move them as you like.</li>
        <li>The tile must touch one of your towns or castles. A town has room for <b>${WORKER_ROOM.town}</b> workers, a castle for <b>${WORKER_ROOM.city}</b>,
          spread over the tiles around it, with at most <b>${WORKERS_PER_TILE}</b> of yours on one tile.</li>
        <li>You can't have more workers than your towns and castles have room for.</li>
        <li>The small number on a token shows your own workers. Point at the token to see everybody's.</li>
      </ul>
      <h3>${icon(chestIcon())} Loyalty</h3>
      <p>Players can win over each other's workers: click the tile, then <b>Win over</b>. It costs the owner's
      <b>loyalty (rounded, halves up) + 1</b> crystals, paid to the bank from any of your islands. The worker joins your free ones, so you need room.
      You can do this <b>once per turn</b>.</p>
      <p>Protect your own by dragging crystals onto the <b>loyalty chest</b>: ${LOYALTY_CRYSTALS} ${res('ore')} make 1 loyalty.
      With 3 crystals your loyalty is 1.5, and winning over one of your workers costs 3. Point at a player's name to see their loyalty.</p>
      <p><b>Bad weather</b> stops the workers on a tile too, and each player there has a 1 in ${Math.round(1 / WORKER_DEATH)} chance of losing one of them.</p>`, de: `
      <p>Arbeiter machen ein Feld ergiebiger: Jeder bringt dir dort <b>1</b> mehr, wenn die Zahl gewürfelt wird.
      Deine Arbeiter gehören zum ganzen Reich, nicht zu einer Insel.</p>
      <h3>${icon(basketIcon())} Neue Arbeiter</h3>
      <p>Neue Siedlungen locken <b>Einwanderer</b> an: Jedes Dorf, das du baust, bringt <b>${BUILD_WORKERS}</b> neuen Arbeiter, und jeder Ausbau zur Burg auch. Deine zwei Startdörfer zählen mit, du beginnst also mit ${2 * BUILD_WORKERS}.</p>
      <p>Weitere lockst du mit Essen an: Zieh nach dem Würfeln Brot oder Käse von einer beliebigen Insel in den <b>Essenskorb</b>: ${res('grain')} zählt ${FOOD.grain}, ${res('wool')} zählt ${FOOD.wool}.
      Bei <b>${WORKER_FOOD}</b> kommt ein neuer Arbeiter dazu, und was übrig ist, bleibt im Korb.</p>
      <h3>An die Arbeit</h3>
      <ul>
        <li>Klicke in deinem Zug auf eine Zahl auf der Karte und dann auf <b>+</b>, oder zieh einen freien Arbeiter dorthin. <b>−</b> holt einen zurück, du kannst sie also beliebig umsetzen.</li>
        <li>Das Feld muss an eines deiner Dörfer oder eine Burg grenzen. Ein Dorf hat Platz für <b>${WORKER_ROOM.town}</b> Arbeiter, eine Burg für <b>${WORKER_ROOM.city}</b>,
          verteilt auf die Felder ringsum, mit höchstens <b>${WORKERS_PER_TILE}</b> von dir auf einem Feld.</li>
        <li>Du kannst nicht mehr Arbeiter haben, als deine Dörfer und Burgen Platz bieten.</li>
        <li>Die kleine Zahl am Zahlenchip zeigt deine eigenen Arbeiter. Zeig auf den Chip, um die Arbeiter aller zu sehen.</li>
      </ul>
      <h3>${icon(chestIcon())} Treue</h3>
      <p>Arbeiter lassen sich abwerben: Klicke auf das Feld und dann auf <b>Abwerben</b>. Das kostet
      <b>die Treue des Besitzers (gerundet, Halbe nach oben) + 1</b> Kristalle, die von deinen Inseln an die Bank gehen. Der Arbeiter kommt zu deinen freien, du brauchst also Platz.
      Das geht <b>einmal pro Zug</b>.</p>
      <p>Schütze deine Arbeiter, indem du Kristalle in die <b>Treuetruhe</b> ziehst: ${LOYALTY_CRYSTALS} ${res('ore')} geben 1 Treue.
      Mit 3 Kristallen ist deine Treue 1,5, und einen deiner Arbeiter abzuwerben kostet 3. Zeig auf einen Namen, um die Treue zu sehen.</p>
      <p><b>Unwetter</b> hält auch die Arbeiter auf dem Feld auf, und jeder Spieler dort verliert mit einer Chance von 1 zu ${Math.round(1 / WORKER_DEATH) - 1} einen davon.</p>` }),
  },
  {
    id: 'islands', title: tr({ en: 'Island goods', de: 'Waren der Inseln' }), icon: icon(`<svg viewBox="0 0 64 64" class="icon"><ellipse cx="32" cy="44" rx="26" ry="10" fill="#2f78a3"/><path d="M14 44 q18 -26 36 0z" fill="#94c45a" stroke="#4a3628" stroke-width="2.5"/></svg>`), html: tr({ en: `
      <p>Every island keeps its <b>own stock</b> of goods for every player. What a tile produces goes to
      the stock of its island, and building on an island is paid from that island's stock.</p>
      <ul>
        <li>The top-left panel always shows your <b>main island</b>; when you look at another island its panel appears underneath.</li>
        <li><b>All islands</b> opens a table of everything you own: each island, every ship's cargo and your open gifts.</li>
        <li>Goods travel between islands only by ship.</li>
      </ul>`, de: `
      <p>Jede Insel hat für jeden Spieler ihren <b>eigenen Vorrat</b>. Was ein Feld liefert, landet im Vorrat seiner Insel,
      und Bauen auf einer Insel wird aus dem Vorrat dieser Insel bezahlt.</p>
      <ul>
        <li>Das Feld oben links zeigt immer deine <b>Hauptinsel</b>; schaust du auf eine andere Insel, erscheint deren Feld darunter.</li>
        <li><b>Alle Inseln</b> öffnet eine Tabelle mit allem, was du besitzt: jede Insel, jede Schiffsladung und deine offenen Geschenke.</li>
        <li>Waren reisen nur per Schiff zwischen den Inseln.</li>
      </ul>` }),
  },
  {
    id: 'trade', title: tr({ en: 'Trading', de: 'Handel' }), icon: icon(giftIcon()), html: tr({ en: `
      <h3>With the bank (${BANK_RATE} : 1)</h3>
      <p>After rolling, drag a product you have at least ${BANK_RATE} of onto another product of the same panel:
      you pay ${BANK_RATE} and get 1. Works on every island with its own stock.</p>
      <h3>With other players (gifts)</h3>
      <p>Drag a product onto another player's name tag to offer it (+1 each time). The goods are set aside at once
      and a gift badge appears on their name. Hovering a name shows the gifts that player gives and receives.</p>
      <p>At the start of their turn the other player gets a pop-up: <b>Accept</b> (the goods go to their main island)
      or <b>Reject</b> (they go back where they came from). Then they can send something back to you.</p>`, de: `
      <h3>Mit der Bank (${BANK_RATE} : 1)</h3>
      <p>Nach dem Würfeln ziehst du eine Ware, von der du mindestens ${BANK_RATE} hast, auf eine andere Ware im selben Feld:
      du zahlst ${BANK_RATE} und bekommst 1. Klappt auf jeder Insel mit ihrem eigenen Vorrat.</p>
      <h3>Mit anderen Spielern (Geschenke)</h3>
      <p>Zieh eine Ware auf das Namensschild eines Mitspielers, um sie anzubieten (+1 pro Mal). Die Waren werden sofort
      beiseitegelegt und ein Geschenk-Symbol erscheint an seinem Namen. Zeigst du auf einen Namen, siehst du, was er gibt und bekommt.</p>
      <p>Zu Beginn seines Zuges bekommt der andere Spieler ein Fenster: <b>Annehmen</b> (die Waren gehen auf seine Hauptinsel)
      oder <b>Ablehnen</b> (sie gehen zurück). Dann kann er dir selbst etwas schicken.</p>` }),
  },
  {
    id: 'ships', title: tr({ en: 'Ships', de: 'Schiffe' }), icon: icon(shipIcon(C)), html: tr({ en: `
      <ul>
        <li><b>Build</b>: after rolling, click the ship button at one of your coastal towns or castles — ${cost(COSTS.ship)}
          from that island. You have ${SUPPLY.ship} ships. The Ships card in the Build panel lights up when you can build one.</li>
        <li><b>Sail</b>: click your ship (or the ship icon above it), then a glowing sea hex. A ship sails <b>1 hex per turn</b>,
          after rolling. A brand-new ship sails from your next turn on.</li>
        <li><b>Load</b>: while your ship lies at one of your harbours, drag goods from that island's panel onto the ship.
          <b>Unload</b> by clicking the cargo icons above it.</li>
        <li><b>Settle</b>: next to your ship you may build a town on an explored coast even without a road — the cargo pays
          ${cost(COSTS.town)} and the rest of the cargo is unloaded onto the new island.</li>
      </ul>`, de: `
      <ul>
        <li><b>Bauen</b>: nach dem Würfeln klickst du auf den Schiffsknopf an einem deiner Küstendörfer oder einer Küstenburg — ${cost(COSTS.ship)}
          von dieser Insel. Du hast ${SUPPLY.ship} Schiffe. Die Schiffs-Karte im Bau-Feld leuchtet, wenn du eins bauen kannst.</li>
        <li><b>Segeln</b>: klick auf dein Schiff (oder das Schiffssymbol darüber), dann auf ein leuchtendes Meeresfeld. Ein Schiff segelt
          <b>1 Feld pro Zug</b>, nach dem Würfeln. Ein neues Schiff segelt erst ab deinem nächsten Zug.</li>
        <li><b>Beladen</b>: liegt dein Schiff an einem deiner Häfen, ziehst du Waren aus dem Feld dieser Insel auf das Schiff.
          <b>Entladen</b> per Klick auf die Ladungssymbole darüber.</li>
        <li><b>Besiedeln</b>: neben deinem Schiff darfst du auch ohne Straße ein Dorf an eine erkundete Küste bauen — die Ladung bezahlt
          ${cost(COSTS.town)}, der Rest wird auf der neuen Insel ausgeladen.</li>
      </ul>` }),
  },
  {
    id: 'pirates', title: tr({ en: 'Pirates', de: 'Piraten' }), icon: icon(pirateIcon()), html: tr({ en: `
      <p>When one of your ships shares a hex with an opponent's ship, a skull button appears above yours.
      Click it, then click the enemy ship: <b>all its cargo</b> goes onto your ship, and the robbed ship burns and sinks.
      Its owner gets the ship back into their supply and may build it again.</p>
      <p>Each ship can rob once per turn. A robbery can't be undone.</p>`, de: `
      <p>Teilt eines deiner Schiffe ein Feld mit einem fremden Schiff, erscheint ein Totenkopf-Knopf über deinem.
      Klick darauf und dann auf das fremde Schiff: <b>die ganze Ladung</b> kommt auf dein Schiff, und das überfallene Schiff brennt und sinkt.
      Sein Besitzer bekommt das Schiff zurück in den Vorrat und darf es neu bauen.</p>
      <p>Jedes Schiff kann einmal pro Zug überfallen. Ein Überfall lässt sich nicht rückgängig machen.</p>` }),
  },
  {
    id: 'tornados', title: tr({ en: 'Tornados', de: 'Tornados' }), icon: icon(`<svg viewBox="0 0 64 64" class="icon"><ellipse cx="32" cy="14" rx="22" ry="8" fill="#555a63"/><path d="M14 20 h36 l-8 10 h-20z M22 32 h20 l-6 10 h-8z M28 44 h8 l-3 10 h-2z" fill="#8f949c"/></svg>`), html: tr({ en: `
      <p>There are as many tornados as islands. They start at the far edge of the map, and at the end of every turn each one
      moves one sea hex in a random direction.</p>
      <p>A ship caught by a tornado — or sailing into one — <b>sinks with all its cargo</b> (the ship returns to its owner's supply).
      Tornados are only visible on explored sea, so watch out in the fog!</p>`, de: `
      <p>Es gibt so viele Tornados wie Inseln. Sie starten am fernen Kartenrand und ziehen am Ende jedes Zuges
      ein Meeresfeld in eine zufällige Richtung.</p>
      <p>Ein Schiff, das ein Tornado erwischt — oder das in einen hineinsegelt — <b>sinkt mit seiner ganzen Ladung</b> (das Schiff geht zurück in den Vorrat).
      Tornados sieht man nur auf erkundetem Meer — also Vorsicht im Nebel!</p>` }),
  },
  {
    id: 'weather', title: tr({ en: 'Bad weather', de: 'Unwetter' }), icon: icon(`<svg viewBox="0 0 64 64" class="icon"><g fill="#d7dbe3"><circle cx="22" cy="26" r="10"/><circle cx="34" cy="20" r="12"/><circle cx="46" cy="28" r="9"/><rect x="18" y="26" width="30" height="10"/></g><path d="M34 34 l-8 14 h7 l-4 12 12-16 h-7 l4-10z" fill="#ffd84a" stroke="#4a3628" stroke-width="1.5"/></svg>`), html: tr({ en: `
      <p>Whenever the dice are rolled there is a chance of bad weather. You set it with the <b>Bad weather</b> slider in the start menu:
      ${levels} (default: ${defLevel}).
      Bad weather strikes one explored tile showing the
      rolled number. Everyone with a town or castle there loses <b>half</b> (rounded down) of its product on that island,
      and the tile produces nothing for <b>${WEATHER_ROUNDS} rounds</b> (a badge counts down). Meanwhile its production building stands still: no smoke, no lights.
      Workers there may be lost, see <a href="#h-workers">Workers</a>.</p>`, de: `
      <p>Bei jedem Würfeln kann Unwetter kommen. Wie oft, stellt ihr mit dem Regler <b>Unwetter</b> im Startmenü ein:
      ${levels} (voreingestellt: ${defLevel}).
      Das Unwetter trifft ein erkundetes Feld mit der gewürfelten Zahl. Wer dort ein Dorf oder eine Burg hat, verliert
      die <b>Hälfte</b> (abgerundet) seines Produkts auf dieser Insel, und das Feld liefert <b>${WEATHER_ROUNDS} Runden</b> lang nichts
      (ein Symbol zählt herunter). So lange steht auch der Betrieb still: kein Rauch, kein Licht.
      Auch Arbeiter können verloren gehen, siehe <a href="#h-workers">Arbeiter</a>.</p>` }) + `
      <table class="t"><tr>${Object.entries(WEATHER).map(([tt, w]) => `<td><b>${t(w.name)}</b><br><small>${TILE_LABEL[tt]}</small>${res(w.res)}</td>`).join('')}</tr></table>`,
  },
  {
    id: 'points', title: tr({ en: 'Points', de: 'Punkte' }), icon: icon(`<svg viewBox="0 0 64 64" class="icon"><path d="M32 6 l8 17 18 2 -13 12 4 18 -17-9 -17 9 4-18 -13-12 18-2z" fill="#ffd166" stroke="#4a3628" stroke-width="2.5" stroke-linejoin="round"/></svg>`), html: `
      <table class="t pts">
        <tr><td>${icon(townIcon(C))}${t('Town')}</td><td>1</td></tr>
        <tr><td>${icon(cityIcon(C))}${tr({ en: 'City (castle)', de: 'Burg' })}</td><td>2</td></tr>
        <tr><td>${icon(roadIcon(C))}${tr({ en: `Longest Road — the longest unbroken road of at least ${LONGEST_ROAD_MIN} pieces (loops count once; an opponent's town breaks it). Ties keep the current holder.`, de: `Längste Straße — die längste durchgehende Straße aus mindestens ${LONGEST_ROAD_MIN} Teilen (Schleifen zählen einmal; ein fremdes Dorf unterbricht sie). Bei Gleichstand behält sie der bisherige Besitzer.` })}</td><td>${LONGEST_ROAD_POINTS}</td></tr>
        <tr><td>${icon(shipIcon(C))}${tr({ en: 'Every new island with one of your towns or castles', de: 'Jede neue Insel mit einem deiner Dörfer oder einer Burg' })}</td><td>${ISLAND_POINTS}</td></tr>
      </table>` + tr({ en: `
      <p>Hover a player's name in the scoreboard for their full breakdown. The first to reach the chosen <b>Points to win</b> (default ${WIN_POINTS}) wins.</p>`, de: `
      <p>Zeig auf einen Namen in der Punkteleiste für die genaue Aufstellung. Wer zuerst die gewählten <b>Punkte zum Sieg</b> (voreingestellt ${WIN_POINTS}) erreicht, gewinnt.</p>` }),
  },
  {
    id: 'controls', title: tr({ en: 'Controls', de: 'Steuerung' }), icon: icon(`<svg viewBox="0 0 64 64" class="icon"><rect x="18" y="6" width="28" height="48" rx="14" fill="#fff" stroke="#4a3628" stroke-width="3"/><path d="M32 8 v16" stroke="#4a3628" stroke-width="3"/><rect x="29" y="14" width="6" height="8" rx="3" fill="#ff7f66"/></svg>`), html: tr({ en: `
      <table class="t keys">
        <tr><td>Drag the map</td><td>Move the view in any direction</td></tr>
        <tr><td><kbd>Shift</kbd> + drag</td><td>Rotate the map around the point you look at</td></tr>
        <tr><td>Mouse wheel / pinch</td><td>Zoom in and out (zooming out tilts the view top-down)</td></tr>
        <tr><td>Mini map (lower right)</td><td>Click or drag to jump there; it turns with your view</td></tr>
        <tr><td>Point at a number token</td><td>A little tag shows what that tile makes, who has workers there, and for how long bad weather stops it</td></tr>
        <tr><td>Click a number token</td><td>Move your workers there, or win over somebody else's</td></tr>
        <tr><td>Point at a town, city or ship</td><td>A little tag shows which empire it belongs to</td></tr>
        <tr><td><kbd>R</kbd> <kbd>T</kbd> <kbd>C</kbd></td><td>Pick road, town or castle</td></tr>
        <tr><td><kbd>Esc</kbd></td><td>Cancel the current tool or selection; with nothing selected, open or close the menu</td></tr>
        <tr><td>Right click</td><td>Cancel the current tool or selection</td></tr>
      </table>`, de: `
      <table class="t keys">
        <tr><td>Karte ziehen</td><td>Ansicht in jede Richtung verschieben</td></tr>
        <tr><td><kbd>Shift</kbd> + ziehen</td><td>Karte um den Blickpunkt drehen</td></tr>
        <tr><td>Mausrad / Zwei-Finger</td><td>Hinein- und herauszoomen (beim Herauszoomen wird die Sicht steiler)</td></tr>
        <tr><td>Minikarte (unten rechts)</td><td>Klicken oder ziehen, um dorthin zu springen; sie dreht sich mit deiner Ansicht</td></tr>
        <tr><td>Auf einen Zahlenchip zeigen</td><td>Ein kleines Schild zeigt, was dieses Feld herstellt, wer dort Arbeiter hat und wie lange ein Unwetter es stilllegt</td></tr>
        <tr><td>Auf einen Zahlenchip klicken</td><td>Eigene Arbeiter einsetzen oder fremde abwerben</td></tr>
        <tr><td>Auf Dorf, Burg oder Schiff zeigen</td><td>Ein kleines Schild zeigt, zu welchem Reich es gehört</td></tr>
        <tr><td><kbd>R</kbd> <kbd>T</kbd> <kbd>C</kbd></td><td>Straße, Dorf oder Burg wählen</td></tr>
        <tr><td><kbd>Esc</kbd></td><td>Aktuelles Werkzeug oder Auswahl abbrechen; ist nichts ausgewählt, das Menü öffnen oder schließen</td></tr>
        <tr><td>Rechtsklick</td><td>Aktuelles Werkzeug oder Auswahl abbrechen</td></tr>
      </table>` }),
  },
  {
    id: 'wifi', title: tr({ en: 'Playing over WiFi', de: 'Spielen über WLAN' }), icon: icon(wifiIcon()), html: tr({ en: `
      <p>Everybody can play on their own computer in the same WiFi. The rules are the same.</p>
      <ol>
        <li>One computer is the <b>host</b>. In the game folder there, double-click <b>start.command</b> (Mac) or <b>start_wifi_game.bat</b> (Windows).
          This doesn't work from the game's web page: the host needs the downloaded game.</li>
        <li>The tab <b>Over WiFi</b> in the start menu shows an address. The others open it in their browser. They don't have to install anything.</li>
        <li>Everybody picks a name and a colour and clicks <b>Join</b>. The host chooses the world and starts the game.</li>
      </ol>
      <ul>
        <li><b>Your own view:</b> move, rotate and zoom the map whenever you like, also while the others play. Nobody else notices.</li>
        <li><b>Your goods:</b> the goods and the build list always show what is yours. Only the player whose turn it is can build, trade and sail.</li>
        <li><b>Gifts</b> are answered at the start of your own turn, as always.</li>
        <li><b>Somebody is away?</b> When it is their turn, the host can click <b>Play this turn for them</b>, or just wait. Whoever opens the address again takes their place back.</li>
        <li><b>Saving:</b> the host computer saves the game after every move. The host finds it later under <b>Saved games</b>, and everybody gets their place back by name.</li>
      </ul>`, de: `
      <p>Jeder kann am eigenen Computer im selben WLAN spielen. Die Regeln sind dieselben.</p>
      <ol>
        <li>Ein Computer ist der <b>Gastgeber</b>. Doppelklicke dort im Spielordner auf <b>start.command</b> (Mac) oder <b>start_wifi_game.bat</b> (Windows).
          Von der Webseite aus geht das nicht: Der Gastgeber braucht das heruntergeladene Spiel.</li>
        <li>Der Reiter <b>Über WLAN</b> im Startmenü zeigt eine Adresse. Die anderen öffnen sie in ihrem Browser. Sie müssen nichts installieren.</li>
        <li>Alle wählen Namen und Farbe und klicken auf <b>Mitmachen</b>. Der Gastgeber wählt die Welt und startet das Spiel.</li>
      </ol>
      <ul>
        <li><b>Deine eigene Ansicht:</b> Verschiebe, drehe und zoome die Karte, wann du willst, auch während die anderen spielen. Bei ihnen ändert sich nichts.</li>
        <li><b>Deine Waren:</b> Warenvorrat und Bauliste zeigen immer, was dir gehört. Bauen, handeln und segeln kann nur, wer am Zug ist.</li>
        <li><b>Geschenke</b> beantwortest du wie immer zu Beginn deines eigenen Zuges.</li>
        <li><b>Jemand ist nicht da?</b> Ist er oder sie am Zug, kann der Gastgeber auf <b>Diesen Zug übernehmen</b> klicken oder einfach warten. Wer die Adresse wieder öffnet, bekommt seinen Platz zurück.</li>
        <li><b>Speichern:</b> Der Computer des Gastgebers speichert nach jedem Zug. Der Gastgeber findet das Spiel später unter <b>Gespeicherte Spiele</b>, und alle bekommen über ihren Namen ihren Platz zurück.</li>
      </ul>` }),
  },
  {
    id: 'menu', title: tr({ en: 'Menu, saving & graphics', de: 'Menü, Speichern & Grafik' }), icon: icon(`<svg viewBox="0 0 64 64" class="icon"><rect x="10" y="8" width="44" height="48" rx="6" fill="#9ae6c4" stroke="#4a3628" stroke-width="3"/><rect x="18" y="8" width="28" height="16" fill="#fff" stroke="#4a3628" stroke-width="3"/><rect x="18" y="34" width="28" height="16" rx="3" fill="#fff8ec"/></svg>`), html: tr({ en: `
      <ul>
        <li>The <b>Menu</b> button (lower left) lets you change the graphics, <b>save</b> the game, open this help (in its own tab, so the game keeps running), or exit.
          Exiting an unsaved game asks whether to save first.</li>
        <li>For games on the same computer there is one save slot in this browser. <b>Continue saved game</b> on the start menu picks it up again. Games over WiFi are saved by themselves.</li>
        <li><b>Graphics</b>: High looks best; <b>Fast</b> uses a simpler sea, fewer details and plants that stand still, for slower computers.</li>
        <li><b>Language</b>: English or German — switch it at the top of the start menu (or of this page).</li>
        <li><b>Debug game</b> (start menu) starts without fog and with 100 of every product — handy for trying things out.</li>
      </ul>`, de: `
      <ul>
        <li>Mit dem Knopf <b>Menü</b> (unten links) änderst du die Grafik, <b>speicherst</b> das Spiel, öffnest diese Hilfe (in einem eigenen Tab, das Spiel läuft weiter) oder beendest.
          Beim Beenden eines ungespeicherten Spiels wirst du gefragt, ob du vorher speichern willst.</li>
        <li>Für Spiele am gleichen Computer gibt es einen Speicherplatz in diesem Browser. <b>Gespeichertes Spiel fortsetzen</b> im Startmenü macht dort weiter. Spiele über WLAN werden von selbst gespeichert.</li>
        <li><b>Grafik</b>: Hoch sieht am schönsten aus; <b>Schnell</b> nutzt ein einfacheres Meer, weniger Details und unbewegte Pflanzen, für langsamere Computer.</li>
        <li><b>Sprache</b>: Englisch oder Deutsch — umschalten oben im Startmenü (oder auf dieser Seite).</li>
        <li><b>Test-Spiel</b> (Startmenü) startet ohne Nebel und mit 100 von jedem Produkt — praktisch zum Ausprobieren.</li>
      </ul>` }),
  },
];

// ---------- render ----------
translatePage();
// (ids get an "h-" prefix: plain ids like "menu" or "build" are styled by the game's CSS)
document.getElementById('toc').innerHTML = SECTIONS.map((s) => `<a href="#h-${s.id}">${s.icon}${s.title}</a>`).join('');
document.getElementById('helpMain').innerHTML = SECTIONS.map((s) => `
  <section class="help-card" id="h-${s.id}"><h2>${s.icon}${s.title}</h2>${s.html}</section>`).join('');
const title = document.getElementById('helpTitle');
title.innerHTML = [...title.textContent].map((ch, i) => (ch === ' ' ? ' ' : `<span style="animation-delay:${i * 0.08}s">${ch}</span>`)).join('');
document.title = `${t('How to play')} · ${t('Sailors of the World')}`;
// language switch
const ls = document.getElementById('helpLang');
ls.innerHTML = Object.entries(LANGS).map(([k, name]) => `<button type="button" class="${k === lang ? 'on' : ''}" data-lang="${k}">${name}</button>`).join('');
ls.querySelectorAll('button').forEach((b) => { b.onclick = () => setLang(b.dataset.lang); });
// opened from the game in its own tab -> "back" just closes this tab
const back = document.getElementById('backLink');
back.textContent = window.opener ? t('← Back to the game') : t('← Back to the menu');
back.addEventListener('click', (e) => { if (window.opener) { e.preventDefault(); window.close(); } });
applyMenuBackground(document.body); // same illustrated sea as the start menu
