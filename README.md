# Sailors of the World

A cozy, hand-crafted hex strategy game for 2–4 players, on one screen or over WiFi, made with
[three.js](https://threejs.org). Build roads, towns and cities on a 3D island,
sail out into the fog to discover new islands, trade with your rivals, and
watch out for pirates and tornados.

Runs right in your browser: no install, no account, no build step.

<p align="center">
  <a href="https://afaisst.github.io/SettlersOfTheWorld/"><img src="https://img.shields.io/badge/%E2%96%B6%20Play%20now-in%20your%20browser-ff7f66?style=for-the-badge" alt="Play now" height="44" /></a>
</p>

<p align="center">
  <a href="https://afaisst.github.io/SettlersOfTheWorld/">afaisst.github.io/SettlersOfTheWorld</a>
  &nbsp;·&nbsp; <a href="https://afaisst.github.io/SettlersOfTheWorld/help.html">How to play</a>
  &nbsp;·&nbsp; <a href="#play-over-wifi">Play over WiFi</a>
  &nbsp;·&nbsp; <a href="#play-offline">Play offline</a>
</p>

<p align="center">
  <img src="docs/menu.png" alt="Start menu" width="49%" />
  <img src="docs/island.png" alt="The 3D island board" width="49%" />
</p>

## Features

- **Hand-crafted 3D tiles**: forests with swaying trees, pastures with grazing
  sheep, wheat fields, clay hills and snowy mountains, with an animated sea and
  surf along the shores.
- **Nature comes alive**: untouched land is pure nature. As soon as a town or
  castle touches a tile, a sawmill, pottery, dairy, bakery or crystal mine goes
  up there. Bad weather brings it to a standstill.
- **A world to explore**: choose how many islands and how big. Everything
  beyond your home island is hidden under fog of war until a ship reveals it.
- **Ships**: build ships, load them with goods, sail them to other islands and
  found new settlements there. Each island keeps its own goods.
- **Piracy and tornados**: rob enemy ships on the same hex, and dodge the
  storms that roam the sea and sink anything they hit.
- **Workers**: feed bread and cheese into the basket to gain workers, send them to
  tiles to bring in more, and win over your rivals' workers with crystals.
- **Weather**: bad-weather events at easy, medium or hard frequency.
- **Play together** at one computer, or each on your own computer in the same
  WiFi.
- **Trading** between players, including gifts.
- **Save and continue**, a minimap, a per-player camera, and victory fireworks.
- **English and German**, with a complete rules page in both languages.

## Play online

Open **<https://afaisst.github.io/SettlersOfTheWorld/>** in a recent desktop browser with WebGL (Chrome, Edge,
Firefox or Safari) and click **Play!**. Saved games are kept in your browser.
Online you take turns at one computer; for a game over WiFi one of you has to
download the game.

## Play over WiFi

Everybody plays on their own computer and can look around the map on their own.
Only one computer, the host, needs the game; the others just open an address in
their browser. No internet is needed.

