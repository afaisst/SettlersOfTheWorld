import { t } from '../i18n.js';
// Small hand-drawn SVG icons for the HUD and menu. Piece icons take the
// player's colour (roofs, kerbs, flags) so the HUD always matches whose turn it is.

const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return `rgb(${c.join(',')})`;
};

export function roadIcon(color) {
  return `<svg viewBox="0 0 64 64" class="icon"><g transform="rotate(-25 32 32)">
    <rect x="6" y="24" width="52" height="16" rx="4" fill="#8f877a" stroke="#4a443b" stroke-width="2"/>
    ${[10, 20, 30, 40, 50].map((x) => `<ellipse cx="${x}" cy="29" rx="4" ry="2.6" fill="#b5ab99"/><ellipse cx="${x + 5}" cy="35" rx="4" ry="2.6" fill="#a69c8a"/>`).join('')}
    <rect x="6" y="20" width="52" height="5" rx="2" fill="${color}" stroke="${shade(color, 0.6)}" stroke-width="1.5"/>
    <rect x="6" y="39" width="52" height="5" rx="2" fill="${color}" stroke="${shade(color, 0.6)}" stroke-width="1.5"/>
  </g></svg>`;
}

export function townIcon(color) {
  const roof = color, dark = shade(color, 0.65);
  return `<svg viewBox="0 0 64 64" class="icon">
    <path d="M6 50 Q32 40 58 50 L58 54 Q32 46 6 54 Z" fill="#8a6440"/>
    <rect x="10" y="32" width="20" height="17" fill="#f3ead8" stroke="#3b2a1c" stroke-width="2"/>
    <path d="M10 40 H30 M20 32 V49" stroke="#3b2a1c" stroke-width="2"/>
    <path d="M7 33 L20 20 L33 33 Z" fill="${roof}" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/>
    <rect x="32" y="28" width="22" height="21" fill="#f3ead8" stroke="#3b2a1c" stroke-width="2"/>
    <path d="M32 38 H54 M43 28 V49" stroke="#3b2a1c" stroke-width="2"/>
    <path d="M29 29 L43 14 L57 29 Z" fill="${roof}" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/>
    <rect x="40" y="41" width="6" height="8" fill="#5a4130"/>
    <path d="M24 12 V24" stroke="#3d2c1e" stroke-width="2"/><path d="M24 12 L33 15 L24 18 Z" fill="${color}" stroke="${dark}"/>
  </svg>`;
}

export function cityIcon(color) {
  const roof = color, dark = shade(color, 0.65);
  return `<svg viewBox="0 0 64 64" class="icon">
    <rect x="12" y="30" width="40" height="22" fill="#d9d2c2" stroke="#5f584c" stroke-width="2"/>
    ${[14, 22, 30, 38, 46].map((x) => `<rect x="${x}" y="26" width="4" height="5" fill="#d9d2c2" stroke="#5f584c" stroke-width="1.5"/>`).join('')}
    <rect x="25" y="16" width="14" height="36" fill="#e6dfcf" stroke="#5f584c" stroke-width="2"/>
    <rect x="28" y="40" width="8" height="12" rx="4" fill="#2a211a"/>
    <rect x="6" y="26" width="10" height="26" fill="#e6dfcf" stroke="#5f584c" stroke-width="2"/>
    <rect x="48" y="26" width="10" height="26" fill="#e6dfcf" stroke="#5f584c" stroke-width="2"/>
    <path d="M4 27 L11 14 L18 27 Z M46 27 L53 14 L60 27 Z" fill="${roof}" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M23 17 L32 5 L41 17 Z" fill="${roof}" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M32 5 V0" stroke="#3d2c1e" stroke-width="1.5"/>
  </svg>`;
}

