import ky from 'ky';
import { EnvHttpProxyAgent } from 'undici';

// Ky forwards Node's dispatcher option to fetch for this client only.
const defaults = {
  dispatcher: new EnvHttpProxyAgent(),
  retry: 0,
  // Callers supply AbortSignals that also cover reading the response body.
  timeout: false,
} as const;

export const http = ky.create(defaults);
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
