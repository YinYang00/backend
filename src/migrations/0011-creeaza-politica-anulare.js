// Politica de anulare si penalizari (YT-95).
// - setare_penalizare: setarile administratorului, intr-un singur rand
//   (id_setare = 1). Fara rand, se aplica valorile implicite ale coloanelor.
// - rezervare.data_penalizare: momentul in care anularea tardiva sau
//   neonorarea rezervarii s-a numarat la penalizari; NULL daca nu se numara.
// - utilizator.restrictie_inceput / restrictie_sfarsit: ultima restrictie de
//   rezervare. Restrictia expira singura la restrictie_sfarsit; la pragul
//   urmator se numara doar penalizarile de dupa restrictie_inceput.

/**
 * Creeaza setare_penalizare si coloanele penalizarilor si ale restrictiei.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function up({ context: sequelize }) {
  await sequelize.query(`
    CREATE TABLE setare_penalizare (
      id_setare               INT PRIMARY KEY DEFAULT 1 CHECK (id_setare = 1),
      termen_anulare_ore      INT NOT NULL DEFAULT 24
                                CHECK (termen_anulare_ore BETWEEN 0 AND 168),
      prag_penalizari         INT NOT NULL DEFAULT 3
                                CHECK (prag_penalizari BETWEEN 1 AND 20),
      durata_restrictie_zile  INT NOT NULL DEFAULT 7
                                CHECK (durata_restrictie_zile BETWEEN 1 AND 90)
    )
  `);
  await sequelize.query(`
    ALTER TABLE rezervare ADD COLUMN data_penalizare TIMESTAMPTZ
  `);
  await sequelize.query(`
    ALTER TABLE utilizator
      ADD COLUMN restrictie_inceput TIMESTAMPTZ,
      ADD COLUMN restrictie_sfarsit TIMESTAMPTZ
  `);
}

/**
 * Sterge setare_penalizare si coloanele penalizarilor si ale restrictiei.
 * @param {object} params
 * @param {import('sequelize').Sequelize} params.context
 */
export async function down({ context: sequelize }) {
  await sequelize.query(`
    ALTER TABLE utilizator
      DROP COLUMN restrictie_inceput,
      DROP COLUMN restrictie_sfarsit
  `);
  await sequelize.query('ALTER TABLE rezervare DROP COLUMN data_penalizare');
  await sequelize.query('DROP TABLE setare_penalizare');
}
