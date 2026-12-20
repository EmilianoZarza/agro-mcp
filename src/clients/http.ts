export type HttpErrorCode =
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "HTTP_ERROR"
  | "INVALID_JSON"
  | "INVALID_RESPONSE";

export interface HttpClientErrorOptions {
  code: HttpErrorCode;
  message: string;
  url: string;
  status?: number;
  cause?: unknown;
}

export class HttpClientError extends Error {
  readonly code: HttpErrorCode;
  readonly url: string;
  readonly status?: number;

  constructor(options: HttpClientErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "HttpClientError";
    this.code = options.code;
    this.url = options.url;
    this.status = options.status;
  }
}

export interface FetchJsonOptions {
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  headers?: Record<string, string>;
}

const DEFAULT_TIMEOUT_MS = 8000;

function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") {
    return true;
  }
  return error instanceof Error && error.name === "AbortError";
}

export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = options.fetchFn ?? globalThis.fetch;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  let response: Response;
  try {
    response = await fetchFn(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        ...options.headers,
      },
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timeoutId);
    if (isAbortError(error)) {
      throw new HttpClientError({
        code: "TIMEOUT",
        url,
        message: `La solicitud HTTP excedió el tiempo límite de ${timeoutMs} ms (${url}).`,
        cause: error,
      });
    }

    const detail = error instanceof Error ? error.message : String(error);
    throw new HttpClientError({
      code: "NETWORK_ERROR",
      url,
      message: `Error de red al consultar ${url}: ${detail}`,
      cause: error,
    });
  }

  try {
    if (!response.ok) {
      throw new HttpClientError({
        code: "HTTP_ERROR",
        url,
        status: response.status,
        message: `Error HTTP ${response.status} (${response.statusText || "respuesta no exitosa"}) al consultar ${url}.`,
      });
    }

    try {
      return (await response.json()) as T;
    } catch (error) {
      if (isAbortError(error)) {
        throw new HttpClientError({
          code: "TIMEOUT",
          url,
          message: `La lectura de la respuesta JSON excedió el tiempo límite de ${timeoutMs} ms (${url}).`,
          cause: error,
        });
      }
      const detail = error instanceof Error ? error.message : String(error);
      throw new HttpClientError({
        code: "INVALID_JSON",
        url,
        message: `Respuesta JSON inválida desde ${url}: ${detail}`,
        cause: error,
      });
    }
  } finally {
    clearTimeout(timeoutId);
  }
}
