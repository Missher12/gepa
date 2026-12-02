export type IdentityVerificationOutcome =
  | 'verified'
  | 'mismatched'
  | 'invalid_id'
  | 'invalid_name'
  | 'not_found'
  | 'unavailable';

export type IdentityVerificationResult = {
  outcome: IdentityVerificationOutcome;
  requestId?: string;
};

export interface IdentityVerificationProvider {
  readonly name: 'disabled' | 'tencent_faceid';
  readonly configured: boolean;
  verify(
    input: { name: string; idNumber: string },
    signal: AbortSignal,
  ): Promise<IdentityVerificationResult>;
}

function safeRequestId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= 128 ? trimmed : undefined;
}

export function mapTencentIdentityResult(
  result: unknown,
  requestId?: unknown,
): IdentityVerificationResult {
  const code = typeof result === 'number' || typeof result === 'string' ? String(result) : '';
  const mapped: IdentityVerificationOutcome = code === '0'
    ? 'verified'
    : code === '-1'
      ? 'mismatched'
      : code === '-2'
        ? 'invalid_id'
        : code === '-3'
          ? 'invalid_name'
          : code === '-5'
            ? 'not_found'
            : 'unavailable';
  const safeId = safeRequestId(requestId);
  return safeId ? { outcome: mapped, requestId: safeId } : { outcome: mapped };
}

export function createDisabledIdentityVerificationProvider(): IdentityVerificationProvider {
  return {
    name: 'disabled',
    configured: false,
    async verify() {
      return { outcome: 'unavailable' };
    },
  };
}
