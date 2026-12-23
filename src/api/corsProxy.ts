export const CORS_PROXY_FALLBACK_MESSAGE =
  'This self-hosted instance blocks browser API requests (CORS). Use the CLI instead: npx @m5dev/gitinfo <repo-url>';

export class CorsProxyError extends Error {
  readonly directError: unknown;
  readonly proxyError: unknown;

  constructor(directError: unknown, proxyError: unknown) {
    super('Direct request and CORS proxy fallback both failed');
    this.name = 'CorsProxyError';
    this.directError = directError;
    this.proxyError = proxyError;
  }
}

export function buildProxyUrl(targetUrl: string): string {
  return `/api/proxy?url=${encodeURIComponent(targetUrl)}`;
}

export async function fetchWithCorsProxy(
  targetUrl: string,
  init?: RequestInit
): Promise<Response> {
  try {
    return await fetch(targetUrl, init);
  } catch (directError) {
    let proxyResponse: Response;

    try {
      proxyResponse = await fetch(buildProxyUrl(targetUrl), init);
    } catch (proxyError) {
      throw new CorsProxyError(directError, proxyError);
    }

    if (proxyResponse.headers.get('x-gitinfo-proxy-error') === '1') {
      let detail: unknown = null;
      try {
        detail = await proxyResponse.text();
      } catch {
        // Ignore body parsing errors from the proxy.
      }
      throw new CorsProxyError(directError, detail);
    }

    return proxyResponse;
  }
}

export const fetchWithCorsFallback = fetchWithCorsProxy;
