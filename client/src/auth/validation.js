const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9_]+$/;

export function validateRegister({ email, username, display_name, password, passwordConfirm }) {
  const errors = {};

  if (!email.trim()) errors.email = 'Введіть email';
  else if (!EMAIL_RE.test(email.trim())) errors.email = 'Некоректний формат email';

  if (!username) errors.username = "Введіть ім'я користувача";
  else if (username.length < 3 || username.length > 30) errors.username = 'Від 3 до 30 символів';
  else if (!USERNAME_RE.test(username)) errors.username = 'Лише латинські літери, цифри та «_»';

  if (!display_name.trim()) errors.display_name = "Введіть ім'я, яке бачитимуть інші";
  else if (display_name.length > 50) errors.display_name = 'Не більше 50 символів';

  Object.assign(errors, validateNewPassword(password, passwordConfirm));

  return errors;
}

export function validateLogin({ login, password }) {
  const errors = {};
  if (!login.trim()) errors.login = "Введіть email або ім'я користувача";
  if (!password) errors.password = 'Введіть пароль';
  return errors;
}

// Правило з ТЗ п. 2.1: щонайменше 8 символів, літера і цифра. Спільне для реєстрації і зміни пароля.
export function validateNewPassword(password, passwordConfirm) {
  const errors = {};
  if (password.length < 8) errors.password = 'Щонайменше 8 символів';
  else if (!/[a-zA-Zа-яА-ЯіїєґІЇЄҐ]/.test(password) || !/\d/.test(password))
    errors.password = 'Пароль має містити літеру і цифру';
  if (passwordConfirm !== password) errors.passwordConfirm = 'Паролі не збігаються';
  return errors;
}

export function validateEmail(email) {
  if (!email.trim()) return 'Введіть email';
  if (!EMAIL_RE.test(email.trim())) return 'Некоректний формат email';
  return null;
}