1. **Download** the game to the host computer (see [below](#play-offline)).
2. **Start the host program** in the game folder:
   - **macOS**: double-click `start.command`. If macOS blocks it the
     first time, allow it in *System Settings ▸ Privacy & Security ▸ Open
     Anyway*. If it is not executable, run `chmod +x start.command`.
   - **Windows**: double-click `start_wifi_game.bat`. If the firewall asks,
     click *Allow access*.
   - **Linux**: run `./start.command`.

   It uses only what the system already has (Perl on macOS and Linux,
   PowerShell on Windows).
3. The game opens in the host's browser and shows **an address** such as
   `http://192.168.1.20:8000`. The others open it in their browser.
4. Everybody joins with a name and a colour, and the host chooses the world and
   starts the game.

Keep the host's window open while you play. The game is saved on the host
computer after every move (in `multiplayer/saved/`, the last ten games), and
the host can continue it later from the **Over WiFi** tab. Whoever loses the
connection or reloads the page gets their place back; meanwhile the host can
play their turns.

If the others can't open the address, check that all computers are in the same
network. Some guest and office networks keep computers apart; a phone hotspot
works as well.

## Play offline

The game also runs completely offline: everything it uses (three.js, the
font) is bundled in this repository. Browsers refuse to run JavaScript modules
from a page opened straight from disk (`file://`), so it is started through a
small local web server.

1. **Download** the game, either with git:

   ```bash
   git clone https://github.com/afaisst/SettlersOfTheWorld.git
   cd SettlersOfTheWorld
   ```

   or with **Code ▸ Download ZIP** on the GitHub page, then unzip it.

2. **Start it**:

   - **macOS**: double-click `start.command`. It starts the server and opens
     the game in your browser, for playing on this computer as well as
     [over WiFi](#play-over-wifi). Close the Terminal window to stop it.
     (If macOS blocks it on the first launch, allow it in *System Settings ▸
     Privacy & Security ▸ Open Anyway*.)
   - **Windows**: double-click `start_wifi_game.bat`. It does the same.
   - **Linux**: run `./start.command`.
   - **Any system with Python 3**, only for playing on one computer: in the
     game folder, run

     ```bash
     python3 serve.py 8000
     ```

     (on Windows: `py serve.py 8000`) and open
     <http://localhost:8000> in your browser.

After the download, no internet connection is needed. `serve.py` is Python's
built-in server with caching turned off, so a reload always picks up changes.
Any other static file server works too, for example `python3 -m http.server`
or `npx serve`.

Saved games are stored per address, so a game saved online doesn't show up in
the offline copy (and the other way round).

## How to play

Click **How to play** in the start menu (or open [the rules page](https://afaisst.github.io/SettlersOfTheWorld/help.html)) for the full,
illustrated rules. The numbers on that page (costs, points, chances, supplies)
are read straight from the game code, so they are always current.

In short: roll the dice, collect goods (timber, pottery, cheese, bread and
crystal) from the tiles next to your settlements, and spend them on roads, towns, cities and ships. The first
empire to reach the chosen number of victory points (3–20, default 10) wins.

### Controls

| Action              | Input                              |
| ------------------- | ---------------------------------- |
| Pan the map         | Drag                               |
| Rotate the map      | Shift + drag                       |
| Zoom                | Mouse wheel / trackpad pinch       |
| Build / select      | Click                              |
| Place workers       | Click a number on the map          |
| Jump on the map     | Click or drag on the minimap       |
| Menu (save, graphics, exit) | **Menu** button in the game |

The **Graphics** setting (High / Balanced / Fast) in the start menu and game menu helps on slower
machines. Balanced and Fast use simpler lighting on the ground and plants and draw about 60 pictures
per second at most; in Fast the plants also stand still.

## Project structure

```
index.html          start menu and game
help.html           rules page (content generated by src/help.js)
start.command       starts the game, also over WiFi (macOS, Linux)
start_wifi_game.bat the same for Windows
multiplayer/        the host program: host.pl (macOS, Linux) and host.cs (Windows)
serve.py            no-cache local web server
css/                styles for the game and the rules page
vendor/             bundled three.js 0.170 and the Fredoka font (for offline play)
docs/               screenshots for this README
src/
  main.js           entry point
  i18n.js           translation helper t(); i18n.de.js holds the German texts
  help.js           builds the rules page from the game's rule constants
  core/             renderer, camera, noise and terrain helpers
  board/            hex layout and the vertex/edge board graph
  tiles/            the 3D terrain tiles, water, props and production buildings
  pieces/           roads, towns, cities, ships and flags
  game/             rules (game.js), turn flow (controller.js), HUD, menu,
                    map generation, fog, weather, tornados, fireworks, minimap…
  net/              playing over WiFi: connection, lobby, sharing the moves
  workshop.js       developer view for browsing single tiles
```

No bundler or package manager is involved: the code is plain ES modules,
loaded through an import map in `index.html`.

## Contributing notes

- **Text**: every piece of UI text goes through `t('English text')` and gets a
  German line in `src/i18n.de.js`.
- **Rules page**: when a rule, control or screen changes, update the matching
  section in `src/help.js`, in both languages.
- **Performance**: don't add or remove three.js lights while the game runs (it
  makes every material recompile). Use glow sprites instead.

- **Host program**: `multiplayer/host.pl` and `multiplayer/host.cs` do exactly
  the same thing. Change both together. They only pass on moves and keep the
  latest state; the rules live in the browser.
- **New kinds of moves**: change the game through `src/game/game.js`, put
  everything that must survive a reload into `serialize()`, and call
  `net.publish()` in the controller. The complete state goes along with every
  move, so the computers can't drift apart.

## Credits

- [three.js](https://threejs.org) (MIT license, see `vendor/three/LICENSE`)
- [Fredoka](https://fonts.google.com/specimen/Fredoka) font (SIL Open Font
  License, see `vendor/fonts/OFL.txt`)

Made by Andreas Faisst.
