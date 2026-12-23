// The error type every API call throws. Kept free of browser-only code (no
// import.meta, no fetch) so pure helpers and their tests can import it.
import type { ApiError } from './types';

export type HttpErrorKind = 'http' | 'network' | 'timeout';

export class HttpError extends Error {
  status: number;
  detail: ApiError['detail'] | Record<string, unknown>;
  /** `network`/`timeout` mean no answer arrived: we do not know whether the server acted. */
  kind: HttpErrorKind;
  constructor(
    status: number,
    detail: ApiError['detail'] | Record<string, unknown>,
    kind: HttpErrorKind = 'http',
  ) {
    super(typeof detail === 'string' ? detail : 'Request failed');
    this.status = status;
    this.detail = detail;
    this.kind = kind;
    this.name = 'HttpError';
  }
}
