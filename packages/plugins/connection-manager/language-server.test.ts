import ConnectionManagerPlugin from './language-server';
import connectionStateCache, { ACTIVE_CONNECTIONS_KEY } from './cache/connections-state.model';
import { GetResultsRequest, ReleaseResultsRequest, RunCommandRequest } from './contracts';

const conn = { id: 'conn', name: 'conn', driver: 'SQLite' };
const result = (resultId: string, rows: any[], requestId = 'request') => ({
  connId: conn.id,
  requestId,
  resultId,
  cols: Object.keys(rows[0]),
  messages: [],
  query: `select ${resultId}`,
  results: rows,
});

const setup = async () => {
  const query = jest.fn();
  await connectionStateCache.set(ACTIVE_CONNECTIONS_KEY, { [conn.id]: { query } });

  const handlers = new Map<any, (params: any) => Promise<any>>();
  new ConnectionManagerPlugin().register({
    onRequest: (type, handler) => handlers.set(type, handler),
    addOnDidChangeConfigurationHooks: jest.fn(),
    notifyError: jest.fn(),
  } as any);

  return {
    run: async (...results: ReturnType<typeof result>[]) => {
      query.mockResolvedValue(results);
      await handlers.get(RunCommandRequest)({ conn, command: 'query', args: [] });
    },
    release: (requestId: string) => handlers.get(ReleaseResultsRequest)({ connId: conn.id, requestId }),
    getRows: async (resultId: string, requestId = 'request') => {
      const json = await handlers.get(GetResultsRequest)({ connId: conn.id, requestId, resultId, formatType: 'json' });
      return json && JSON.parse(json);
    },
  };
};

describe('export of query results', () => {
  it('exports the requested result of a query with several statements', async () => {
    const { run, getRows } = await setup();
    await run(result('a', [{ id: 1 }]), result('b', [{ name: 'x' }, { name: 'y' }]), result('c', [{ total: 3 }]));

    expect(await getRows('a')).toEqual([{ id: 1 }]);
    expect(await getRows('b')).toEqual([{ name: 'x' }, { name: 'y' }]);
    expect(await getRows('c')).toEqual([{ total: 3 }]);
  });

  it('keeps only the last run of a reused results view', async () => {
    const { run, getRows } = await setup();
    await run(result('a', [{ id: 1 }]), result('b', [{ id: 2 }]));
    await run(result('c', [{ id: 3 }]));

    expect(await getRows('a')).toBeUndefined();
    expect(await getRows('c')).toEqual([{ id: 3 }]);
  });

  it('releases every result of a closed view and no others', async () => {
    const { run, release, getRows } = await setup();
    await run(result('a', [{ id: 1 }]), result('b', [{ id: 2 }]));
    await run(result('c', [{ id: 3 }], 'other'));
    await release('request');

    expect(await getRows('a')).toBeUndefined();
    expect(await getRows('b')).toBeUndefined();
    expect(await getRows('c', 'other')).toEqual([{ id: 3 }]);
  });
});