export function diceIcon() {
  return `<svg viewBox="0 0 64 64" class="icon">
    <rect x="6" y="18" width="30" height="30" rx="7" fill="#fffaf0" stroke="#5b4636" stroke-width="2.5" transform="rotate(-12 21 33)"/>
    <g transform="rotate(-12 21 33)" fill="#5b4636"><circle cx="14" cy="26" r="2.8"/><circle cx="21" cy="33" r="2.8"/><circle cx="28" cy="40" r="2.8"/></g>
    <rect x="30" y="14" width="28" height="28" rx="7" fill="#fffaf0" stroke="#5b4636" stroke-width="2.5" transform="rotate(14 44 28)"/>
    <g transform="rotate(14 44 28)" fill="#c0392b"><circle cx="38" cy="22" r="2.8"/><circle cx="50" cy="34" r="2.8"/><circle cx="38" cy="34" r="2.8"/><circle cx="50" cy="22" r="2.8"/></g>
  </svg>`;
}

/** Little cog with a sail in the player's colour. */
export function shipIcon(color) {
  return `<svg viewBox="0 0 64 64" class="icon"><path d="M31 8 V44" stroke="#5a3d24" stroke-width="3"/>
    <path d="M33 10 C48 16 50 30 46 40 H33 Z" fill="${color}" stroke="#4a3628" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M29 14 C20 22 19 32 22 40 H29 Z" fill="#fff6e4" stroke="#4a3628" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M8 44 H56 L48 56 H16 Z" fill="#8a5a32" stroke="#4a3628" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M12 47 H52" stroke="${color}" stroke-width="3"/></svg>`;
}

/** Pirate skull over crossed sabres (rob a ship). */
export function pirateIcon() {
  return `<svg viewBox="0 0 64 64" class="icon">
    <g stroke="#4a3628" stroke-width="3" stroke-linecap="round"><path d="M10 54 L50 14" /><path d="M54 54 L14 14" /></g>
    <g stroke="#cfd6de" stroke-width="2" stroke-linecap="round"><path d="M12 52 L49 15" /><path d="M52 52 L15 15" /></g>
    <path d="M8 50 l6 6 M56 50 l-6 6" stroke="#8a5a32" stroke-width="5" stroke-linecap="round"/>
    <path d="M32 12 C19 12 14 21 15 30 C16 36 20 38 21 42 L21 48 H43 L43 42 C44 38 48 36 49 30 C50 21 45 12 32 12 Z" fill="#fffaf0" stroke="#4a3628" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="25" cy="30" r="5" fill="#2b2622"/><circle cx="39" cy="30" r="5" fill="#2b2622"/>
    <path d="M32 35 l-3 5 h6 z" fill="#2b2622"/><path d="M26 48 V44 M32 48 V44 M38 48 V44" stroke="#4a3628" stroke-width="2"/>
    <path d="M14 20 C22 6 42 6 50 20 C42 16 22 16 14 20 Z" fill="#c8372d" stroke="#4a3628" stroke-width="2" stroke-linejoin="round"/></svg>`;
}

