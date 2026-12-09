import http from 'http';
import { AddressInfo } from 'net';
import { fetchIssueTemplate } from './issue-template';

describe('fetchIssueTemplate', () => {
  let server: http.Server;
  let handler: http.RequestListener;
  let baseUrl: string;

  beforeEach(async () => {
    server = http.createServer((req, res) => handler(req, res));
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    (server as any).closeAllConnections?.();
    await new Promise(r => server.close(r));
  });

  it('returns the template body', async () => {
    handler = (_req, res) => res.end('hello');
    await expect(fetchIssueTemplate('bug.md', baseUrl, 1000, http.get as any)).resolves.toBe('hello');
  });

  it('resolves null when the server never answers', async () => {
    handler = () => {};
    await expect(fetchIssueTemplate('bug.md', baseUrl, 200, http.get as any)).resolves.toBeNull();
  });

  it('resolves null when the body stalls halfway', async () => {
    handler = (_req, res) => { res.write('par'); };
    await expect(fetchIssueTemplate('bug.md', baseUrl, 200, http.get as any)).resolves.toBeNull();
  });

  it('resolves null on a connection error', async () => {
    await new Promise(r => server.close(r));
    server = http.createServer();
    await expect(fetchIssueTemplate('bug.md', baseUrl, 200, http.get as any)).resolves.toBeNull();
  });
});
