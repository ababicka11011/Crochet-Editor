export const EXPORT_FORMATS = [
  { format: 'svg', label: 'SVG', file: 'graf.svg' },
  { format: 'png', label: 'PNG', file: 'graf.png' },
  { format: 'jpeg', label: 'JPG', file: 'graf.jpg' },
  { format: 'pdf', label: 'PDF', file: 'graf.pdf' },
] as const;

export type ExportItem = (typeof EXPORT_FORMATS)[number];