import React from 'react';
import { CheckCircle2, Loader2, ShieldAlert } from 'lucide-react';
import type { IdentityVerificationHookState } from '../hooks/useIdentityVerification';

function failureMessage(outcome: IdentityVerificationHookState['outcome']) {
  if (outcome === 'mismatched') return '姓名与身份证信息不一致，请检查后重试';
  if (outcome === 'invalid_name') return '姓名格式不正确，请检查后重试';
  if (outcome === 'invalid_id') return '身份证格式不正确，请检查后重试';
  if (outcome === 'not_found') return '未查询到对应身份信息，请联系工作人员';
  return '身份信息未通过核验，请检查后重试';
}

export function IdentityVerificationStatus(props: IdentityVerificationHookState) {
  if (props.status === 'idle' || props.status === 'local_only') return null;
  if (props.status === 'checking') {
    return (
      <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-indigo-600" aria-live="polite">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        正在核验身份…您可以继续填写下一项
      </p>
    );
  }
  if (props.status === 'verified') {
    return (
      <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-600" aria-live="polite">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        身份信息已通过
      </p>
    );
  }
  const message = props.status === 'unavailable'
    ? '核验服务暂不可用；请联系管理员，或由管理员关闭当前活动的身份核验'
    : failureMessage(props.outcome);
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-rose-600" role="alert">
      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {message}
    </p>
  );
}
