type HeaderWriter = {
  setHeader(name: string, value: string): unknown;
};

export function applySensitivePublicResponsePrivacy(res: HeaderWriter): void {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Pragma', 'no-cache');
}
