// Modelul Sequelize pentru tabela setare_penalizare (migrarea 0011).
import { DataTypes } from 'sequelize';

import { sequelize } from '../../config/database.js';

/** Id-ul singurului rand al tabelei. */
export const ID_SETARE = 1;

/** Campurile setarilor care intra si ies din API. */
export const CAMPURI_SETARE = [
  'termen_anulare_ore',
  'prag_penalizari',
  'durata_restrictie_zile',
];

// Valorile implicite sunt aceleasi ca in migrare: ele se aplica si cand
// tabela nu are inca randul setarilor.
export const SetarePenalizare = sequelize.define(
  'SetarePenalizare',
  {
    id_setare: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      defaultValue: ID_SETARE,
    },
    termen_anulare_ore: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 24,
    },
    prag_penalizari: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 3,
    },
    durata_restrictie_zile: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 7,
    },
  },
  {
    tableName: 'setare_penalizare',
    timestamps: false,
  },
);
