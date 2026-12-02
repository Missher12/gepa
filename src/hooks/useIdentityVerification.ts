import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createIdentityVerificationAttempt,
  identityVerificationTrigger,
  isCurrentIdentityVerificationResponse,
  normalizeIdentityVerificationClientSubject,
} from '../identityVerificationClientPolicy';
import type {
  IdentityVerificationResult,
  IdentityVerificationRowStatus,
  IdentityVerificationSubject,
} from '../identityVerificationTypes';
import type { IDType } from '../store';

const DEFAULT_DEBOUNCE_MS = 600;
const MAX_CONCURRENT_REQUESTS = 4;

type QueueEntry<T> = {
  signal: AbortSignal;
  run: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
};

const requestQueue: QueueEntry<any>[] = [];
let activeRequests = 0;

function abortError() {
  return new DOMException('Identity verification request aborted', 'AbortError');
}

function pumpRequestQueue() {
  while (activeRequests < MAX_CONCURRENT_REQUESTS && requestQueue.length > 0) {
    const entry = requestQueue.shift()!;
    if (entry.signal.aborted) {
      entry.reject(abortError());
      continue;
    }
    activeRequests += 1;
    void entry.run()
      .then(entry.resolve, entry.reject)
      .finally(() => {
        activeRequests -= 1;
        pumpRequestQueue();
      });
  }
}

function scheduleRequest<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    requestQueue.push({ signal, run, resolve, reject });
    pumpRequestQueue();
  });
}

export type IdentityVerificationHookState = {
  status: IdentityVerificationRowStatus;
  outcome?: IdentityVerificationResult['outcome'];
  receipt?: string;
  expiresAt?: number;
};

export function useIdentityVerification(options: {
  enabled: boolean;
  eventId: string;
  clientRef: string;
  name: string;
  idType: IDType;
  idNumber: string;
  initiallyVerified?: boolean;
  resetKey?: string;
  debounceMs?: number;
  verify(subjects: IdentityVerificationSubject[], signal: AbortSignal): Promise<IdentityVerificationResult[]>;
  onReceipt?: (receipt: string, expiresAt: number) => void;
}) {
  const [composing, setComposing] = useState(false);
  const [immediateRevision, setImmediateRevision] = useState(0);
  const [state, setState] = useState<IdentityVerificationHookState>(() => ({
    status: options.initiallyVerified ? 'verified' : (options.enabled ? 'idle' : 'local_only'),
  }));
  const generationRef = useRef(0);
  const forceImmediateRef = useRef(false);
  const verifyRef = useRef(options.verify);
  const receiptHandlerRef = useRef(options.onReceipt);
  const initialVerifiedSubjectRef = useRef(
    options.initiallyVerified
      ? normalizeIdentityVerificationClientSubject(options)
      : null,
  );
  const resetKeyRef = useRef(options.resetKey);
  if (resetKeyRef.current !== options.resetKey) {
    resetKeyRef.current = options.resetKey;
    initialVerifiedSubjectRef.current = options.initiallyVerified
      ? normalizeIdentityVerificationClientSubject(options)
      : null;
  }
  verifyRef.current = options.verify;
  receiptHandlerRef.current = options.onReceipt;

  const currentSubject = normalizeIdentityVerificationClientSubject(options);
  const currentSubjectRef = useRef(currentSubject);
  currentSubjectRef.current = currentSubject;

  useEffect(() => {
    const mode = identityVerificationTrigger({
      enabled: options.enabled,
      name: options.name,
      idType: options.idType,
      idNumber: options.idNumber,
      composing,
    });
    const trusted = initialVerifiedSubjectRef.current;
    if (
      trusted
      && trusted.name === currentSubject.name
      && trusted.idType === currentSubject.idType
      && trusted.idNumber === currentSubject.idNumber
    ) {
      setState({ status: 'verified' });
      return;
    }
    generationRef.current += 1;
    if (mode === 'local_only') {
      setState({ status: 'local_only' });
      return;
    }
    if (mode === 'idle' || !options.eventId) {
      setState({ status: 'idle' });
      return;
    }

    const attempt = createIdentityVerificationAttempt(generationRef.current, currentSubject);
    generationRef.current = attempt.generation;
    const controller = new AbortController();
    setState({ status: 'checking' });
    const forceImmediate = forceImmediateRef.current;
    forceImmediateRef.current = false;
    const debounceMs = forceImmediate
      ? 0
      : Math.max(0, Number.isFinite(options.debounceMs) ? Number(options.debounceMs) : DEFAULT_DEBOUNCE_MS);
    const timer = window.setTimeout(() => {
      const subject: IdentityVerificationSubject = {
        clientRef: options.clientRef,
        ...attempt.subject,
      };
      void scheduleRequest<IdentityVerificationResult[]>(
        controller.signal,
        () => verifyRef.current([subject], controller.signal),
      )
        .then(results => {
          if (!isCurrentIdentityVerificationResponse(
            attempt,
            generationRef.current,
            currentSubjectRef.current,
          )) return;
          const result = results.find(item => item.clientRef === options.clientRef) || results[0];
          if (!result) {
            setState({ status: 'unavailable', outcome: 'unavailable' });
            return;
          }
          if (result.status === 'verified' && result.receipt && result.expiresAt) {
            receiptHandlerRef.current?.(result.receipt, result.expiresAt);
            setState({
              status: 'verified',
              outcome: result.outcome,
              receipt: result.receipt,
              expiresAt: result.expiresAt,
            });
            return;
          }
          if (result.status === 'local_only') {
            setState({ status: 'local_only' });
            return;
          }
          setState({
            status: result.status === 'failed' ? 'failed' : 'unavailable',
            outcome: result.outcome,
          });
        })
        .catch(error => {
          if (controller.signal.aborted || (error as any)?.name === 'AbortError') return;
          if (!isCurrentIdentityVerificationResponse(
            attempt,
            generationRef.current,
            currentSubjectRef.current,
          )) return;
          setState({ status: 'unavailable', outcome: 'unavailable' });
        });
    }, debounceMs);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    options.enabled,
    options.eventId,
    options.clientRef,
    options.name,
    options.idType,
    options.idNumber,
    options.initiallyVerified,
    options.resetKey,
    options.debounceMs,
    composing,
    immediateRevision,
    currentSubject.name,
    currentSubject.idType,
    currentSubject.idNumber,
  ]);

  const verifyNow = useCallback(() => {
    forceImmediateRef.current = true;
    setComposing(false);
    setImmediateRevision(revision => revision + 1);
  }, []);

  return {
    ...state,
    composing,
    verifyNow,
    onBlur: verifyNow,
    onCompositionStart: () => setComposing(true),
    onCompositionEnd: () => setComposing(false),
  };
}
