/**
 * Eksport do plików rastrowych (PNG, JPEG) i PDF na podstawie SVG wygenerowanego przez exportSvg.
 * Wszystko działa w przeglądarce; biblioteki PDF ładują się dopiero przy pierwszym eksporcie do PDF.
 */

export type RasterFormat = 'png' | 'jpeg';

export interface Size {
  width: number;
  height: number;
}

/** Limit liczby pikseli obrazu (bezpieczny dla canvas w Safari i na słabszych urządzeniach). */
export const MAX_PIXELS = 16_000_000;

/** 1 jednostka modelu = 2 pt w PDF (tak samo jak atrybuty width/height wygenerowanego SVG). */
export const PDF_PT_PER_UNIT = 2;
const PDF_MARGIN_PT = 24;

/** Wymiary schematu w jednostkach modelu, odczytane z atrybutu viewBox. */
export function svgViewBoxSize(svg: string): Size {
  const m = /viewBox="\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/.exec(svg);
  const width = Number(m?.[3]);
  const height = Number(m?.[4]);
  if (!m || !(width > 0) || !(height > 0)) {
    throw new Error('Nie można odczytać wymiarów schematu (brak poprawnego viewBox).');
  }
  return { width, height };
}

/** Rozmiar obrazu w pikselach; skala maleje, jeśli obraz przekroczyłby limit pikseli. */
export function rasterSize(model: Size, scale: number, maxPixels = MAX_PIXELS): Size & { scale: number } {
  let s = scale;
  if (model.width * model.height * s * s > maxPixels) {
    s = Math.sqrt(maxPixels / (model.width * model.height));
  }
  return {
    width: Math.max(1, Math.floor(model.width * s)),
    height: Math.max(1, Math.floor(model.height * s)),
    scale: s,
  };
}

/** SVG -> PNG albo JPEG (białe tło) w skali względem jednostek modelu. */
export async function svgToImageBlob(svg: string, format: RasterFormat, scale: number): Promise<Blob> {
  const size = rasterSize(svgViewBoxSize(svg), scale);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Przeglądarka nie wczytała schematu jako obrazu.'));
      img.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Przeglądarka nie udostępnia kontekstu 2D canvas.');
    ctx.fillStyle = '#ffffff'; // bez tła JPEG byłby czarny, a PNG przezroczysty
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(img, 0, 0, size.width, size.height);

    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Nie udało się zakodować obrazu (może jest zbyt duży).'))),
        mime,
        0.92,
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** SVG -> PDF z zachowaniem grafiki wektorowej (jsPDF + svg2pdf.js, ładowane na żądanie). */
export async function svgToPdfBlob(svg: string): Promise<Blob> {
  const model = svgViewBoxSize(svg);
  const width = model.width * PDF_PT_PER_UNIT;
  const height = model.height * PDF_PT_PER_UNIT;

  const [{ jsPDF }] = await Promise.all([import('jspdf'), import('svg2pdf.js')]);

  // svg2pdf odczytuje style obliczone przez przeglądarkę, więc element musi być w DOM
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none';
  host.innerHTML = svg;
  document.body.appendChild(host);
  try {
    const el = host.querySelector('svg');
    if (!el) throw new Error('Nie udało się przygotować SVG do konwersji.');
    const doc = new jsPDF({
      orientation: width >= height ? 'landscape' : 'portrait',
      unit: 'pt',
      format: [width + 2 * PDF_MARGIN_PT, height + 2 * PDF_MARGIN_PT],
    });
    await doc.svg(el, { x: PDF_MARGIN_PT, y: PDF_MARGIN_PT, width, height });
    return doc.output('blob');
  } finally {
    host.remove();
  }
}
