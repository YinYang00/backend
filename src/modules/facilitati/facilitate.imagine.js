// Imaginea unei facilitati (YT-110): primirea fisierului (multer), verificarea
// formatului si pastrarea lui pe disc, in UPLOADS_DIR/facilitati, de unde
// app.js il serveste public la /api/v1/uploads.
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import multer from 'multer';

import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';

const HTTP_BAD_REQUEST = 400;
const MAX_IMAGINE_MB = 5;
const OCTETI_PE_MB = 1024 * 1024;
const SUBDIRECTOR = 'facilitati';
const DIRECTOR = path.join(env.uploadsDir, SUBDIRECTOR);

/** Prefixul public sub care app.js serveste directorul UPLOADS_DIR. */
export const UPLOADS_URL = '/api/v1/uploads';
const PREFIX_PUBLIC = `${UPLOADS_URL}/${SUBDIRECTOR}/`;

// Formatul se afla din primii octeti ai fisierului, nu din tipul declarat de
// client, ca un fisier oarecare sa nu poata fi salvat cu extensie de imagine.
const FORMATE = [
  { ext: 'jpg', semnatura: [{ pozitie: 0, octeti: [0xff, 0xd8, 0xff] }] },
  {
    ext: 'png',
    semnatura: [
      {
        pozitie: 0,
        octeti: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      },
    ],
  },
  {
    ext: 'webp',
    semnatura: [
      { pozitie: 0, octeti: [...Buffer.from('RIFF')] },
      { pozitie: 8, octeti: [...Buffer.from('WEBP')] },
    ],
  },
];

// Erorile multer, ca AppError 400 cu codul si mesajul din documentul API.
const ERORI_MULTER = {
  LIMIT_FILE_SIZE: [
    'IMAGINE_PREA_MARE',
    `Imaginea poate avea cel mult ${MAX_IMAGINE_MB} MB.`,
  ],
  default: [
    'IMAGINE_INVALIDA',
    'Trimite o singura imagine, in campul "imagine".',
  ],
};

const multerImagine = multer({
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
export function uploadImagine(req, res, next) {
  multerImagine(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      const [cod, mesaj] = ERORI_MULTER[err.code] ?? ERORI_MULTER.default;
      next(new AppError(HTTP_BAD_REQUEST, cod, mesaj));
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
function detectExtensie(continut) {
  const format = FORMATE.find(({ semnatura }) =>
    semnatura.every(({ pozitie, octeti }) =>
      octeti.every((octet, i) => continut[pozitie + i] === octet),
    ),
  );
  return format?.ext;
}

/**
 * Verifica imaginea primita si o scrie pe disc, cu un nume nou, aleator.
 * @param {Buffer | undefined} continut Continutul fisierului primit.
 * @returns {Promise<string>} Calea publica a imaginii.
 * @throws {AppError} 400 daca fisierul lipseste sau nu e JPG, PNG ori WebP.
 */
export async function saveImagine(continut) {
  if (!continut) {
    throw new AppError(
      HTTP_BAD_REQUEST,
      'IMAGINE_LIPSA',
      'Alege o imagine pentru facilitate.',
    );
  }
  const ext = detectExtensie(continut);
  if (!ext) {
    throw new AppError(
      HTTP_BAD_REQUEST,
      'IMAGINE_INVALIDA',
      'Imaginea trebuie sa fie JPG, PNG sau WebP.',
    );
  }
  const nume = `${randomUUID()}.${ext}`;
  await mkdir(DIRECTOR, { recursive: true });
  await writeFile(path.join(DIRECTOR, nume), continut);
  return `${PREFIX_PUBLIC}${nume}`;
}

/**
 * Sterge de pe disc fisierul unei imagini. Un fisier lipsa nu e o eroare.
 * @param {string | null} imagine Calea publica salvata in baza de date.
 * @returns {Promise<void>}
 */
export async function removeImagine(imagine) {
  if (!imagine?.startsWith(PREFIX_PUBLIC)) {
    return;
  }
  // basename: calea din baza nu poate iesi din DIRECTOR.
  await rm(path.join(DIRECTOR, path.basename(imagine)), { force: true });
}
