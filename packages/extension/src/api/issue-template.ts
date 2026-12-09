import https from 'https';
import http from 'http';

export const ISSUE_TEMPLATE_BASE_URL = 'https://raw.githubusercontent.com/mtxr/vscode-sqltools/dev/.github/ISSUE_TEMPLATE';
export const ISSUE_TEMPLATE_TIMEOUT_MS = 10000;

type GetFn = (url: string, options: http.RequestOptions, cb: (res: http.IncomingMessage) => void) => http.ClientRequest;

/**
 * Downloads an issue template. Resolves with null when it cannot be fetched, including when
 * the connection stalls: node sockets have no default timeout, so without one the
 * "Found a bug?" button would wait forever on a half-open connection.
 */
export function fetchIssueTemplate(
  name: string,
  baseUrl: string = ISSUE_TEMPLATE_BASE_URL,
  timeoutMs: number = ISSUE_TEMPLATE_TIMEOUT_MS,
  get: GetFn = https.get as GetFn,
) {
  return new Promise<string>((resolve) => {
    const req = get(`${baseUrl}/${name}`, { timeout: timeoutMs }, (resp) => {
      let data = '';
      resp.on('data', chunk => data += chunk.toString());
      resp.on('end', () => resolve(data));
      // a timeout destroys the socket mid-body: 'end' never fires, 'close' does
      resp.on('error', () => resolve(null));
      resp.on('close', () => resolve(null));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}
