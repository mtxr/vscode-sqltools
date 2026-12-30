import MySQLLib from 'mysql2';
import AbstractDriver from '@sqltools/base-driver';
import * as Queries from './queries';
import fs from 'fs';
import { IConnectionDriver, NSDatabase } from '@sqltools/types';
import {countBy} from 'lodash';
import { cleanUp, parse as queryParse } from '@sqltools/util/query';
import generateId from '@sqltools/util/internal-id';
import { signAwsIamToken, validateIamAuthOptions } from './aws-iam';

export default class MySQLDefault extends AbstractDriver<MySQLLib.Pool, MySQLLib.PoolOptions> implements IConnectionDriver {
  queries = Queries;
  public async open() {
    if (this.connection) {
      return this.connection;
    }

    const mysqlOptions: any = this.credentials.mysqlOptions || {};
    if (typeof mysqlOptions.ssl === 'object') {
      ['ca', 'cert', 'crl', 'key', 'pfx'].forEach((k) => {
        if (!mysqlOptions.ssl[k]) return;
        mysqlOptions.ssl[k] = fs.readFileSync(mysqlOptions.ssl[k]);
      });
    }

    let pool: MySQLLib.Pool;

    if (this.credentials.connectString) {
      pool = MySQLLib.createPool(this.credentials.connectString);
    } else {
      let password = this.credentials.password;
      if (this.credentials.useAwsIamAuth) {
        const awsIamOptions = this.credentials.awsIamOptions || {};
        validateIamAuthOptions(awsIamOptions, {
          ssl: !!mysqlOptions.ssl,
          hostname: this.credentials.server,
          port: this.credentials.port,
          username: this.credentials.username,
        });
        // mysql2's pool doesn't support an async password callback so we
        // sign a single token at pool creation. Tokens expire after 15
        // minutes; reconnect to refresh.
        password = await signAwsIamToken({
          hostname: this.credentials.server,
          port: this.credentials.port,
          username: this.credentials.username,
          region: awsIamOptions.region,
          profile: awsIamOptions.profile,
        });
      }

      const poolConfig = {
        host: this.credentials.server,
        port: this.credentials.port,
        connectTimeout: this.credentials.connectionTimeout * 1000,
        database: this.credentials.database,
        socketPath: this.credentials.socketPath,
        password,
        user: this.credentials.username,
        multipleStatements: true,
        dateStrings: true,
        bigNumberStrings: true,
        supportBigNumbers: true,
        ...mysqlOptions,
      };

      if (this.credentials.ssh === 'Enabled' && this.credentials.sshOptions) {
        const { port: localPort } = await this.createSshTunnel(
          {
            host: this.credentials.sshOptions.host,
            port: this.credentials.sshOptions.port,
            username: this.credentials.sshOptions.username,
            password: this.credentials.sshOptions.password,
            privateKeyPath: this.credentials.sshOptions.privateKeyPath,
            passphrase: this.credentials.sshOptions.passphrase,
          },
          {
            host: this.credentials.server,
            port: this.credentials.port,
          }
        );
        Object.assign(poolConfig, {
          host: 'localhost',
          port: localPort,
        });
      }

      pool = MySQLLib.createPool(poolConfig);
    }

    return new Promise<MySQLLib.Pool>((resolve, reject) => {
      pool.getConnection((err, conn) => {
        if (err) return reject(err);
        this.connection = Promise.resolve(pool);
        conn.release();
        return resolve(this.connection);
      });
    });
  }

  public close() {
    if (!this.connection) return Promise.resolve();

    return this.connection.then((pool) => {
      return new Promise<void>((resolve, reject) => {
        pool.end((err) => {
          if (err) return reject(err);
          this.connection = null;
          return resolve();
        });
      });
    });
  }

  public query: (typeof AbstractDriver)['prototype']['query'] = (query, opt = {}) => {
    return this.open().then((conn): Promise<NSDatabase.IResult[]> => {
      const { requestId } = opt;
      return new Promise((resolve, reject) => {
        conn.query({ sql: query.toString(), nestTables: true }, (error, results, fields: any) => {
          if (error) return reject(error);
          try {
            // mysql2 returns a list of results and a list of their fields only when there is more than one result.
            // The fields of a statement without rows, like an INSERT, are undefined.
            const hasManyResults = Array.isArray(fields) && (!fields[0] || Array.isArray(fields[0]));
            const allResults: any[] = hasManyResults ? <any[]>results : [results];
            const allFields: any[] = hasManyResults ? fields : [fields];

            const statements: NSDatabase.IResult[] = [];
            let index = 0;
            for (const q of queryParse(query.toString())) {
              const first = index;
              // a procedure returns any number of rowsets, and then a status which is only shown if there were none
              if (isCall(q)) {
                while (Array.isArray(allResults[index])) index++;
              }
              for (let i = first; i < Math.max(index, first + 1); i++) {
                statements.push(this.prepareResult(q, allResults[i], allFields[i], requestId));
              }
              index++;
            }
            return resolve(statements);
          } catch (err) {
            return reject(err);
          }
        });
      });
    }).catch((reason) => {
      throw new Error(reason.message);
    });
  }

  private prepareResult(query: string, result: any = [], fields: MySQLLib.FieldPacket[], requestId: string): NSDatabase.IResult {
    const messages = [];
    if (result.affectedRows) {
      messages.push(`${result.affectedRows} rows were affected.`);
    }
    if (result.changedRows) {
      messages.push(`${result.changedRows} rows were changed.`);
    }
    return {
      connId: this.getId(),
      requestId,
      resultId: generateId(),
      cols: this.getColumnNames(fields),
      messages,
      query,
      results: Array.isArray(result) ? this.mapRows(result, fields) : [],
    };
  }

  private getColumnNames(fields: MySQLLib.FieldPacket[] = []): string[] {
    const count = countBy(fields, ({name}) => name);
    return fields.map(({table, name}) => count[name] > 1 ? `${table}.${name}` : name);
  }

  private mapRows(rows: any[] = [], fields: MySQLLib.FieldPacket[] = []): any[] {
    const names = this.getColumnNames(fields);
    return rows.map((row) => fields.reduce((r, {table, name}, i) => ({...r, [names[i]]: castResultsIfNeeded(row[table][name])}), {}));
  }

  public getTables(): Promise<NSDatabase.ITable[]> {
    throw new Error('Never called! Must use parent classe');
  }

  public getColumns(): Promise<NSDatabase.IColumn[]> {
    throw new Error('Never called! Must use parent classe');
  }
}

const isCall = (query: string) => /^call\b/i.test(cleanUp(query));

const castResultsIfNeeded = (data: any) => {
  if (!Buffer.isBuffer(data)) return data;
  return Buffer.from(data).toString('hex');
}