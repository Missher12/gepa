export type DigitScrollToken =
  | { kind: 'digit'; value: number; key: string }
  | { kind: 'static'; value: string; key: string };

/**
 * Splits a numeric value or formatted numeric string into individual rolling
 * digit reels (0-9) and static punctuation/unit characters.
 */
export function tokenizeDigitScroll(input: number | string): DigitScrollToken[] {
  const raw = typeof input === 'number'
    ? (Number.isFinite(input) ? String(input) : '0')
    : String(input ?? '0');

  const chars = Array.from(raw);
  const totalDigits = chars.filter((c) => c >= '0' && c <= '9').length;
  let seenDigits = 0;

  return chars.map((ch, idx) => {
    if (ch >= '0' && ch <= '9') {
      const placeFromRight = totalDigits - 1 - seenDigits;
      seenDigits += 1;
      return {
        kind: 'digit' as const,
        value: Number(ch),
        key: `digit-pos-${placeFromRight}`,
      };
    }
    return {
      kind: 'static' as const,
      value: ch,
      key: `static-${idx}-${ch}`,
    };
  });
}
