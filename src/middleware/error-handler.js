import { AppError } from '../utils/app-error.js';

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_PAYLOAD_TOO_LARGE = 413;
const HTTP_INTERNAL_ERROR = 500;

/**
 * Raspunde 404 pentru orice ruta care nu exista.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export function notFoundHandler(req, res) {
  res.status(HTTP_NOT_FOUND).json({
    cod: 'RUTA_NEGASITA',
    mesaj: `Ruta ${req.method} ${req.originalUrl} nu exista.`,
  });
}

/**
 * Middleware-ul central de erori. Erorile prevazute (AppError) ajung la client
 * cu codul si mesajul lor; restul se scriu in log si primesc un mesaj generic.
 * @param {Error} err
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 */
export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    res.status(err.status).json({ cod: err.cod, mesaj: err.message });
    return;
  }

  // Corp JSON care nu poate fi parsat (trimis gresit de client).
  if (err.type === 'entity.parse.failed') {
    res.status(HTTP_BAD_REQUEST).json({
      cod: 'JSON_INVALID',
      mesaj: 'Corpul cererii nu este un JSON valid.',
    });
    return;
  }

  // Corp mai mare decat limita lui express.json() (100 KB): tot o greseala a
  // clientului, nu a serverului.
  if (err.type === 'entity.too.large') {
    res.status(HTTP_PAYLOAD_TOO_LARGE).json({
      cod: 'CERERE_PREA_MARE',
      mesaj: 'Corpul cererii depaseste limita de 100 KB.',
    });
    return;
  }

  // Parametru din URL cu o secventa procentuala invalida (de exemplu %ff):
  // router-ul Express nu il poate decoda si arunca URIError.
  if (err instanceof URIError) {
    res.status(HTTP_BAD_REQUEST).json({
      cod: 'DATE_INVALIDE',
      mesaj: 'Adresa cererii contine caractere codificate gresit.',
    });
    return;
  }

  console.error(err);
  res.status(HTTP_INTERNAL_ERROR).json({
    cod: 'EROARE_SERVER',
    mesaj: 'A aparut o eroare neasteptata. Incearca din nou.',
  });
}
