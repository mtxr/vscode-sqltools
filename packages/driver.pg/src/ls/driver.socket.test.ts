/**
 * Tests for the "Socket File" connection method in the pg driver's open().
 * We mock the `pg` library so the test exercises the driver logic without
 * opening a real connection.
 */

const poolConstructorCalls: Array<Record<string, unknown>> = [];
jest.mock('pg', () => {
  class FakePool {
    constructor(config: Record<string, unknown>) {
      poolConstructorCalls.push(config);
    }
    public connect = jest.fn().mockResolvedValue({ release: jest.fn() });
    public end = jest.fn();
  }
  return {
    Pool: FakePool,
    types: {
      setTypeParser: jest.fn(),
      builtins: { TIMESTAMP: 1114, TIMESTAMPTZ: 1184, DATE: 1082 },
    },
    Client: class {},
  };
});

import PostgreSQL from './driver';

async function openWith(credentials: Record<string, unknown>) {
  const getWorkspaceFolders = jest.fn().mockResolvedValue([]);
  const driver: PostgreSQL = new (PostgreSQL as any)(
    { driver: 'PostgreSQL', database: 'app', username: 'dbuser', ...credentials },
    getWorkspaceFolders,
  );
  await driver.open();
  return poolConstructorCalls[0];
}

describe('pg driver socket file', () => {
  beforeEach(() => {
    poolConstructorCalls.length = 0;
  });

  it('connects through the directory and port of the socket file', async () => {
    const config = await openWith({ socketPath: '/var/run/postgresql/.s.PGSQL.5433' });

    expect(config.host).toBe('/var/run/postgresql');
    expect(config.port).toBe(5433);
  });

  it('accepts the socket directory', async () => {
    const config = await openWith({ socketPath: '/var/run/postgresql' });

    expect(config.host).toBe('/var/run/postgresql');
  });

  it('lets pgOptions override the socket settings', async () => {
    const config = await openWith({
      socketPath: '/var/run/postgresql/.s.PGSQL.5432',
      pgOptions: { host: '/tmp', port: 6000 },
    });

    expect(config.host).toBe('/tmp');
    expect(config.port).toBe(6000);
  });
});
