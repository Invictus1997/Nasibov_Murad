// Виконується перед кожним файлом тестів (setupFiles у package.json).
// Тести працюють з ОКРЕМОЮ базою app_test, щоб не зіпсувати дані розробки.
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL || 'postgres://app:app@localhost:5432/app_test';
process.env.NODE_ENV = 'test';
