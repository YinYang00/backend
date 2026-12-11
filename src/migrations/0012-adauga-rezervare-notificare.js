// Rezervarea notificarii (YT-114): id_rezervare leaga notificarile de
// confirmare si anulare de rezervarea pe care o anunta, ca frontend-ul sa
// poata deschide rezervarea din notificare; notificarile Reminder in aplicatie,
// cand vor exista, o completeaza la fel. Coloana e NULL pentru notificarile
// fara rezervare (oferta LocEliberat de pe lista de asteptare) si pentru cele
// create inainte de migrare. ON DELETE SET NULL:
// notificarea ramane si dupa stergerea rezervarii, ca una fara rezervare.

/**
 * Adauga coloana id_rezervare in notificare.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function up({ context: sequelize }) {
  await sequelize.query(`
    ALTER TABLE notificare
      ADD COLUMN id_rezervare INT
        REFERENCES rezervare (id_rezervare) ON DELETE SET NULL
  `);
}

/**
 * Sterge coloana id_rezervare din notificare.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function down({ context: sequelize }) {
  await sequelize.query('ALTER TABLE notificare DROP COLUMN id_rezervare');
}
