// Coloana imagine (YT-110): calea publica a imaginii facilitatii, de forma
// /uploads/facilitati/<nume>.<ext>, sau NULL daca administratorul nu a
// incarcat inca una. Fisierul sta pe disc, in directorul UPLOADS_DIR.

/**
 * Adauga coloana imagine in tabela facilitate.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function up({ context: sequelize }) {
  await sequelize.query(
    'ALTER TABLE facilitate ADD COLUMN imagine VARCHAR(255)',
  );
}

/**
 * Sterge coloana imagine din tabela facilitate.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function down({ context: sequelize }) {
  await sequelize.query('ALTER TABLE facilitate DROP COLUMN imagine');
}