/** Wrapped present (trade offers). */
export function giftIcon() {
  return `<svg viewBox="0 0 64 64" class="icon"><rect x="10" y="26" width="44" height="30" rx="4" fill="#ff9d7a" stroke="#4a3628" stroke-width="2.5"/>
    <rect x="6" y="18" width="52" height="10" rx="3" fill="#ffc94d" stroke="#4a3628" stroke-width="2.5"/>
    <path d="M32 18 V56" stroke="#4a3628" stroke-width="7"/><path d="M32 18 V56" stroke="#ffe08a" stroke-width="3"/>
    <path d="M32 18 C22 4 10 10 18 18 Z M32 18 C42 4 54 10 46 18 Z" fill="#ffe08a" stroke="#4a3628" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
}

/** A worker in the colours of their empire. */
export function workerIcon(color) {
  return `<svg viewBox="0 0 64 64" class="icon"><g stroke="#4a3628" stroke-width="2.5" stroke-linejoin="round">
    <path d="M12 58 C12 42 20 36 32 36 C44 36 52 42 52 58 Z" fill="${color}"/>
    <path d="M24 38 V58 H40 V38 C35 41 29 41 24 38 Z" fill="#c89a63"/>
    <circle cx="32" cy="25" r="12" fill="#f6cfa4"/>
    <path d="M12 22 C20 26 44 26 52 22 C46 19 44 18 43 15 C40 5 24 5 21 15 C20 18 18 19 12 22 Z" fill="#f0c65a"/></g>
    <circle cx="28" cy="28" r="1.8" fill="#4a3628"/><circle cx="36" cy="28" r="1.8" fill="#4a3628"/></svg>`;
}

/** Food basket. */
export function basketIcon() {
  return `<svg viewBox="0 0 64 64" class="icon"><g stroke="#4a3628" stroke-width="2.5" stroke-linejoin="round">
    <path d="M14 32 C14 2 50 2 50 32" fill="none" stroke="#4a3628" stroke-width="7"/><path d="M14 32 C14 2 50 2 50 32" fill="none" stroke="#c98f4e" stroke-width="3"/>
    <path d="M16 32 C14 20 28 18 32 26 V32 Z" fill="#c9803a"/><path d="M32 32 L48 19 V32 Z" fill="#f7c33c"/>
    <path d="M6 31 H58 L51 58 H13 Z" fill="#d9a45f"/></g>
    <path d="M9 40 H55 M11 49 H53 M20 32 L23 57 M32 32 V57 M44 32 L41 57" stroke="#8a5f34" stroke-width="2.5"/></svg>`;
}

/** Loyalty chest. */
export function chestIcon() {
  return `<svg viewBox="0 0 64 64" class="icon"><g stroke="#4a3628" stroke-width="2.5" stroke-linejoin="round">
    <path d="M20 24 L26 10 L33 22 L40 8 L46 24 Z" fill="#8fdcf2" stroke="#2b6f92"/>
    <path d="M6 32 C6 18 58 18 58 32 Z" fill="#a8683a"/><rect x="6" y="32" width="52" height="25" rx="3" fill="#b97a45"/></g>
    <path d="M16 25 V57 M48 25 V57" stroke="#ffd166" stroke-width="5"/>
    <path d="M32 50 C22 43 25 35 32 39 C39 35 42 43 32 50 Z" fill="#ff7f66" stroke="#4a3628" stroke-width="2"/></svg>`;
}

// The goods (keys: see RESOURCES in game.js; the names on screen are what the production buildings make)
export const RESOURCE_INFO = {
  wood: { label: t('Timber'), svg: `<svg viewBox="0 0 64 64" class="icon"><g stroke="#6b4423" stroke-width="2.5" stroke-linejoin="round">
    ${[[6, 40], [10, 27], [6, 14]].map(([x, y], i) => `<path d="M${x} ${y} l8 -6 h40 l-8 6 z" fill="#f0cd92"/><path d="M${x} ${y} h40 v9 h-40 z" fill="${['#d9a45f', '#e2b270', '#d9a45f'][i]}"/><path d="M${x + 40} ${y} l8 -6 v9 l-8 6 z" fill="#b57f42"/><path d="M${x + 6} ${y + 4.5} h13 M${x + 24} ${y + 4.5} h9" stroke="#b57f42" stroke-width="2" stroke-linecap="round"/>`).join('')}</g></svg>` },
  brick: { label: t('Pottery'), svg: `<svg viewBox="0 0 64 64" class="icon"><g stroke="#7d3520" stroke-width="2.5" stroke-linejoin="round"><path d="M19 22 C4 20 6 38 15 38 M45 22 C60 20 58 38 49 38" fill="none" stroke="#7d3520" stroke-width="7"/><path d="M19 22 C4 20 6 38 15 38 M45 22 C60 20 58 38 49 38" fill="none" stroke="#d4774a" stroke-width="3"/>
    <path d="M23 7 H41 L38 17 C52 23 54 41 41 56 H23 C10 41 12 23 26 17 Z" fill="#cf6d42"/><path d="M14.5 30 H49.5 L49.6 38 H14.4 Z" fill="#f3dcb4" stroke-width="1.5"/><path d="M16 36 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4" fill="none" stroke="#3f8f9a"/><rect x="20" y="5" width="24" height="5" rx="2.5" fill="#e08a5c"/></g></svg>` },
  wool: { label: t('Cheese'), svg: `<svg viewBox="0 0 64 64" class="icon"><g stroke="#9a6a12" stroke-width="2.5" stroke-linejoin="round"><path d="M5 34 L40 12 C52 14 59 24 59 34 Z" fill="#ffe08a"/><path d="M5 34 H59 V53 H5 Z" fill="#f7c33c"/></g><g fill="#d99a1e"><circle cx="18" cy="44" r="4.5"/><circle cx="35" cy="41" r="3.2"/><circle cx="47" cy="46" r="4.8"/><ellipse cx="40" cy="25" rx="5" ry="3"/><circle cx="29" cy="49" r="2"/></g></svg>` },
  grain: { label: t('Bread'), svg: `<svg viewBox="0 0 64 64" class="icon"><path d="M6 38 C4 22 18 14 32 14 C46 14 60 22 58 38 C58 48 52 51 46 51 H18 C12 51 6 48 6 38 Z" fill="#c9803a" stroke="#6b3d14" stroke-width="2.5" stroke-linejoin="round"/><path d="M10 34 C11 23 21 18 32 18 C43 18 53 23 54 34" fill="none" stroke="#e5a75c" stroke-width="4" stroke-linecap="round"/><g stroke="#f7dca6" stroke-width="5" stroke-linecap="round"><path d="M18 38 L25 25 M30 40 L37 24 M42 39 L48 28"/></g></svg>` },
  ore: { label: t('Crystal'), svg: `<svg viewBox="0 0 64 64" class="icon"><g stroke="#2b6f92" stroke-width="2.5" stroke-linejoin="round"><path d="M9 30 L17 22 L25 30 L23 56 H13 Z" fill="#b9a6f2"/><path d="M41 34 L49 25 L57 33 L53 56 H43 Z" fill="#a4ecf7"/><path d="M20 18 L32 4 L44 18 L41 57 H23 Z" fill="#74d3ec"/></g><path d="M32 4 L32 57 L41 57 L44 18 Z" fill="#4db3d6" opacity="0.55"/><path d="M20 18 L32 23 L44 18 M32 23 V57" fill="none" stroke="#2b6f92" stroke-width="1.8"/><path d="M26 25 V44" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.8"/></svg>` },
};

// tabs of the start menu
export const screenIcon = () => `<svg viewBox="0 0 64 64" class="icon"><rect x="7" y="11" width="50" height="34" rx="6" fill="#fff8ec" stroke="#4a3628" stroke-width="3.5"/><path d="M14 38 q11-15 21-5 q7-9 15 5 z" fill="#94c45a" stroke="#4a3628" stroke-width="2.5" stroke-linejoin="round"/><circle cx="45" cy="21" r="4" fill="#ffd166" stroke="#4a3628" stroke-width="2"/><path d="M32 46 v7 M21 54 h22" stroke="#4a3628" stroke-width="3.5" stroke-linecap="round"/></svg>`;
export const wifiIcon = () => `<svg viewBox="0 0 64 64" class="icon"><g fill="none" stroke-linecap="round"><path d="M8 27 a34 34 0 0 1 48 0 M17 37 a21 21 0 0 1 30 0" stroke="#4a3628" stroke-width="10"/><path d="M8 27 a34 34 0 0 1 48 0 M17 37 a21 21 0 0 1 30 0" stroke="#ffd166" stroke-width="4.5"/></g><circle cx="32" cy="49" r="6" fill="#ff7f66" stroke="#4a3628" stroke-width="3"/></svg>`;
