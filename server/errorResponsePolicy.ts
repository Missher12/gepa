export function clientErrorResponse(error: unknown) {
  const type = typeof error === 'object' && error !== null ? (error as { type?: unknown }).type : undefined;
  if (type === 'entity.parse.failed') return { status: 400, error: '请求格式错误' };
  if (type === 'entity.too.large') return { status: 413, error: '请求体过大' };
  return { status: 500, error: '服务器内部错误' };
}
