// Modelul Sequelize pentru tabela notificare (migrarile 0009 si 0012).
import { DataTypes } from 'sequelize';

import { sequelize } from '../../config/database.js';

/** Tipurile de notificare, ca in migrarea 0009. */
export const TIPURI_NOTIFICARE = [
  'Confirmare',
  'Anulare',
  'Reminder',
  'LocEliberat',
  'Mentenanta',
];

export const Notificare = sequelize.define(
  'Notificare',
  {
    id_notificare: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    id_utilizator: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    // Rezervarea anuntata; null pentru notificarile fara rezervare.
    id_rezervare: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    tip: {
      type: DataTypes.ENUM(...TIPURI_NOTIFICARE),
      allowNull: false,
    },
    mesaj: {
      type: DataTypes.STRING(500),
      allowNull: false,
    },
    data_trimiterii: {
      type: DataTypes.DATE,
      allowNull: false,
      // Ora o pune PostgreSQL, ca la orice INSERT facut direct in SQL.
      defaultValue: sequelize.literal('CURRENT_TIMESTAMP'),
    },
    citita: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
  },
  {
    tableName: 'notificare',
    timestamps: false,
  },
);
