// Modelul Sequelize pentru tabela utilizator (migrarea 0002).
import { DataTypes } from 'sequelize';

import { sequelize } from '../../config/database.js';

/** Categoriile de utilizatori, in ordinea tipului categorie_utilizator. */
export const CATEGORII_UTILIZATOR = [
  'Student',
  'CadruDidactic',
  'PersonalAdministrativ',
];

export const Utilizator = sequelize.define(
  'Utilizator',
  {
    id_utilizator: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    nume: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    email: {
      type: DataTypes.STRING(150),
      allowNull: false,
      unique: true,
    },
    parola_hash: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    categorie: {
      type: DataTypes.ENUM(...CATEGORII_UTILIZATOR),
      allowNull: false,
    },
    rol: {
      type: DataTypes.ENUM('Utilizator', 'Administrator'),
      allowNull: false,
      defaultValue: 'Utilizator',
    },
    data_crearii: {
      type: DataTypes.DATE,
      allowNull: false,
      // Ora o pune PostgreSQL, ca la orice INSERT facut direct in SQL.
      defaultValue: sequelize.literal('CURRENT_TIMESTAMP'),
    },
    // Ultima restrictie de rezervare (YT-95, migrarea 0011); null daca
    // utilizatorul nu a avut niciuna. Expira singura la restrictie_sfarsit.
    restrictie_inceput: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    restrictie_sfarsit: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    // Confirmarea e-mailului (YT-117, migrarea 0013). Un cont neconfirmat nu
    // se poate autentifica. Din token se pastreaza doar hash-ul SHA-256.
    email_confirmat: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    token_confirmare_hash: {
      type: DataTypes.CHAR(64),
      allowNull: true,
      unique: true,
    },
    token_confirmare_expira: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    tableName: 'utilizator',
    timestamps: false,
  },
);
