const COLUMNS = [
  "user_sessions",
  "user_access_token_scopes",
  "oauth_grant_accounts",
];

const NATIVE = ["email", "google", "github", "gitlab", "saml", "passkey"];

/**
 * @param {string[]} methods
 */
const toCheck = (methods) =>
  `CHECK ("authMethod" = ANY (ARRAY[${methods.map((m) => `'${m}'::text`).join(", ")}]))`;

/**
 * Sessions opened through the Twingate Gateway record "twingate" as how the
 * user signed in, as do the tokens issued from them.
 *
 * @param {import('knex').Knex} knex
 */
export const up = async (knex) => {
  for (const table of COLUMNS) {
    await knex.raw(
      `ALTER TABLE ${table} DROP CONSTRAINT "${table}_authMethod_check"`,
    );
    await knex.raw(
      `ALTER TABLE ${table} ADD CONSTRAINT "${table}_authMethod_check" ${toCheck([...NATIVE, "twingate"])}`,
    );
  }
};

/**
 * @param {import('knex').Knex} knex
 */
export const down = async (knex) => {
  for (const table of COLUMNS) {
    await knex.raw(
      `UPDATE ${table} SET "authMethod" = NULL WHERE "authMethod" = 'twingate'`,
    );
    await knex.raw(
      `ALTER TABLE ${table} DROP CONSTRAINT "${table}_authMethod_check"`,
    );
    await knex.raw(
      `ALTER TABLE ${table} ADD CONSTRAINT "${table}_authMethod_check" ${toCheck(NATIVE)}`,
    );
  }
};
