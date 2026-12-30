import { NSDatabase } from '@sqltools/types';

// maps connection id to a map of requestId to the results of its statements
const retainedQueryResults = new Map<string, Map<string, NSDatabase.IResult[]>>();

export function retainResults(connId: string, requestId: string, results: NSDatabase.IResult[]): NSDatabase.IResult[] {
  let connResults = retainedQueryResults.get(connId);
  if (!connResults) {
    connResults = new Map();
    retainedQueryResults.set(connId, connResults);
  }
  connResults.set(requestId, results);

  return results;
}

export function releaseConnectionResults(connId: string) {
  retainedQueryResults.delete(connId);
}

export function releaseResults(connId: string, requestId: string) {
  const connResults = retainedQueryResults.get(connId);
  if (connResults) {
    connResults.delete(requestId);
  }
}

export function getRetainedResults(connId: string, requestId: string, resultId?: string) {
  const connResults = retainedQueryResults.get(connId);
  if (connResults) {
    const results = connResults.get(requestId) || [];
    return resultId ? results.find(res => res.resultId === resultId) : results[0];
  }

  return undefined;
}
