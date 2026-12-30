import MySQLDefault from './default';

const fields = (table: string, ...names: string[]) => names.map(name => ({ table, name }));
const header = (affectedRows = 0, changedRows = 0) => ({ affectedRows, changedRows });
const rowsOf = (table: string, ...rows: any[]) => rows.map(row => ({ [table]: row }));

// `results` and `resultFields` as mysql2 gives them to the callback
const run = async (query: string, results: any, resultFields?: any) => {
  const driver = new (MySQLDefault as any)({ driver: 'MySQL' }, jest.fn().mockResolvedValue([]));
  driver.connection = Promise.resolve({
    query: (_options: any, cb: (...args: any[]) => void) => cb(null, results, resultFields),
  });
  return (await driver.query(query, { requestId: 'request' })).map(r => ({
    query: r.query,
    cols: r.cols,
    results: r.results,
    messages: r.messages,
  }));
};

describe('mysql query results', () => {
  it('maps the rows of a single statement', async () => {
    expect(await run('select id from a', rowsOf('a', { id: 1 }, { id: 2 }), fields('a', 'id'))).toEqual([
      { query: 'select id from a', cols: ['id'], results: [{ id: 1 }, { id: 2 }], messages: [] },
    ]);
  });

  it('keeps the columns of a single statement without rows', async () => {
    expect(await run('select id from a', [], fields('a', 'id'))).toEqual([
      { query: 'select id from a', cols: ['id'], results: [], messages: [] },
    ]);
  });

  it('shows the affected rows of a single statement', async () => {
    expect(await run('delete from a', header(2))).toEqual([
      { query: 'delete from a', cols: [], results: [], messages: ['2 rows were affected.'] },
    ]);
  });

  it('gives each statement its own result when the first one returns no rows', async () => {
    const results = [header(), rowsOf('', { x: 5 }), header(3)];
    expect(await run('set @x = 5; select @x as x; delete from a', results, [undefined, fields('', 'x'), undefined])).toEqual([
      { query: 'set @x = 5;', cols: [], results: [], messages: [] },
      { query: 'select @x as x;', cols: ['x'], results: [{ x: 5 }], messages: [] },
      { query: 'delete from a', cols: [], results: [], messages: ['3 rows were affected.'] },
    ]);
  });

  it('gives each statement its own result when the first one selects nothing', async () => {
    const results = [[], rowsOf('b', { id: 1 })];
    expect(await run('select id from a; select id from b', results, [fields('a', 'id'), fields('b', 'id')])).toEqual([
      { query: 'select id from a;', cols: ['id'], results: [], messages: [] },
      { query: 'select id from b', cols: ['id'], results: [{ id: 1 }], messages: [] },
    ]);
  });

  it('shows every rowset of a procedure and keeps the statements after it aligned', async () => {
    const results = [rowsOf('', { a: 1 }), rowsOf('', { b: 2 }), header(), rowsOf('', { c: 3 })];
    const resultFields = [fields('', 'a'), fields('', 'b'), undefined, fields('', 'c')];
    expect(await run('/* two rowsets */ CALL p(); select 3 as c', results, resultFields)).toEqual([
      { query: '/* two rowsets */ CALL p();', cols: ['a'], results: [{ a: 1 }], messages: [] },
      { query: '/* two rowsets */ CALL p();', cols: ['b'], results: [{ b: 2 }], messages: [] },
      { query: 'select 3 as c', cols: ['c'], results: [{ c: 3 }], messages: [] },
    ]);
  });

  it('shows the affected rows of a procedure without rowsets', async () => {
    const results = [header(1), rowsOf('', { c: 3 })];
    expect(await run('call q(); select 3 as c', results, [undefined, fields('', 'c')])).toEqual([
      { query: 'call q();', cols: [], results: [], messages: ['1 rows were affected.'] },
      { query: 'select 3 as c', cols: ['c'], results: [{ c: 3 }], messages: [] },
    ]);
  });
});
