/** Acronyms are short. A longer all-capital word is emphasized prose. */
export const ACRONYM_MAXIMUM_LENGTH = 5;

/**
 * Incremental form of the uppercase-prose test in `detect.ts`: it counts
 * `\b[A-Za-z]{2,}\b` words one character at a time.
 */
export interface CapitalStyle {
  total: number;
  capitalized: number;
  long: boolean;
  /** Length of the open run of `\w`, or -1 once it holds a digit or underscore. */
  run: number;
  lower: boolean;
}

export const newCapitalStyle = (): CapitalStyle => ({ total: 0, capitalized: 0, long: false, run: 0, lower: false });

export function pushCapital(style: CapitalStyle, character: string): void {
  if (/[A-Za-z]/u.test(character)) {
    if (style.run >= 0) style.run += 1;
    if (character >= 'a') style.lower = true;
  } else if (/[0-9_]/u.test(character)) style.run = -1;
  else {
    if (style.run > 1) {
      style.total += 1;
      if (!style.lower) {
        style.capitalized += 1;
        if (style.run > ACRONYM_MAXIMUM_LENGTH) style.long = true;
      }
    }
    style.run = 0;
    style.lower = false;
  }
}

/** Reports whether capitals are the block's prose style, taking the text so far as complete. */
export function capitalsAreProse(style: CapitalStyle): boolean {
  const open = style.run > 1 ? 1 : 0;
  const capital = style.lower ? 0 : open;
  const total = style.total + open;
  return total > 1 && (style.long || (capital > 0 && style.run > ACRONYM_MAXIMUM_LENGTH))
    && (style.capitalized + capital) * 2 > total;
}
