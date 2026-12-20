# IvK

Статический учебный архив «Агрессия Ирака против Кувейта (1990-1991 гг.) и ее международные последствия». Семь разделов собраны на Astro и TypeScript. Pagefind индексирует русский текст при сборке, Lucide предоставляет иконки. Шрифты и иллюстрации входят в сборку. Caddy раздаёт HTML и ресурсы из `dist/`.

## Локальная разработка

Установите Node.js из `.nvmrc` и npm. С nvm достаточно выполнить `nvm install` и `nvm use` из корня репозитория.

```bash
npm ci
npm run dev
npm run check
npm run lint
npm run verify:content
npm run build
npm run verify:dist
npm run preview
```

Поиск можно проверить в `npm run preview` после сборки. Для браузерных проверок установите Chromium командой `npx playwright install chromium` и запустите `npm run test:browser`. `npm run test:deploy` проверяет выбор релиза, контрольную сумму, переключение, очистку и откат во временном каталоге с локальным HTTP-сервером. Этому тесту нужны Bash, Git, Python 3, jq, curl, tar и flock.

## Учебные материалы

В `src/content/` лежат семь сверенных транскрипций из `IvK.zip`. Файл каждого раздела хранит имя оригинала, SHA-256 и упорядоченные блоки абзацев и таблиц. Имя исходного документа также указано внизу страницы раздела. Оригиналы Word остаются в архиве владельца. При импорте раздела о последствиях скрипт удаляет первоначальный пункт 1 и переносит пункт 5 на его место под номером 1. Индексы абзацев соответствуют исходному файлу.

В `scripts/verify.mjs` закреплены хеши сверенных транскрипций и размеры таблиц. После сборки скрипт сравнивает порядок, текст, ячейки и ссылки с транскрипциями, проверяет нумерацию и количество записей. С оригинальным архивом и установленным LibreOffice можно дополнительно повторить извлечение и сравнить результат:

```bash
python3 scripts/import-content.py /путь/к/IvK.zip --check
```

Локальные Manrope и Literata распространяются по SIL Open Font License через Fontsource. Изображения сайта сгенерированы для проекта и подписаны «Художественная иллюстрация».

## GitHub Actions

`CI` запускается для PR в `main`, при push в `main` и вручную. Он проверяет типы, lint, учебный контент, статическую сборку, ссылки и пользовательские сценарии в Chromium. `Deploy stable release` собирает точный коммит тега опубликованного стабильного Release, входящий в историю `main`. Второй job загружает готовый артефакт с SHA-256 и активирует его по SSH.

До первого релиза создайте GitHub Environment `production` и при необходимости настройте подтверждение деплоя. Добавьте в `production` два Secrets:

| Secret | Значение |
|---|---|
| `DEPLOY_SSH_KEY` | Закрытый ключ выделенного SSH-пользователя для автоматического входа |
| `DEPLOY_KNOWN_HOSTS` | Запись доверенного серверного SSH-ключа, сверенного по отпечатку |

Укажите Variables в настройках репозитория. `SITE_URL` нужен и заданию сборки, поэтому храните его на уровне репозитория.

| Variable | Значение |
|---|---|
| `DEPLOY_HOST` | DNS-имя или IPv4-адрес Ubuntu-сервера |
| `DEPLOY_PORT` | SSH-порт, по умолчанию `22` |
| `DEPLOY_USER` | Выделенный пользователь, по умолчанию `ivk-deploy` |
| `DEPLOY_PATH` | Выделенный абсолютный каталог, по умолчанию `/var/www/ivk` |
| `SITE_URL` | Корневой HTTPS-адрес сайта, например `https://ivk.example.org` |

Для нестандартного SSH-порта запись в `known_hosts` должна использовать форму `[хост]:порт`. Сверьте ключ на сервере, например через `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`, прежде чем добавлять запись в Secret. Создайте отдельную пару ключей для CI. Публичный ключ установите с опцией `restrict` в `authorized_keys` пользователя. GitHub Actions требуется доступ к SSH-порту, серверу — возможность открыть публичный HTTPS-адрес сайта для проверки.

## Ubuntu 24.04 и Caddy

