# Avito — AI-авитолог для недвижимости

Репозиторий backend-системы автономного AI-авитолога для агентства недвижимости.

## Бизнес-цель

Максимизировать **дополнительную маржу агентства от Avito на каждый вложенный рубль**, объединяя платформенные метрики Avito с объектами недвижимости, CRM-воронкой, сделками и финансовыми результатами.

Это не копия Avito Pro и не просто генератор объявлений. Avito остаётся источником платформенных показателей и поверхностью исполнения; проект строит агентский слой экономической аналитики, принятия решений, экспериментов и безопасной автоматизации.

## Текущий статус

В репозитории есть TypeScript backend, PostgreSQL-модель и миграции, Avito read-only/Stats integration scaffolding, CRM batch import, аналитика воронки и unit economics, контентная и фото-интеллектуальная логика, decision/reporting modules, guarded execution и experiment/learning infrastructure.

**Это ещё не подтверждённый production-оптимизатор ROMI.** Реальный доступ к аккаунту, полнота данных, CRM/финансовая сверка, пользовательский dashboard и прирост маржи должны быть подтверждены отдельно. Unit tests/CI не заменяют live pilot.

## Приоритет разработки

1. Сверить реальную цепочку Avito → CRM → сделка → маржа.
2. Унифицировать экономическую модель для ранжирования и распределения рекламного бюджета.
3. Проверить гипотезы конверсии объявлений на квалифицированных обращениях и сделках.
4. Создать минимальную операторскую поверхность для аналитики и подтверждения решений.
5. Только затем расширять live execution и автономность.

## Структура

- `src/domain/` — доменная модель.
- `src/application/` — аналитика, решения, контент, эксперименты, исполнение.
- `src/infrastructure/` — PostgreSQL и композиция провайдеров.
- `src/integrations/avito/` — Avito API integration.
- `scripts/` — импорт, синхронизация и запуск агента.
- `migrations/` — схема БД.
- `tests/` — unit/integration contract tests.
- `docs/` — архитектура, capability matrix, контракты и roadmap.
- `knowledge/`, `skills/` — справочные материалы и проверенные контракты.

## Основные документы

- [Master readiness plan](docs/MASTER_READINESS_PLAN.md) — единая карта готовности платформы, статусы модулей и gates до реальной интеграции.

- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Product alignment audit](docs/PRODUCT_ALIGNMENT_AUDIT_2026-11-08.md)
- [Avito capability matrix](docs/AVITO_CAPABILITY_MATRIX.md)
- [CRM import contract](docs/CRM_IMPORT_CONTRACT.md)

## Разработка

`npm run typecheck` — TypeScript.
`npm test` — тесты.
`npm run migrate` — миграции.
`npm run agent:check` — проверка конфигурации и схемы перед daily run.

Секреты, токены и реальные .env-файлы не коммитятся.
