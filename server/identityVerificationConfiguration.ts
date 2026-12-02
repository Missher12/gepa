type IdentityVerificationManager = { role?: unknown; permissions?: unknown } | undefined;

export type IdentityVerificationConfigurationStatus = {
  provider: 'tencent_faceid';
  configured: boolean;
  credentialsConfigured: boolean;
  receiptSecretConfigured: boolean;
  credentialsManaged: boolean;
  receiptSecretManaged: boolean;
};

export function canManageIdentityVerification(actor: IdentityVerificationManager): boolean {
  return actor?.role === 'super_admin';
}

export function identityVerificationConfigurationStatus(input: {
  credentialsConfigured: boolean;
  receiptSecretConfigured: boolean;
  credentialsManaged?: boolean;
  receiptSecretManaged?: boolean;
}): IdentityVerificationConfigurationStatus {
  const credentialsConfigured = input.credentialsConfigured === true;
  const receiptSecretConfigured = input.receiptSecretConfigured === true;
  return {
    provider: 'tencent_faceid',
    configured: credentialsConfigured && receiptSecretConfigured,
    credentialsConfigured,
    receiptSecretConfigured,
    credentialsManaged: input.credentialsManaged === true,
    receiptSecretManaged: input.receiptSecretManaged === true,
  };
}
