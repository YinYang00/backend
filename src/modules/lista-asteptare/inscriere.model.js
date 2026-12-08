// Modelul Sequelize pentru tabela lista_asteptare (migrarea 0007).
import { DataTypes } from 'sequelize';

import { sequelize } from '../../config/database.js';

export const Inscriere = sequelize.define(
  'Inscriere',
  {
    id_inscriere: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    id_utilizator: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    id_slot: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    pozitie: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    expirare_oferta: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    data_inscrierii: {
      type: DataTypes.DATE,
      allowNull: false,
      // Ora o pune PostgreSQL, ca la orice INSERT facut direct in SQL.
      defaultValue: sequelize.literal('CURRENT_TIMESTAMP'),
    },
  },
  {
    tableName: 'lista_asteptare',
    timestamps: false,
  },
);
