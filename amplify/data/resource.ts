import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { santaApi } from '../functions/santa-api/resource';

/**
 * Tables (DynamoDB). App users cannot read or write them directly: only the
 * santa-api Lambda (IAM, the schema-level allow.resource rule) and the empty
 * SantaAdmins group can. Everything the app does goes through the custom queries
 * and mutations below, which run in the Lambda and check who is asking. That is
 * what keeps the draw secret, even from the organiser.
 */
const schema = a
  .schema({
    Exchange: a
      .model({
        name: a.string().required(),
        budget: a.integer().required(),
        giftDate: a.date(),
        joinCode: a.string().required(),
        organizerSub: a.string().required(),
        status: a.enum(['OPEN', 'DRAWN']),
        exclusions: a.json(), // [[memberIdA, memberIdB], ...]
        drawnAt: a.datetime(),
      })
      .secondaryIndexes((index) => [index('joinCode')])
      .authorization((allow) => [allow.group('SantaAdmins')]),

    Member: a
      .model({
        exchangeId: a.id().required(),
        userSub: a.string().required(),
        displayName: a.string().required(),
        city: a.string(),
        wishlist: a.string(),
      })
      .secondaryIndexes((index) => [index('exchangeId'), index('userSub')])
      .authorization((allow) => [allow.group('SantaAdmins')]),

    Assignment: a
      .model({
        exchangeId: a.id().required(),
        giverMemberId: a.id().required(),
        receiverMemberId: a.id().required(),
        changedAt: a.datetime(), // set when a dropout or late joiner changed this draw
      })
      .secondaryIndexes((index) => [index('exchangeId'), index('giverMemberId')])
      .authorization((allow) => [allow.group('SantaAdmins')]),

    // ----- what the app can call (signed-in users only, answered by santa-api) -----
    myGroups: a
      .query()
      .returns(a.json())
      .handler(a.handler.function(santaApi))
      .authorization((allow) => [allow.authenticated()]),
    getGroup: a
      .query()
      .arguments({ groupId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(santaApi))
      .authorization((allow) => [allow.authenticated()]),
    myRecipient: a
      .query()
      .arguments({ groupId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(santaApi))
      .authorization((allow) => [allow.authenticated()]),
    createGroup: a
      .mutation()
      .arguments({
        name: a.string().required(),
        budget: a.integer().required(),
        giftDate: a.string().required(),
        displayName: a.string().required(),
        city: a.string().required(),
      })
      .returns(a.json())
      .handler(a.handler.function(santaApi))
      .authorization((allow) => [allow.authenticated()]),
    joinGroup: a
      .mutation()
      .arguments({ joinCode: a.string().required(), displayName: a.string().required(), city: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(santaApi))
      .authorization((allow) => [allow.authenticated()]),
    updateWishlist: a
      .mutation()
      .arguments({ groupId: a.id().required(), wishlist: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(santaApi))
      .authorization((allow) => [allow.authenticated()]),
    setExclusions: a
      .mutation()
      .arguments({ groupId: a.id().required(), exclusions: a.string().required() }) // JSON text
      .returns(a.json())
      .handler(a.handler.function(santaApi))
      .authorization((allow) => [allow.authenticated()]),
    runDraw: a
      .mutation()
      .arguments({ groupId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(santaApi))
      .authorization((allow) => [allow.authenticated()]),
    leaveGroup: a
      .mutation()
      .arguments({ groupId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(santaApi))
      .authorization((allow) => [allow.authenticated()]),
    removeMember: a
      .mutation()
      .arguments({ groupId: a.id().required(), memberId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(santaApi))
      .authorization((allow) => [allow.authenticated()]),
  })
  .authorization((allow) => [allow.resource(santaApi)]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: { defaultAuthorizationMode: 'userPool' },
});
