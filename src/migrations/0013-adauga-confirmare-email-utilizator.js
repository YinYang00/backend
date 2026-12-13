// Confirmarea e-mailului institutional (YT-117): un cont nou se poate folosi
// doar dupa ce titularul adresei deschide link-ul de confirmare primit pe
// e-mail. Conturile create inainte de migrare raman utilizabile, deci se
// considera confirmate. Din token se pastreaza doar hash-ul SHA-256, ca o
// copie a bazei sa nu permita confirmarea conturilor; coloanele tokenului
// sunt NULL dupa confirmare.

/**
 * Adauga in utilizator starea confirmarii si tokenul de confirmare.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function up({ context: sequelize }) {
  await sequelize.query(`
    ALTER TABLE utilizator
      ADD COLUMN email_confirmat BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN token_confirmare_hash CHAR(64) UNIQUE,
      ADD COLUMN token_confirmare_expira TIMESTAMPTZ
  `);
  await sequelize.query(`
    ALTER TABLE utilizator ALTER COLUMN email_confirmat SET DEFAULT FALSE
  `);
}

/**
 * Sterge coloanele confirmarii din utilizator.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function down({ context: sequelize }) {
  await sequelize.query(`
    ALTER TABLE utilizator
      DROP COLUMN email_confirmat,
      DROP COLUMN token_confirmare_hash,
      DROP COLUMN token_confirmare_expira
  `);
}
