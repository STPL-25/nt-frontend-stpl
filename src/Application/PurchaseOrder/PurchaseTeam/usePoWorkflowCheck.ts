import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { purchaseTeamCheckPoWorkflow } from '@/Services/Api';

export interface PoWorkflowStatus {
  configured: boolean;
  /** Set when nothing is configured: says for which scope, and what to do about it. */
  message?: string;
}

export interface PoWorkflowScope {
  com_sno?: number | string | null;
  div_sno?: number | string | null;
  brn_sno?: number | string | null;
  dept_sno?: number | string | null;
}

const CHECK_TIMEOUT_MS = 8000;

/**
 * Is a Purchase Order approval workflow configured for this company / division / branch / department?
 * Without one a quotation can never be saved and an RFQ can never be taken as final (backend sql/159).
 *
 * - `status` is null while loading AND when the check could not be answered (network / server error): "unknown" never
 *   blocks anything - the server refuses a quotation / RFQ without a workflow anyway.
 * - `loading` is true from the moment the scope changes until its answer (or failure) arrives, so a caller that gates
 *   a button on this never acts on the answer for a previous scope.
 * - `setStatus` lets a caller record what the server just told it (e.g. a refused quotation).
 */
export function usePoWorkflowCheck(scope: PoWorkflowScope | null) {
  const key = scope ? [scope.com_sno, scope.div_sno, scope.brn_sno, scope.dept_sno].join('-') : '';
  const ids = key.split('-').map(Number);
  const valid = ids.length === 4 && ids.every(n => Number.isInteger(n) && n > 0);

  // The answer is stored together with the scope it belongs to.
  const [answer, setAnswer] = useState<{ key: string; status: PoWorkflowStatus | null }>({ key: '', status: null });

  useEffect(() => {
    if (!valid) return;
    const [com_sno, div_sno, brn_sno, dept_sno] = ids;
    let cancelled = false;
    axios.get(purchaseTeamCheckPoWorkflow, {
      params: { com_sno, div_sno, brn_sno, dept_sno },
      withCredentials: true,
      timeout: CHECK_TIMEOUT_MS,
    })
      .then((res) => {
        const d = res.data?.decrypted?.data ?? res.data?.data;
        const status = d && typeof d.configured === 'boolean' ? { configured: d.configured, message: d.message } : null;
        if (!cancelled) setAnswer({ key, status });
      })
      .catch(() => { if (!cancelled) setAnswer({ key, status: null }); }); // unknown -> do not block
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const setStatus = useCallback((status: PoWorkflowStatus | null) => setAnswer({ key, status }), [key]);

  const current = answer.key === key ? answer.status : null;
  return { status: valid ? current : null, loading: valid && answer.key !== key, setStatus };
}
