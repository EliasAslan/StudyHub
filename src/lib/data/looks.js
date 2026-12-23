/**
 * Looks: complete visual directions, each drawn for light and dark in
 * src/looks.css (surfaces, text, lines, sidebar, headings). A look brings its
 * own accent; accent, sidebar colour and layout can be changed afterwards.
 */
export const LOOKS = [
  { id: 'stein', label: 'Stein', text: 'Warm und sachlich', accent: 'blue' },
  { id: 'papier', label: 'Papier', text: 'Creme mit Serifen, wie ein Heft', accent: 'ochre' },
  { id: 'nebel', label: 'Nebel', text: 'Kühl und klar', accent: 'indigo' },
  { id: 'wald', label: 'Wald', text: 'Gedämpftes Grün', accent: 'green' },
  { id: 'pflaume', label: 'Pflaume', text: 'Weich, mit Lila', accent: 'purple' },
  { id: 'tinte', label: 'Tinte', text: 'Schwarz auf Weiss, viel Kontrast', accent: 'ink' },
];

export const LOOK_IDS = LOOKS.map((l) => l.id);
export const DEFAULT_LOOK = 'stein';

export function lookOf(id) {
  return LOOKS.find((l) => l.id === id) || LOOKS[0];
}
