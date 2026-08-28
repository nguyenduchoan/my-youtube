import "server-only";

export function createContentSecurityPolicy(
  nonce: string,
  production: boolean,
): string {
  if (!/^[A-Za-z0-9+/=]+$/.test(nonce)) {
    throw new Error("CSP nonce must be a non-empty base64 value.");
  }

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' https://www.youtube.com`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: https://i.ytimg.com",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
    "media-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  if (production) {
    directives.push("upgrade-insecure-requests");
  }

  return directives.join("; ");
}
