import SQLiteLib from 'sqlite3';
import AbstractDriver from '@sqltools/base-driver';
import queries from './queries';
import * as mkdir from 'make-dir';
import { dirname } from 'path';
import { IConnectionDriver, MConnectionExplorer, NSDatabase, ContextValue, Arg0, IExpectedResult } from '@sqltools/types';
import { parse as queryParse } from '@sqltools/util/query';
import generateId from '@sqltools/util/internal-id';
import keywordsCompletion from './keywords';

const SQLite3Version = '5.1.7';

// sqlite3 fails with SQLITE_MISUSE when there is nothing to execute, like only comments
const hasStatement = (query: string) => query.replace(/--[^\n]*|\/\*[\s\S]*?(\*\/|$)|[\s;]/g, '') !== '';

export default class SQLite extends AbstractDriver<SQLiteLib.Database, any> implements IConnectionDriver {

  public readonly deps: typeof AbstractDriver.prototype['deps'] = [{
    type: AbstractDriver.CONSTANTS.DEPENDENCY_PACKAGE,
    name: 'sqlite3',
    version: SQLite3Version,
  }];


  queries = queries;

  private get lib() {
    return this.requireDep('sqlite3') as SQLiteLib.sqlite3;
  }

  createDirIfNotExists = async () => {
    if (this.credentials.database.toLowerCase() === ':memory:') return;

    const baseDir = dirname(await this.getDatabase());
    mkdir.sync(baseDir);
  }
  private getDatabase = () => this.toAbsolutePath(this.credentials.database);

  public async open() {
    if (this.connection) {
      return this.connection;
    }

    await this.createDirIfNotExists();
    const db = await new Promise<SQLiteLib.Database>(async (resolve, reject) => {
      try {
        const instance = new (this.lib).Database(await this.getDatabase(), (err) => {
          if (err) return reject(err);
          return resolve(instance);
        });
      } catch (error) {
        reject(error);
      }
    });

    this.connection = Promise.resolve(db);
    return this.connection;
  }

  public async close() {
    if (!this.connection) return Promise.resolve();
    const db = await this.connection
    await new Promise<void>((resolve, reject) => {
      db.close(err => err ? reject(err) : resolve());
    });
    this.connection = null;
  }

  private runSingleQuery(db: SQLiteLib.Database, query: string) {
    return new Promise<any[]>((resolve, reject) => {
      db.all(query,(err, rows) => {
        if (err) return reject(err);
        return resolve(rows);
      })
    });
  }

  public query: (typeof AbstractDriver)['prototype']['query'] = async (query, opt = {}) => {
    const db = await this.open();
    const { requestId } = opt;
    const queries = queryParse(query.toString()).filter(Boolean);
    // only drop the end: a piece before it can be part of a comment that was split, and must still fail
    while (queries.length && !hasStatement(queries[queries.length - 1])) queries.pop();
    let resultsAgg: NSDatabase.IResult[] = [];
    for (let q of queries) {
      const results: any[][] = (await this.runSingleQuery(db, q)) || [];
      const messages = [];
      if (results.length === 0 && q.toLowerCase() !== 'select') {
        messages.push(this.prepareMessage(`${results.length} rows were affected.`));
      }
      resultsAgg.push(<NSDatabase.IResult>{
        requestId,
        resultId: generateId(),
        connId: this.getId(),
        cols: results && results.length ? Object.keys(results[0]) : [],
        messages,
        query: q,
        results,
      });
    }
    return resultsAgg;
  }

  public async testConnection() {
    await this.open()
    await this.query('SELECT 1', {});
  }

  public async updateRows(tableName: string, edits: Array<{ keys: Record<string, any>, original: Record<string, any>, modified: Record<string, any> }>) {
    const db = await this.open();
    let updatedRowCount = 0;
    for (const edit of edits) {
      const setCols = Object.keys(edit.modified);
      if (setCols.length === 0) continue;
      const whereCols = Object.keys(edit.keys);
      
      const sql = `UPDATE "${tableName}" SET ${setCols.map(c => `"${c}" = ?`).join(', ')} WHERE ${whereCols.map(c => `"${c}" = ?`).join(' AND ')}`;
      const params = [...setCols.map(c => edit.modified[c]), ...whereCols.map(c => edit.keys[c])];
      
      await new Promise<void>((resolve, reject) => {
        db.run(sql, params, function(err) {
          if (err) return reject(err);
          updatedRowCount += this.changes;
          resolve();
        });
      });
    }
    return updatedRowCount;
  }

