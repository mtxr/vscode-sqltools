import { TextDocument } from 'vscode-languageserver-textdocument';
import { ContextValue } from '@sqltools/types';
import IntellisensePlugin from './language-server';
import connectionStateCache, { ACTIVE_CONNECTIONS_KEY, LAST_USED_ID_KEY } from '../connection-manager/cache/connections-state.model';

const uri = 'file:///query.sql';

const setup = async (tables: string[]) => {
  const searchItems = jest.fn(async (type: ContextValue, search: string, { limit = 100 }: any = {}) => {
    if (type !== ContextValue.TABLE) return [];
    return tables
      .filter(label => label.toUpperCase().includes(search))
      .sort()
      .slice(0, limit)
      .map(label => ({ label, type }));
  });
  const conn = {
    searchItems,
    getCompletionsForRawQuery: async () => null,
    getStaticCompletions: async () => ({}),
  };
  await connectionStateCache.set(ACTIVE_CONNECTIONS_KEY, { conn });
  await connectionStateCache.set(LAST_USED_ID_KEY, 'conn');

  let onCompletion: (params: any) => Promise<any>;
  let doc: TextDocument;
  new IntellisensePlugin().register({
    addOnInitializeHook: jest.fn(),
    onCompletion: handler => { onCompletion = handler; },
    docManager: { get: () => doc },
  } as any);

  return async (text: string) => {
    doc = TextDocument.create(uri, 'sql', 1, text);
    const { isIncomplete, items } = await onCompletion({ textDocument: { uri }, position: doc.positionAt(text.length) });
    return { isIncomplete, tables: items.filter(i => i.detail === 'Table').map(i => i.label) };
  };
};

describe('table completions', () => {
  const many = [...Array(250)].map((_, i) => `app_${String(i).padStart(3, '0')}`);

  it('are incomplete when the connection has more tables than the limit', async () => {
    const complete = await setup([...many, 'projects']);

    const first = await complete('SELECT * FROM ');
    expect(first.tables).toHaveLength(100);
    expect(first.tables).not.toContain('projects');
    expect(first.isIncomplete).toBe(true);

    expect(await complete('SELECT * FROM proj')).toEqual({ isIncomplete: false, tables: ['projects'] });
  });

  it('are complete when all tables were returned', async () => {
    const complete = await setup(['projects', 'users']);
    expect(await complete('SELECT * FROM ')).toEqual({ isIncomplete: false, tables: ['projects', 'users'] });
  });
});
