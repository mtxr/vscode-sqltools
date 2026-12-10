jest.mock('pg', () => ({
  Pool: class {},
  types: { setTypeParser: jest.fn(), builtins: { TIMESTAMP: 1114, TIMESTAMPTZ: 1184, DATE: 1082 } },
  Client: class {},
}));

import PostgreSQL from './driver';

const driver = new (PostgreSQL as any)({ driver: 'PostgreSQL' }, jest.fn().mockResolvedValue([]));
const names = (...cols: string[]) => driver.getColumnNames(cols.map((name) => ({ name })));
const rows = (cols: string[], row: any[]) => driver.mapRows([row], cols)[0];

describe('pg driver duplicate column names', () => {
  it('keeps the existing naming for two duplicates', () => {
    expect(names('id', 'name', 'id')).toEqual(['id', 'name', 'id (1)']);
  });

  it('gives three identical names distinct names', () => {
    expect(names('count', 'count', 'count')).toEqual(['count', 'count (1)', 'count (2)']);
  });

  it('numbers each repeated name independently', () => {
    expect(names('id', 'name', 'id', 'name', 'id')).toEqual(['id', 'name', 'id (1)', 'name (1)', 'id (2)']);
  });

  it('does not collide with a column literally named like a generated one', () => {
    expect(names('a', 'a', 'a (1)')).toEqual(['a', 'a (1)', 'a (1) (1)']);
  });

  it('keeps every value when mapping rows', () => {
    expect(rows(names('count', 'count', 'count'), [1, 1, 0])).toEqual({ count: 1, 'count (1)': 1, 'count (2)': 0 });
  });
});
