import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { santaApi } from './functions/santa-api/resource';

const backend = defineBackend({ auth, data, santaApi });

// No guest (signed-out) AWS identities: everything in this app needs sign-in.
const { cfnIdentityPool } = backend.auth.resources.cfnResources;
cfnIdentityPool.allowUnauthenticatedIdentities = false;
