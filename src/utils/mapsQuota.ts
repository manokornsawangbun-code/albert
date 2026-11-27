declare const __GOOGLE_MAPS_API_KEY__: string | undefined;

export function getGoogleMapsApiKey(): string {
  const fromVite = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (typeof fromVite === 'string' && fromVite.trim().length > 0) {
    return fromVite.trim();
  }
  if (typeof __GOOGLE_MAPS_API_KEY__ === 'string' && __GOOGLE_MAPS_API_KEY__.trim().length > 0) {
    return __GOOGLE_MAPS_API_KEY__.trim();
  }
  return '';
}

export function notifyMapsQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export function isMapsQuotaError(error: unknown): boolean {
  if (!error) return false;

  if (typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    const status = obj.status;
    const code = obj.code;
    if (status === 429 || code === 429) return true;
    if (status === 'RESOURCE_EXHAUSTED' || status === 'OVER_QUERY_LIMIT') return true;
    if (code === 'RESOURCE_EXHAUSTED' || code === 'OVER_QUERY_LIMIT') return true;
  }

  const msg =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
      ? error
      : JSON.stringify(error);

  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('429')
  );
}

export function checkAndNotifyMapsQuotaError(error: unknown): boolean {
  if (isMapsQuotaError(error)) {
    notifyMapsQuotaExceeded();
    return true;
  }
  return false;
}
