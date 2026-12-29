import SQLite from './driver';

const setup = (rejected?: string) => {
  const executed: string[] = [];
  const driver = new (SQLite as any)({ driver: 'SQLite' }, jest.fn().mockResolvedValue([]));
  driver.connection = Promise.resolve({
    all: (sql: string, cb: (err: Error | null, rows?: any[]) => void) => {
      executed.push(sql);
      if (sql === rejected) return cb(new Error('SQLITE_MISUSE: not an error'));
      cb(null, [{ a: 1 }]);
    },
  });
  return { driver, executed };
};

const run = async (query: string) => {
  const { driver, executed } = setup();
  const results = await driver.query(query);
  expect(results.map(r => r.query)).toEqual(executed);
  return executed;
};

describe('sqlite query', () => {
  it.each([
    ['line comment on the same line', 'select 1; -- done'],
    ['line comment on the next line', 'select 1;\n-- done\n'],
    ['block comment', 'select 1; /* a; b */'],
    ['several comments', 'select 1;\n-- a\n/* b */ -- c'],
    ['empty statement', 'select 1;;'],
  ])('ignores what follows the last statement: %s', async (_name, query) => {
    expect(await run(query)).toEqual(['select 1;']);
  });

  it('runs nothing when there are only comments', async () => {
    expect(await run('-- a\n/**/\n/* b */')).toEqual([]);
  });

  it.each([
    '-- before\nselect 1;',
    'select 1 -- after',
    '/**/ select 1 /* after */',
    "select '-- text' as a, '/*' as b;",
  ])('runs %j unchanged', async query => {
    expect(await run(query)).toEqual([query]);
  });

  // the parser splits these inside the comment, sqlite3 rejects the first part of it
  it.each([
    [
      'block comment with a line comment inside',
      'select 1;\n/*\n-- remove old rows\ndelete from a;\ndelete from b;\n*/',
      ['select 1;', '/*\n-- remove old rows\ndelete from a;'],
    ],
    [
      'line comment with a block comment inside',
      '-- /* x */ delete from a; delete from b;\nselect 1;',
      ['-- /* x */ delete from a;'],
    ],
  ])('does not run commented out statements: %s', async (_name, query, expected) => {
    const { driver, executed } = setup(expected[expected.length - 1]);
    await expect(driver.query(query)).rejects.toThrow('SQLITE_MISUSE');
    expect(executed).toEqual(expected);
  });
});
