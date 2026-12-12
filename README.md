# Remnawave UI (Deployment & Manager Suite)

Кроссплатформенное десктопное приложение (Windows, Linux, macOS) для автоматизированного развертывания, настройки, защиты от блокировок и мониторинга инфраструктуры **Remnawave** (Master-панель, Xray Reality Nodes и каскадные RU-мосты).

[![Release](https://img.shields.io/github/v/release/XZ-LITE/remna-ui?style=flat&color=2ea44f)](https://github.com/XZ-LITE/remna-ui/releases/latest)
[![Go Version](https://img.shields.io/badge/Go-1.27+-00ADD8?style=flat&logo=go)](https://golang.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat&logo=react)](https://react.dev)
[![Wails](https://img.shields.io/badge/Wails-v3-DF1A2A?style=flat)](https://wails.io)
[![Platforms](https://img.shields.io/badge/Platform-Windows%20%7C%20Linux%20%7C%20macOS-0078D6?style=flat)](https://github.com/XZ-LITE/remna-ui/releases/latest)
[![Documentation](https://img.shields.io/badge/Docs-Remnawave-blue?style=flat)](https://docs.rw/overview/quick-start/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

---

## Быстрая установка

Готовые автономные сборки доступны в разделе [GitHub Releases](https://github.com/XZ-LITE/remna-ui/releases/latest):

- **Windows (x64)**: `remna-ui-windows-amd64.exe`
- **Linux (x64)**: `remna-ui-linux-amd64.tar.gz`
- **macOS (Universal arm64 + amd64)**: `remna-ui-macos-universal.zip`

Приложение поддерживает встроенную **систему автообновления в 1 клик** с автоматической проверкой контрольной суммы **SHA-256** перед установкой.

---

## Ключевые возможности

### 1. Развертывание в 1 клик (Zero-Touch Deployment)
- **Все в одном (Панель + Нода)**: полная установка на один VPS — веб-панель Remnawave, страница подписок, PostgreSQL 17, Valkey, HTTPS-прокси и нода Xray Reality.
- **Панель управления (Master)**: выделенный сервер управления пользователями, тарифами и подписками.
- **Xray Reality Нода (Edge)**:
  - **«Под ключ»**: автоматическая регистрация ноды через REST API панели, генерация VLESS Reality профиля, создание хоста подписки и привязка к скваду пользователей.
  - **«Использовать существующий профиль»**: загрузка существующих Xray-профилей и сквадов из панели без дубликатов.
  - **Ручной ввод**: подключение по готовому `SECRET_KEY` для нод, созданных вручную.
- **Режим единого порта 443 (Stealth Fallback)**: весь трафик (VPN, Панель, Подписки и Decoy-сайт) работает через порт `443`, а Xray и Nginx общаются через UNIX-сокет в RAM (`/dev/shm`), скрывая инфраструктуру от активного зондирования.

### 2. Каскадный VPN (RU Relay / Bridge)
Полноценное развертывание промежуточного входного сервера (`RU -> Зарубежье`) с поддержкой любых зарубежных нод — включая развернутые вручную:
- **HAProxy (TCP / SNI)**: прозрачный L4-мост для VLESS Reality / XHTTP с SNI-фильтром и healthcheck без изменений на зарубежной ноде.
- **Realm (TCP + UDP)**: сверхлёгкий Rust-форвардер с минимальной задержкой для TCP и UDP (VLESS + Hysteria2).
- **Xray Split-Bridge (РФ DIRECT)**: RU-нода Remnawave с серверным роутингом — российский трафик (`geoip:ru`, `geosite:category-ru`) идёт напрямую (`direct`), а остальной туннелируется через `Bridge Inbound` (VLESS Reality) и сервисного пользователя на зарубежной Exit-ноде.
- **Проверка связности (Hop Check)** перед развертыванием и **горячее редактирование целевой Exit-ноды** прямо с карточки сервера.

### 3. Защита от цензуры, ТСПУ и аудит (Anti-Probing & Probes)
- **Изоляция порта связи в `DOCKER-USER`**: внедрение правил в начало цепочки `DOCKER-USER` с доступом к порту ноды (`2222`) **только** с IP-адресов мастер-панели.
- **Политика Stealth DROP**: сброс неавторизованных пакетов без `TCP RST` для защиты от активного зондирования ТСПУ / GFW.
- **Маскировка SelfSteal Decoy**: перенаправление неавторизованных HTTP/HTTPS-запросов на локальный сайт-прикрытие с реальным TLS-сертификатом.
- **Анти-абуз защита**: блокировка `geoip:private` (защита от SSRF), BitTorrent и почтовых портов `25/465/587`.
- **Встроенные проверки**: проверка IP на блокировки ТСПУ/РКН, живой DNS-чекер доменов, VPN-проба подключения и аудит защиты от пробинга (`Anti-Probing Audit`).

### 4. Менеджер серверов, топология и обслуживание
- **Интерактивная карта топологии стека**: наглядная схема связей Master, Edge-нод, каскадных мостов (`RU -> Exit`) и активных портов.
- **Телеметрия в реальном времени**: мониторинг CPU, RAM, диска, аптайма и пинга серверов.
- **Управление Docker-стеком и логами**: статусы healthcheck всех контейнеров, перезапуск служб в 1 клик, просмотр логов в реальном времени с поиском и фильтрацией ошибок.
- **Бэкапы и восстановление**: создание, скачивание и откат полных резервных копий базы данных и конфигурации.
- **Сервисные инструменты**: включение TCP BBR, настройка Cloudflare WARP, оптимизация производительности VPS и синхронизация нод.

### 5. Безопасность и интерфейс
- **Зашифрованное хранилище (`Vault`)**: защита паролей SSH, приватных ключей и API-токенов через системный **Windows DPAPI (`CryptProtectData`)** или локальное шифрование с опциональным мастер-паролем (Argon2id + AES-256-GCM).
- **Интерфейс WinUI 3 Fluent Design**: тёмная и светлая темы, плавные Fluent-анимации и батчинг потокового терминала.

---

## Архитектура проекта

```text
remna-ui/
├── app.go                              # Wails Go-контроллер (API для фронтенда)
├── main.go                             # Точка входа Wails v3 и конфигурация окна
├── internal/
│   ├── admin/                          # Управление серверами, Docker, бэкапы, Anti-Probing, Relay
│   ├── crypto/                         # Криптографические хелперы и генерация ключей
│   ├── dns/                            # Проверка A/AAAA DNS-записей доменов
│   ├── generator/                      # Генерация Docker Compose, Nginx/Caddy, Xray, HAProxy/Realm
│   ├── probe/                          # Проверка доступности IP (ТСПУ/РКН) и VPN-пробы
│   ├── remnawave/                      # REST API клиент Remnawave и автоматизация Split-Bridge
│   ├── ssh/                            # SSH/SFTP клиент, развертывание панелей, нод и каскадов
│   ├── types/                          # Общие структуры данных и DTO
│   ├── updater/                        # Кроссплатформенный self-updater с проверкой SHA-256
│   └── vault/                          # Зашифрованное хранилище секретов (DPAPI / локальный сейф)
├── frontend/                           # React 19 + TypeScript + Vite
│   ├── src/
│   │   ├── App.tsx                     # Основной интерфейс и Мастер развертывания
│   │   ├── style.css                   # WinUI 3 Fluent стили (Dark & Light темы)
│   │   └── components/
│   │       ├── modals/                 # Модальные окна (Relay, бэкапы, Vault, пробы, аудит, логи)
│   │       ├── servers/                # Карточка сервера, телеметрия и управление стеком
│   │       ├── ui/                     # WinUI-контролы и карта топологии стека
│   │       └── wizard/                 # Компоненты Мастера (настройка каскадных мостов)
│   └── vite.config.ts                  # Конфигурация Vite
├── .github/workflows/build.yml         # CI/CD сборка и тестирование под Windows, Linux, macOS
└── go.mod                              # Go-модуль и зависимости Wails v3
```

---

## Сборка из исходников

### Требования
- **ОС**: Windows 10/11 (x64), Linux (x64, GTK4 + WebKitGTK 6.0) или macOS (arm64 / x64)
- **Go**: версия 1.24 или выше (рекомендуется 1.27) ([golang.org](https://golang.org))
- **Node.js**: версия 20.x или выше ([nodejs.org](https://nodejs.org))
- **Windows**: WebView2 Runtime (предустановлен в Windows 10/11)

### Инструкция по сборке

1. Клонируйте репозиторий:
   ```bash
   git clone https://github.com/XZ-LITE/remna-ui.git
   cd remna-ui
   ```

2. Соберите фронтенд:
   ```bash
   cd frontend
   npm install
   npm run build
   cd ..
   ```

3. Запустите тесты Go:
   ```bash
   go test ./internal/...
   ```

4. Скомпилируйте бинарный файл:
   - **Windows**:
     ```bash
     go build -ldflags "-H=windowsgui -s -w" -o build/bin/remna-ui.exe .
     ```
   - **Linux / macOS**:
     ```bash
     go build -ldflags "-s -w" -o build/bin/remna-ui .
     ```

---

## Лицензия

Проект распространяется под свободной лицензией **MIT License**. Подробнее см. в файле [LICENSE](LICENSE).
