function secureRandomInt(max: number): number {
  if (!Number.isSafeInteger(max) || max <= 0) throw new Error('max must be a positive integer');
  const ceiling = Math.floor(0x100000000 / max) * max;
  const value = new Uint32Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= ceiling);
  return value[0] % max;
}

function shuffle(values: string[]): string[] {
  for (let index = values.length - 1; index > 0; index -= 1) {
    const target = secureRandomInt(index + 1);
    [values[index], values[target]] = [values[target], values[index]];
  }
  return values;
}

export function generateBusinessPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;
  const password = [
    digits[secureRandomInt(digits.length)],
    upper[secureRandomInt(upper.length)],
    lower[secureRandomInt(lower.length)],
    ...Array.from({ length: 5 }, () => all[secureRandomInt(all.length)]),
  ];
  return shuffle(password).join('');
}
