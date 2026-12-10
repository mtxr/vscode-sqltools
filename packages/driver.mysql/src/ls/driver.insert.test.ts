jest.mock('@sqltools/types', () => ({ ContextValue: new Proxy({}, { get: (_: any, k: any) => String(k) }) }), { virtual: true });
jest.mock('@sqltools/base-driver', () => ({ __esModule: true, default: class {} }), { virtual: true });
jest.mock('@sqltools/base-driver/dist/lib/factory', () => ({ __esModule: true, default: () => () => '' }), { virtual: true });
jest.mock('@sqltools/util/internal-id', () => ({ __esModule: true, default: () => 'id' }), { virtual: true });
jest.mock('./xprotocol', () => ({ __esModule: true, default: class {} }));
jest.mock('./default', () => ({ __esModule: true, default: class {} }));
jest.mock('./keywords', () => ({ __esModule: true, default: {} }));

import MySQL from './driver';

const getInsertQuery = (item: any, columns: any[]) => (MySQL.prototype as any).getInsertQuery.call({}, { item, columns });

describe('mysql getInsertQuery', () => {
  it('backtick-quotes reserved table and column names', async () => {
    const q = await getInsertQuery({ label: 'order' }, [
      { label: 'select', dataType: 'int' },
      { label: 'timestamp', dataType: 'text' },
    ]);
    expect(q).toBe("INSERT INTO `order` (`select`, `timestamp`) VALUES ('${1:select:int}', '${2:timestamp:text}', ");
  });

  it('qualifies with the schema and doubles embedded backticks', async () => {
    const q = await getInsertQuery({ label: 'we`ird', schema: 'my`db' }, [{ label: 'co`l', dataType: 'int' }]);
    expect(q).toBe("INSERT INTO `my``db`.`we``ird` (`co``l`) VALUES ('${1:co`l:int}', ");
  });
});
