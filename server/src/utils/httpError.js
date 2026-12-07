// Створює помилку з HTTP-статусом. Її ловить централізований обробник в app.js
// і повертає клієнту { error: { code, message } }.
// Аналог у ASP.NET: return NotFound(...) / Forbid() або власний exception + middleware.
export function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

// Обгортка для async-контролерів: якщо всередині кинули помилку,
// вона піде в next(err), тобто в обробник помилок (Express 4 сам цього не робить).
export function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}
