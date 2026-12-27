// The ink contours are the five strokes of 永 from the study's existing 6c38.json.
const hanziInk = `
    <path d="M 440 788 Q 497 731 535 718 Q 553 717 562 732 Q 569 748 564 767 Q 546 815 477 828 Q 438 841 421 834 Q 414 831 418 817 Q 421 804 440 788 Z"/>
    <path d="M 532 448 Q 532 547 546 570 Q 559 589 546 601 Q 524 620 486 636 Q 462 645 413 615 Q 371 599 306 589 Q 290 588 299 578 Q 309 568 324 562 Q 343 558 370 565 Q 406 575 441 587 Q 460 594 467 584 Q 473 566 475 538 Q 482 271 470 110 Q 469 80 459 67 Q 453 61 369 82 Q 342 95 344 79 Q 411 27 450 -13 Q 463 -32 480 -38 Q 490 -42 499 -32 Q 541 16 540 77 Q 533 207 532 403 L 532 448 Z"/>
    <path d="M 117 401 Q 104 401 102 392 Q 101 385 117 377 Q 163 352 192 363 Q 309 397 320 395 Q 333 392 323 365 Q 280 256 240 205 Q 200 147 126 86 Q 111 73 122 71 Q 132 70 153 80 Q 220 114 275 172 Q 327 224 394 362 Q 404 384 416 397 Q 431 409 422 419 Q 412 432 374 445 Q 353 455 305 434 Q 215 412 117 401 Z"/>
    <path d="M 567 407 Q 639 452 745 526 Q 767 542 793 552 Q 817 562 806 582 Q 793 601 765 618 Q 740 634 725 632 Q 712 631 715 616 Q 719 582 641 505 Q 601 465 556 420 C 535 399 542 391 567 407 Z"/>
    <path d="M 556 420 Q 543 436 532 448 C 512 470 515 427 532 403 Q 737 114 799 116 Q 871 126 933 135 Q 960 138 960 145 Q 961 152 930 165 Q 777 217 733 253 Q 678 296 567 407 L 556 420 Z"/>
`;

export const hanziPlate = `<svg class="world-plate world-plate--hanzi" viewBox="0 0 560 245" aria-hidden="true">
  <defs>
    <linearGradient id="world-ink" x1="0" y1="1" x2="1" y2="0" gradientUnits="objectBoundingBox">
      <stop stop-color="#244237"/><stop offset="1" stop-color="#456451"/>
    </linearGradient>
    <pattern id="world-paper-fibers" width="29" height="17" patternUnits="userSpaceOnUse">
      <path d="M2 6l6-1m10 8 5 1M13 2l2 1M3 16l3-1" stroke="#b8c7b7" stroke-width=".55" opacity=".4"/>
    </pattern>
  </defs>
  <path d="M127 21H441L434 225H122Z" fill="#e3ebe1"/>
  <path d="M124 16H438L431 220H117Z" fill="#fcfcf7" stroke="#dfe8dc"/>
  <path d="M124 16H438L431 220H117Z" fill="url(#world-paper-fibers)"/>
  <g fill="none" stroke="#9fb5a1">
    <rect x="196" y="39" width="160" height="160" stroke-width="1.2"/>
    <path d="M196 119h160m-80-80v160m-80-160 160 160m0-160L196 199" stroke-width=".7" opacity=".68"/>
    <path d="M196 39h-46m46 160h-46m206-160h47m-47 160h47" stroke-width=".7" opacity=".45"/>
  </g>
  <g fill="url(#world-ink)" transform="translate(193 180) scale(.158 -.158)">${hanziInk}</g>
  <g fill="none" stroke="#bd776c" stroke-width="1" opacity=".6">
    <rect x="383" y="39" width="21" height="23" rx="2"/>
    <path d="M388 44h11m-10 4h9v3h-8v6m7-4v4h-4m0-13v4"/>
  </g>
</svg>`;

export const englishPlate = `<svg class="world-plate world-plate--english" viewBox="0 0 560 245" aria-hidden="true">
  <defs>
    <pattern id="world-english-ruling" width="28" height="178" patternUnits="userSpaceOnUse">
      <path d="M0 0v178" stroke="#deebee" stroke-width="1"/>
    </pattern>
  </defs>
  <rect x="88" y="27" width="388" height="193" rx="3" fill="#e3edf1"/>
  <rect x="84" y="23" width="388" height="193" rx="3" fill="#fcfdfd" stroke="#dce8ed"/>
  <rect x="85" y="30" width="386" height="178" fill="url(#world-english-ruling)"/>
  <path d="M85 72H471M85 103H471M85 146H471M85 181H471" stroke="#9dbbc9" stroke-width="1"/>
  <path d="M121 24V215" stroke="#d8a7a1" opacity=".65"/>
  <g fill="#375f74" font-family="Georgia, 'Times New Roman', serif" font-size="105">
    <text x="184" y="146">A</text>
    <text x="288" y="146" font-size="93">a</text>
  </g>
  <path d="M341 113c15-5 22-18 16-29m-4 5 4-5 6 3" stroke="#7398ab" stroke-width="1.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export const structurePlate = `<svg class="world-plate world-plate--structure" viewBox="0 0 560 245" aria-hidden="true">
  <image href="${import.meta.env.BASE_URL}structure-explorer/pencil-preview.svg" x="22" y="4" width="516" height="237"/>
