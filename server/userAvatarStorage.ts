type ImageStorage = {
  save(key: string, data: string): Promise<string>;
};

function avatarStorageKey(userId: unknown): string {
  const normalized = String(userId ?? '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/^_+/, '');
  return `avatar_${normalized || 'user'}`;
}

export async function persistUserAvatar(
  imageStorage: ImageStorage,
  userId: unknown,
  reference: unknown,
): Promise<string> {
  const value = typeof reference === 'string' ? reference.trim() : '';
  if (!value.startsWith('data:')) return value;
  return imageStorage.save(avatarStorageKey(userId), value);
}
