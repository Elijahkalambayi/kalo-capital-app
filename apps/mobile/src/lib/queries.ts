import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { MarketplaceProductDTO, MutationResponse, StateDTO } from '@kalo/shared'
import { api, newIdempotencyKey } from './api'
import { useSession } from './session'

export const qk = {
  state: ['state'] as const,
  health: ['health'] as const,
  marketplace: ['marketplace'] as const,
  marketplaceProduct: (id: string) => ['marketplace', id] as const,
}

/** The whole account view, computed by the API. Polls while a payment is settling. */
export function useAppState() {
  const { status } = useSession()
  return useQuery({
    queryKey: qk.state,
    queryFn: () => api<StateDTO>('GET', '/v1/me/state'),
    enabled: status === 'signedIn',
    refetchInterval: (q) => ((q.state.data?.pendingPayments.length ?? 0) > 0 ? 2500 : false),
  })
}

export function useMarketplace() {
  const { status } = useSession()
  return useQuery({
    queryKey: qk.marketplace,
    queryFn: () => api<{ products: MarketplaceProductDTO[] }>('GET', '/v1/me/marketplace'),
    enabled: status === 'signedIn',
  })
}

export function useMarketplaceProduct(id: string) {
  const { status } = useSession()
  return useQuery({
    queryKey: qk.marketplaceProduct(id),
    queryFn: () => api<{ product: MarketplaceProductDTO }>('GET', `/v1/me/marketplace/products/${id}`),
    enabled: status === 'signedIn' && id.length > 0,
  })
}

export function useHealth() {
  return useQuery({
    queryKey: qk.health,
    queryFn: () => api<{ ok: boolean; provider?: string }>('GET', '/health', { auth: false, timeoutMs: 6000 }),
    retry: 1,
    staleTime: 60_000,
  })
}

type Method = 'POST' | 'PATCH'
export interface MutationVars<B> {
  body: B
  /** Created when the user taps the button; reused across automatic retries. */
  key: string
}

/**
 * Any state-changing call. On success the server returns the fresh StateDTO,
 * which replaces the cache, so every screen updates without a refetch.
 */
export function useKaloMutation<B = Record<string, never>, R = Record<string, unknown>>(method: Method, path: string) {
  const qc = useQueryClient()
  const m = useMutation({
    mutationFn: ({ body, key }: MutationVars<B>) => api<MutationResponse<R>>(method, path, { body, idempotencyKey: key }),
    onSuccess: (res) => {
      if (res?.state) qc.setQueryData(qk.state, res.state)
      void qc.invalidateQueries({ queryKey: qk.marketplace })
    },
  })
  return {
    ...m,
    /** Start a new user action with a fresh idempotency key. */
    run: (body: B, opts?: Parameters<typeof m.mutate>[1]) => m.mutate({ body, key: newIdempotencyKey() }, opts),
    runAsync: (body: B) => m.mutateAsync({ body, key: newIdempotencyKey() }),
  }
}
