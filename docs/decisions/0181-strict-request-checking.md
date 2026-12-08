# 0181. Strict request checking, always on

- Date: 2026-12-01
- Status: accepted (Phil, 8 Dec 2026)

## Context
Fastify checks a request's body against the route's JSON schema before the route runs, using Ajv. Its own settings are loose on purpose: `coerceTypes: "array"` turns text like `"true"` into `true` and `null` into `0`, `false` or `""`, `removeAdditional: true` drops fields a schema with `additionalProperties: false` doesn't list, and `useDefaults: true` fills in a schema's `default`. The routes with a schema today are the projector's, Google's and Spotify's, the brain's inbox, logging in and two lists of route parts. A test on 1 December showed that with the wall's coming card format this would turn a missing number into 0 on the wall and `"private": null` into `false`, a page made public by a mistake. Phil: "yes let's add strict on".

## Options considered
- **Leave Fastify's own settings**: not chosen. A wrong value is quietly changed into a different, valid-looking one, and the route can't tell.
- **Strict for request bodies only, through a schema compiler per part** (Fastify's docs show one): not chosen. No route has a query string or header schema, and the route parts that have one are text, so a compiler per part adds code for no difference today.
- **Strict behind a switch, off by default**: not chosen. Phil asked for it on, and a switch would leave two ways to read every body.
- **Strict everywhere, always** (`coerceTypes: false`, `removeAdditional: false`, `useDefaults: false` in `ajv.customOptions`): chosen.

## Decision
`api/src/validation.ts` exports `strictValidation`, and `app.ts` creates Fastify with `ajv: { customOptions: strictValidation }`. A body that doesn't fit its schema is refused with a 400 before the route runs.

## Confidence and the case against
High. Every caller in the repo was checked: the phone page, the wall, Jarvis and the MCP server already send the right types and only the fields each route takes.

The case against:
- **Something outside the repo that sends `"true"` as text, a number as text or a field a route doesn't list now gets a 400** where it used to work. A script typed by hand with `curl` is the likeliest; the 400 names the field.
- **A login with a token that isn't text** (a number) is now a 400 from the schema, not a 401, so it isn't counted as a wrong token. It can't be the right token either, so nothing gets easier to guess.
- **It only refuses unknown fields where the schema says `additionalProperties: false`.** The login schema doesn't, so extra fields there are still let through, untouched, as before.
- **Ajv's settings are the whole app's**: a later route that wants a query string read as a number has to do it itself, as the routes with query strings already do.

## Consequences
- The wall's card format can rely on `null` and missing values reaching the route as they were sent.
- No switch: going back means a new record and removing the option.
- A new route with a schema gets strict checking without doing anything.
