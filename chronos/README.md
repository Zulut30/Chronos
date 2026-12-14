# Chronos

В установщик входят четыре локальных HTTP-сервиса для задач и шаблонов, файлов и артефактов, интеграций и их MCP-хаба. [Состав и данные](parity/services.md).

Chronos — независимый форк [pingdotgg/t3code](https://github.com/pingdotgg/t3code) (MIT) на базе
**`v0.1.17-nightly.20261214.6195`** (`939a15fda5bc66202e942b5b9e6638cb445ea568`), переносящий
функциональность, внешний вид внутри окна, серверные правки и русский перевод Olympus один в один
поверх исходников T3, с установкой рядом с T3 и собственной лентой обновлений.

[Переход с Olympus на T3 в Windows](parity/switch-over.md)

<a id="архитектура-переноса-olympus-паритет-11"></a>
- [Архитектура переноса Olympus (паритет 1:1)](docs/overview.md#архитектура-переноса-olympus-паритет-11)
<a id="разработка-chronos-и-перенос-функций-t3"></a>
- [Разработка Chronos и перенос функций T3](docs/development.md#разработка-chronos-и-перенос-функций-t3)
<a id="своя-функция-или-правка"></a>
- [Своя функция или правка](docs/development.md#своя-функция-или-правка)
<a id="переключение-тредов"></a>
- [Переключение тредов](docs/development.md#переключение-тредов)
<a id="trello"></a>
- [Trello](docs/trello.md#trello)
<a id="точечный-перенос-коммита-t3"></a>
- [Точечный перенос коммита T3](docs/upstream.md#точечный-перенос-коммита-t3)
<a id="обновление-до-новой-nightly-t3"></a>
- [Обновление до новой nightly T3](docs/upstream.md#обновление-до-новой-nightly-t3)
<a id="установка-рядом-с-t3"></a>
- [Установка рядом с T3](docs/installation.md#установка-рядом-с-t3)
<a id="версии"></a>
- [Версии](docs/release.md#версии)
<a id="сборка-и-ci-github-actions"></a>
- [Сборка и CI (GitHub Actions)](docs/release.md#сборка-и-ci-github-actions)
<a id="обновления"></a>
- [Обновления](docs/release.md#обновления) · [Переход с ad-hoc на Mac и ротация сертификата](parity/macos.md)
<a id="настройки-чата-olympus"></a>
- [Настройки чата Olympus](docs/chat.md#настройки-чата-olympus)
<a id="точки-встраивания-слоя-упаковки-в-код-апстрима"></a>
- [Точки встраивания слоя упаковки в код апстрима](docs/packaging.md#точки-встраивания-слоя-упаковки-в-код-апстрима)
<a id="точки-встраивания-оптимизаций-при-параллельных-запусках"></a>
- [Точки встраивания оптимизаций при параллельных запусках](docs/performance.md#точки-встраивания-оптимизаций-при-параллельных-запусках)
- [Замеры на 5980 с 8 и 16 агентами и сайдбаром на 1002 строки](parity/perf-round-5.md)
<a id="ресурсы-параллельных-сессий"></a>
- [Ресурсы параллельных сессий](docs/performance.md#ресурсы-параллельных-сессий)
- [Оркестрация агентов, планировщик и очередь](parity/server.md#оркестрация-агентов)
- [Фоновые задачи Antigravity, режимы доступа и квоты Google](parity/antigravity-background.md)
- [Восстановление лимитов подписки](parity/server.md#восстановление-лимитов-подписки)
<a id="управление-пк"></a>
- [Управление ПК](docs/pc-control.md#управление-пк)
<a id="скиллы"></a>
- [Скиллы](docs/skills.md#скиллы)


## Стыки с T3 nightly 6195

[Переход с 5980 на 6195, решения по функциям и миграциям](parity/upstream-6195.md) · [предыдущий переход 5319 → 5980](parity/upstream-5980.md)

| Участок | Поведение в Chronos |
| --- | --- |
| Делегирование независимых задач | [Инструкции провайдеров](../packages/provider-core/src/server/orchestrationInstructions.ts) и [описания MCP](../apps/server/src/mcp/toolkits/orchestrator/tools.ts) задают область работы, проверку и отчёт каждого исполнителя. [Сервис](../apps/server/src/mcp/OrchestratorMcpService.ts) передаёт локальную привязку рабочей копии через [контракт](../packages/contracts/src/orchestratorMcp.ts) и возвращает `next` при удалённом запуске. [Локальный тест](../apps/server/src/mcp/OrchestratorMcpService.test.ts), [тест связанного окружения](../apps/server/src/peer/RemoteDelegation.test.ts), [сценарии](../evals/mcp-tool-use/cases/delegation-workflow.ndjson), [грейдер](../evals/mcp-tool-use/run.ts) и [его тест](../evals/mcp-tool-use/run.test.ts) покрывают эти стыки. |
| T3 Connect и Clerk | Workflow `chronos-desktop.yml` задаёт публичный ключ Clerk, JWT-шаблон и адрес relay из [.env.example](../.env.example). [Сборщик](../scripts/lib/public-config.ts) передаёт все три значения Vite. При отсутствии всей тройки [веб-клиент](../apps/web/src/cloud/publicConfig.ts) читает единый набор из `desktopBridge.connectConfig`. Частичное переопределение оставляет Connect недоступным. Изолированная репетиция отключает Connect. |
| Очистка папок тредов «Без проекта» | [Сервер](../apps/server/src/storageCleanup.ts) удаляет каталог удалённого треда без Git-ветки только системной операцией удаления пустой папки. Файлы, включая появившиеся во время проверки, остаются на диске. |
| Простой редактора | [Редактор T3](../apps/web/src/components/ComposerPromptEditorTiptap.tsx) останавливает мигание каретки через 15 секунд и возобновляет его при вводе. [Слой Olympus](../apps/web/src/chronos/perf/decorativeMotion.css) управляет анимациями темы. |
| Удаление родительского треда | Переписка вложенных и архивированных субагентов сохраняется. Общий worktree остаётся за уцелевшими тредами. Прямые боковые чаты удаляются с родителем, как в chronos.24. |
| Приложения и плагины ChatGPT в Codex | Настройка `chatGptApps` в [контракте](../packages/contracts/src/settings.ts) (по умолчанию включена) пробрасывает `features.apps`/`features.plugins`/`features.connectors` в `codex app-server`, не затрагивая `codex exec`/`mcp list`. [Модуль сервера](../apps/server/src/chronos/codexChatGptApps.ts) запрашивает `app/installed` и `app/read` при входе через ChatGPT, преобразует `$app` в `UserInput` `mention` (`app://<id>`) и форматирует вызовы в треде с именем и иконкой приложения. [Веб-слой](../apps/web/src/chronos/codexApps/codexApps.ts) и [локализация](l10n/codex-chatgpt-apps.json) добавляют переключатель и подсказки приложений в меню `$`. |