</svg>`;

const beadColors = {
  s: "#7d9a86", c: "#cc776c", a: "#dfb777", b: "#7899a9", w: "#ebddca",
} as const;

const beadRows = [
  "wwsbbbbbsww",
  "wssbcacbssw",
  "ssbcaaacbss",
  "wssbcacbssw",
  "wwsbbbbbsww",
] as const;

const beadPattern = beadRows.map((row, y) => [...row].map((color, x) =>
  `<use href="#world-bead" x="${x * 31}" y="${y * 31}" color="${beadColors[color as keyof typeof beadColors]}"/>`
).join("")).join("");

export const beadPlate = `<svg class="world-plate world-plate--bead" viewBox="0 0 560 245" aria-hidden="true">
  <defs>
    <pattern id="world-pegboard" width="31" height="31" patternUnits="userSpaceOnUse">
      <circle cx="15.5" cy="15.5" r="3" fill="#e1cfc5"/>
      <circle cx="15" cy="14.5" r="1.2" fill="#fffaf4"/>
    </pattern>
    <g id="world-bead">
      <path d="M-11 0v4a11 8 0 0 0 22 0V0Z" fill="currentColor"/>
      <path d="M-11 0v4a11 8 0 0 0 22 0V0Z" fill="#5d3a31" opacity=".22"/>
      <path d="M11 0a11 9 0 1 1-22 0 11 9 0 1 1 22 0ZM4.4 0a4.4 3.6 0 1 0-8.8 0 4.4 3.6 0 1 0 8.8 0Z" fill="currentColor" fill-rule="evenodd"/>
      <path d="M-8.6-3.9c2-3.4 7.6-4.6 11.6-3.2m-6.4 8.7a4.4 3.6 0 0 0 7 0" fill="none" stroke="#fff8ec" stroke-opacity=".64" stroke-width="1.1" stroke-linecap="round"/>
      <ellipse rx="4.1" ry="2.8" cy=".4" fill="#564842" opacity=".72"/>
    </g>
  </defs>
  <g transform="translate(112 38) skewX(-9)">
    <rect x="0" y="6" width="365" height="167" rx="13" fill="#d9bfb4"/>
    <rect width="365" height="166" rx="13" fill="#f6e6df" stroke="#ead4c9"/>
    <rect x="12" y="5" width="341" height="155" rx="8" fill="url(#world-pegboard)"/>
    <g transform="translate(27.5 19)">${beadPattern}</g>
  </g>
</svg>`;

export const sudokuPlate = `<svg class="world-plate" viewBox="0 0 560 245" aria-hidden="true">
  <g transform="translate(180 19) rotate(-6 100 100)">
    <rect y="6" width="200" height="200" rx="15" fill="#8bbdb6"/>
    <rect width="200" height="200" rx="15" fill="#fffdf6" stroke="#27545a" stroke-width="5"/>
    <path stroke="#98b8b5" stroke-width="2" d="M50 2v196M150 2v196M2 50h196M2 150h196"/>
    <path stroke="#27545a" stroke-width="5" d="M100 0v200M0 100h200"/>
    <rect x="104" y="54" width="42" height="42" rx="7" fill="#ffdb7d"/>
    <g font-family="Trebuchet MS, sans-serif" font-weight="bold" font-size="36" text-anchor="middle" fill="#27545a">
      <text x="25 75 175" y="38">124</text><text x="25 175" y="88">32</text>
      <text x="75 125 175" y="138">321</text><text x="25 125" y="188">24</text>
    </g>
  </g>
  <g transform="translate(403 125) rotate(12)">
    <rect y="5" width="65" height="65" rx="14" fill="#ba6049"/>
    <rect width="65" height="65" rx="14" fill="#eb8769"/>
    <text x="32" y="50" text-anchor="middle" font-family="Trebuchet MS, sans-serif" font-size="49" font-weight="bold" fill="white">1</text>
  </g>
  <path d="M140 66v30M125 81h30M412 51v18M403 60h18" stroke="#359b8b" stroke-width="7" stroke-linecap="round"/>
</svg>`;
