// Imaginea unei facilitati (YT-110): primirea fisierului (multer), verificarea
// formatului si pastrarea lui pe disc, in UPLOADS_DIR/facilitati, de unde
// app.js il serveste public la /uploads.
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import multer from 'multer';

import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';

const HTTP_BAD_REQUEST = 400;
const MAX_IMAGINE_MB = 5;
const OCTETI_PE_MB = 1024 * 1024;
const PREFIX_PUBLIC = '/uploads/facilitati/';
const DIRECTOR = path.join(env.uploadsDir, 'facilitati');

// Formatul se afla din primii octeti ai fisierului, nu din tipul declarat de
// client, ca un fisier oarecare sa nu poata fi salvat cu extensie de imagine.
const SEMNATURI = [
  { ext: 'jpg', octeti: [[0, [0xff, 0xd8, 0xff]]] },
  {
    ext: 'png',
    octeti: [[0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]]],
  },
  {
    ext: 'webp',
    octeti: [
      [0, [...Buffer.from('RIFF')]],
      [8, [...Buffer.from('WEBP')]],
    ],
  },
];

const primireImagine = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGINE_MB * OCTETI_PE_MB, files: 1 },
}).single('imagine');

/**
 * Primeste campul `imagine` dintr-o cerere multipart/form-data si il pune pe
 * `req.file`. Erorile multer devin AppError 400, ca restul erorilor din API.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
export function incarcareImagine(req, res, next) {
  primireImagine(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      next(
        new AppError(
          HTTP_BAD_REQUEST,
          'IMAGINE_PREA_MARE',
          `Imaginea poate avea cel mult ${MAX_IMAGINE_MB} MB.`,
        ),
      );
      return;
    }
    if (err instanceof multer.MulterError) {
      next(
        new AppError(
          HTTP_BAD_REQUEST,
          'IMAGINE_INVALIDA',
          'Trimite o singura imagine, in campul "imagine".',
        ),
      );
      return;
    }
    next(err);
  });
}

/**
 * Afla extensia imaginii dupa semnatura ei.
 * @param {Buffer} continut
 * @returns {string | undefined} `jpg`, `png`, `webp` sau undefined.
 */
function detecteazaExtensia(continut) {
  const potrivire = SEMNATURI.find(({ octeti }) =>
    octeti.every(([start, asteptat]) =>
      asteptat.every((octet, i) => continut[start + i] === octet),
    ),
  );
  return potrivire?.ext;
}

/**
 * Verifica fisierul primit si il scrie pe disc, cu un nume nou, aleator.
 * @param {{buffer: Buffer} | undefined} fisier `req.file` de la multer.
 * @returns {Promise<string>} Calea publica, de forma /uploads/facilitati/x.png.
 * @throws {AppError} 400 daca fisierul lipseste sau nu e JPG, PNG ori WebP.
 */
export async function salveazaImagine(fisier) {
  if (!fisier) {
    throw new AppError(
      HTTP_BAD_REQUEST,
      'IMAGINE_LIPSA',
      'Alege o imagine pentru facilitate.',
    );
  }
  const ext = detecteazaExtensia(fisier.buffer);
  if (!ext) {
    throw new AppError(
      HTTP_BAD_REQUEST,
      'IMAGINE_INVALIDA',
      'Imaginea trebuie sa fie JPG, PNG sau WebP.',
    );
  }
  const nume = `${randomUUID()}.${ext}`;
  await mkdir(DIRECTOR, { recursive: true });
  await writeFile(path.join(DIRECTOR, nume), fisier.buffer);
  return `${PREFIX_PUBLIC}${nume}`;
}

/**
 * Sterge de pe disc fisierul unei imagini. Un fisier lipsa nu e o eroare.
 * @param {string | null} imagine Calea publica salvata in baza de date.
 * @returns {Promise<void>}
 */
export async function stergeImagine(imagine) {
  if (!imagine?.startsWith(PREFIX_PUBLIC)) {
    return;
  }
  // basename: calea din baza nu poate iesi din DIRECTOR.
  const nume = path.basename(imagine);
  await rm(path.join(DIRECTOR, nume), { force: true });
}
