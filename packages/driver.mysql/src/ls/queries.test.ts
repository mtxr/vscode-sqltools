import { fetchTables, fetchViews, searchTables } from './queries';

const queries = {
  fetchTables: String(fetchTables({ database: 'db' } as any)),
  fetchViews: String(fetchViews({ database: 'db' } as any)),
  searchTables: String(searchTables({ search: '' })),
};

describe('mysql table types', () => {
  it('lists MariaDB system-versioned tables with the base tables', () => {
    expect(queries.fetchTables).toContain("UPPER(T.TABLE_TYPE) IN ('BASE TABLE', 'SYSTEM VERSIONED')");
  });

  it('does not list them with the views', () => {
    expect(queries.fetchViews).toContain("UPPER(T.TABLE_TYPE) IN ('VIEW')");
  });

  it('does not take them for views in a search', () => {
    const conditions = queries.searchTables.match(/CASE WHEN .*? THEN/g);
    expect(conditions).toHaveLength(3);
    expect(new Set(conditions)).toEqual(new Set(["CASE WHEN T.TABLE_TYPE IN ('BASE TABLE', 'SYSTEM VERSIONED') THEN"]));
  });
});
