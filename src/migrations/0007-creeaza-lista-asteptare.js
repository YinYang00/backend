// Tabela lista_asteptare, ca in scriptul din pagina Confluence „Implementarea
// bazei de date”, cu doua diferente: expirare_oferta si data_inscrierii sunt
// TIMESTAMPTZ, ca in tot API-ul; UNIQUE (id_slot, pozitie) este DEFERRABLE,
// pentru ca la retragerea unui utilizator cei din spatele lui urca un loc
// printr-un singur UPDATE, iar unicitatea se verifica la sfarsitul lui, nu
// rand cu rand. id_slot are ON DELETE CASCADE, ca in script: inscrierile nu
// sunt istoric, ca rezervarile.

/**
 * Creeaza tabela lista_asteptare si indexul ei.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function up({ context: sequelize }) {
  await sequelize.query(`
    CREATE TABLE lista_asteptare (
      id_inscriere     SERIAL PRIMARY KEY,
      id_utilizator    INT NOT NULL
                         REFERENCES utilizator (id_utilizator) ON DELETE CASCADE,
      id_slot          INT NOT NULL
                         REFERENCES slot (id_slot) ON DELETE CASCADE,
      pozitie          INT NOT NULL CHECK (pozitie > 0),
      expirare_oferta  TIMESTAMPTZ,
      data_inscrierii  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT uq_lista_utilizator UNIQUE (id_slot, id_utilizator),
      CONSTRAINT uq_lista_pozitie UNIQUE (id_slot, pozitie)
        DEFERRABLE INITIALLY IMMEDIATE
    )
  `);
  await sequelize.query(
    'CREATE INDEX idx_lista_utilizator ON lista_asteptare (id_utilizator)',
  );
}

/**
 * Sterge tabela lista_asteptare.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function down({ context: sequelize }) {
  await sequelize.query('DROP TABLE lista_asteptare');
}
