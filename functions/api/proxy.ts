interface EventContext {
  request: Request;
}

export const PROXY_USER_AGENT = 'GitInfo-Inspector/3.0 (+https://gitinfo.pages.dev)';

export const PROXY_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Accept, Authorization, Content-Type, PRIVATE-TOKEN',
  'Access-Control-Expose-Headers':
    'X-GitInfo-Proxy-Error, Content-Type, Content-Length, X-Total, X-Total-Count, Link',
  'Access-Control-Max-Age': '86400',
};

const PROXY_CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=60',
};

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
]);

const BLOCKED_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.nip.io',
  '.sslip.io',
  '.xip.io',
  '.localtest.me',
  '.lvh.me',
];

const ALLOWED_API_PATH = /^\/api\/(?:v4|v1)\/.+/;

const GOOGLESOURCE_HOST_SUFFIX = '.googlesource.com';

// Only well-known public Gerrit/Gitiles hosts belong here. Private and
// self-hosted instances remain direct-only.
const KNOWN_GERRIT_HOSTS = new Set([
  'gerrit.wikimedia.org',
  'codereview.qt-project.org',
  'git.eclipse.org',
  'review.opendev.org',
  'gerrit.libreoffice.org',
  'git.libreoffice.org',
  'review.lineageos.org',
  'review.tizen.org',
  'git.tizen.org',
  'gerrithub.io',
  'review.gerrithub.io',
]);

const GITILES_PATH = /(?:\/\+refs\/|\/\+archive\/|\/\+)/;
const GERRIT_REST_PATH = /\/(?:projects|changes)\//;

export interface ProxyValidationResult {
  ok: boolean;
  status: number;
  error?: string;
  url?: URL;
}

function parseIpv4(hostname: string): number[] | null {
  const parts = hostname.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d+$/.test(part))) {
    return null;
  }

  const octets = parts.map(Number);
  return octets.every((octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255)
    ? octets
    : null;
}

function isBlockedIpv4(octets: number[]): boolean {
  const [first, second, third] = octets;

  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 192 && second === 0 && third === 0) ||
    (first === 198 && (second === 18 || second === 19)) ||
    first >= 224
  );
}

function isBlockedIpv6(hostname: string): boolean {
  const value = hostname.toLowerCase();

  if (value === '::' || value === '::1') {
    return true;
  }

  if (value.startsWith('::ffff:')) {
    const mapped = value.slice('::ffff:'.length);
    const octets = parseIpv4(mapped);
    return octets ? isBlockedIpv4(octets) : true;
  }

  return (
    value.startsWith('fc') ||
    value.startsWith('fd') ||
    /^fe[89ab]/.test(value) ||
    value.startsWith('ff')
  );
}

function isBlockedHostname(rawHostname: string): boolean {
  const hostname = rawHostname.toLowerCase().replace(/\.$/, '');

  if (!hostname || BLOCKED_HOSTNAMES.has(hostname)) {
    return true;
  }

  if (BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return true;
  }

  const unwrapped = hostname.replace(/^\[|\]$/g, '');
  if (unwrapped.includes(':')) {
    return isBlockedIpv6(unwrapped);
  }

  const ipv4 = parseIpv4(unwrapped);
  if (ipv4) {
    return isBlockedIpv4(ipv4);
  }

  // Reject integer/hex/octal IP aliases and single-label internal hosts.
  if (/^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+))*$/i.test(unwrapped)) {
    return true;
  }

  return !unwrapped.includes('.');
}

function normalizeProxyHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, '');
}

function isGoogleSourceHost(hostname: string): boolean {
  return hostname.endsWith(GOOGLESOURCE_HOST_SUFFIX);
}

function isKnownGerritHost(hostname: string): boolean {
  return KNOWN_GERRIT_HOSTS.has(hostname);
}

function isGitilesOrGerritRequest(url: URL): boolean {
  const format = (url.searchParams.get('format') || '').toLowerCase();
  if (format === 'json') return true;

  return GITILES_PATH.test(url.pathname) || GERRIT_REST_PATH.test(url.pathname);
}

export function validateProxyTarget(rawUrl: string | null): ProxyValidationResult {
  if (!rawUrl) {
    return { ok: false, status: 400, error: 'Missing url parameter' };
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, status: 400, error: 'Invalid URL' };
  }

  if (url.protocol !== 'https:') {
    return { ok: false, status: 400, error: 'Only https:// URLs are allowed' };
  }

  if (url.username || url.password) {
    return { ok: false, status: 400, error: 'URL credentials are not allowed' };
  }

  if (isBlockedHostname(url.hostname)) {
    return { ok: false, status: 403, error: 'Private, internal, or loopback hosts are not allowed' };
  }

  const hostname = normalizeProxyHostname(url.hostname);
  const isGitApiRequest = ALLOWED_API_PATH.test(url.pathname);
  const isAllowlistedGerritHost = isGoogleSourceHost(hostname) || isKnownGerritHost(hostname);

  if (!isGitApiRequest && !(isAllowlistedGerritHost && isGitilesOrGerritRequest(url))) {
    return {
      ok: false,
      status: 403,
      error:
        'Only Git API paths (/api/v4/* or /api/v1/*) and allowlisted GoogleSource/Gerrit endpoints are allowed',
    };
  }

  return { ok: true, status: 200, url };
}

function errorResponse(status: number, message: string, includeProxyError = true): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...(includeProxyError ? { 'X-GitInfo-Proxy-Error': '1' } : {}),
      ...PROXY_CORS_HEADERS,
    },
  });
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: PROXY_CORS_HEADERS,
  });
}

export async function onRequest(context: EventContext): Promise<Response> {
  const { request } = context;

  if (request.method === 'OPTIONS') {
    return onRequestOptions();
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return errorResponse(405, 'Only GET and HEAD requests are allowed');
  }

  const requestUrl = new URL(request.url);
  const validation = validateProxyTarget(requestUrl.searchParams.get('url'));

  if (!validation.ok || !validation.url) {
    return errorResponse(validation.status, validation.error || 'Invalid proxy target');
  }

  const target = validation.url;
  const headers: Record<string, string> = {
    Accept: request.headers.get('Accept') || 'application/json',
    'User-Agent': PROXY_USER_AGENT,
  };

  const authorization = request.headers.get('Authorization');
  if (authorization) {
    headers.Authorization = authorization;
  }

  const privateToken = request.headers.get('PRIVATE-TOKEN');
  if (privateToken) {
    headers['PRIVATE-TOKEN'] = privateToken;
  }

  try {
    const upstream = await fetch(target.toString(), {
      method: request.method,
      headers,
      redirect: 'manual',
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      return errorResponse(502, 'Upstream redirects are not allowed');
    }

    if (upstream.status >= 500) {
      return errorResponse(502, `Upstream API error (${upstream.status})`);
    }

    const body =
      request.method === 'HEAD' || upstream.status === 204 || upstream.status === 205
        ? null
        : await upstream.arrayBuffer();

    const responseHeaders: Record<string, string> = {
      'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
      ...PROXY_CACHE_HEADERS,
      ...PROXY_CORS_HEADERS,
    };
    const contentLength = upstream.headers.get('Content-Length');
    if (request.method === 'HEAD' && contentLength) {
      responseHeaders['Content-Length'] = contentLength;
    }

    for (const header of ['X-Total', 'X-Total-Count', 'Link']) {
      const value = upstream.headers.get(header);
      if (value) responseHeaders[header] = value;
    }

    return new Response(body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error) {
    return errorResponse(
      502,
      error instanceof Error ? error.message : 'Failed to fetch upstream repository API'
    );
  }
}

