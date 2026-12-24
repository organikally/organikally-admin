// Code 128 (subset B) barcode for the parcel label. The label prints the order code and
// nothing else (COMMERCE_API 12.4: `barcode_value` is the order code, never anything personal).
// Pure code with no dependency, so a label never waits on a library or a network.

/** Bar and space widths (in modules) for symbols 0 to 105, then the stop symbol. */
export const PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232',
  '2331112',
];

export const STOP = PATTERNS[106];
const START_B = 104;
const MAX_CHARS = 40;

export interface Barcode {
  /** Start symbol, one value per character, the check symbol. */
  values: number[];
  /** Total width in modules, including the stop symbol. */
  modules: number;
  /** The dark bars, in modules from the left edge. */
  bars: { x: number; w: number }[];
}

export function code128B(text: string): Barcode {
  if (!text) throw new Error('The barcode text is empty.');
  if (text.length > MAX_CHARS) throw new Error(`The barcode text is too long (more than ${MAX_CHARS} characters).`);
  const values: number[] = [START_B];
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code < 32 || code > 126) throw new Error(`The barcode cannot hold the character "${ch}".`);
    values.push(code - 32);
  }
  let sum = START_B;
  for (let i = 1; i < values.length; i++) sum += values[i] * i;
  values.push(sum % 103);

  const bars: { x: number; w: number }[] = [];
  let x = 0;
  for (const v of [...values, 106]) {
    const pattern = PATTERNS[v];
    for (let i = 0; i < pattern.length; i++) {
      const w = Number(pattern[i]);
      if (i % 2 === 0) bars.push({ x, w }); // even positions are dark bars
      x += w;
    }
  }
  return { values, modules: x, bars };
}
