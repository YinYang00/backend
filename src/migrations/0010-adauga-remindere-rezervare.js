// Reminderele pe e-mail (YT-90): momentul la care s-a trimis reminderul de
// 24h, respectiv de 2h, al rezervarii, sau NULL daca nu s-a trimis inca. Job-ul
// de remindere completeaza coloana inainte sa trimita e-mailul, deci fiecare
// reminder pleaca o singura data, chiar daca job-ul ruleaza de mai multe ori.

/**
 * Adauga coloanele reminder_24h_trimis si reminder_2h_trimis in rezervare.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function up({ context: sequelize }) {
  await sequelize.query(`
    ALTER TABLE rezervare
      ADD COLUMN reminder_24h_trimis TIMESTAMPTZ,
      ADD COLUMN reminder_2h_trimis TIMESTAMPTZ
  `);
}

/**
 * Sterge coloanele reminderelor din rezervare.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function down({ context: sequelize }) {
  await sequelize.query(`
    ALTER TABLE rezervare
      DROP COLUMN reminder_24h_trimis,
      DROP COLUMN reminder_2h_trimis
  `);
}
