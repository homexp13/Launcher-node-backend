# cm-api-node

Минимальный Node.js API для лаунчера:
- `POST /api/Steam/Authenticate`
- `GET /api/Round`

## Быстрый старт

```powershell
cd C:\Games_C\ss13\cm_launcher\cm-api-node
node src\server.js
```

Сервер читает `config.json`.

## Конфиг

Скопируйте `config.example.json` в `config.json` и заполните:
- `database.mysql_url` (MySQL для `steam_tokens`)
- `database.require_mysql` (`true` = падать при недоступной БД, `false` = fallback в память)
- `steam.web_api_key`
- `steam.app_id` (mapping instance -> appid)
- `topic.servers`

`steam_tokens` создаётся автоматически при старте (если таблицы нет).

## Совместимость с лаунчером

В лаунчере выставьте:
- `CM_LAUNCHER_STEAM_AUTH_URL=http://127.0.0.1:8000/api/Steam/Authenticate`
- `CM_LAUNCHER_SERVER_ROUND_URL=http://127.0.0.1:8000/api/Round`

## Примечание

`access_token` теперь хранится в MySQL (`steam_tokens`) как в Rust-версии.
Если `database.mysql_url` пустой или БД недоступна, используется in-memory fallback (при `require_mysql=false`).

