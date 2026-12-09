// Tabela notificare (YT-89), ca in scriptul din pagina Confluence
// „Implementarea bazei de date”, cu o diferenta: data_trimiterii este
// TIMESTAMPTZ, ca in tot API-ul. Indexul (id_utilizator, citita) serveste
// lista notificarilor unui utilizator, cu filtrul citita. Instructiunile
// ruleaza intr-o tranzactie, ca o eroare sa nu lase tipul fara tabela.

/**
 * Creeaza tipul tip_notificare, tabela notificare si indexul ei.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function up({ context: sequelize }) {
  await sequelize.transaction(async (transaction) => {
    await sequelize.query(
      `CREATE TYPE tip_notificare AS ENUM
         ('Confirmare', 'Anulare', 'Reminder', 'LocEliberat', 'Mentenanta')`,
      { transaction },
    );
    await sequelize.query(
      `CREATE TABLE notificare (
         id_notificare    SERIAL PRIMARY KEY,
         id_utilizator    INT NOT NULL
                            REFERENCES utilizator (id_utilizator)
                            ON DELETE CASCADE,
         tip              tip_notificare NOT NULL,
         mesaj            VARCHAR(500) NOT NULL,
         data_trimiterii  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
         citita           BOOLEAN NOT NULL DEFAULT FALSE
       )`,
      { transaction },
    );
    await sequelize.query(
      `CREATE INDEX idx_notificare_utilizator
         ON notificare (id_utilizator, citita)`,
      { transaction },
    );
  });
}

/**
 * Sterge tabela notificare si tipul tip_notificare.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function down({ context: sequelize }) {
  await sequelize.transaction(async (transaction) => {
    await sequelize.query('DROP TABLE notificare', { transaction });
    await sequelize.query('DROP TYPE tip_notificare', { transaction });
  });
}
