import { defineAuth, secret } from '@aws-amplify/backend';

/**
 * Sign-in: Google or email and password, through a Cognito user pool.
 * The Google client ID and secret are Amplify secrets (never in code):
 *   npx ampx sandbox secret set GOOGLE_CLIENT_ID
 *   npx ampx sandbox secret set GOOGLE_CLIENT_SECRET
 */
export const auth = defineAuth({
  loginWith: {
    email: true, // the user pool keys users by email; the app only offers Google
    externalProviders: {
      google: {
        clientId: secret('GOOGLE_CLIENT_ID'),
        clientSecret: secret('GOOGLE_CLIENT_SECRET'),
        scopes: ['email', 'profile', 'openid'],
        attributeMapping: { email: 'email', fullname: 'name' },
      },
      // Amplify generates the Cognito domain on the first deploy (amplify_outputs.json,
      // auth.oauth.domain). Google's redirect URI is https://<that domain>/oauth2/idpresponse
      callbackUrls: ['http://localhost:5173/', 'https://main.d21o258qq6u3lo.amplifyapp.com/'],
      logoutUrls: ['http://localhost:5173/', 'https://main.d21o258qq6u3lo.amplifyapp.com/'],
    },
  },
  // Nobody is in this group by default. It exists so the data tables have an
  // explicit owner other than the santa-api Lambda (for debugging in the console).
  groups: ['SantaAdmins'],
});