Подготовьте DNS и Caddy. Пакеты `curl`, `tar`, `coreutils`, `util-linux`, `gawk` или другой `awk` должны быть доступны на сервере. Ниже команды для начальной настройки администратором.

```bash
sudo adduser --disabled-password --gecos "" ivk-deploy
sudo install -d -o ivk-deploy -g ivk-deploy -m 0755 /var/www/ivk
sudo install -d -o ivk-deploy -g ivk-deploy -m 0700 /home/ivk-deploy/.ssh
sudo install -o ivk-deploy -g ivk-deploy -m 0600 /dev/null /home/ivk-deploy/.ssh/authorized_keys
```

Добавьте строку `restrict ssh-ed25519 …` с публичным CI-ключом через `sudoedit /home/ivk-deploy/.ssh/authorized_keys`. Пользователю достаточно прав записи в `DEPLOY_PATH`. Убедитесь, что Caddy может читать этот каталог.

Добавьте отдельный блок для домена в Caddyfile, подставив свои домен и путь:

```caddyfile
ivk.example.org {
    root * /var/www/ivk/current
    encode zstd gzip

    @hashed path /_astro/*
    header @hashed Cache-Control "public, max-age=31536000, immutable"
    @mutable not path /_astro/*
    header @mutable Cache-Control "no-cache"

    file_server {
        hide .ivk-assets
    }

    handle_errors {
        @notFound expression {http.error.status_code} == 404
        handle @notFound {
            rewrite * /404.html
            file_server
        }
    }
}
```

Примените конфигурацию через `sudo caddy validate --config /etc/caddy/Caddyfile` и `sudo systemctl reload caddy`. До первой активации ссылка `current` ещё отсутствует. Устанавливать Node.js на сервер для раздачи сайта не требуется.

## Публикация и откат

1. После прохождения CI влейте PR в `main`.
2. В GitHub Releases создайте стабильный Release с тегом, например `v0.1.0`, указывающим на нужный коммит из `main`. Используйте **Publish release**, сняв отметку pre-release.
3. Проверьте два задания `Deploy stable release` во вкладке Actions. При настроенном подтверждении одобрите production job. Откройте `SITE_URL` и выполните поиск по учебным материалам.

Для следующих версий публикуйте новый стабильный Release. Для повторной установки откройте **Actions → Deploy stable release → Run workflow**, выберите ветку `main` и введите существующий тег опубликованного стабильного релиза.

Развёртывание использует `flock`, проверяет SHA-256, распаковывает сборку отдельно и атомарно обновляет `current`. После проверки публичного адреса остаются активная и предыдущая рабочие сборки. Хешированные ресурсы непосредственно предыдущей сборки продолжают обслуживаться после переключения. HTML и индекс Pagefind проходят повторную проверку кэша. При сбое HTTP-проверки скрипт возвращает исходную ссылку, а если это первая попытка, убирает её.

Для ручного отката запустите из локальной копии репозитория приведённую команду с доступным вам ключом и обычной проверкой SSH-ключа сервера. Подставьте ваши параметры:

```bash
ssh -p 22 ivk-deploy@ivk.example.org \
  'bash -s -- rollback /var/www/ivk https://ivk.example.org' < scripts/deploy-release.sh
```

Откат проверяет доступность восстановленной версии. Успешный откат сохраняет переключённую с него сборку как предыдущую, поэтому повторная команда меняет версии местами.

## Удаление

1. Дождитесь окончания выполняющихся deployment jobs. Отзовите выделенный CI-ключ, удалив его строку из `authorized_keys`, и удалите deployment Secrets и Variables из GitHub.
2. Удалите блок IvK из Caddyfile, проверьте конфигурацию и перезагрузите Caddy.
3. Убедитесь, что путь выделен только IvK. Удалите каталог IvK командой `sudo rm -rf -- /var/www/ivk`, подставив фактический путь.
4. Удалите выделенного пользователя и его домашний каталог через `sudo deluser --remove-home ivk-deploy`. При необходимости уберите отдельную DNS-запись сайта.

У сайта нет собственных systemd-сервисов, фоновых задач или базы данных.
