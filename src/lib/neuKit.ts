/* Neu Kit icons & panel toggle (copied from design-catalog plugins/neu-kit/neu-kit.js on 2026-12-27) */
export const ICON_PATHS: Record<string, string> = {
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  dark: '<path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1Z"/>',
  language: '<path d="M3 6h10M8 3.5V6M11 6c-.8 3.6-3.4 6.2-7 7.8M5.2 8.8c1.2 2.2 3 3.8 5.4 4.8"/><path d="M12.5 20.5l4-9.5 4 9.5M13.9 17.3h5.2"/>',
  settings: '<path d="M4 6h8M18 6h2M4 12h2M12 12h8M4 18h9M19 18h1"/><circle cx="15" cy="6" r="2.4"/><circle cx="9" cy="12" r="2.4"/><circle cx="16" cy="18" r="2.4"/>',
  upload: '<path d="M12 16V5M7 9.5l5-5 5 5M5 20h14"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h8V4M8 20v-6h8v6"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  shield: '<path d="M12 3l8 4v5c0 5-3.4 8.2-8 9-4.6-.8-8-4-8-9V7l8-4z"/>',
  login: '<path d="M10 17l5-5-5-5M15 12H3M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/>',
  logout: '<path d="M14 7l5 5-5 5M19 12H8M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6"/>',
  spark: '<path d="M12 3l2.2 6.2L20 12l-5.8 2.8L12 21l-2.2-6.2L4 12l5.8-2.8z"/>',
};

export function iconSvg(name: string): string {
  const d = ICON_PATHS[name];
  return d ? `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${d}</svg>` : '';
}

export function mountIcons(scope: ParentNode = document): void {
  for (const el of scope.querySelectorAll<HTMLElement>('[data-icon]')) {
    const name = el.dataset.icon || '';
    const label = el.getAttribute('aria-label') || '';
    const text = el.textContent?.trim() || '';
    if (!ICON_PATHS[name] || !(label || text)) continue;
    el.querySelector(':scope > svg')?.remove();
    el.insertAdjacentHTML('afterbegin', iconSvg(name));
    if (label) el.title = label;
  }
}

export const SWISS_PALETTES = [
  { id: 'mono-bleu', label: 'Mono Bleu' },
  { id: 'riso-federal', label: 'Riso Federal' },
  { id: 'teal-fluoro', label: 'Teal Fluoro' },
  { id: 'emerald-coral', label: 'Emerald Coral' },
  { id: 'bordeaux-cornflower', label: 'Bordeaux Cornflower' },
  { id: 'editorial', label: 'Editorial' },
] as const;
