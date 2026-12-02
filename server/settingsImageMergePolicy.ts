const imageKeys = ['systemLogo', 'systemFavicon', 'loginBackground', 'portalBackground', 'scanBackground', 'portalLogo', 'guestPortalBackground'];

export function mergeSettingsImageReferences(incoming: Record<string, unknown>, existing: Record<string, unknown>): Record<string, unknown> {
  const merged = { ...incoming };
  delete merged.adminAvatar;
  for (const key of imageKeys) {
    if (!(key in incoming) && existing[key]) merged[key] = existing[key];
  }
  return merged;
}
