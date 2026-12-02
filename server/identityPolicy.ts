const ID_TYPES = new Set(['idcard', 'passport', 'hk_macau_taiwan']);

export type Identity = {
  idType: 'idcard' | 'passport' | 'hk_macau_taiwan';
  idNumber: string;
  key: string;
};

export function validIdType(idType: unknown): idType is Identity['idType'] {
  return typeof idType === 'string' && ID_TYPES.has(idType);
}

function normalizeIdNumber(idNumber: unknown) {
  return typeof idNumber === 'string' ? idNumber.trim().toUpperCase() : '';
}

export function isValidIdentity(idType: unknown, idNumber: unknown) {
  if (!validIdType(idType)) return false;
  const normalized = normalizeIdNumber(idNumber);
  if (idType === 'idcard') return /^(?:\d{15}|\d{17}[\dX])$/.test(normalized);
  if (idType === 'passport') return /^(?:[EGDSP]\d{8}|[A-Z]\d{7,9}|[A-Z][A-Z0-9-]{4,16})$/.test(normalized);
  return /^(?:[CLT]\d{8}|[HM]\d{10}|\d{8}|[A-Z0-9]{5,21})$/.test(normalized);
}

export function normalizeIdentity(idType: unknown, idNumber: unknown): Identity | null {
  if (!isValidIdentity(idType, idNumber)) return null;
  const normalizedType = idType as Identity['idType'];
  const normalizedNumber = normalizeIdNumber(idNumber);
  return {
    idType: normalizedType,
    idNumber: normalizedNumber,
    key: `${normalizedType}:${normalizedNumber}`,
  };
}
