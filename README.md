# SoundClaude

Аналог SoundCloud: SPA-платформа для завантаження та стримінгу аудіо, з плейлистами, пошуком і профілями користувачів.

Командний проєкт з дисципліни «Менеджмент проєктів».

## Стек

| Частина | Технології | Хостинг |
|---|---|---|
| Фронтенд | React (SPA) | Vercel |
| Бекенд | Node.js + Express (REST API) | Render |
| База даних | PostgreSQL | — |
| Файли | Cloudflare R2 | — |

## Структура репозиторію

```
SoundClaude/
├── client/   # React-застосунок
├── server/   # Express API
└── docs/     # ТЗ, схеми, інші документи
```

## Як працюємо

- Гілка `main` завжди робоча. Напряму в неї не пушимо.
- Під кожну задачу з Trello створюємо окрему гілку: `feature/назва-задачі` або `fix/назва-багу`.
- Готову гілку вливаємо через Pull Request. Перед злиттям PR переглядає інший учасник команди.
- Повідомлення комітів пишемо коротко і по суті: `Add track upload form`, `Fix playlist duplicate check`.

## Запуск локально

Усе (фронт, бекенд, база, сховище файлів, пошта) піднімається однією командою в Docker. Встановлювати Node.js чи PostgreSQL не треба.

### Перший запуск

1. Встановити [Docker Desktop](https://www.docker.com/products/docker-desktop/) і Git. Запустити Docker Desktop і дочекатися зеленого «Engine running» внизу зліва.
2. Склонувати репозиторій і створити `.env`:

   ```bash
   git clone https://github.com/Naypix/SoundClaude.git
   cd SoundClaude
   cp server/.env.example server/.env      # PowerShell: copy server\.env.example server\.env
   ```

3. Запустити:

   ```bash
   docker compose up
   ```

   Перший запуск триває 3–5 хвилин: Docker завантажує образи, ставить залежності, робить міграції та seed. Готово, коли в логах з'явиться `SoundClaude API server running on port 5000`.

4. Відкрити http://localhost:5173 і увійти як `user@test.local` / `Password1`.

**Windows.** Можна клонувати в будь-яку папку (наприклад, `D:\SoundClaude`), але тоді, щоб зміни в коді підхоплювались без перезапуску, запускайте так (PowerShell):

```powershell
$env:WATCH_POLLING="true"; docker compose up
```

Якщо працюєте через WSL2 і клонуєте всередину Ubuntu, `WATCH_POLLING` не потрібен.

### Як послухати музику

Seed-треки (Midnight Drive, Cybernetic Echoes) — лише записи в базі, файлів у них немає, тому плеєр їх пропускає. Завантажте свій трек: «Завантажити» → mp3/wav/ogg/flac до 200 МБ, за бажанням обкладинка. Після публікації тисніть ▶ на головній.

### Оновлення після `git pull`

```bash
git pull
docker compose up        # залежності доставляються автоматично
```

Якщо в `server/.env.example` з'явилися нові змінні, перекопіюйте `.env` або допишіть їх вручну.

### Адреси

| Сервіс | Адреса |
|---|---|
| Фронтенд | http://localhost:5173 |
| API | http://localhost:5000/api/health |
| Консоль сховища (RustFS) | http://localhost:9001/rustfs/console/ (`devaccess` / `devsecret123`) |
| Пошта (Mailpit) | http://localhost:8025 |
| PostgreSQL | `localhost:5432`, користувач `app`, пароль `app` |

Тестові користувачі: `admin@test.local`, `moderator@test.local`, `user@test.local`, пароль `Password1`. Логін приймає email або username у полі `login`.

### Корисні команди

- `docker compose logs -f server` — логи бекенду
- `docker compose restart server` — перезапустити бекенд
- `docker compose down` — зупинити (дані зберігаються)
- `docker compose down -v` — скинути базу і файли до чистого стану

### Якщо щось не так

- `failed to connect to the docker API` — не запущений Docker Desktop.
- `port is already allocated` — порт зайнятий іншою програмою (часто локальний PostgreSQL на 5432 або `npm run db:local`). Зупиніть її.
- Сайт відкривається, але дані не вантажаться — подивіться `docker compose logs server`. Найчастіше бракує змінної в `server/.env`.
- Все зламалося — `docker compose down -v`, потім `docker compose up`.

## Файлове сховище (Cloudflare R2)

Аудіо й обкладинки браузер вантажить напряму в сховище за pre-signed URL, який видає `POST /api/tracks/upload-url` (ТЗ п. 4.1). Локально замість R2 працює RustFS з Docker, налаштовувати нічого не треба.

Для продакшну в Cloudflare:

1. R2 → Create bucket, наприклад `soundclaude-media`.
2. Bucket → Settings → Public access: увімкнути `r2.dev` або підключити свій домен. Це адреса для `MEDIA_PUBLIC_URL`.
3. Bucket → Settings → CORS policy: дозволити `PUT` і `GET` з адреси фронтенду, заголовок `Content-Type`.
4. R2 → Manage API tokens → Create token з правами Object Read & Write на цей бакет.
5. Змінні бекенду (Render):

```
S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
S3_PUBLIC_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
MEDIA_PUBLIC_URL=https://<публічна адреса бакета>
S3_REGION=auto
S3_BUCKET=soundclaude-media
S3_ACCESS_KEY=<Access Key ID>
S3_SECRET_KEY=<Secret Access Key>
S3_FORCE_PATH_STYLE=true
```

Файли, для яких за 24 години не створено трек, бекенд видаляє сам (фонова задача раз на годину, `server/src/jobs/cleanupUploads.js`).

## Стиль коду

ESLint і Prettier налаштовані для `client/` і `server/`, спільний конфіг Prettier лежить у корені репозиторію. Перед кожним PR у тій частині, яку змінювали:

```bash
npm run lint
npm run format
```

У VS Code встановіть розширення ESLint і Prettier та увімкніть Format on Save.

## Команда

- Naypix

Edited in branch_Murad
