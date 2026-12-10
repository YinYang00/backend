// Modelul Sequelize pentru tabela rezervare (migrarea 0004).
import { DataTypes } from 'sequelize';

import { sequelize } from '../../config/database.js';

/** Starile memorate ale unei rezervari (ADR 0002), ca in migrarea 0004. */
export const STARI_REZERVARE = [
  'Confirmata',
  'PrezentaConfirmata',
  'Anulata',
  'Neonorata',
];

/** Starea unei rezervari anulate, care nu mai ocupa loc (GLOSSARY.md, „Anulare”). */
export const STARE_ANULATA = 'Anulata';

/** Starea unei rezervari cu prezenta confirmata la check-in (YT-92). */
export const STARE_PREZENTA_CONFIRMATA = 'PrezentaConfirmata';

/** Starile in care o rezervare ocupa un loc (GLOSSARY.md, „Rezervare activa”). */
export const STARI_ACTIVE = ['Confirmata', 'PrezentaConfirmata'];

export const Rezervare = sequelize.define(
  'Rezervare',
  {
    id_rezervare: {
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
    stare_rezervare: {
      type: DataTypes.ENUM(...STARI_REZERVARE),
      allowNull: false,
      defaultValue: 'Confirmata',
    },
    cod_qr: {
      type: DataTypes.STRING(64),
      allowNull: false,
      unique: true,
    },
    data_crearii: {
      type: DataTypes.DATE,
      allowNull: false,
      // Serviciul de rezervare pune ora aplicatiei (YT-93); la un INSERT facut
      // direct in SQL, ora o pune PostgreSQL.
      defaultValue: sequelize.literal('CURRENT_TIMESTAMP'),
    },
    // Cand s-a trimis reminderul pe e-mail de 24h, respectiv de 2h (YT-90,
    // migrarea 0010); null daca nu s-a trimis inca.
    reminder_24h_trimis: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    reminder_2h_trimis: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    // Cand anularea tardiva sau neonorarea s-a numarat la penalizari (YT-95,
    // migrarea 0011); null daca rezervarea nu e penalizata.
    data_penalizare: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    tableName: 'rezervare',
    timestamps: false,
  },
);
