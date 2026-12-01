import type { Material } from './data/materials';

const icons: Record<string, string> = {
  tree: 'M12 21v-7m-8 1 8-12 8 12Z',
  slats: 'M3 7h18v5H3zm0 8h18v5H3zM6 9h6m2 8h4',
  groove: 'M3 7v11h18V7M3 7h5a4 4 0 0 0 8 0h5',
  press: 'M3 3h18M12 3v9m-3-3 3 3 3-3M4 15h16v5H4z',
  mine: 'm2 19 5-9 4 4 5-10 6 15Zm11-4 3-5 3 5',
  sieve: 'M3 7h18l-3 7H6Zm5 11v2m4-2v2m4-2v2',
  mix: 'M4 12h16l-3 8H7zm6 0 5-9m-2 4 4 2',
  kiln: 'M4 21V9a8 8 0 0 1 16 0v12Zm5-4c-2-3 2-4 2-7 4 3 5 6 2 8',
  coat: 'M4 4h16v6H4zm16 3h2v7H12v7m-2-5h4v6h-4z',
  stamp: 'M4 18h16v3H4zm2 0v-5h4V7a2 2 0 0 1 4 0v6h4v5',
  electrolysis: 'M4 10v10h16V10M4 14h16M8 16V4h8v12M10 6h4',
  'wire-die': 'M2 12h6m8 0h6M8 6h8v12H8zM8 9l8 2m-8 4 8-2',
  extrude: 'M3 6h11l4 4v4l-4 4H3m0-8h10l3 1h6m-19 3h10l3-1h6',
  coil: 'M4 8h16v8H4zm3 0v8m3-8v8m4-8v8m3-8v8M2 12h2m16 0h2',
  latch: 'M5 18h14m-12 0v-4m10 4v-4M7 14l8-6m-2-4 2 4 3-2',
  'ground-rod': 'M3 12h18m-15 3h3m7 0h3m-7-12v17l2-2',
  continuity: 'M5 12H2m17 0h3M7 12l3 3 6-7m-4-5a9 9 0 1 0 0 18',
  electrodes: 'M4 5v14m16-14v14M8 7v10m8-10v10m-4-9v1m0 3v1m0 3v1',
  'cell-case': 'M5 6h14v14H5zM9 6V3h6v3m-6 7h6m-3-3v6',
  crystal: 'M6 5h12l3 6-9 10-9-10zM6 5l3 6 3 10 3-10 3-6M3 11h18',
  wafer: 'M3 12c0-4 4-7 9-7s9 3 9 7-4 7-9 7-9-3-9-7zm4-5v10m5-12v14m5-12v10M4 10h16M4 14h16',
  chip: 'M7 7h10v10H7zM9 3v4m6-4v4M9 17v4m6-4v4M3 9h4m-4 6h4m10-6h4m-4 6h4',
  magnet: 'M5 5h5v8a2 2 0 0 0 4 0V5h5v8a7 7 0 0 1-14 0zM5 9h5m4 0h5',
  strand: 'M3 5c8 0 10 14 18 14M3 12c8 0 10 0 18 0M3 19c8 0 10-14 18-14',
  rope: 'M6 3h12v18H6zM6 9l12-5M6 14l12-5M6 19l12-5',
  beam: 'M3 5h3v14H3zM18 5h3v14h-3zM8 7h8M8 12h8M8 17h8',
  'layer-stack': 'm3 9 9-5 9 5-9 5zM3 12l9 5 9-5M3 15l9 5 9-5',
  'light-diode': 'M3 15h4m8 0h6M7 10l8 5-8 5zM15 10v10m0-13 3-3m0 3V4h-3m3 6 3-3m0 3V7h-3',
  molecules: 'M5 7l5 3m4 3 5 3M8 20l2-4m3-7 3-5M3 5l4 4m10 5 4 4M6 22l4-4m4-12 4-4',
  distill: 'M9 3h6m-5 0v8l-5 6a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-6V3m-6 12h8m1-6h3v6',
  'sealed-loop': 'M8 5h8a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5v-4A5 5 0 0 1 8 5zm3-2 3 2-3 2m2 10-3 2 3 2',
  'foam-bubbles': 'M3 3h18v18H3zM7 8a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0zm7 2a2 2 0 1 0 4 0 2 2 0 1 0-4 0zM8 15a2 2 0 1 0 4 0 2 2 0 1 0-4 0zm7 2v.1',
  'ceramic-mold': 'M3 5h18v14H3zM8 5v4a4 4 0 0 0 8 0V5M7 15h10',
  'glazed-surface': 'M3 18h18M3 14h18M8 4v6M5 7h6m5-2v5m-2.5-2.5h5',
  'hollow-float': 'M6 10a6 6 0 0 1 12 0m0 0a6 6 0 0 1-12 0M2 18h20m-15 3h10M12 4V2',
  'perforated-sheet': 'M3 5h18v14H3zM7 9h.1m4.9 0h.1m4.9 0h.1M7 14h.1m4.9 0h.1m4.9 0h.1',
  'counterweight-block': 'M4 9l4-4h8l4 4v10H4zM4 10h16M9 14h6m-5 2h4',
  'lens-polish': 'M12 3C5 8 5 16 12 21c7-5 7-13 0-18zM3 12h4m10 0h4',
  'bayer-mosaic': 'M3 3h18v18H3zM12 3v18M3 12h18M6 6l3 3m6 0 3-3m-3 9 3 3m-12 0 3-3',
};

export function materialIcon(id: string) {
  return `<svg class="material-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id]}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export function swatch(color: string) {
  return `<span class="material-swatch" style="--swatch:${color}" aria-hidden="true"></span>`;
}

export function materialStory(material: Material) {
  return `<p class="material-source">${material.sourceHeadline}</p>
    <ul class="material-traits" aria-label="材料特性">${material.traits.map(trait => `<li>${trait}</li>`).join('')}</ul>
    <ol class="origin-steps">${material.originSteps.map((step, index) => `<li>
      ${materialIcon(step.iconId)}<div><div class="origin-stage"><span class="origin-number">${index + 1}</span>${step.stage}</div>
      <strong>${step.title}</strong><p>${step.detail}</p></div></li>`).join('')}</ol>
    <details class="material-quiz"><summary>考考你 · ${material.whyThisMaterial.question}</summary>
    <p>${material.whyThisMaterial.answer}</p></details>
    <p class="material-boundary">${material.scienceNote}</p>`;
}