  public async getChildrenForItem({ item, parent }: Arg0<IConnectionDriver['getChildrenForItem']>) {
    switch (item.type) {
      case ContextValue.CONNECTION:
      case ContextValue.CONNECTED_CONNECTION:
        return <MConnectionExplorer.IChildItem[]>[
          { label: 'Tables', type: ContextValue.RESOURCE_GROUP, iconId: 'folder', childType: ContextValue.TABLE },
          { label: 'Views', type: ContextValue.RESOURCE_GROUP, iconId: 'folder', childType: ContextValue.VIEW },
        ];
      case ContextValue.TABLE:
        return <MConnectionExplorer.IChildItem[]>[
          { label: 'Columns', type: ContextValue.RESOURCE_GROUP, iconId: 'folder', childType: ContextValue.COLUMN },
          // { label: 'Keys', type: ContextValue.RESOURCE_GROUP, iconId: 'folder', childType: ContextValue.KEY },
          // { label: 'Constraints', type: ContextValue.RESOURCE_GROUP, iconId: 'folder', childType: ContextValue.CONSTRAINT },
          { label: 'Indexes', type: ContextValue.RESOURCE_GROUP, iconId: 'folder', childType: ContextValue.INDEX },
          { label: 'Triggers', type: ContextValue.RESOURCE_GROUP, iconId: 'folder', childType: ContextValue.TRIGGER },
        ];
      case ContextValue.VIEW:
        return <MConnectionExplorer.IChildItem[]>[
          { label: 'Columns', type: ContextValue.RESOURCE_GROUP, iconId: 'folder', childType: ContextValue.COLUMN },
          { label: 'Triggers', type: ContextValue.RESOURCE_GROUP, iconId: 'folder', childType: ContextValue.TRIGGER },
        ];
      case ContextValue.RESOURCE_GROUP:
        return this.getChildrenForGroup({ item, parent });
    }
    return [];
  }

  private async getChildrenForGroup({ parent, item }: Arg0<IConnectionDriver['getChildrenForItem']>) {
    switch (item.childType) {
      case ContextValue.TABLE:
        return this.queryResults(this.queries.fetchTables(parent as NSDatabase.ISchema));
      case ContextValue.VIEW:
        return this.queryResults(this.queries.fetchViews(parent as NSDatabase.ISchema));
      case ContextValue.COLUMN:
        return this.getColumns(parent as NSDatabase.ITable);
      case ContextValue.INDEX:
        return this.getIndexes(parent as NSDatabase.ITable)
      case ContextValue.TRIGGER:
        return this.getTriggers(parent as (NSDatabase.IDatabase | NSDatabase.ITable));
      // case ContextValue.KEY:
      //   return [];
      // case ContextValue.CONSTRAINT:
      //   return [];
    }
    return [];
  }
  
  public async getDefinitionForItem({ item }: Arg0<IConnectionDriver['getDefinitionForItem']>) {
    let query: IExpectedResult<string>;
    switch (item.type) {
      case ContextValue.TABLE:
        query = this.queries.fetchTableDefinition(item as NSDatabase.ITable);
        break;
      case ContextValue.VIEW:
        query = this.queries.fetchViewDefinition(item as unknown as NSDatabase.ITable);
        break;
      case ContextValue.INDEX:
        query = this.queries.fetchIndexDefinition(item as NSDatabase.IIndex);
        break;
      case ContextValue.TRIGGER:
        query = this.queries.fetchTriggerDefinition(item as NSDatabase.ITrigger);
        break;
    }
    const result = await this.singleQuery(query, {});
    return result.results[0].definition;
  }

  public searchItems(itemType: ContextValue, search: string, extraParams: any = {}): Promise<NSDatabase.SearchableItem[]> {
    switch (itemType) {
      case ContextValue.TABLE:
      // case ContextValue.VIEW:
        return this.queryResults(this.queries.searchTables({ search }));
      case ContextValue.COLUMN:
        return this.queryResults(this.queries.searchColumns({ search, ...extraParams }));
      case ContextValue.INDEX:
        return this.queryResults(this.queries.searchIndexes({ search, ...extraParams }));
      case ContextValue.TRIGGER:
        return this.queryResults(this.queries.searchTriggers({ search, ...extraParams }));
    }
  }
  public getStaticCompletions = async () => {
    return keywordsCompletion;
  }

  private async getColumns(parent: NSDatabase.ITable): Promise<NSDatabase.IColumn[]> {
    const results = await this.queryResults(this.queries.fetchColumns(parent));
    return results.map(col => ({
      ...col,
      iconName: col.isPk ? 'pk' : (col.isFk ? 'fk' : null),
      childType: ContextValue.NO_CHILD,
      table: parent
    }));
  }

  private async getIndexes(parent?: NSDatabase.ITable): Promise<NSDatabase.IIndex[]> {
    const results = await this.queryResults(this.queries.searchIndexes({search: null, parent: parent as NSDatabase.ITable}));
    return results.map(index => ({
      ...index,
      childType: ContextValue.NO_CHILD,
      database: parent ? parent.database : '',
      schema: parent ? parent.schema : '',
      parent: parent,
    }));
  }

  private async getTriggers(parent?: NSDatabase.IDatabase | NSDatabase.ITable): Promise<NSDatabase.ITrigger[]> {
    const results = await this.queryResults(this.queries.searchTriggers({search: null, parent: parent}));
    return results.map(trigger => ({
      ...trigger,
      iconId: 'symbol-event',
      childType: ContextValue.NO_CHILD,
      database: parent ? parent.database : '',
      schema: parent ? parent.schema : '',
      parent: parent ?? null,
    }));
  }

}