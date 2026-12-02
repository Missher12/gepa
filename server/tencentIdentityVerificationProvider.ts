import { faceid } from 'tencentcloud-sdk-nodejs-faceid';
import {
  createDisabledIdentityVerificationProvider,
  mapTencentIdentityResult,
  type IdentityVerificationProvider,
} from './identityVerificationProvider.js';

type TencentIdCardVerificationClient = {
  IdCardVerification(input: { Name: string; IdCard: string }): Promise<{
    Result?: string | number;
    RequestId?: string;
  }>;
};

type TencentIdentityVerificationEnvironment = Record<string, string | undefined>;

function abortError() {
  const error = new Error('Identity verification request aborted');
  error.name = 'AbortError';
  return error;
}

function normalizedEndpoint(value: unknown) {
  const endpoint = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!endpoint) return 'faceid.tencentcloudapi.com';
  return /^(?:[a-z0-9-]+\.)*tencentcloudapi\.com$/.test(endpoint)
    ? endpoint
    : 'faceid.tencentcloudapi.com';
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

export function createTencentIdentityVerificationProvider(options: {
  secretId: string;
  secretKey: string;
  region?: string;
  endpoint?: string;
  client?: TencentIdCardVerificationClient;
}): IdentityVerificationProvider {
  const secretId = String(options.secretId || '').trim();
  const secretKey = String(options.secretKey || '').trim();
  if (!secretId || !secretKey) return createDisabledIdentityVerificationProvider();
  const client: TencentIdCardVerificationClient = options.client || new faceid.v20180301.Client({
    credential: { secretId, secretKey },
    region: String(options.region || '').trim(),
    profile: {
      signMethod: 'TC3-HMAC-SHA256',
      httpProfile: {
        endpoint: normalizedEndpoint(options.endpoint),
        protocol: 'https://',
        reqMethod: 'POST',
        reqTimeout: 8,
      },
    },
  });
  return {
    name: 'tencent_faceid',
    configured: true,
    async verify(input, signal) {
      const response = await abortable(client.IdCardVerification({
        Name: input.name,
        IdCard: input.idNumber,
      }), signal);
      return mapTencentIdentityResult(response?.Result, response?.RequestId);
    },
  };
}

export function createTencentIdentityVerificationProviderFromEnv(
  env: TencentIdentityVerificationEnvironment = process.env,
): IdentityVerificationProvider {
  const secretId = String(env.TENCENTCLOUD_SECRET_ID || '').trim();
  const secretKey = String(env.TENCENTCLOUD_SECRET_KEY || '').trim();
  if (!secretId || !secretKey) return createDisabledIdentityVerificationProvider();
  return createTencentIdentityVerificationProvider({
    secretId,
    secretKey,
    region: env.TENCENTCLOUD_FACEID_REGION,
    endpoint: env.TENCENTCLOUD_FACEID_ENDPOINT,
  });
}
