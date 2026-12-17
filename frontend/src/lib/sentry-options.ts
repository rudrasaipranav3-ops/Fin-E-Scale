/*
 * Disable collection of cookies, headers, bodies, and user identifiers so
 * production error reports contain stack traces and explicit tags only.
 */
export const sentryPrivacyOptions = {
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
  },
};

export function parseSentryTraceRate(value: string | undefined) {
  const rate = Number(value);

  if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
    return 0;
  }

  return rate;
}
