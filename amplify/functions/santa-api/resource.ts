import { defineFunction } from '@aws-amplify/backend';

/**
 * The only code that can read or write the Secret Santa tables.
 * It answers every GraphQL query and mutation the app makes, checks who is
 * calling, and returns only what that person may see.
 */
export const santaApi = defineFunction({
  name: 'santa-api',
  entry: './handler.ts',
  runtime: 22,
  timeoutSeconds: 30,
  memoryMB: 512,
  resourceGroupName: 'data', // lives in the data stack: avoids a circular dependency
});
