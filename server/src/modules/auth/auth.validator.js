export function validateRegister(data) {
  const errors = [];
  const { email, username, display_name, password } = data;

  if (!email || typeof email !== 'string') {
    errors.push("Поле email є обов'язковим");
  } else {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      errors.push('Некоректний формат email');
    }
  }

  if (!username || typeof username !== 'string') {
    errors.push("Поле username є обов'язковим");
  } else {
    if (username.length < 3 || username.length > 30) {
      errors.push("Ім'я користувача має містити від 3 до 30 символів");
    }
    const usernameRegex = /^[a-zA-Z0-9_]+$/;
    if (!usernameRegex.test(username)) {
      errors.push(
        "Ім'я користувача може містити лише латинські літери, цифри та символ підкреслення",
      );
    }
  }

  if (!display_name || typeof display_name !== 'string') {
    errors.push("Поле display_name є обов'язковим");
  } else if (display_name.trim().length === 0 || display_name.length > 50) {
    errors.push("Відображуване ім'я має містити від 1 до 50 символів");
  }

  if (!password || typeof password !== 'string') {
    errors.push("Поле password є обов'язковим");
  } else {
    if (password.length < 8) {
      errors.push('Пароль має містити щонайменше 8 символів');
    }
    // ТЗ 2.1: щонайменше одна літера та одна цифра
    if (!/[a-zA-Zа-яА-ЯіїєґІЇЄҐ]/.test(password) || !/[0-9]/.test(password)) {
      errors.push('Пароль має містити щонайменше одну літеру та одну цифру');
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

export function validateLogin(data) {
  const errors = [];
  const { login, password } = data;

  if (!login || typeof login !== 'string') {
    errors.push("Введіть email або ім'я користувача");
  }
  if (!password || typeof password !== 'string') {
    errors.push('Введіть пароль');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

// Перевірка нового пароля (ТЗ 2.1): мінімум 8 символів, літера і цифра. Повертає текст помилки або null.
export function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Пароль має містити щонайменше 8 символів';
  }
  if (!/[a-zA-Zа-яА-ЯіїєґІЇЄҐ]/.test(password) || !/[0-9]/.test(password)) {
    return 'Пароль має містити щонайменше одну літеру та одну цифру';
  }
  return null;
}
