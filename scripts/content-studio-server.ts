import { buildProfitabilityRanking } from "../src/application/analytics/profitability-ranking.js";
import { createServer } from "node:http";
import pg from "pg";
import { createHash, randomUUID } from "node:crypto";
import type { Property, Provenance } from "../src/domain/model.js";
import type { VerifiedPropertyFact } from "../src/application/content/content-engine.js";
import { createReviewedVariants } from "../src/application/content/content-pipeline.js";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";
import { OpenAIVisionMediaAnalyzer } from "../src/integrations/openai/openai-vision-media-analyzer.js";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";
import { PostgresListingContentAssignmentStore } from "../src/infrastructure/db/postgres-listing-content-assignment-store.js";
import { buildCompetitorSnapshot } from "../src/application/competitive-intelligence/competitor-url.js";
import { PostgresCompetitorObservationStore } from "../src/infrastructure/db/postgres-competitor-observation-store.js";
import { analyzeCompetitorCohorts, type CompetitorObservation } from "../src/application/competitive-intelligence/analyze-competitors.js";
import { analyzeCompetitorPhotoCohorts, COMPETITOR_PHOTO_SCENES } from "../src/application/competitive-intelligence/competitor-photo-intelligence.js";
import { OpenAIVisionCompetitorPhotoAnalyzer } from "../src/integrations/openai/openai-vision-competitor-photo-analyzer.js";
import { analyzeMarketContentPatterns } from "../src/application/competitive-intelligence/market-content-patterns.js";
import { buildCompetitorEditorialGuidance } from "../src/application/content/competitor-editorial-guidance.js";
import { analyzeTitlePerformance } from "../src/application/competitive-intelligence/title-performance-intelligence.js";
import { buildPromotionCostReports, type PromotionRankObservation } from "../src/application/promotion/promotion-cost-estimator.js";
import { buildSearchQueryPerformanceReports } from "../src/application/competitive-intelligence/search-query-performance.js";
import { buildQueryContentComparisons } from "../src/application/competitive-intelligence/query-content-performance.js";
import { planTitleExperiment, evaluateTitleExperiment } from "../src/application/competitive-intelligence/title-experiment.js";
import { PostgresTitleExperimentStore } from "../src/infrastructure/db/postgres-title-experiment-store.js";
import { planDescriptionExperiment, type DescriptionExperimentCandidate } from "../src/application/experiments/description-experiment.js";
import { evaluateDescriptionExperiment, isDescriptionMetricSource, type DescriptionExperimentMetricSnapshot } from "../src/application/experiments/description-experiment-evaluation.js";
import { PostgresDescriptionExperimentStore, type DescriptionConfounder } from "../src/infrastructure/db/postgres-description-experiment-store.js";
import { PostgresMetricSourceArtifactStore } from "../src/infrastructure/db/postgres-metric-source-artifact-store.js";
import { PostgresPromotionRankObservationStore } from "../src/infrastructure/db/postgres-promotion-rank-observation-store.js";
import { PostgresVasPriceSnapshotStore } from "../src/infrastructure/db/postgres-vas-price-snapshot-store.js";
import { PostgresCpxSnapshotStore } from "../src/infrastructure/db/postgres-cpx-snapshot-store.js";
import { PostgresEconomicSnapshotStore } from "../src/infrastructure/db/postgres-economic-snapshot-store.js";
import { PostgresDailyListingTrendStore } from "../src/infrastructure/db/postgres-daily-listing-trend-store.js";
import { buildPromotionDecisions, type PromotionDecisionInput } from "../src/application/promotion/promotion-budget-advisor.js";
import { buildPortfolioBudgetReadiness } from "../src/application/promotion/portfolio-budget-readiness.js";
import { PostgresLearningStore } from "../src/infrastructure/db/postgres-learning-store.js";
import { buildPromotionDoseLearningReport } from "../src/application/experiments/promotion-dose-learning-report.js";
import { loadAvitoConfig } from "../src/integrations/avito/config.js";
import { AvitoReadOnlyApi } from "../src/integrations/avito/read-only-api.js";
import { AvitoIntegrationError } from "../src/integrations/avito/types.js";
import { extractPropertyPassportDocument } from "../src/application/content/property-passport-document.js";
import { extractPropertyPassportFacts } from "../src/application/content/property-passport.js";
import { PostgresPropertyPassportStore } from "../src/infrastructure/db/postgres-property-passport-store.js";

const host = process.env.CONTENT_STUDIO_HOST ?? "127.0.0.1";
const port = Number(process.env.CONTENT_STUDIO_PORT ?? 4173);
const apiKey = process.env.OPENAI_API_KEY;
const modelName = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
const databaseUrl = process.env.DATABASE_URL?.trim();
const pool = databaseUrl ? new pg.Pool({ connectionString: databaseUrl, max: 5 }) : undefined;
const contentStore = pool ? new PostgresContentStudioStore(pool) : undefined;
const propertyPassportStore = pool ? new PostgresPropertyPassportStore(pool) : undefined;
const assignmentStore = pool ? new PostgresListingContentAssignmentStore(pool) : undefined;
const titleExperimentStore = pool ? new PostgresTitleExperimentStore(pool) : undefined;
const descriptionExperimentStore = pool ? new PostgresDescriptionExperimentStore(pool) : undefined;
const metricSourceArtifactStore = pool ? new PostgresMetricSourceArtifactStore(pool) : undefined;
const competitorStore = pool ? new PostgresCompetitorObservationStore(pool) : undefined;
const promotionRankStore = pool ? new PostgresPromotionRankObservationStore(pool) : undefined;
const vasPriceStore = pool ? new PostgresVasPriceSnapshotStore(pool) : undefined;
const cpxSnapshotStore = pool ? new PostgresCpxSnapshotStore(pool) : undefined;
const economicSnapshotStore = pool ? new PostgresEconomicSnapshotStore(pool) : undefined;
const learningStore = pool ? new PostgresLearningStore(pool) : undefined;
let avitoReadOnlyApi: AvitoReadOnlyApi | undefined;
try { avitoReadOnlyApi = new AvitoReadOnlyApi(loadAvitoConfig()); } catch { /* Optional until Avito credentials are configured. */ }

const html = String.raw`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Avito AI · Content Studio</title>
<style>
:root{font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#20231f;background:#f4f5f1;font-synthesis:none}
*{box-sizing:border-box}body{margin:0}.shell{max-width:1180px;margin:auto;padding:34px 24px 70px}
header{display:flex;justify-content:space-between;align-items:center;margin-bottom:32px}.brand{font-weight:800;letter-spacing:-.04em;font-size:21px}.brand span{color:#70836a}.status{font-size:12px;color:#52624c;background:#e5ebdf;padding:8px 12px;border-radius:99px}
h1{font-size:34px;letter-spacing:-.045em;margin:0 0 8px}.sub{color:#70776e;margin:0 0 28px;line-height:1.5}
.layout{display:grid;grid-template-columns:370px 1fr;gap:22px;align-items:start}.panel,.result{background:#fff;border:1px solid #e7e9e3;border-radius:18px;box-shadow:0 5px 22px #25301a08}
.panel{padding:22px;position:sticky;top:18px}.panel h2{font-size:16px;margin:0 0 18px}.field{margin-bottom:14px}.field label{display:block;font-size:12px;font-weight:650;color:#596057;margin-bottom:6px}.field input,.field textarea,.field select{width:100%;border:1px solid #dfe3da;border-radius:9px;padding:11px 12px;font:inherit;font-size:14px;background:#fff;color:#222}.field textarea{min-height:76px;resize:vertical}.twocol{display:grid;grid-template-columns:1fr 1fr;gap:10px}
button{border:0;border-radius:10px;padding:12px 16px;font-weight:700;font-size:14px;cursor:pointer}.primary{width:100%;background:#263b2c;color:white}.primary:disabled{opacity:.55;cursor:wait}
.hint{font-size:11px;color:#81877f;line-height:1.5;margin:12px 0 0}.results-head{display:flex;justify-content:space-between;align-items:center;margin:2px 0 14px}.results-head h2{font-size:17px;margin:0}.muted{font-size:12px;color:#858b82}
.empty{border:1px dashed #cfd5ca;border-radius:18px;padding:54px 28px;text-align:center;color:#7b8278;background:#fafbf8}.empty strong{display:block;color:#424b40;font-size:16px;margin-bottom:8px}
.cards{display:grid;gap:14px}.result{padding:20px}.result-top{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-bottom:12px}.angle{font-size:11px;font-weight:800;letter-spacing:.06em;color:#53694d}.verdict{font-size:11px;padding:6px 9px;border-radius:99px;background:#edf0e9;color:#53604e}.verdict.review{background:#fff2d9;color:#88601b}.verdict.block{background:#fde8e6;color:#a33d35}
.result input,.result textarea{width:100%;border:1px solid #e5e8e1;border-radius:9px;padding:11px 12px;font:inherit;font-size:14px;margin-bottom:9px}.result input{font-weight:750;font-size:16px}.result textarea{min-height:155px;line-height:1.55;resize:vertical}.issues{font-size:12px;color:#866326;margin:2px 0 12px;padding-left:17px}.result-actions{display:flex;justify-content:space-between;align-items:center;gap:10px}.copy{background:#edf1e9;color:#344a35}.facts{font-size:11px;color:#899087;margin-top:12px}.notice{display:none;padding:12px 14px;background:#fff1dc;border-radius:10px;color:#805b1b;font-size:13px;margin-bottom:14px}.photo-panel{margin-top:18px;background:#fff;border:1px solid #e7e9e3;border-radius:18px;padding:20px}.photo-panel h2{font-size:17px;margin:0 0 8px}.photo-panel p{font-size:12px;color:#737b70;line-height:1.5}.photo-upload{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:14px}.photo-upload input{max-width:100%;font-size:13px}.photo-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:16px}.photo-card{border:1px solid #e5e8e1;border-radius:12px;padding:12px;min-width:0}.photo-card img{width:100%;height:150px;object-fit:cover;border-radius:8px;background:#f1f2ef}.photo-card strong{display:block;font-size:13px;margin:10px 0 6px;overflow-wrap:anywhere}.photo-score{font-size:12px;color:#52694e;font-weight:700}.photo-feedback{font-size:12px;line-height:1.5;color:#5f665d}
@media(max-width:850px){.layout{grid-template-columns:1fr}.panel{position:static}.shell{padding:22px 14px 50px}h1{font-size:28px}header{margin-bottom:24px}}
</style></head><body><main class="shell">
<header><div class="brand">AVITO <span>AI</span> / CONTENT STUDIO</div><div class="status">Черновики · без публикации</div></header><section class="photo-panel" style="margin:0 0 20px"><h2>Сохранённые объекты и история</h2><p id="history-status">История версий сохраняется в PostgreSQL при настроенном DATABASE_URL.</p><div class="photo-upload"><select id="saved-objects" style="min-width:240px;max-width:100%;padding:11px;border:1px solid #dfe3da;border-radius:9px"><option value="">Выберите сохранённый объект</option></select><button class="copy" id="load-history" type="button">Открыть историю</button></div><div id="compare-panel" style="display:none;margin-top:16px;border-top:1px solid #e7e9e3;padding-top:16px"><h3 style="font-size:14px;margin:0 0 10px">Сравнение вариантов</h3><div class="photo-upload"><label>Вариант A <select id="compare-a"></select></label><label>Вариант B <select id="compare-b"></select></label><button class="copy" id="compare-now" type="button">Сравнить</button></div><div id="compare-output" class="photo-grid"></div></div><div id="assignment-panel" style="display:none;margin-top:16px;border-top:1px solid #e7e9e3;padding-top:16px"><h3 style="font-size:14px;margin:0 0 6px">Связь версии с объявлением и результатами</h3><p>Фиксируйте версию только после того, как сотрудник подтвердил её фактическое размещение. Эта операция записывает историю в нашей системе, но не меняет объявление на Avito.</p><div class="photo-upload"><label>Объявление Avito <select id="assignment-listing"><option value="">Сначала выберите объект</option></select></label></div><p id="assignment-status" class="muted">Выберите объект и объявление, чтобы посмотреть периоды и метрики.</p><div id="assignment-performance" class="photo-grid"></div></div></section>
<section class="photo-panel" id="title-experiment-panel" style="margin:0 0 20px">
<h2>Центр экспериментов с заголовками</h2>
<p>Создайте план на сопоставимых объявлениях. Сначала вручную примените нужные версии на Avito и зафиксируйте каждую в блоке «Связь версии с объявлением». Запуск сверит все активные назначения. Публикация и изменения на Avito отсюда не выполняются.</p>
<div class="field"><label>ID эксперимента</label><input id="title-experiment-id" maxlength="100" placeholder="title-test-kazan-01"></div>
<div class="field"><label>Seed рандомизации</label><input id="title-experiment-seed" maxlength="120" placeholder="experiment-seed-2026-11"></div>
<div class="field"><label>Кандидаты (JSON-массив)</label><textarea id="title-experiment-candidates" rows="7" placeholder='[{"listingId":"UUID объявления","city":"Казань","propertyType":"apartment","rooms":2,"areaSqm":54,"priceRub":9000000,"controlVersionId":"UUID контрольной версии","variantVersionId":"UUID тестовой версии","controlTitle":"...","variantTitle":"...","controlDescription":"одинаковый текст","variantDescription":"одинаковый текст"}]'></textarea></div>
<div class="photo-upload"><button class="primary" id="title-experiment-create" type="button">Сформировать и сохранить план</button><button class="copy" id="title-experiment-refresh" type="button">Обновить список</button><span id="title-experiment-status" class="muted" aria-live="polite"></span></div>
<div id="title-experiment-list" class="photo-grid"></div>
<div id="title-experiment-detail" style="margin-top:14px"></div>
<div class="field"><label>Метрики одного общего окна (JSON-массив)</label><textarea id="title-experiment-metrics" rows="7" placeholder='[{"listingId":"UUID","arm":"CONTROL","assignedAt":"ISO дата из подтверждённых назначений","windowFrom":"ISO","windowTo":"ISO","impressions":1000,"views":100,"contacts":10,"qualifiedLeads":4,"crmCovered":true}]'></textarea></div>
<button class="copy" id="title-experiment-evaluate" type="button">Оценить результаты выбранного эксперимента</button>
</section>
<section class="photo-panel" id="description-experiment-panel" style="margin:0 0 20px">
<h2>Центр экспериментов с описаниями</h2>
<p>Проверяем только влияние описания: заголовки контрольной и тестовой версии должны совпадать. Сначала сотрудник вручную применяет назначенные версии и фиксирует их в истории Content Studio. Не менее 10 сопоставимых пар. Никаких изменений на Avito отсюда не выполняется.</p>
<div class="field"><label>ID эксперимента</label><input id="description-experiment-id" maxlength="100" placeholder="description-kazan-01"></div>
<div class="field"><label>Seed рандомизации</label><input id="description-experiment-seed" maxlength="120" placeholder="description-seed-2026-11"></div>
<div class="field"><label>Кандидаты (JSON-массив)</label><textarea id="description-experiment-candidates" rows="9" placeholder='[{"listingId":"UUID объявления","city":"Казань","district":"Центр","propertyType":"apartment","rooms":2,"areaSqm":54,"priceRub":9000000,"controlVersionId":"UUID версии A","variantVersionId":"UUID версии B","controlTitle":"Одинаковый заголовок","variantTitle":"Одинаковый заголовок","controlDescription":"Описание A","variantDescription":"Описание B","photoSetFingerprint":"photos-v1","promotionState":"standard","availabilityState":"available","listingAgeDays":12}]'></textarea></div>
<div class="photo-upload"><button class="primary" id="description-experiment-create" type="button">Сформировать и сохранить план</button><button class="copy" id="description-experiment-refresh" type="button">Обновить список</button><span id="description-experiment-status" class="muted" aria-live="polite"></span></div>
<div id="description-experiment-list" class="photo-grid"></div>
<div id="description-experiment-detail" style="margin-top:14px"></div>
<div class="photo-card" style="margin:14px 0"><strong>Исходный файл метрик · CSV</strong><p class="photo-feedback">Загрузите CSV-выгрузку метрик без ФИО, телефонов, сообщений и других персональных данных. Файл хранится в PostgreSQL неизменяемо; размер до 10 МБ. После загрузки используйте выданные artifactReference и artifactSha256 в sourceEvidence каждого снимка.</p><div class="photo-upload"><input id="description-metric-artifact-file" type="file" accept=".csv,text/csv"><button class="copy" id="description-metric-artifact-upload" type="button">Загрузить и зафиксировать SHA-256</button></div><p id="description-metric-artifact-status" class="photo-feedback" aria-live="polite"></p></div>
<div class="field" style="margin-top:16px"><label>Снимки метрик по каждому объявлению (JSON-массив)</label><textarea id="description-experiment-snapshots" rows="9" placeholder='[{"listingId":"UUID объявления","arm":"CONTROL","contentVersionId":"UUID назначенной версии","windowFrom":"ISO","windowTo":"ISO","capturedAt":"ISO","source":"MANUAL_VERIFIED","sourceReference":"номер отчёта / ссылка на выгрузку","complete":true,"views":100,"contacts":8,"qualifiedLeads":null}]'></textarea><p class="hint">Одно общее окно не короче 7 дней для всех объявлений. SYNTHETIC запрещён. qualifiedLeads оставляйте null, если нет полного подтверждённого покрытия. Для исходного файла можно дополнительно указать sourceEvidence с artifactReference и artifactSha256; это фиксирует заявленный отпечаток, но не подтверждает подлинность файла. Без доверенного коннектора все источники считаются неаутентифицированными.</p></div>
<button class="copy" id="description-experiment-evaluate" type="button">Оценить закрытый эксперимент</button>
<div id="description-experiment-evaluation" class="photo-grid" aria-live="polite"></div>
<h3 style="font-size:14px;margin:20px 0 8px">Неизменяемая история оценок</h3><div id="description-experiment-history" class="photo-grid" aria-live="polite"><p class="muted">Откройте эксперимент, чтобы загрузить сохранённые оценки.</p></div>
</section>
<section class="photo-panel" id="financial-center-panel" style="margin:0 0 20px">
<h2>Финансовый центр агентства</h2>
<p>Экономика объявлений, сверка рекламных расходов и прогноз месячного темпа. Неизвестные данные не подменяются нулями.</p>
<div class="photo-upload"><button class="copy" id="refresh-financial-center" type="button">Обновить отчёт</button><span id="financial-center-updated" class="muted">Отчёт загружается из истории ежедневных запусков</span></div>
<div id="financial-center-status" class="notice" style="display:block">Загрузка финансового отчёта…</div>
<div id="financial-center-metrics" class="photo-grid"></div>
<div id="financial-center-details" class="photo-grid"></div>
<h3 style="font-size:14px;margin:18px 0 8px">Предельная эффективность продвижения</h3>
<div id="financial-center-marginal" class="photo-grid"></div>
<h3 style="font-size:14px;margin:18px 0 8px">Динамика по непересекающимся дневным когортам</h3>
<div id="financial-center-trends" class="photo-grid"></div>
</section>
<section class="photo-panel" id="competitor-panel">
<h2>Конкурентная разведка · наблюдения по публичным объявлениям</h2>
<p>Добавьте ссылку Avito и внесите только те характеристики, которые видите в публичной карточке. Система сохранит снимок и покажет изменения при повторном наблюдении. Просмотры и контакты конкурента не заполняются без подтверждённого источника.</p>
<form id="competitor-form">
<div class="field"><label>Публичная ссылка Avito</label><input name="url" type="url" required placeholder="https://www.avito.ru/..._1234567890"></div>
<div class="twocol">
<div class="field"><label>Город</label><input name="city" placeholder="Казань"></div>
<div class="field"><label>Район</label><input name="district" placeholder="Центр"></div>
</div>
<div class="twocol">
<div class="field"><label>Тип недвижимости</label><select name="propertyType"><option value="">Не указан</option><option value="apartment">Квартира</option><option value="studio">Студия</option><option value="house">Дом</option><option value="room">Комната</option><option value="land">Участок</option></select></div>
<div class="field"><label>Жилой комплекс</label><input name="residentialComplex" placeholder="Название ЖК"></div>
</div>
<div class="twocol">
<div class="field"><label>Комнат</label><input name="rooms" type="number" min="0" step="1"></div>
<div class="field"><label>Площадь, м²</label><input name="areaSqm" type="number" min="0.1" step=".1"></div>
</div>
<div class="twocol">
<div class="field"><label>Этаж</label><input name="floor" type="number" min="1" step="1"></div>
<div class="field"><label>Этажей в доме</label><input name="floorsTotal" type="number" min="1" step="1"></div>
</div>
<div class="twocol">
<div class="field"><label>Цена, ₽</label><input name="priceRub" type="number" min="0" step="1"></div>
<div class="field"><label>Количество фотографий</label><input name="photoCount" type="number" min="0" step="1"></div>
</div>
<div class="field"><label>Заголовок объявления</label><input name="title" maxlength="200"></div>
<div class="field"><label>Описание (если доступно)</label><textarea name="description" maxlength="10000"></textarea></div>
<div class="twocol">
<div class="field"><label>Поисковый запрос</label><input name="searchQuery" maxlength="300" placeholder="2-комнатная квартира, центр"></div>
<div class="field"><label>Позиция в выдаче</label><input name="searchPosition" type="number" min="1" step="1"></div>
</div>
<div class="field"><label>Доступность объявления</label><select name="availabilityState"><option value="UNKNOWN">Не проверено</option><option value="AVAILABLE">Доступно</option><option value="UNAVAILABLE">Недоступно</option></select></div>
<button class="primary" id="competitor-submit" type="submit">Сохранить наблюдение</button>
</form>
<p id="competitor-status" class="muted" aria-live="polite"></p>
<div class="photo-upload"><button class="primary" id="competitor-report-button" type="button">Сформировать сравнительный отчёт</button></div>
<div id="competitor-report" aria-live="polite"></div>
<div id="competitor-list" class="photo-grid"></div>
</section>
<section class="photo-panel" id="promotion-cost-panel">
<h2>Стоимость продвижения и позиции</h2>
<p>Фиксируйте расход и позицию собственного объявления. Чтобы сравнение было честным, указывайте тип размещения, устройство, сортировку и дополнительные фильтры. Это исторические наблюдения, а не гарантированная цена позиции.</p>
<form id="promotion-rank-form">
<div class="field"><label>Объявление агентства</label><select name="listingId" id="promotion-listing-select" required><option value="">Загружаем объявления…</option></select></div>
<div class="photo-upload"><button class="copy" id="promotion-cpx-probe" type="button">Проверить CPX</button><span id="promotion-cpx-probe-status" class="muted" aria-live="polite"></span></div>
<div class="photo-upload"><button class="copy" id="promotion-vas-probe" type="button">Получить цены услуг Avito (VAS)</button><span id="promotion-vas-probe-status" class="muted" aria-live="polite"></span></div>
<div id="promotion-vas-prices" class="photo-grid"></div>
<div class="twocol"><div class="field"><label>Город поиска</label><input name="city" required maxlength="120" placeholder="Казань"></div><div class="field"><label>Позиция в выдаче</label><input name="searchPosition" type="number" min="1" step="1" required placeholder="3"></div></div>
<div class="field"><label>Точный поисковый запрос</label><input name="searchQuery" required maxlength="300" placeholder="2-комнатная квартира в центре"></div>
<div class="twocol"><div class="field"><label>Тип позиции</label><select name="placementType" required><option value="UNKNOWN">Не удалось определить</option><option value="ORGANIC">Обычная выдача</option><option value="PROMOTED">Рекламное размещение</option></select></div><div class="field"><label>Устройство</label><select name="deviceType" required><option value="MOBILE">Телефон</option><option value="DESKTOP">Компьютер</option><option value="UNKNOWN">Неизвестно</option></select></div></div>
<div class="twocol"><div class="field"><label>Сортировка</label><select name="sortOrder" required><option value="RELEVANCE">По релевантности</option><option value="PRICE_ASC">Сначала дешевле</option><option value="PRICE_DESC">Сначала дороже</option><option value="DATE_DESC">Сначала новые</option><option value="OTHER">Другая</option></select></div><div class="field"><label>Дополнительные фильтры</label><input name="searchFilters" maxlength="500" placeholder="район, цена, тип сделки и т. п."></div></div>
<div class="twocol"><div class="field"><label>Начало окна расходов</label><input name="windowFrom" type="date" required></div><div class="field"><label>Конец окна (не включительно)</label><input name="windowTo" type="date" required></div></div>
<div class="field"><label>Фактический расход на продвижение, ₽ (необязательно)</label><input name="spendRub" type="number" min="0" step=".01" placeholder="Если пусто — возьмём promoSpending из синхронизированной статистики"></div>
<div class="field"><label>Сумма, которую предложил Avito за этот период, ₽ (необязательно)</label><input name="avitoQuoteRub" type="number" min="0" step=".01" placeholder="Для сравнения предложения площадки с фактическим расходом"></div>
<button class="primary" id="promotion-rank-submit" type="submit">Сохранить замер</button>
</form>
<p id="promotion-rank-status" class="muted" aria-live="polite"></p>
<div class="photo-upload"><button class="primary" id="promotion-cost-report-button" type="button">Рассчитать исторические диапазоны</button></div>
<div id="promotion-cost-report" aria-live="polite"></div>
</section>
<section class="photo-panel" id="property-passport-panel" style="margin:0 0 20px">
<h2>Загрузить паспорт объекта</h2>
<p>Основной формат — текстовый DOCX с характеристиками объекта. Также принимается PDF, если текст в нём можно выделить мышью, и TXT. Сканированные PDF не распознаются: пересохраните такой паспорт в DOCX. Изображения из DOCX не извлекаются — фотографии загружаются отдельно в следующем блоке.</p>
<div class="photo-upload"><input id="property-passport-file" type="file" accept=".docx,.txt,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"><button class="copy" id="property-passport-upload" type="button">Разобрать документ</button><span id="property-passport-status" class="muted" aria-live="polite"></span></div>
<div class="field" style="margin-top:12px"><label>Сотрудник, подтверждающий факты</label><input id="property-passport-actor" maxlength="120" placeholder="Имя или рабочий ID сотрудника"></div><div id="property-passport-facts" style="margin-top:14px"></div>
</section>
<section class="photo-panel" id="photo-intelligence-panel" style="margin:0 0 20px">
<h2>Фотографии объекта — отдельная загрузка</h2>
<p>Выберите несколько изображений или целую папку. Файлы передаются в настроенный OpenAI Vision для предварительной оценки и в этой версии не сохраняются в карточке объекта или базе данных. Не загружайте изображения с персональными документами и другими чувствительными данными. Порядок анализа соответствует списку файлов; JPG, PNG, WEBP и GIF, до 40 файлов по 4 МБ.</p>
<div class="photo-upload">
<label>Выбрать отдельные фотографии <input id="photo-files" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple></label>
<label>Выбрать папку целиком <input id="photo-folder" type="file" accept="image/jpeg,image/png,image/webp,image/gif" webkitdirectory multiple></label>
</div>
<div class="photo-upload"><span id="photo-selection-status" class="muted" aria-live="polite">Фотографии пока не выбраны.</span><button class="primary" id="analyze-photos" type="button">Оценить фотографии</button></div>
<div class="notice" id="photo-notice" aria-live="polite"></div>
<div id="photo-results" class="photo-grid"></div>
</section>
<h1>Создание объявления</h1><p class="sub">Заполните характеристики объекта. AI подготовит три разных варианта текста, проверит опору на факты и покажет замечания редактора.</p>
<div class="layout"><section class="panel"><h2>Карточка объекта</h2>
<form id="property-form"><input type="hidden" name="propertyId" value="">
<div class="twocol"><div class="field"><label>Город (для точного сравнения)</label><input name="city" maxlength="120" placeholder="Казань"></div><div class="field"><label>Район (если известен)</label><input name="district" maxlength="120" placeholder="Центр"></div></div><div class="twocol"><div class="field"><label>Комнат</label><input name="rooms" type="number" min="0" max="20" placeholder="2"></div><div class="field"><label>Площадь, м²</label><input name="area" type="number" min="1" step=".1" placeholder="61.4"></div></div>
<div class="field"><label>Жилой комплекс</label><input name="complex" placeholder="Название ЖК"></div>
<div class="field"><label>Адрес / район</label><input name="address" placeholder="Улица, район, город"></div>
<div class="twocol"><div class="field"><label>Этаж</label><input name="floor" type="number" min="1" placeholder="7"></div><div class="field"><label>Этажей в доме</label><input name="floorsTotal" type="number" min="1" placeholder="17"></div></div>
<div class="twocol"><div class="field"><label>Цена, ₽</label><input name="price" type="number" min="1" placeholder="12500000"></div><div class="field"><label>Кухня, м²</label><input name="kitchenArea" type="number" min="1" step=".1" placeholder="12"></div></div>
<div class="field"><label>Особенности и преимущества</label><textarea name="features" placeholder="Например: кухня-гостиная, панорамное остекление, гардеробная. Каждая характеристика с новой строки."></textarea></div>
<div class="field"><label>Транспорт и инфраструктура</label><textarea name="transport" placeholder="Только подтверждённые факты: метро 10 минут пешком, школа рядом..."></textarea></div>
<div class="field"><label>Поисковая фраза покупателя (если известна)</label><input name="searchIntent" maxlength="200" placeholder="Например: 2-комнатная квартира 55 м² в ЖК ..."></div>
<div class="field"><label>Целевая аудитория</label><select name="audience"><option value="Покупатели квартир, которым важны планировка и практичность">Практичный покупатель</option><option value="Семьи, которым важны комфорт и инфраструктура">Семья</option><option value="Покупатели первого жилья">Первое жильё</option><option value="Покупатели, рассматривающие недвижимость для инвестиций">Инвестиционная аудитория</option></select></div>
<div class="field"><label>Лимит заголовка</label><select name="maxTitleLength"><option>50</option><option>45</option><option>40</option><option>60</option></select></div>
<button class="primary" id="generate" type="submit">Создать 3 варианта объявления</button>
<p class="hint">Используются только введённые сведения. Неизвестные характеристики не додумываются. Результаты требуют проверки сотрудником перед публикацией.</p>
</form></section>
<section><div class="results-head"><h2>Варианты объявления</h2><span class="muted" id="meta">Пока нет результатов</span></div>
<div class="notice" id="notice"></div><div class="empty" id="empty"><strong>Здесь появятся три варианта</strong>Заполните карточку объекта и нажмите «Создать».</div><div class="cards" id="cards"></div></section></div>
</main>
<script>
const passportFile=document.getElementById("property-passport-file"),passportUpload=document.getElementById("property-passport-upload"),passportStatus=document.getElementById("property-passport-status"),passportFacts=document.getElementById("property-passport-facts");
let passportExtraction=null;
passportUpload.addEventListener("click",async()=>{
 const file=passportFile.files?.[0];if(!file){passportStatus.textContent="Сначала выберите текстовый DOCX, PDF с выделяемым текстом или TXT.";return;}
 if(file.size>10*1024*1024){passportStatus.textContent="Файл больше 10 МБ.";return;}
 passportUpload.disabled=true;passportStatus.textContent="Извлекаем текст и проверяем подписанные поля…";passportFacts.innerHTML="";
 try{
  const persisted=await fetch("/api/property-passports",{method:"POST",headers:{"Content-Type":file.type||"application/octet-stream","X-File-Name":encodeURIComponent(file.name)},body:file});
  const persistedData=await persisted.json();
  let data;
  if(persisted.ok){
   data=persistedData;
   window.activePassportObjectId=persistedData.object?.id||null;
  }else if(persisted.status===503){
   const response=await fetch("/api/property-passport/extract",{method:"POST",headers:{"Content-Type":file.type||"application/octet-stream","X-File-Name":encodeURIComponent(file.name)},body:file});
   data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось разобрать документ");
   window.activePassportObjectId=null;
  }else{
   throw new Error(persistedData.error||"Не удалось сохранить паспорт объекта");
  }
  passportExtraction=data.extraction;
  const labels={propertyType:"Тип объекта",rooms:"Комнат",areaM2:"Общая площадь, м²",kitchenAreaM2:"Площадь кухни, м²",floor:"Этаж",floorsTotal:"Этажей в доме",priceRubles:"Цена, ₽",city:"Город",district:"Район",complex:"ЖК",address:"Адрес",renovation:"Ремонт",layout:"Планировка",view:"Вид из окна",transport:"Транспорт",infrastructure:"Инфраструктура"};
  const facts=data.extraction.facts||[],missing=data.extraction.missingSuggestedFields||[];
  passportFacts.innerHTML='<p class="photo-feedback">Найдено характеристик: '+facts.length+' · неподдержанных строк: '+data.extraction.unsupportedLineCount+' · статус: '+esc(data.extraction.status)+'</p>'+
   (facts.length?'<div class="photo-grid">'+facts.map((fact,index)=>'<label class="photo-card" style="display:block"><span style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" data-passport-fact="'+index+'" '+(fact.status==="CONFLICTING"?"disabled":"")+'><span><strong>'+esc(labels[fact.key]||fact.key)+'</strong>'+(fact.status==="CONFLICTING"?"":'<input data-passport-value-key="'+fact.key+'" value="'+esc(String(fact.value))+'" style="margin-top:8px;width:100%;padding:9px;border:1px solid #dfe3da;border-radius:8px">')+'<span class="photo-feedback">'+(fact.status==="CONFLICTING"?"КОНФЛИКТ — выберите подтверждённое значение ниже":"Извлечено, но ещё не подтверждено")+' · '+fact.sources.map(s=>(s.pageNumber?"страница "+s.pageNumber:"абзац "+s.lineNumber)+": "+s.quote).map(esc).join(" · ")+'</span>'+(fact.status==="CONFLICTING"?'<input data-passport-resolve-key="'+fact.key+'" placeholder="Введите проверенное значение" style="margin-top:8px;width:100%;padding:9px;border:1px solid #dfe3da;border-radius:8px">':'')+'</span></span></label>').join("")+'</div>':'')+
   (missing.length?'<h3 style="font-size:14px;margin:16px 0 8px">Не найдены обязательные характеристики</h3><p class="photo-feedback">Заполните их только по другому проверенному источнику или после проверки документа. Не указывайте предположения.</p><div class="photo-grid">'+missing.map(key=>'<label class="photo-card"><strong>'+esc(labels[key]||key)+'</strong><input data-passport-missing-key="'+key+'" placeholder="Введите подтверждённое значение" style="margin-top:8px;width:100%;padding:9px;border:1px solid #dfe3da;border-radius:8px"></label>').join("")+'</div>':'')+
   (facts.length||missing.length?'<button class="primary" id="property-passport-apply" type="button" style="margin-top:12px">Подтвердить проверенные факты и заполнить пропуски</button>':'<p class="photo-feedback">Явно подписанные характеристики не найдены. Проверьте формат документа и структуру его таблиц.</p>')+
   '<p class="hint">'+(data.limitations||data.extraction.limitations||[]).map(esc).join(" ")+'</p>';
  const apply=document.getElementById("property-passport-apply");if(apply)apply.addEventListener("click",async()=>{
   const actor=document.getElementById("property-passport-actor").value.trim();
   if(!window.activePassportObjectId){passportStatus.textContent="Документ разобран, но не сохранён. Настройте DATABASE_URL и примените миграцию 0055; без сохранённой карточки подтверждение запрещено.";return;}
   if(!actor){passportStatus.textContent="Укажите сотрудника, который лично проверил значения.";return;}
   apply.disabled=true;
   const fields={rooms:"rooms",areaM2:"area",kitchenAreaM2:"kitchenArea",floor:"floor",floorsTotal:"floorsTotal",priceRubles:"price",city:"city",district:"district",complex:"complex",address:"address",renovation:"features",layout:"features",view:"features",transport:"transport",infrastructure:"transport"};
   const numericKeys=new Set(["rooms","areaM2","kitchenAreaM2","floor","floorsTotal","priceRubles"]);
   let count=0;
   const confirmValue=async(key,rawValue)=>{
    const value=numericKeys.has(key)?Number(rawValue):rawValue.trim();
    if(numericKeys.has(key)&&(typeof value!=="number"||!Number.isFinite(value)||(key==="rooms"?value<0:value<=0)))throw new Error("Проверьте числовое значение поля "+(labels[key]||key));
    if(!numericKeys.has(key)&&typeof value==="string"&&!value.trim())throw new Error("Введите проверенное значение поля "+(labels[key]||key));
    const response=await fetch("/api/property-passports/"+window.activePassportObjectId+"/facts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key,value,status:"USER_CONFIRMED",actor})});
    const reviewed=await response.json();if(!response.ok)throw new Error(reviewed.error||"Не удалось подтвердить факт "+key);
    const target=fields[key],input=target?form.elements.namedItem(target):null;
    if(input&&"value"in input){
     if(target==="features"||target==="transport")input.value=(input.value?input.value+"\n":"")+(labels[key]||key)+": "+String(value);
     else input.value=String(value);
    }
    count++;
   };
   try{
    for(let index=0;index<facts.length;index++){
     const fact=facts[index],checkbox=passportFacts.querySelector('[data-passport-fact="'+index+'"]');
     if(checkbox?.checked&&fact.status!=="CONFLICTING"){const valueInput=passportFacts.querySelector('[data-passport-value-key="'+fact.key+'"]');await confirmValue(fact.key,valueInput?.value??String(fact.value));}
    }
    for(const input of passportFacts.querySelectorAll("[data-passport-resolve-key]")){
     const value=input.value.trim(),key=input.getAttribute("data-passport-resolve-key");if(value&&key)await confirmValue(key,value);
    }
    for(const input of passportFacts.querySelectorAll("[data-passport-missing-key]")){
     const value=input.value.trim(),key=input.getAttribute("data-passport-missing-key");if(value&&key)await confirmValue(key,value);
    }
    passportStatus.textContent="Подтверждено и перенесено полей: "+count+". Проверенные значения записаны в историю карточки объекта. Теперь можно создавать объявление.";
   }catch(error){passportStatus.textContent=error instanceof Error?error.message:"Ошибка подтверждения";}finally{apply.disabled=false;}
  });
  passportStatus.textContent=persisted.ok?"Документ сохранён в карточке объекта "+window.activePassportObjectId+". Проверьте значения и укажите сотрудника перед подтверждением.":"Извлечение выполнено в режиме предварительного просмотра. Для подтверждения и генерации из карточки настройте базу данных и миграции.";
 }catch(error){passportStatus.textContent=error instanceof Error?error.message:"Ошибка разбора документа";}
 finally{passportUpload.disabled=false;}
});
const form=document.getElementById("property-form"),button=document.getElementById("generate"),cards=document.getElementById("cards"),empty=document.getElementById("empty"),notice=document.getElementById("notice"),meta=document.getElementById("meta");
const photoFiles=document.getElementById("photo-files"),photoFolder=document.getElementById("photo-folder"),photoSelectionStatus=document.getElementById("photo-selection-status"),photoButton=document.getElementById("analyze-photos"),photoResults=document.getElementById("photo-results"),photoNotice=document.getElementById("photo-notice");
let selectedPhotoFiles=[];
function setSelectedPhotoFiles(input){
 const files=Array.from(input.files||[]);
 const isSupportedImage=file=>[".jpg",".jpeg",".png",".webp",".gif"].some(ext=>file.name.toLowerCase().endsWith(ext));
 const supported=files.filter(file=>isSupportedImage(file)&&file.size>0&&file.size<=4*1024*1024);
 const tooLarge=files.filter(file=>isSupportedImage(file)&&file.size>4*1024*1024).length;
 selectedPhotoFiles=supported.slice(0,40);
 const unsupported=files.length-supported.length-tooLarge;
 photoSelectionStatus.textContent=selectedPhotoFiles.length+" фотографий выбрано"+(tooLarge?"; пропущено из-за размера (>4 МБ): "+tooLarge:"")+(unsupported?"; пропущено неподдерживаемых файлов: "+unsupported:"")+(supported.length>40?"; в анализ включены первые 40":"");
 photoResults.innerHTML="";
 photoNotice.style.display="none";
}
photoFiles.addEventListener("change",()=>setSelectedPhotoFiles(photoFiles));
photoFolder.addEventListener("change",()=>setSelectedPhotoFiles(photoFolder));
const savedObjects=document.getElementById("saved-objects"),loadHistory=document.getElementById("load-history"),historyStatus=document.getElementById("history-status");
const comparePanel=document.getElementById("compare-panel"),compareA=document.getElementById("compare-a"),compareB=document.getElementById("compare-b"),compareNow=document.getElementById("compare-now"),compareOutput=document.getElementById("compare-output");
const assignmentPanel=document.getElementById("assignment-panel"),assignmentListing=document.getElementById("assignment-listing"),assignmentStatus=document.getElementById("assignment-status"),assignmentPerformance=document.getElementById("assignment-performance");
const financialCenterRefresh=document.getElementById("refresh-financial-center"),financialCenterStatus=document.getElementById("financial-center-status"),financialCenterMetrics=document.getElementById("financial-center-metrics"),financialCenterDetails=document.getElementById("financial-center-details"),financialCenterMarginal=document.getElementById("financial-center-marginal"),financialCenterTrends=document.getElementById("financial-center-trends"),financialCenterUpdated=document.getElementById("financial-center-updated");
let activeHistory=[];
const labels={FACT_FIRST:"ФАКТЫ НА ПЕРВОМ МЕСТЕ",LIFESTYLE:"ОБРАЗ ЖИЗНИ",INVESTMENT:"ИНВЕСТИЦИОННЫЙ УГОЛ"};
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}


function rubles(kopecks){return new Intl.NumberFormat("ru-RU",{style:"currency",currency:"RUB",maximumFractionDigits:0}).format(kopecks/100)}
function metricCard(label,value,detail=""){return '<article class="photo-card"><div class="muted">'+esc(label)+'</div><strong>'+esc(value)+'</strong>'+(detail?'<div class="photo-feedback">'+esc(detail)+'</div>':"")+'</article>'}
async function refreshFinancialCenter(){
  financialCenterRefresh.disabled=true;financialCenterStatus.textContent="Загружаем последний ежедневный отчёт…";
  try{
    const response=await fetch("/api/financial-center/latest",{cache:"no-store"}),data=await response.json();
    if(!response.ok)throw new Error(data.error||"Не удалось загрузить отчёт");
    const center=data.agencyFinancialCenter||{},coverage=center.coverage||{},forecast=data.promotionBudgetForecast||{},spend=data.promotionSpendReconciliation||{};
    financialCenterStatus.textContent=center.status==="FULL_PORTFOLIO"?"Полнота портфельной экономики подтверждена по данным этого отчёта.":center.status==="PARTIAL_PORTFOLIO"?"Частичный отчёт: портфельные CPQL/ROMI скрыты там, где не хватает покрытия.":"Недостаточно данных для портфельной оценки.";
    financialCenterMetrics.innerHTML=[
      metricCard("Наблюдаемые расходы",rubles(center.observedSpendKopecks||0),coverage.listingsWithSpend+" из "+coverage.listings+" объявлений с расходами"),
      metricCard("События квалификации",String(center.observedQualifiedLeads??"—"),coverage.listingsWithQualifiedLeadCount+" из "+coverage.listings+" объявлений · по дате статуса CRM"),
      metricCard("Операционная стоимость квалификации",center.qualifiedLeadCostKopecks===undefined?"Недостаточно данных":rubles(center.qualifiedLeadCostKopecks),"Расходы периода / события QUALIFIED того же периода; не когортная атрибуция к CONTACT."),
      metricCard("Маржа по сделкам",center.attributedMarginKopecks===undefined?"Недостаточно данных":rubles(center.attributedMarginKopecks)),
      metricCard("Чистый вклад после Avito",center.netContributionAfterAvitoSpendKopecks===undefined?"Недостаточно данных":rubles(center.netContributionAfterAvitoSpendKopecks)),
      metricCard("ROMI",center.romi===undefined?"Недостаточно данных":(center.romi*100).toFixed(1)+"%")
    ].join("");
    financialCenterDetails.innerHTML=[
      metricCard("Сверка расходов Avito",spend.status||"Нет данных",spend.avitoPromoSpendKopecks===undefined?"Полный расход аккаунта не подтверждён":"Avito Stats: "+rubles(spend.avitoPromoSpendKopecks)),
      metricCard("Расход по журналу агента",spend.agentNetCommittedSpendKopecks===undefined?"—":rubles(spend.agentNetCommittedSpendKopecks),"Резервы отдельно: "+rubles(spend.outstandingReservationsKopecks||0)),
      metricCard("Неразобранная разница",spend.unmatchedAvitoSpendKopecks===undefined?"Не рассчитана":rubles(spend.unmatchedAvitoSpendKopecks),"Не классифицируется автоматически как ручная покупка"),
      metricCard("Прогноз месячного темпа",forecast.projectedMonthlySpendKopecks===undefined?"Недостаточно данных":rubles(forecast.projectedMonthlySpendKopecks),forecast.status||"Нет прогноза"),
      metricCard("Месячный лимит",forecast.monthlyCapKopecks===undefined?"Не настроен":rubles(forecast.monthlyCapKopecks),forecast.projectedCapUtilization===undefined?"Доля лимита неизвестна":(forecast.projectedCapUtilization*100).toFixed(1)+"% прогнозного использования"),
      metricCard("Отклонение от лимита",forecast.projectedOverCapKopecks===undefined?"Не рассчитано":rubles(forecast.projectedOverCapKopecks))
    ].join("");
    const trend=data.dailyListingTrend||{};
    const trendSignals=Array.isArray(trend.signals)?trend.signals:[];
    const trendDirection={WORSENING:"Ухудшение",IMPROVING:"Улучшение",STABLE:"Без существенных изменений"};
    const rankedTrendSignals=[...trendSignals].sort((a,b)=>
      (a.direction==="WORSENING"?0:1)-(b.direction==="WORSENING"?0:1)
      ||Math.abs(b.relativeChange)-Math.abs(a.relativeChange));
    const trendCards=rankedTrendSignals.slice(0,12).map(signal=>{
      const metric=signal.metric==="CPQL"?"Стоимость квалифицированного лида · CONTACT-когорта"
        :signal.metric==="QUALIFIED_LEAD_COUNT"?"Квалифицированные лиды · CONTACT-когорта"
        :signal.metric==="CONTACT_TO_QUALIFIED_RATE"?"CONTACT → QUALIFIED"
        :signal.metric==="CONTACT_TO_VIEWING_RATE"?"CONTACT → VIEWING"
        :signal.metric==="CONTACT_TO_RESERVATION_RATE"?"CONTACT → RESERVATION"
        :signal.metric==="CONTACT_TO_DEAL_RATE"?"CONTACT → DEAL"
        :signal.metric==="CONTACT_TO_LOST_EVENT_RATE"?"CONTACT → LOST (событие)"
        :signal.metric==="VIEW_TO_CONTACT_RATE"?"Конверсия просмотров в контакты":"Чистый вклад на рубль";
      const format=value=>signal.metric==="CPQL"?rubles(value):signal.metric==="QUALIFIED_LEAD_COUNT"?String(value):signal.metric==="VIEW_TO_CONTACT_RATE"?(value*100).toFixed(2)+"%":(value*100).toFixed(1)+"%";
      const periods=signal.previousPeriod&&signal.recentPeriod
        ? "Периоды: "+signal.previousPeriod.from.slice(0,10)+"—"+signal.previousPeriod.to.slice(0,10)+" → "+signal.recentPeriod.from.slice(0,10)+"—"+signal.recentPeriod.to.slice(0,10)
        : "";
      return metricCard(metric+" · "+trendDirection[signal.direction],format(signal.previousValue)+" → "+format(signal.recentValue),
        "Объявление "+signal.listingId+" · изменение "+(signal.relativeChange*100).toFixed(1)+"% · "+signal.evidence+" · "+periods);
    });
    trendCards.unshift(metricCard("Дневные наблюдения",String((trend.observations||[]).length),
      "Точные UTC-дни: "+(trend.coverage?.exactDailyWindows??0)+" · полные CRM-когорты: "+(trend.coverage?.qualifiedLeadCompleteListingDays??0)+" · созревшие финансовые когорты: "+(trend.coverage?.maturedFinancialDays??0)));
    trendCards.unshift(metricCard("Окно созревания CRM-когорты",String(trend.cohortMaturationDays??90)+" дней",
      "Сравниваются только CONTACT-когорты с одинаковым полным периодом наблюдения; свежие обращения не занижают конверсию из-за нехватки времени."));
    const latestCohortByListing=new Map();
    for(const row of (trend.observations||[])){
      if(row.qualifiedLeadCoverage!=="COMPLETE"||row.crmContacts===undefined)continue;
      const prior=latestCohortByListing.get(row.listingId);
      if(!prior||row.day>prior.day)latestCohortByListing.set(row.listingId,row);
    }
    for(const [listingId,row] of [...latestCohortByListing.entries()].slice(0,6)){
      trendCards.push(metricCard("Когорта "+row.day.slice(0,10),
        "Контакты "+row.crmContacts+" → квалификация "+(row.qualifiedLeads??0),
        "Объявление "+listingId+" · просмотры "+(row.viewings??0)+" · брони "+(row.reservations??0)+" · сделки "+(row.deals??0)+" · потери "+(row.lost??0)+" · по исходным CONTACT за первые "+(trend.cohortMaturationDays??90)+" дней"));
    }
    if(!trendSignals.length)trendCards.push(metricCard("Статус динамики","Недостаточно данных",
      (trend.limitations||[]).join("; ")||"Нужны точные суточные окна Avito и полные CRM watermarks."));
    trendCards.push(metricCard("Область выводов","Только уровень объявления",
      "Когортные этапы считаются по явной ссылке на исходный CONTACT. Непривязанные события блокируют полноту. Исторический состав портфеля пока не подтверждён; финансовые сигналы запаздывают на 90 дней и не доказывают причинный эффект."));
    financialCenterTrends.innerHTML=trendCards.join("");
    const portfolio=data.promotionPortfolio||null;
    if(!portfolio){
      financialCenterMarginal.innerHTML=metricCard("Статус","Нет решения по перераспределению","Для анализа нужны подтверждённые причинные dose-response кривые и включённый теневой контур.");
    }else{
      const cuts=Array.isArray(portfolio.cuts)?portfolio.cuts:[];
      const additions=Array.isArray(portfolio.additions)?portfolio.additions:[];
      const evidence=Array.isArray(portfolio.doseEvidence)?portfolio.doseEvidence:[];
      const decisions=[
        ...cuts.map(row=>metricCard("Сокращение · "+row.listingId,rubles(row.reduceSpendKopecks),"Предельный ROMI: "+(row.marginalRomI*100).toFixed(1)+"% · только валидированный сегмент")),
        ...additions.map(row=>metricCard("Добавление · "+row.listingId,rubles(row.additionalSpendKopecks),"Скорректированный предельный ROMI: "+(row.confidenceAdjustedMarginalRomI*100).toFixed(1)+"% · ожидаемая маржа: "+rubles(row.expectedAdditionalMarginKopecks))),
        metricCard("Дозовые эксперименты",String(evidence.length),evidence.map(row=>row.status+" · "+row.observations+" наблюдений").join("; ")||"Нет подтверждённых наблюдений")
      ];
      if(!cuts.length&&!additions.length)decisions.unshift(metricCard("Решение","Без перераспределения","Нет сегмента с достаточным причинным подтверждением для изменения бюджета."));
      financialCenterMarginal.innerHTML=decisions.join("")+metricCard("Исполнение",portfolio.executionBlocked?"Заблокировано":"Требует штатного approval","Панель только показывает решение; покупка продвижения отсюда не запускается.");
    }
    const limitations=[...(center.limitations||[]),...(forecast.limitations||[])];
    if(limitations.length)financialCenterStatus.textContent+=" Ограничения: "+limitations.join(", ");
    financialCenterUpdated.textContent="Отчёт: "+new Date(data.startedAt).toLocaleString("ru-RU")+" · запуск "+data.runStatus;
  }catch(error){
    financialCenterStatus.textContent=error.message;
    financialCenterMetrics.innerHTML="";financialCenterDetails.innerHTML="";financialCenterMarginal.innerHTML="";financialCenterTrends.innerHTML="";
  }finally{financialCenterRefresh.disabled=false}
}
financialCenterRefresh.addEventListener("click",refreshFinancialCenter);
const titleExperimentList=document.getElementById("title-experiment-list"),titleExperimentDetail=document.getElementById("title-experiment-detail"),titleExperimentStatus=document.getElementById("title-experiment-status");
const titleExperimentId=document.getElementById("title-experiment-id"),titleExperimentSeed=document.getElementById("title-experiment-seed"),titleExperimentCandidates=document.getElementById("title-experiment-candidates"),titleExperimentMetrics=document.getElementById("title-experiment-metrics");
const titleExperimentCreate=document.getElementById("title-experiment-create"),titleExperimentRefresh=document.getElementById("title-experiment-refresh"),titleExperimentEvaluate=document.getElementById("title-experiment-evaluate");
let selectedTitleExperimentId="";
async function refreshTitleExperiments(){
 titleExperimentRefresh.disabled=true;
 try{const r=await fetch("/api/title-experiments",{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить эксперименты");
  titleExperimentList.innerHTML=(d.experiments||[]).map(e=>'<article class="photo-card"><strong>'+esc(e.id)+'</strong><p class="photo-feedback">Статус: '+esc(e.status)+' · пар: '+e.plan.matchedPairs+' · объявлений: '+e.plan.assignments.length+'</p><p class="photo-feedback">Создан: '+esc(new Date(e.plannedAt).toLocaleString("ru-RU"))+'</p><button class="copy" type="button" data-open-title-experiment="'+esc(e.id)+'">Открыть</button></article>').join("")||'<p class="muted">Сохранённых экспериментов пока нет.</p>';
  titleExperimentList.querySelectorAll("[data-open-title-experiment]").forEach(b=>b.addEventListener("click",()=>loadTitleExperiment(b.dataset.openTitleExperiment)));
  titleExperimentStatus.textContent="Экспериментов: "+(d.experiments||[]).length;
 }catch(e){titleExperimentStatus.textContent=e.message;}finally{titleExperimentRefresh.disabled=false;}
}
async function loadTitleExperiment(id){
 try{const r=await fetch("/api/title-experiments/"+encodeURIComponent(id),{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось открыть эксперимент");
  selectedTitleExperimentId=id;const e=d.experiment,activation=new Map((d.activations||[]).map(a=>[a.listingId,a]));
  const rows=e.plan.assignments.map(a=>{const actual=activation.get(a.listingId),confirmed=actual&&actual.contentVersionId===a.contentVersionId&&actual.assignedAt;return '<tr><td>'+esc(a.arm)+'</td><td>'+esc(a.listingId)+'</td><td>'+esc(a.title)+'</td><td>'+esc(a.contentVersionId)+'</td><td>'+(confirmed?'Подтверждено · '+esc(new Date(actual.assignedAt).toLocaleString("ru-RU")):'Не применено / не зафиксировано')+'</td></tr>';}).join("");
  titleExperimentDetail.innerHTML='<article class="photo-card"><h3>'+esc(e.id)+' · '+esc(e.status)+'</h3><p class="photo-feedback">Сопоставимых пар: '+e.plan.matchedPairs+' · исключено: '+e.plan.excludedListingIds.length+' · seed: '+esc(e.seed)+'</p><p class="photo-feedback">Перед запуском проверьте заголовки, вручную примените каждый назначенный вариант на Avito и зафиксируйте его в истории Content Studio. Все активные версии должны совпасть с планом.</p>'+(e.status==="PLANNED"?'<button class="primary" id="title-experiment-start" type="button">Проверить назначения и запустить</button>':"")+(e.evaluation?'<p class="photo-feedback">Последняя оценка: '+esc(e.evaluation.status)+' · CTR lift: '+(e.evaluation.ctrLiftPercentagePoints===null?"н/д":e.evaluation.ctrLiftPercentagePoints.toFixed(2)+" п.п.")+'</p><ul>'+e.evaluation.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul>':"")+'<details open><summary>Назначения по объявлениям</summary><table><thead><tr><th>Группа</th><th>Объявление</th><th>Заголовок</th><th>Версия</th><th>Активация</th></tr></thead><tbody>'+rows+'</tbody></table></details><details><summary>История событий</summary><ul>'+(d.events||[]).map(v=>'<li>'+esc(v.eventType)+' · '+esc(new Date(v.occurredAt).toLocaleString("ru-RU"))+'</li>').join("")+'</ul></details></article>';
  const start=document.getElementById("title-experiment-start");if(start)start.addEventListener("click",async()=>{start.disabled=true;try{const sr=await fetch("/api/title-experiments/"+encodeURIComponent(id)+"/start",{method:"POST"}),sd=await sr.json();if(!sr.ok)throw new Error(sd.error||"Не удалось запустить");titleExperimentStatus.textContent="Эксперимент запущен после проверки активных версий.";await refreshTitleExperiments();await loadTitleExperiment(id);}catch(err){titleExperimentStatus.textContent=err.message;start.disabled=false;}});
 }catch(e){titleExperimentDetail.textContent=e.message;}
}
titleExperimentRefresh.addEventListener("click",refreshTitleExperiments);
titleExperimentCreate.addEventListener("click",async()=>{
 titleExperimentCreate.disabled=true;try{const candidates=JSON.parse(titleExperimentCandidates.value);if(!Array.isArray(candidates))throw new Error("Кандидаты должны быть JSON-массивом");
  const r=await fetch("/api/title-experiments/plan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({experimentId:titleExperimentId.value.trim(),seed:titleExperimentSeed.value.trim(),candidates})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось создать план");titleExperimentStatus.textContent="План сохранён. Теперь проверьте и примените назначения.";await refreshTitleExperiments();await loadTitleExperiment(d.experiment.id);
 }catch(e){titleExperimentStatus.textContent=e.message;}finally{titleExperimentCreate.disabled=false;}
});
titleExperimentEvaluate.addEventListener("click",async()=>{
 if(!selectedTitleExperimentId){titleExperimentStatus.textContent="Сначала откройте эксперимент.";return;}
 titleExperimentEvaluate.disabled=true;try{const metrics=JSON.parse(titleExperimentMetrics.value);if(!Array.isArray(metrics))throw new Error("Метрики должны быть JSON-массивом");
  const r=await fetch("/api/title-experiments/"+encodeURIComponent(selectedTitleExperimentId)+"/evaluate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({metrics})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось оценить эксперимент");titleExperimentStatus.textContent="Результат: "+d.evaluation.status;await refreshTitleExperiments();await loadTitleExperiment(selectedTitleExperimentId);
 }catch(e){titleExperimentStatus.textContent=e.message;}finally{titleExperimentEvaluate.disabled=false;}
});
const descriptionExperimentId=document.getElementById("description-experiment-id"),descriptionExperimentSeed=document.getElementById("description-experiment-seed"),descriptionExperimentCandidates=document.getElementById("description-experiment-candidates");
const descriptionExperimentCreate=document.getElementById("description-experiment-create"),descriptionExperimentRefresh=document.getElementById("description-experiment-refresh"),descriptionExperimentStatus=document.getElementById("description-experiment-status"),descriptionExperimentList=document.getElementById("description-experiment-list"),descriptionExperimentDetail=document.getElementById("description-experiment-detail");
const descriptionExperimentSnapshots=document.getElementById("description-experiment-snapshots"),descriptionExperimentEvaluate=document.getElementById("description-experiment-evaluate"),descriptionExperimentEvaluation=document.getElementById("description-experiment-evaluation");
const descriptionExperimentHistory=document.getElementById("description-experiment-history");
const metricArtifactFile=document.getElementById("description-metric-artifact-file"),metricArtifactUpload=document.getElementById("description-metric-artifact-upload"),metricArtifactStatus=document.getElementById("description-metric-artifact-status");
metricArtifactUpload.addEventListener("click",async()=>{
 const file=metricArtifactFile.files?.[0];if(!file){metricArtifactStatus.textContent="Выберите CSV-файл.";return;}
 metricArtifactUpload.disabled=true;metricArtifactStatus.textContent="Проверяем и сохраняем файл…";
 try{
  const response=await fetch("/api/description-metric-artifacts",{method:"POST",headers:{"Content-Type":"text/csv","X-File-Name":encodeURIComponent(file.name)},body:file});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить файл");
  const snippet=JSON.stringify({artifactReference:data.artifact.id,artifactSha256:data.artifact.sha256,recordLocator:"строка/запись в CSV"});
  metricArtifactStatus.textContent="Файл сохранён. SHA-256 вычислен сервером. Используйте sourceEvidence: "+snippet+"; bytes: "+data.artifact.byteSize+"; файл: "+data.artifact.fileName;
 }catch(error){metricArtifactStatus.textContent=error.message;}finally{metricArtifactUpload.disabled=false;}
});

let selectedDescriptionExperimentId="";
async function refreshDescriptionExperiments(){
 descriptionExperimentRefresh.disabled=true;
 try{const r=await fetch("/api/description-experiments",{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить эксперименты");
  descriptionExperimentList.innerHTML=(d.experiments||[]).map(e=>'<article class="photo-card"><strong>'+esc(e.id)+'</strong><p class="photo-feedback">Статус: '+esc(e.status)+' · пар: '+e.plan.matchedPairs+' · объявлений: '+e.plan.assignments.length+'</p><p class="photo-feedback">Создан: '+esc(new Date(e.plannedAt).toLocaleString("ru-RU"))+'</p><button class="copy" type="button" data-open-description-experiment="'+esc(e.id)+'">Открыть</button></article>').join("")||'<p class="muted">Сохранённых экспериментов пока нет.</p>';
  descriptionExperimentList.querySelectorAll("[data-open-description-experiment]").forEach(b=>b.addEventListener("click",()=>loadDescriptionExperiment(b.dataset.openDescriptionExperiment)));
  descriptionExperimentStatus.textContent="Экспериментов: "+(d.experiments||[]).length;
 }catch(e){descriptionExperimentStatus.textContent=e.message;}finally{descriptionExperimentRefresh.disabled=false;}
}
async function loadDescriptionEvaluationHistory(id){
 try{
  const r=await fetch("/api/description-experiments/"+encodeURIComponent(id)+"/evaluations",{cache:"no-store"}),d=await r.json();
  if(!r.ok)throw new Error(d.error||"Не удалось загрузить историю оценок");
  const rows=d.history||[];
  descriptionExperimentHistory.innerHTML=rows.map(h=>{const e=h.result,fmt=v=>v===null||v===undefined?"н/д":(v*100).toFixed(2)+"%";
   return '<article class="photo-card"><strong>'+esc(e.status)+' · '+esc(new Date(h.evaluatedAt).toLocaleString("ru-RU"))+'</strong><p class="photo-feedback">Снимков: '+h.snapshotCount+' · целостность: '+esc(h.integrity)+' · SHA-256: '+esc(h.inputSha256)+'</p><p class="photo-feedback">CONTROL: '+e.control.listings+' объявлений · '+e.control.views+' просмотров · '+e.control.contacts+' контактов · '+fmt(e.control.rate)+' · qualified leads: '+(e.control.qualifiedLeads??"н/д")+'</p><p class="photo-feedback">VARIANT: '+e.variant.listings+' объявлений · '+e.variant.views+' просмотров · '+e.variant.contacts+' контактов · '+fmt(e.variant.rate)+' · qualified leads: '+(e.variant.qualifiedLeads??"н/д")+'</p><p class="photo-feedback">Пар: '+e.matchedPairs+' · средняя разница: '+(e.meanPairedLiftPercentagePoints===null?"н/д":e.meanPairedLiftPercentagePoints.toFixed(2)+" п.п.")+' · медианная: '+(e.medianPairedLiftPercentagePoints===null?"н/д":e.medianPairedLiftPercentagePoints.toFixed(2)+" п.п.")+' · причинность: '+esc(e.causalConclusion)+' · происхождение: '+esc(e.sourceProvenance?.classification??"н/д")+' · аутентифицирован: НЕТ · причина: '+esc((e.reasons||[]).join("; ")||"нет") +'</p><details><summary>Ограничения и снимки источника ('+h.snapshots.length+')</summary><ul>'+e.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px">'+esc(JSON.stringify(h.snapshots,null,2))+'</pre></details><p class="photo-feedback">Запись неизменяема; SHA-256 относится к исходному массиву снимков.</p></article>';
  }).join("")||'<p class="muted">Для этого эксперимента ещё нет сохранённых оценок.</p>';
 }catch(e){descriptionExperimentHistory.innerHTML='<p class="muted">'+esc(e.message)+'</p>';}
}
async function loadDescriptionExperiment(id){
 try{const r=await fetch("/api/description-experiments/"+encodeURIComponent(id),{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось открыть эксперимент");
  selectedDescriptionExperimentId=id;const e=d.experiment,activation=new Map((d.activations||[]).map(a=>[a.listingId,a]));
  await loadDescriptionEvaluationHistory(id);
  const rows=e.plan.assignments.map(a=>{const actual=activation.get(a.listingId),confirmed=actual&&actual.contentVersionId===a.contentVersionId&&actual.assignedAt;return '<tr><td>'+esc(a.arm)+'</td><td>'+esc(a.listingId)+'</td><td>'+esc(a.contentVersionId)+'</td><td>'+(confirmed?'С '+esc(new Date(actual.assignedAt).toLocaleString("ru-RU"))+' · до '+esc(actual.endsAt?new Date(actual.endsAt).toLocaleString("ru-RU"):"настоящее время"):'Не применено / не зафиксировано')+'</td><td>'+(actual?.currentVersionMatches?'Совпадает':'Проверить назначение')+'</td></tr>';}).join("");
  const canStart=e.status==="PLANNED",canClose=e.status==="RUNNING"||e.status==="CONTAMINATED";
  descriptionExperimentDetail.innerHTML='<article class="photo-card"><h3>'+esc(e.id)+' · '+esc(e.status)+'</h3><p class="photo-feedback">Пар: '+e.plan.matchedPairs+' · исключено: '+e.plan.excludedListingIds.length+' · seed: '+esc(e.seed)+'</p><p class="photo-feedback">Фактический период: '+esc(e.startedAt?new Date(e.startedAt).toLocaleString("ru-RU"):"ещё не начат")+' — '+esc(e.closedAt?new Date(e.closedAt).toLocaleString("ru-RU"):"идёт / не начат")+'</p><p class="photo-feedback">Перед запуском примените вручную версии из плана и зафиксируйте каждую в Content Studio. Изменения цены, фотографий, продвижения и доступности обязательно регистрируйте: они загрязняют сравнение.</p>'+(canStart?'<button class="primary" id="description-experiment-start" type="button">Проверить назначения и запустить</button>':"")+(canClose?'<button class="copy" id="description-experiment-close" type="button">Закрыть период</button><div class="field" style="margin-top:12px"><label>Объявление с изменившимися условиями</label><select id="description-confounder-listing">'+e.plan.assignments.map(a=>'<option value="'+esc(a.listingId)+'">'+esc(a.listingId)+'</option>').join("")+'</select></div><div class="twocol"><div class="field"><label>Что изменилось</label><select id="description-confounder-type"><option value="PRICE">Цена</option><option value="PHOTOS">Фотографии</option><option value="PROMOTION">Продвижение</option><option value="AVAILABILITY">Доступность</option><option value="OTHER">Другое</option></select></div><div class="field"><label>Описание изменения</label><input id="description-confounder-details" maxlength="1000" placeholder="Например, цена снижена на 200 000 ₽"></div></div><button class="copy" id="description-confounder-save" type="button">Зафиксировать смешивающий фактор</button>':"")+'<details open><summary>Назначения и периоды использования</summary><table><thead><tr><th>Группа</th><th>Объявление</th><th>Версия</th><th>Период</th><th>Проверка</th></tr></thead><tbody>'+rows+'</tbody></table></details><details><summary>Исходные условия</summary><ul>'+e.plan.assignments.map(a=>'<li>'+esc(a.listingId)+' · '+esc(JSON.stringify(a.baseline))+'</li>').join("")+'</ul></details><details><summary>Журнал событий</summary><ul>'+(d.events||[]).map(v=>'<li>'+esc(v.eventType)+' · '+esc(v.listingId||"эксперимент")+' · '+esc(new Date(v.occurredAt).toLocaleString("ru-RU"))+' · '+esc(JSON.stringify(v.payload))+'</li>').join("")+'</ul></details></article>';
  const start=document.getElementById("description-experiment-start");if(start)start.addEventListener("click",async()=>{start.disabled=true;try{const sr=await fetch("/api/description-experiments/"+encodeURIComponent(id)+"/start",{method:"POST"}),sd=await sr.json();if(!sr.ok)throw new Error(sd.error||"Не удалось запустить");descriptionExperimentStatus.textContent="Эксперимент запущен после сверки активных версий.";await refreshDescriptionExperiments();await loadDescriptionExperiment(id);}catch(err){descriptionExperimentStatus.textContent=err.message;start.disabled=false;}});
  const close=document.getElementById("description-experiment-close");if(close)close.addEventListener("click",async()=>{close.disabled=true;try{const cr=await fetch("/api/description-experiments/"+encodeURIComponent(id)+"/close",{method:"POST"}),cd=await cr.json();if(!cr.ok)throw new Error(cd.error||"Не удалось закрыть период");await refreshDescriptionExperiments();await loadDescriptionExperiment(id);}catch(err){descriptionExperimentStatus.textContent=err.message;close.disabled=false;}});
  const save=document.getElementById("description-confounder-save");if(save)save.addEventListener("click",async()=>{save.disabled=true;try{const cr=await fetch("/api/description-experiments/"+encodeURIComponent(id)+"/confounders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({listingId:document.getElementById("description-confounder-listing").value,type:document.getElementById("description-confounder-type").value,details:document.getElementById("description-confounder-details").value})}),cd=await cr.json();if(!cr.ok)throw new Error(cd.error||"Не удалось записать изменение");descriptionExperimentStatus.textContent="Изменение записано. Сравнение помечено как CONTAMINATED.";await refreshDescriptionExperiments();await loadDescriptionExperiment(id);}catch(err){descriptionExperimentStatus.textContent=err.message;save.disabled=false;}});
 }catch(e){descriptionExperimentDetail.textContent=e.message;}
}
descriptionExperimentEvaluate.addEventListener("click",async()=>{
 if(!selectedDescriptionExperimentId){descriptionExperimentStatus.textContent="Сначала откройте эксперимент.";return;}
 descriptionExperimentEvaluate.disabled=true;descriptionExperimentEvaluation.innerHTML="";
 try{const snapshots=JSON.parse(descriptionExperimentSnapshots.value);if(!Array.isArray(snapshots))throw new Error("Снимки метрик должны быть JSON-массивом");
  const r=await fetch("/api/description-experiments/"+encodeURIComponent(selectedDescriptionExperimentId)+"/evaluate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({snapshots})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось оценить эксперимент");
  const e=d.evaluation,fmt=v=>v===null||v===undefined?"н/д":(v*100).toFixed(2)+"%";
  descriptionExperimentEvaluation.innerHTML='<article class="photo-card"><strong>Результат: '+esc(e.status)+'</strong><p class="photo-feedback">Вывод о причинности: '+esc(e.causalConclusion)+' · метрика: просмотры → контакты · причина статуса: '+esc((e.reasons||[]).join("; ")||"нет") +'</p><div class="photo-grid"><div><b>Контроль</b><p class="photo-feedback">Объявлений: '+e.control.listings+' · просмотров: '+e.control.views+' · контактов: '+e.control.contacts+' · конверсия: '+fmt(e.control.rate)+' · квалифицированных лидов: '+(e.control.qualifiedLeads??"н/д")+'</p></div><div><b>Вариант</b><p class="photo-feedback">Объявлений: '+e.variant.listings+' · просмотров: '+e.variant.views+' · контактов: '+e.variant.contacts+' · конверсия: '+fmt(e.variant.rate)+' · квалифицированных лидов: '+(e.variant.qualifiedLeads??"н/д")+'</p></div></div><p class="photo-feedback">Происхождение метрик: '+esc(e.sourceProvenance.classification)+' · только ссылка: '+e.sourceProvenance.referenceOnlyCount+' · заявлен хеш файла: '+e.sourceProvenance.artifactHashDeclaredCount+' · байты файла проверены: '+e.sourceProvenance.artifactBytesVerifiedCount+' · источник аутентифицирован: НЕТ</p><p class="photo-feedback">Сопоставимых пар: '+e.matchedPairs+' · средняя парная разница: '+(e.meanPairedLiftPercentagePoints===null?"н/д":e.meanPairedLiftPercentagePoints.toFixed(2)+" п.п.")+' · медианная: '+(e.medianPairedLiftPercentagePoints===null?"н/д":e.medianPairedLiftPercentagePoints.toFixed(2)+" п.п.")+'</p><p class="photo-feedback">Это описательное наблюдение, не победитель и не доказательство причинного эффекта.</p><ul>'+e.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></article>';
  descriptionExperimentStatus.textContent="Оценка и исходные снимки сохранены в неизменяемой истории. Статус: "+e.status+".";await loadDescriptionEvaluationHistory(selectedDescriptionExperimentId);
 }catch(e){descriptionExperimentEvaluation.innerHTML='<article class="photo-card"><strong>NOT_EVALUABLE / ошибка проверки</strong><p class="photo-feedback">'+esc(e.message)+'</p></article>';descriptionExperimentStatus.textContent=e.message;}finally{descriptionExperimentEvaluate.disabled=false;}
});
descriptionExperimentRefresh.addEventListener("click",refreshDescriptionExperiments);
descriptionExperimentCreate.addEventListener("click",async()=>{
 descriptionExperimentCreate.disabled=true;
 try{const candidates=JSON.parse(descriptionExperimentCandidates.value);if(!Array.isArray(candidates))throw new Error("Кандидаты должны быть JSON-массивом");
  const r=await fetch("/api/description-experiments/plan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({experimentId:descriptionExperimentId.value.trim(),seed:descriptionExperimentSeed.value.trim(),candidates})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось создать план");descriptionExperimentStatus.textContent="План сохранён. Проверьте и вручную примените назначения.";await refreshDescriptionExperiments();await loadDescriptionExperiment(d.experiment.id);
 }catch(e){descriptionExperimentStatus.textContent=e.message;}finally{descriptionExperimentCreate.disabled=false;}
});
async function refreshObjects(){try{const r=await fetch("/api/objects");const d=await r.json();savedObjects.innerHTML='<option value="">Выберите сохранённый объект</option>'+(d.objects||[]).map(o=>'<option value="'+esc(o.id)+'">'+esc(o.label)+' · '+o.versionsCount+' верс.</option>').join("");historyStatus.textContent=d.enabled?"История сохраняется автоматически. Выберите объект, чтобы открыть все версии.":"История отключена: настройте DATABASE_URL и примените миграции.";}catch{historyStatus.textContent="Не удалось загрузить историю объектов.";}}
function wireCardActions(){cards.querySelectorAll("[data-copy]").forEach(btn=>btn.addEventListener("click",()=>{const card=btn.closest(".result");navigator.clipboard.writeText(card.querySelector("input").value+"\n\n"+card.querySelector("textarea").value).then(()=>btn.textContent="Скопировано").catch(()=>btn.textContent="Не удалось скопировать");}));cards.querySelectorAll("[data-save]").forEach(btn=>btn.addEventListener("click",async()=>{const card=btn.closest(".result");btn.disabled=true;try{const r=await fetch("/api/versions/"+encodeURIComponent(card.dataset.versionId),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:card.querySelector("input").value,description:card.querySelector("textarea").value})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось сохранить");card.dataset.versionId=d.versionId;btn.textContent="Сохранено новой версией";card.querySelector(".verdict").textContent="REVIEW";}catch(e){btn.textContent=e.message;}finally{btn.disabled=false;}}));}
function renderVersions(versions){activeHistory=versions;cards.innerHTML=versions.map(v=>'<article class="result" data-version-id="'+esc(v.id)+'"><div class="result-top"><span class="angle">'+esc(v.angle||"СОХРАНЁННАЯ ВЕРСИЯ")+'</span><span class="verdict '+(v.selected?"":"review")+'">'+(v.selected?"ВЫБРАННЫЙ ВАРИАНТ":esc(v.complianceStatus))+'</span></div><input aria-label="Заголовок" value="'+esc(v.title)+'"><textarea aria-label="Описание">'+esc(v.description)+'</textarea><div class="result-actions"><button class="copy" type="button" data-copy>Копировать текст</button><button class="copy" type="button" data-save>Сохранить правки</button><button class="copy" type="button" data-select>Выбрать основной</button><button class="copy" type="button" data-assign>Зафиксировать применение</button></div><div class="facts">Сохранено: '+esc(new Date(v.createdAt).toLocaleString("ru-RU"))+'</div></article>').join("");comparePanel.style.display=versions.length>1?"block":"none";const opts=versions.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.angle||"Вариант")+" · "+esc(new Date(v.createdAt).toLocaleString("ru-RU"))+(v.selected?" · выбран":"")+'</option>').join("");compareA.innerHTML=opts;compareB.innerHTML=opts;if(versions.length>1)compareB.selectedIndex=1;wireCardActions();wireAssignmentButtons();cards.querySelectorAll("[data-select]").forEach(btn=>btn.addEventListener("click",async()=>{const id=btn.closest(".result").dataset.versionId;btn.disabled=true;try{const r=await fetch("/api/objects/"+encodeURIComponent(savedObjects.value)+"/versions/"+encodeURIComponent(id)+"/select",{method:"POST"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось выбрать вариант");historyStatus.textContent="Основной вариант сохранён. После появления метрик его можно будет связать с результатами объявления.";const refreshed=await fetch("/api/objects/"+encodeURIComponent(savedObjects.value)+"/versions");const data=await refreshed.json();renderVersions(data.versions||[]);}catch(e){notice.textContent=e.message;notice.style.display="block";}finally{btn.disabled=false;}}));}
function diffParts(a,b){let start=0;while(start<a.length&&start<b.length&&a[start]===b[start])start++;let endA=a.length,endB=b.length;while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}return {before:a.slice(start,endA),after:b.slice(start,endB),prefix:a.slice(0,start),suffix:a.slice(endA)};}
function compareVersions(){const a=activeHistory.find(v=>v.id===compareA.value),b=activeHistory.find(v=>v.id===compareB.value);if(!a||!b||a.id===b.id){compareOutput.innerHTML="<p>Выберите два разных варианта.</p>";return;}const fields=[["Заголовок",a.title,b.title],["Описание",a.description,b.description]];compareOutput.innerHTML=fields.map(([label,left,right])=>{const d=diffParts(left,right);return '<article class="photo-card"><strong>'+label+'</strong><p class="photo-feedback"><b>Общее:</b> '+esc(d.prefix)+(d.suffix?" … "+esc(d.suffix):"")+'</p><p class="photo-feedback"><span style="color:#a33d35">Удалено из A: '+esc(d.before||"—")+'</span></p><p class="photo-feedback"><span style="color:#28734a">Добавлено в B: '+esc(d.after||"—")+'</span></p></article>';}).join("");}
compareNow.addEventListener("click",compareVersions);

async function loadListingsForObject(propertyId){assignmentPanel.style.display="block";assignmentListing.innerHTML='<option value="">Загрузка объявлений…</option>';assignmentPerformance.innerHTML="";try{const r=await fetch("/api/objects/"+encodeURIComponent(propertyId)+"/listings");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить объявления");assignmentListing.innerHTML='<option value="">Выберите объявление Avito</option>'+(d.listings||[]).map(l=>'<option value="'+esc(l.id)+'">'+esc(l.externalItemId?"ID "+l.externalItemId:"Без внешнего ID")+" · "+esc(l.state)+'</option>').join("");if(!d.listings?.length){assignmentStatus.textContent="У этого объекта пока нет записей объявлений Avito. После создания объявления оно появится здесь.";}else{assignmentStatus.textContent="Зафиксируйте версию после подтверждения её фактического размещения на Avito.";}}catch(e){assignmentListing.innerHTML='<option value="">Ошибка загрузки</option>';assignmentStatus.textContent=e.message;}}
function fmtMetric(value){return value===undefined||value===null?"нет данных":Number(value).toLocaleString("ru-RU");}
async function loadContentPerformance(){const listingId=assignmentListing.value;if(!listingId){assignmentPerformance.innerHTML="";return;}try{const r=await fetch("/api/listings/"+encodeURIComponent(listingId)+"/content-performance");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить результаты");const rows=d.assignments||[];assignmentPerformance.innerHTML=rows.map(a=>'<article class="photo-card"><strong>'+esc(a.title)+'</strong><p class="photo-feedback">Период: '+esc(new Date(a.startsAt).toLocaleString("ru-RU"))+' — '+esc(a.endsAt?new Date(a.endsAt).toLocaleString("ru-RU"):"сейчас")+'</p><p class="photo-feedback">Периодов статистики Avito: '+fmtMetric(a.eligibleMetricWindows)+' · исключено пограничных: '+fmtMetric(a.excludedBoundaryWindows)+'</p><p class="photo-feedback">Просмотры: '+fmtMetric(a.views)+' · контакты Avito: '+fmtMetric(a.contacts)+' · конверсия: '+(a.viewToContactRate===undefined?"недостаточно данных":(a.viewToContactRate*100).toFixed(2).replace(".",",")+"%")+'</p><p class="photo-feedback">Показы: '+fmtMetric(a.impressions)+' · расходы: '+(a.spendKopecks===undefined?"нет данных":(a.spendKopecks/100).toLocaleString("ru-RU")+" ₽")+'</p><p class="photo-feedback">CRM: '+(a.crmEvents===undefined?"данные не подключены":"контакты "+fmtMetric(a.crmContacts)+" · квалифицированные "+fmtMetric(a.qualifiedLeads)+" · ответы с замером "+fmtMetric(a.respondedContacts)+(a.avgFirstResponseSeconds===undefined?"":" · среднее время ответа "+Math.round(a.avgFirstResponseSeconds/60)+" мин")+(a.responseCoverage===undefined?"":" · покрытие "+(a.responseCoverage*100).toFixed(0)+"%"))+'</p></article>').join("")||'<p class="muted">Для этого объявления ещё нет зафиксированных периодов контента.</p>';}catch(e){assignmentStatus.textContent=e.message;}}
assignmentListing.addEventListener("change",loadContentPerformance);
function wireAssignmentButtons(){cards.querySelectorAll("[data-assign]").forEach(btn=>btn.addEventListener("click",async()=>{const propertyId=savedObjects.value,listingId=assignmentListing.value,versionId=btn.closest(".result").dataset.versionId;if(!propertyId||!listingId){assignmentStatus.textContent="Сначала выберите сохранённый объект и объявление Avito.";return;}btn.disabled=true;try{const r=await fetch("/api/objects/"+encodeURIComponent(propertyId)+"/listings/"+encodeURIComponent(listingId)+"/versions/"+encodeURIComponent(versionId)+"/assign",{method:"POST"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось зафиксировать версию");assignmentStatus.textContent=d.alreadyActive?"Эта версия уже отмечена как действующая.":"Зафиксировано начало использования версии: "+new Date(d.startsAt).toLocaleString("ru-RU")+". Само объявление на Avito не изменялось.";await loadContentPerformance();}catch(e){assignmentStatus.textContent=e.message;}finally{btn.disabled=false;}}));}

const competitorForm=document.getElementById("competitor-form"),competitorSubmit=document.getElementById("competitor-submit"),competitorStatus=document.getElementById("competitor-status"),competitorList=document.getElementById("competitor-list");
const competitorReportButton=document.getElementById("competitor-report-button"),competitorReport=document.getElementById("competitor-report");
competitorReportButton.addEventListener("click",async()=>{competitorReportButton.disabled=true;competitorReportButton.textContent="Анализируем…";competitorReport.textContent="Формируем сопоставимые группы…";try{const r=await fetch("/api/competitors/report");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось сформировать отчёт");if(!d.cohorts.length&&!(d.marketContent||[]).length&&!(d.titlePerformance||[]).length){competitorReport.innerHTML='<p class="muted">Пока нет достаточных данных. Добавьте объявления с городом, типом недвижимости и количеством комнат.</p>';return;}competitorReport.innerHTML=d.cohorts.map(c=>{const i=c.insight;const labels={strong:"выше медианы",weak:"ниже медианы",unknown:"нет данных"};return '<article class="photo-card"><h3>'+esc(i.segment)+'</h3><p class="photo-feedback">В выборке: '+i.sampleSize+' · уверенность: '+(i.confidence==="moderate"?"умеренная":"низкая")+'</p><p class="photo-feedback">Видимость: '+i.assessed.filter(x=>x.visibility==="strong").length+' сильных · '+i.assessed.filter(x=>x.visibility==="weak").length+' слабых · '+i.assessed.filter(x=>x.visibility==="unknown").length+' без замера</p><p class="photo-feedback">Популярность: '+(i.assessed.some(x=>x.popularity!=="unknown")?"есть подтверждённые данные просмотров":"данных о просмотрах нет") +'</p><p class="photo-feedback">Конверсия: '+(i.assessed.some(x=>x.conversionRate!==null)?"доступна только для объявлений с подтверждёнными просмотрами и контактами":"не рассчитывается — метрики не предоставлены") +'</p><strong>Рекомендации для проверки</strong><ul>'+i.recommendations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><strong>Ограничения</strong><ul>'+i.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><details><summary>Оценки объявлений в группе</summary>'+i.assessed.map(a=>'<p class="photo-feedback">ID '+esc(a.id)+' · видимость: '+labels[a.visibility]+' · популярность: '+labels[a.popularity]+' · '+(a.conversionRate===null?"конверсия неизвестна":"контакты/просмотры: "+(a.conversionRate*100).toFixed(2)+"%") +'</p>').join("")+'</details></article>';}).join("")+(d.photoReports||[]).map(p=>'<article class="photo-card"><h3>Визуальные паттерны конкурентов · '+esc(p.segment)+'</h3><p class="photo-feedback">Объявлений: '+p.listings+' · с разобранными галереями: '+p.listingsWithPhotos+' · с замером позиции: '+p.listingsWithPosition+' · с площадью и ценой: '+p.listingsWithAreaAndPrice+'</p><p class="photo-feedback">Период: '+(p.observationPeriod.start?new Date(p.observationPeriod.start).toLocaleDateString("ru-RU"):"неизвестен")+' — '+(p.observationPeriod.end?new Date(p.observationPeriod.end).toLocaleDateString("ru-RU"):"неизвестен")+' · '+(p.observationPeriod.aligned?"не более 30 дней":"период не выровнен")+(p.observationPeriod.photoCaptureAligned?" · фото и позиция зафиксированы в пределах 24 часов":" · фото и позиция по времени не совпадают")+'</p><p class="photo-feedback">'+(p.evidence==="REPEATED_OBSERVATION"?"Есть повторяющиеся визуальные наблюдения для сравнения групп видимости.":"Данных недостаточно для надёжного сравнения обложек и порядка фотографий.")+'</p>'+(p.groups||[]).map(g=>'<strong>'+(g.label==="HIGHER_OBSERVED_VISIBILITY"?"Объявления с более высокой наблюдаемой позицией":"Объявления с более низкой наблюдаемой позицией")+' · '+g.listings+'</strong><p class="photo-feedback">Типы обложек: '+g.coverScenes.map(x=>esc(x.scene)+" "+x.listings+"/"+g.listings+" ("+Math.round(x.share*100)+"%)").join(" · ")+'</p><p class="photo-feedback">Первые позиции: '+g.firstFiveSequence.map(x=>x.position+". "+esc(x.scene)+" "+x.listings+"/"+g.listings).join(" · ")+'</p><p class="photo-feedback">Средняя визуальная оценка качества обложки: '+(g.averageQuality===null?"нет данных":Math.round(g.averageQuality*100)+"%")+' (не CTR)</p>').join("")+'<strong>Ограничения</strong><ul>'+p.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></article>').join("")+(d.marketContent||[]).map(m=>'<article class="photo-card"><h3>Паттерны описаний · '+esc(m.segment)+'</h3><p class="photo-feedback">Уникальных объявлений: '+m.uniqueListings+' · заголовки доступны: '+m.titleAvailableListings+' · описания доступны: '+m.descriptionAvailableListings+' · статус: '+(m.evidence==="REPEATED_OBSERVATION"?"повторяющиеся наблюдения":"данных недостаточно")+'</p><p class="photo-feedback">Когорта: '+esc(m.cohortDimensions.city)+' · '+esc(m.cohortDimensions.propertyType)+' · '+m.cohortDimensions.rooms+' комн. · район: '+esc(m.cohortDimensions.district)+' · площадь: '+esc(m.cohortDimensions.areaBand)+' · цена/м²: '+esc(m.cohortDimensions.pricePerSqmBand)+' · запрос: '+esc(m.cohortDimensions.searchQuery)+'</p><p class="photo-feedback">Период наблюдений: '+(m.observationPeriod.start?new Date(m.observationPeriod.start).toLocaleDateString("ru-RU"):"неизвестен")+' — '+(m.observationPeriod.end?new Date(m.observationPeriod.end).toLocaleDateString("ru-RU"):"неизвестен")+' · '+(m.observationPeriod.aligned?"сопоставимый (до 30 дней)":"не подтверждён / более 30 дней")+'</p><strong>Конструкции заголовков</strong><ul>'+m.titlePatterns.map(p=>'<li>'+esc(p.label)+': '+p.listings+'/'+p.denominator+' ('+(p.prevalence*100).toFixed(0)+'%) · '+(p.evidence==="REPEATED_OBSERVATION"?"повторяется":"недостаточно данных")+'</li>').join("")+'</ul><strong>Структура и приёмы описаний</strong><ul>'+m.descriptionPatterns.map(p=>'<li>'+esc(p.label)+': '+p.listings+'/'+p.denominator+' ('+(p.prevalence*100).toFixed(0)+'%) · '+(p.evidence==="REPEATED_OBSERVATION"?"повторяется":"недостаточно данных")+'</li>').join("")+'</ul><strong>Качество аргументации · эвристическая оценка</strong><p class="photo-feedback">Оценено описаний: '+m.descriptionQuality.assessedListings+' · статус: '+(m.descriptionQuality.evidence==="REPEATED_OBSERVATION"?"достаточная выборка для повторяющихся текстовых сигналов":"данных недостаточно")+'</p><p class="photo-feedback">Конкретика: высокая '+m.descriptionQuality.specificity.high+' · средняя '+m.descriptionQuality.specificity.medium+' · низкая '+m.descriptionQuality.specificity.low+'.</p><p class="photo-feedback">Связка характеристики с практической ценностью в одном предложении: '+m.descriptionQuality.argumentation.factToValueBridge+' · польза без конкретной опоры: '+m.descriptionQuality.argumentation.benefitWithoutConcreteAnchor+' · не обнаружена: '+m.descriptionQuality.argumentation.notDetected+'.</p><p class="photo-feedback">CTA: конкретный '+m.descriptionQuality.cta.specific+' · общий '+m.descriptionQuality.cta.generic+' · отсутствует '+m.descriptionQuality.cta.missing+'. Маркеры общих оценочных обещаний: '+m.descriptionQuality.genericClaimMarkers+'.</p><p class="photo-feedback">Метод: '+esc(m.descriptionQuality.method)+'. Достоверность фактов конкурента: '+esc(m.descriptionQuality.factualTruthfulness)+'.</p><ul>'+m.descriptionQuality.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><strong>Часто встречающиеся фразы (только наблюдение)</strong><ul>'+m.recurringTitlePhrases.map(p=>'<li>'+esc(p.label)+' · '+p.listings+'/'+p.denominator+' объявлений</li>').join("")+'</ul><p class="photo-feedback">Частота не доказывает эффективность и не означает, что фразу нужно копировать. Все паттерны имеют класс FREQUENCY_ONLY.</p><p class="photo-feedback">Фото: медианное количество '+(m.photoEvidence.medianPhotoCount===null?"нет данных":m.photoEvidence.medianPhotoCount)+'. Порядок и визуальные характеристики фото конкурентов не собираются.</p><strong>Ограничения</strong><ul>'+m.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></article>').join("")+(d.titlePerformance||[]).map(t=>'<article class="photo-card"><h3>Эффективность заголовков · '+esc(t.segment)+'</h3><p class="photo-feedback">Уникальных объявлений: '+t.uniqueListings+' · с проверенными метриками: '+t.verifiedMetricListings+' · статус: '+(t.status==="OBSERVATIONAL"?"есть наблюдательные данные":"данных недостаточно")+'</p><p class="photo-feedback">CTR (просмотры / показы), просмотры в день и контакты / просмотры — разные этапы воронки, они оцениваются отдельно.</p><table><thead><tr><th>Конструкция заголовка</th><th>CTR с ней</th><th>CTR без неё</th><th>Статус</th></tr></thead><tbody>'+t.features.map(f=>'<tr><td>'+esc(f.label)+'</td><td>'+(f.medianCtrWith===null?"н/д":(f.medianCtrWith*100).toFixed(2)+"%")+'</td><td>'+(f.medianCtrWithout===null?"н/д":(f.medianCtrWithout*100).toFixed(2)+"%")+'</td><td>'+(f.evidence==="OBSERVATIONAL"?"наблюдение":"недостаточно данных")+'</td></tr>').join("")+'</tbody></table><strong>Ограничения</strong><ul>'+t.overallLimitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></article>').join("");}catch(e){competitorReport.textContent=e.message;}finally{competitorReportButton.disabled=false;competitorReportButton.textContent="Сформировать сравнительный отчёт";}});
async function refreshCompetitors(){
 try{
  const r=await fetch("/api/competitors"),d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить наблюдения");
  competitorList.innerHTML=(d.items||[]).map(x=>'<article class="photo-card"><strong>'+esc(x.title||("Объявление "+x.externalItemId))+'</strong><p class="photo-feedback">'+esc([x.city,x.district,x.rooms==null?"":x.rooms+" комн.",x.areaSqm==null?"":x.areaSqm+" м²"].filter(Boolean).join(" · "))+'</p><p class="photo-feedback">Цена: '+(x.priceRub==null?"нет данных":Number(x.priceRub).toLocaleString("ru-RU")+" ₽")+' · Фото: '+(x.photoCount==null?"нет данных":x.photoCount)+' · Позиция: '+(x.searchPosition==null?"не замерялась":x.searchPosition)+'</p><p class="photo-feedback">Последнее наблюдение: '+esc(new Date(x.lastObservedAt).toLocaleString("ru-RU"))+' · качество данных: '+esc(x.captureQuality)+'</p><p class="photo-feedback">Просмотры/контакты: '+(x.metricsObserved?"получены из источника":"не предоставлены — не оцениваются")+'</p><div class="photo-upload"><a href="'+esc(x.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Открыть объявление</a><button class="copy" type="button" data-competitor-history="'+esc(x.id)+'">История</button></div><div class="field"><label>Выбрать отдельные фотографии</label><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple data-competitor-photos="'+esc(x.id)+'"></div><div class="field"><label>Или выбрать папку с галереей</label><input type="file" webkitdirectory directory multiple accept="image/jpeg,image/png,image/webp,image/gif" data-competitor-folder="'+esc(x.id)+'"></div><button class="copy" type="button" data-competitor-upload="'+esc(x.id)+'" data-snapshot-id="'+esc(x.snapshotId)+'">Разобрать галерею конкурента</button><p class="photo-feedback" id="competitor-photo-status-'+esc(x.id)+'">Фото отправляются в настроенную Vision-модель OpenAI; в нашей БД сохраняются только признаки и порядок кадров, не оригиналы.</p><div id="competitor-history-'+esc(x.id)+'"></div></article>').join("")||'<p class="muted">Пока нет сохранённых объявлений конкурентов.</p>';
  competitorList.querySelectorAll("[data-competitor-history]").forEach(b=>b.addEventListener("click",()=>loadCompetitorHistory(b.dataset.competitorHistory)));
  competitorList.querySelectorAll("[data-competitor-upload]").forEach(button=>button.addEventListener("click",async()=>{
   const id=button.dataset.competitorUpload,snapshotId=button.dataset.snapshotId,input=competitorList.querySelector('[data-competitor-photos="'+id+'"]'),folder=competitorList.querySelector('[data-competitor-folder="'+id+'"]'),status=document.getElementById("competitor-photo-status-"+id);
   const files=Array.from(folder?.files?.length?folder.files:input?.files||[]);if(!files.length){status.textContent="Сначала выберите фотографии или папку с галереей.";return;}
   if(files.length>40){status.textContent="Можно загрузить не более 40 фотографий.";return;}
   if(files.some(file=>file.size<=0||file.size>4*1024*1024)){status.textContent="Каждый файл должен быть не более 4 МБ.";return;}
   if(files.some(file=>!/^image\/(jpeg|png|webp|gif)$/i.test(file.type))){status.textContent="Поддерживаются JPEG, PNG, WEBP и GIF.";return;}
   if(files.some(file=>file.webkitRelativePath))files.sort((a,b)=>a.webkitRelativePath.localeCompare(b.webkitRelativePath,"ru",{numeric:true}));
   button.disabled=true;button.textContent="Анализируем галерею…";status.textContent="Порядок выбранных файлов фиксируется; анализируем изображения без сохранения оригиналов.";
   try{
    const descriptors=[];
    for(let offset=0;offset<files.length;offset+=4){
     const batch=files.slice(offset,offset+4);
     const photos=await Promise.all(batch.map((file,index)=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({name:file.name,dataUrl:reader.result,position:offset+index+1});reader.onerror=()=>reject(new Error("Не удалось прочитать "+file.name));reader.readAsDataURL(file)})));
     const response=await fetch("/api/competitors/"+encodeURIComponent(id)+"/photos/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({snapshotId,photos})});
     const result=await response.json();if(!response.ok)throw new Error(result.error||"Не удалось проанализировать галерею");
     descriptors.push(...result.assessments);status.textContent="Распознано "+descriptors.length+" из "+files.length+" фотографий…";
    }
    const saved=await fetch("/api/competitors/"+encodeURIComponent(id)+"/photos",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({snapshotId,photos:descriptors})});
    const savedResult=await saved.json();if(!saved.ok)throw new Error(savedResult.error||"Не удалось сохранить визуальные признаки");
    status.textContent="Сохранено "+savedResult.saved+" описаний фотографий. Оригиналы изображений не сохранялись.";
    button.textContent="Галерея разобрана";button.disabled=true;
   }catch(error){status.textContent=error instanceof Error?error.message:"Ошибка анализа";button.disabled=false;button.textContent="Повторить разбор галереи";}
  }));
 }catch(e){competitorStatus.textContent=e.message;}
}
async function loadCompetitorHistory(id){const target=document.getElementById("competitor-history-"+id);if(!target)return;target.textContent="Загружаем историю…";try{const r=await fetch("/api/competitors/"+encodeURIComponent(id)+"/history");const d=await r.json();if(!r.ok)throw new Error(d.error||"Ошибка истории");target.innerHTML=(d.items||[]).map(x=>'<p class="photo-feedback">'+esc(new Date(x.observedAt).toLocaleString("ru-RU"))+' · '+(x.priceRub==null?"цена не указана":Number(x.priceRub).toLocaleString("ru-RU")+" ₽")+' · '+(x.title?esc(x.title):"без заголовка")+' · '+(x.searchPosition==null?"позиция неизвестна":"позиция "+x.searchPosition)+'</p>').join("")||'<p class="muted">История пока пуста.</p>';}catch(e){target.textContent=e.message;}}
const promotionRankForm=document.getElementById("promotion-rank-form"),promotionRankStatus=document.getElementById("promotion-rank-status"),promotionListingSelect=document.getElementById("promotion-listing-select"),promotionRankSubmit=document.getElementById("promotion-rank-submit"),promotionCostReportButton=document.getElementById("promotion-cost-report-button"),promotionCostReport=document.getElementById("promotion-cost-report"),promotionCpxProbeButton=document.getElementById("promotion-cpx-probe"),promotionCpxProbeStatus=document.getElementById("promotion-cpx-probe-status"),promotionVasProbeButton=document.getElementById("promotion-vas-probe"),promotionVasProbeStatus=document.getElementById("promotion-vas-probe-status"),promotionVasPrices=document.getElementById("promotion-vas-prices");
async function refreshPromotionListings(){try{const r=await fetch("/api/promotion-intelligence/listings");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить объявления");promotionListingSelect.innerHTML='<option value="">Выберите своё объявление</option>'+(d.items||[]).map(x=>'<option value="'+esc(x.id)+'">Avito №'+esc(x.externalItemId)+' · '+esc(x.propertyType)+' · '+x.rooms+' комн. · '+x.areaSqm+' м²</option>').join("");if(!(d.items||[]).length)promotionListingSelect.innerHTML='<option value="">Нет активных объявлений с заполненными характеристиками</option>';}catch(e){promotionListingSelect.innerHTML='<option value="">Не удалось загрузить объявления</option>';promotionRankStatus.textContent=e.message;}}
promotionVasProbeButton.addEventListener("click",async()=>{const listingId=promotionListingSelect.value;if(!listingId){promotionVasProbeStatus.textContent="Сначала выберите своё объявление.";return;}promotionVasProbeButton.disabled=true;promotionVasProbeStatus.textContent="Запрашиваем цены услуг через Avito API. Покупка не выполняется…";promotionVasPrices.innerHTML="";try{const r=await fetch("/api/promotion-intelligence/vas-prices",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({listingId})});const d=await r.json();if(d.status==="DEPENDENCY_MISSING"||d.status==="NOT_CONFIGURED"){promotionVasProbeStatus.textContent=d.error||"Не настроены необходимые подключения.";return;}if(d.status==="UNAVAILABLE"){promotionVasProbeStatus.textContent="Avito не предоставил цены VAS для объявления (HTTP "+d.httpStatus+"). Причина может быть в правах, категории или статусе объявления.";return;}if(!r.ok||d.status!=="AVAILABLE")throw new Error(d.error||"Не удалось получить цены VAS");promotionVasProbeStatus.textContent="Получено цен услуг: "+d.serviceCount+". Снимок сохранён "+new Date(d.fetchedAt).toLocaleString("ru-RU")+". Запрос только читает цены и ничего не покупает.";promotionVasPrices.innerHTML=(d.services||[]).length?d.services.map(x=>'<article class="photo-card"><strong>'+esc(x.slug)+'</strong><div class="photo-feedback">Текущая цена: '+Number(x.priceRub).toLocaleString("ru-RU")+' ₽'+(x.priceOldRub===null?"":' · без скидки: '+Number(x.priceOldRub).toLocaleString("ru-RU")+' ₽')+'</div></article>').join(""):'<p class="muted">Avito вернул пустой список услуг для этого объявления.</p>'+(d.stickers?.length?'<p class="photo-feedback">Доступные значки: '+d.stickers.map(x=>esc(x.title)).join(", ")+'</p>':"");}catch(e){promotionVasProbeStatus.textContent=e.message;}finally{promotionVasProbeButton.disabled=false;}});
promotionCpxProbeButton.addEventListener("click",async()=>{const listingId=promotionListingSelect.value;if(!listingId){promotionCpxProbeStatus.textContent="Сначала выберите своё объявление.";return;}promotionCpxProbeButton.disabled=true;promotionCpxProbeStatus.textContent="Проверяем CPX через Avito API…";try{const r=await fetch("/api/promotion-intelligence/cpx-probe",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({listingId})});const d=await r.json();if(d.status==="DEPENDENCY_MISSING"){promotionCpxProbeStatus.textContent=d.error||"Для проверки не настроена база данных.";return;}if(d.status==="NOT_CONFIGURED"){promotionCpxProbeStatus.textContent="Avito API не подключён: задайте AVITO_CLIENT_ID и AVITO_CLIENT_SECRET на сервере.";return;}if(d.status==="NO_DATA"){promotionCpxProbeStatus.textContent="CPX API ответил, но не вернул параметров продвижения для этого объявления. Доступность CPX для недвижимости пока не подтверждена.";return;}if(d.status==="UNAVAILABLE"){promotionCpxProbeStatus.textContent="Avito не вернул CPX для этого объявления (HTTP "+d.httpStatus+"). Возможны ограничения категории, прав доступа или статуса объявления.";return;}if(!r.ok||d.status!=="AVAILABLE")throw new Error(d.error||"Проверка CPX не удалась");const rub=v=>v==null?"нет данных":(Number(v)/100).toLocaleString("ru-RU")+" ₽";const details=[];if(d.manual)details.push("рекомендованная ставка "+rub(d.manual.recommendedBidKopecks)+"; диапазон "+rub(d.manual.minBidKopecks)+"–"+rub(d.manual.maxBidKopecks));if(d.auto)details.push("диапазон бюджета "+rub(d.auto.minBudgetKopecks)+"–"+rub(d.auto.maxBudgetKopecks));promotionCpxProbeStatus.textContent="CPX отвечает для этого объявления. Тип действия: "+d.actionTypeId+"; режим: "+d.selectedType+". "+details.join(". ")+". Это данные по нашему объявлению, не ставки конкурентов и не гарантия позиции.";}catch(e){promotionCpxProbeStatus.textContent=e.message;}finally{promotionCpxProbeButton.disabled=false;}});
promotionRankForm.addEventListener("submit",async e=>{e.preventDefault();promotionRankSubmit.disabled=true;promotionRankSubmit.textContent="Сохраняем…";promotionRankStatus.textContent="";try{const data=Object.fromEntries(new FormData(promotionRankForm).entries());data.searchPosition=Number(data.searchPosition);if(data.spendRub==="")delete data.spendRub;else data.spendRub=Number(data.spendRub);if(data.avitoQuoteRub==="")delete data.avitoQuoteRub;else data.avitoQuoteRub=Number(data.avitoQuoteRub);const r=await fetch("/api/promotion-intelligence/observations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось сохранить замер");promotionRankStatus.textContent="Замер сохранён. Источник расхода: "+(d.observation.spendSource==="AVITO_STATS"?"статистика Avito API":"ручной ввод по кабинету")+". Обновите отчёт, чтобы увидеть его в выборке.";}catch(e){promotionRankStatus.textContent=e.message;}finally{promotionRankSubmit.disabled=false;promotionRankSubmit.textContent="Сохранить замер";}});
promotionCostReportButton.addEventListener("click",async()=>{promotionCostReportButton.disabled=true;promotionCostReportButton.textContent="Считаем…";promotionCostReport.textContent="Проверяем накопленные наблюдения…";try{const r=await fetch("/api/promotion-intelligence/report");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось построить отчёт");if(!d.reports.length&&!(d.profitabilityRanking?.rows||[]).length&&!(d.decisions||[]).length){promotionCostReport.innerHTML='<p class="muted">Пока нет замеров и финансовых данных. Синхронизируйте статистику Avito и CRM, чтобы получить ранжирование по подтверждённой прибыльности.</p>';return;}const ranking=d.profitabilityRanking;const rankingRub=v=>v===null||v===undefined?"нет данных":(Number(v)/100).toLocaleString("ru-RU",{maximumFractionDigits:2})+" ₽";const rankingHtml='<h3 style="margin:4px 0 10px">Рейтинг объявлений · прибыль на вложенный рубль</h3><p class="photo-feedback">В рейтинг входят только объявления с FULL_ROMI, положительным фактическим расходом и прямой финансовой атрибуцией зрелой когорты. Историческая ROMI не доказывает, что следующий рубль даст такую же отдачу.</p>'+(ranking?.rows?.length?ranking.rows.map(x=>'<article class="photo-card"><strong>#'+x.rank+' · Avito №'+esc((d.economics||[]).find(y=>y.listingId===x.listingId)?.externalItemId||x.listingId)+'</strong><p class="photo-feedback">ROMI '+(x.romi*100).toFixed(1)+'% · маржа '+rankingRub(x.marginKopecks)+' · расход '+rankingRub(x.spendKopecks)+' · вклад после Avito '+rankingRub(x.netContributionAfterAvitoSpendKopecks)+'</p><p class="photo-feedback">Квалифицированных лидов: '+(x.qualifiedLeads??"нет данных")+' · цена квалифицированного лида: '+rankingRub(x.costPerQualifiedLeadKopecks)+' · сделок: '+(x.deals??"нет данных")+' · цена сделки: '+rankingRub(x.costPerDealKopecks)+'</p></article>').join(""):'<p class="muted">Пока нет объявлений с подтверждённой полной ROMI. Неопределённые данные не превращаются в нулевую прибыль.</p>')+'<p class="photo-feedback">В рейтинге: '+(ranking?.eligibleListings??0)+' · исключено из-за неполных данных: '+(ranking?.excludedListings??0)+'</p>';const advisorHtml='<h3 style="margin:4px 0 10px">AI-оптимизатор: рекомендации по объявлениям</h3>'+((d.decisions||[]).map(x=>{const rub=v=>v===null||v===undefined?"нет данных":Number(v).toLocaleString("ru-RU",{maximumFractionDigits:2})+" ₽";const labels={REVIEW_REDUCTION:"Кандидат на сокращение",SCALE_CANDIDATE:"Кандидат на осторожное увеличение",MAINTAIN:"Сохранить текущий подход",REVIEW_TRACKING:"Проверить сбор статистики",COLLECT_DATA:"Накопить данные"};return '<article class="photo-card"><strong>'+esc(x.label||labels[x.action]||x.action)+'</strong><p class="photo-feedback">Объявление Avito №'+esc(x.externalItemId||x.listingId)+' · окон: '+x.windows+' · уверенность: '+esc(x.confidence)+'</p><p class="photo-feedback">'+esc(x.reason)+'</p><p class="photo-feedback">Расход: '+rub(x.spendRub)+' · показы: '+(x.impressions===null?"нет данных":x.impressions)+' · просмотры: '+(x.views===null?"нет данных":x.views)+' · контакты: '+(x.contacts===null?"нет данных":x.contacts)+' · квалифицированные лиды: '+(x.qualifiedLeads===null?"нет данных":x.qualifiedLeads)+'</p><p class="photo-feedback">Стоимость контакта: '+rub(x.costPerContactRub)+' · стоимость квалифицированного лида: '+rub(x.costPerQualifiedLeadRub)+' · медиана сопоставимых объявлений: '+rub(x.cohortMedianCostPerQualifiedLeadRub)+'</p><p class="photo-feedback">Финансы: '+(x.financial?.status==="FULL_ROMI"?"полный ROMI подтверждён · "+(x.financial.romi*100).toFixed(1)+"% · маржа "+rub(x.financial.marginRub):x.financial?.evidence==="MATURED_ZERO_DEALS"?"зрелая когорта без сделок · ROMI "+(x.financial.romi*100).toFixed(1)+"%":"ROMI не подтверждён · "+(x.financial?.evidence||"нет данных"))+'</p><ul>'+x.limitations.concat(x.financial?.limitations||[]).map(v=>'<li>'+esc(v)+'</li>').join("")+'</ul></article>';}).join("")||'<p class="muted">Нет данных для рекомендаций. Сначала сохраните несколько замеров и синхронизируйте Avito Stats и CRM.</p>')+'<p class="photo-feedback">Это подсказки для проверки человеком. Система не меняет бюджеты и не покупает продвижение.</p>';const portfolio=d.portfolioReadiness;const portfolioHtml=portfolio?'<h3 style="margin:24px 0 10px">Портфель агентства: готовность к перераспределению бюджета</h3><p class="photo-feedback">Объектов: '+portfolio.evaluatedListings+' · положительный подтверждённый ROMI: '+portfolio.positiveFullRomi+' · ROMI не выше нуля: '+portfolio.nonPositiveFullRomi+' · финансовые данные неполные: '+portfolio.incompleteFinancialEvidence+'</p><p class="photo-feedback">'+esc(portfolio.explanation)+'</p>'+(portfolio.historicalLeaders.length?portfolio.historicalLeaders.map(x=>'<article class="photo-card"><strong>Исторический лидер: '+esc(x.listingId)+'</strong><p class="photo-feedback">ROMI '+(x.romi*100).toFixed(1)+'% · маржа '+Number(x.marginRub||0).toLocaleString("ru-RU")+' ₽ · расход '+Number(x.spendRub||0).toLocaleString("ru-RU")+' ₽ · сделок '+(x.deals??"нет данных")+'</p><p class="photo-feedback">'+esc(x.reason)+'</p></article>').join(""):'<p class="muted">Пока нет объявлений с подтверждённым положительным FULL_ROMI.</p>')+'<p class="photo-feedback">Статус распределения: '+esc(portfolio.allocationStatus)+' · исполнимость: отключена.</p>':'<p class="muted">Портфельная экономика пока недоступна.</p>';const dose=d.doseLearning;const doseHtml=dose?'<h3 style="margin:26px 0 10px">История обучения: эксперименты и dose-response</h3><p class="photo-feedback">Всего: '+dose.experimentCount+' · подтверждено: '+dose.validatedCount+' · отклонено: '+dose.rejectedCount+' · недостаточно данных: '+dose.insufficientCount+' · свежих причинных кривых: '+dose.freshCausalCurveCount+'</p>'+(dose.confirmedFindings.length?dose.confirmedFindings.map(x=>'<article class="photo-card"><strong>'+(x.finding==="DIMINISHING_RETURNS"?"Подтверждена убывающая отдача":"Убывающая отдача не подтверждена")+'</strong><p class="photo-feedback">'+esc(x.scopeKey||"Scope не указан")+' · оценка '+new Date(x.validatedAt).toLocaleDateString("ru-RU")+' · актуально до '+(x.staleAfter?new Date(x.staleAfter).toLocaleDateString("ru-RU"):"не указано")+'</p><p class="photo-feedback">'+esc(x.description)+'</p></article>').join(""):'<p class="muted">Пока нет свежих причинных dose-response кривых с достаточными данными и сроком актуальности.</p>')+dose.experiments.slice(0,20).map(x=>'<article class="photo-card"><strong>Эксперимент '+esc(x.experimentId)+'</strong><p class="photo-feedback">'+esc(x.scopeKey||"Scope не указан")+' · '+esc(x.status)+' · объектов '+x.listingCount+' · CONTROL/LOW/MEDIUM/HIGH: '+x.armCounts.CONTROL+'/'+x.armCounts.LOW+'/'+x.armCounts.MEDIUM+'/'+x.armCounts.HIGH+'</p>'+(x.latestEvaluation?'<p class="photo-feedback">Последняя оценка: '+esc(x.latestEvaluation.status)+' · '+esc(x.latestEvaluation.confidence)+' · '+new Date(x.latestEvaluation.evaluatedAt).toLocaleString("ru-RU")+' · причинная пригодность: '+(x.latestEvaluation.causalEligible?"да":"нет")+'</p>'+(x.latestEvaluation.budgetForecast?'<p class="photo-feedback"><strong>Рекомендация по бюджету когорты:</strong> '+(x.latestEvaluation.budgetForecast.recommendedSpendRub===null?"недостаточно данных":Number(x.latestEvaluation.budgetForecast.recommendedSpendRub).toLocaleString("ru-RU")+" ₽")+' · статус '+esc(x.latestEvaluation.budgetForecast.status)+' · '+esc(x.latestEvaluation.budgetForecast.reason)+'</p>'+(x.latestEvaluation.budgetForecast.steps||[]).map((v,i)=>'<p class="photo-feedback">Ступень '+(i+1)+': '+(v.fromSpendKopecks/100).toLocaleString("ru-RU")+' → '+(v.toSpendKopecks/100).toLocaleString("ru-RU")+' ₽ · нижняя граница маржи '+(v.conservativeMarginLowerBoundKopecks/100).toLocaleString("ru-RU")+' ₽ · чистая нижняя маржа '+(v.conservativeNetMarginKopecks/100).toLocaleString("ru-RU")+' ₽ · '+esc(v.decision)+'</p>').join(""):"")+(x.latestEvaluation.segments||[]).map((v,i)=>'<p class="photo-feedback">Шаг '+(i+1)+': '+(v.fromSpendKopecks/100).toLocaleString("ru-RU")+' → '+(v.toSpendKopecks/100).toLocaleString("ru-RU")+' ₽ · +'+Number(v.incrementalImpressions).toLocaleString("ru-RU")+' показов · '+Number(v.impressionsPerRuble).toFixed(2)+' показов/₽ · дополнительная маржа '+(v.incrementalMarginKopecks/100).toLocaleString("ru-RU")+' ₽</p>').join(""):'<p class="photo-feedback">Оценка пока не сохранена.</p>')+'<p class="photo-feedback">Снимков оценки: '+x.history.length+(x.history.length?' · '+x.history.map(h=>new Date(h.evaluatedAt).toLocaleDateString("ru-RU")+' '+h.status).join(' → '):"")+'</p></article>').join("")+'<ul>'+dose.globalLimitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul>':'<p class="muted">История dose-response недоступна: настройте DATABASE_URL и примените миграции.</p>';const queryPerformanceHtml='<h3 style="margin:24px 0 10px">Поисковые запросы: показатели объявлений в окнах наблюдения</h3><p class="photo-feedback">Это показатели объявлений в периодах, когда оператор зафиксировал конкретный запрос, а не метрики, атрибутированные самому запросу. CTR = просмотры / показы; квалификация — только по CRM. Avito и CRM не показывают, какой именно запрос привёл каждый контакт.</p>'+((d.queryPerformance||[]).map(q=>'<article class="photo-card"><strong>'+esc(q.city)+' · «'+esc(q.searchQuery)+'»</strong><p class="photo-feedback">'+esc(q.propertyType)+' · '+q.rooms+' комн. · '+esc(q.placementType)+' · '+esc(q.deviceType)+' · '+esc(q.sortOrder)+' · '+q.uniqueListings+' объявлений · '+q.crmCoveredListings+' с CRM</p><p class="photo-feedback">Показы: '+(q.impressions??"нет данных")+' · просмотры: '+(q.views??"нет данных")+' · CTR: '+(q.ctr===null?"нет данных":(q.ctr*100).toFixed(2)+"%")+' · контакты: '+(q.contacts??"нет данных")+' · контакт/просмотр: '+(q.viewToContactRate===null?"нет данных":(q.viewToContactRate*100).toFixed(2)+"%")+'</p><p class="photo-feedback">CRM-контакты: '+(q.crmContacts===null?"нет данных":q.crmContacts)+' · квалифицированные лиды: '+(q.qualifiedLeads===null?"нет данных":q.qualifiedLeads)+' · CRM-контакт → квалифицированный: '+(q.contactToQualifiedRate===null?"недостаточно CRM-данных":(q.contactToQualifiedRate*100).toFixed(2)+"%")+'</p><p class="photo-feedback">Статус: '+(q.status==="OBSERVATIONAL"?"наблюдательный сигнал":"недостаточно данных")+'</p><ul>'+q.limitations.map(v=>'<li>'+esc(v)+'</li>').join("")+'</ul></article>').join("")||'<p class="muted">Нет сопоставимых поисковых наблюдений с точным окном статистики Avito.</p>');const queryContentHtml = '<h3 style="margin:24px 0 10px">Какая версия контента работает в поисковом контексте</h3><p class="photo-feedback">Сравниваются только версии, назначенные на весь период окна. Это наблюдение по объявлению, а не изолированный причинный эффект запроса.</p>' + ((d.queryContentComparisons || []).map(q => {
  const variants = q.variants.map(v => {
    const ctr = v.ctr === null ? "нет данных" : (v.ctr * 100).toFixed(2) + "%";
    const contactRate = v.viewToContactRate === null ? "нет данных" : (v.viewToContactRate * 100).toFixed(2) + "%";
    const qualified = v.qualifiedLeads === null ? "нет данных" : String(v.qualifiedLeads);
    return '<div style="border-top:1px solid #e7e9e3;padding-top:9px;margin-top:9px"><strong>' +
      esc(v.titlePattern) + ' · ' + esc(v.descriptionPattern) +
      '</strong><p class="photo-feedback">Пример: ' + esc(v.exampleTitle) +
      ' · версий ' + v.contentVersions + ' · объявлений ' + v.uniqueListings +
      ' · CTR ' + ctr + ' · контакт/просмотр ' + contactRate +
      ' · CRM квалифицировано ' + qualified + '</p><p class="photo-feedback">' +
      esc(v.exampleDescriptionOpening) + '</p></div>';
  }).join("");
  return '<article class="photo-card"><strong>' + esc(q.city) + ' · «' + esc(q.searchQuery) +
    '»</strong><p class="photo-feedback">' + esc(q.propertyType) + ' · ' + q.rooms +
    ' комн. · ' + esc(q.placementType) + ' · ' + esc(q.deviceType) + ' · ' +
    esc(q.sortOrder) + ' · ' + (q.status === "OBSERVATIONAL" ? "есть наблюдательный сигнал" : "недостаточно данных") +
    '</p>' + variants + '<ul>' + q.limitations.map(x => '<li>' + esc(x) + '</li>').join("") +
    '</ul></article>';
}).join("") || '<p class="muted">Нет полных периодов статистики, покрытых подтверждённой версией контента.</p>');promotionCostReport.innerHTML=rankingHtml+portfolioHtml+doseHtml+queryPerformanceHtml+queryContentHtml+advisorHtml+d.reports.map(c=>'<article class="photo-card"><h3>'+esc(c.city)+' · '+esc(c.searchQuery)+'</h3><p class="photo-feedback">'+esc(c.propertyType)+' · '+c.rooms+' комн. · '+(c.placementType==="PROMOTED"?"рекламная позиция":c.placementType==="ORGANIC"?"органическая позиция":"тип позиции не определён")+' · '+(c.deviceType==="MOBILE"?"телефон":c.deviceType==="DESKTOP"?"компьютер":"устройство неизвестно")+' · сортировка: '+esc(c.sortOrder)+' · '+(c.searchFilters?"фильтры: "+esc(c.searchFilters):"без дополнительных фильтров")+' · медианная площадь '+c.medianAreaSqm+' м² · '+c.uniqueListings+' объявлений / '+c.sampleSize+' замеров</p>'+c.targets.map(t=>'<div class="photo-feedback"><strong>Топ-'+t.targetPosition+'</strong>: '+(t.spendMedianRub===null?'недостаточно данных':('медиана '+Number(t.spendMedianRub).toLocaleString("ru-RU")+' ₽ · минимум '+Number(t.spendMinRub).toLocaleString("ru-RU")+' ₽ · P75 '+Number(t.spendP75Rub).toLocaleString("ru-RU")+' ₽'))+' · '+t.uniqueListings+' объявлений / '+t.qualifyingObservations+' замеров · уверенность: '+(t.confidence==="MODERATE"?"умеренная":t.confidence==="LOW"?"низкая":"недостаточно данных")+'</div>'+(t.avitoQuoteMedianRub===null?"":'<p class="photo-feedback">Предложение Avito: '+Number(t.avitoQuoteMedianRub).toLocaleString("ru-RU")+' ₽ · фактический расход в этих же замерах: '+(t.actualSpendWithQuoteMedianRub===null?"нет данных":Number(t.actualSpendWithQuoteMedianRub).toLocaleString("ru-RU")+" ₽")+' · отношение: '+(t.quoteToActualRatio===null?"не рассчитывается":t.quoteToActualRatio+"×")+' · замеров с предложением: '+t.quoteObservations+'</p>')).join("")+'<ul>'+c.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><p class="photo-feedback">Последний замер: '+esc(new Date(c.latestObservedAt).toLocaleString("ru-RU"))+'</p></article>').join("")+'<h3 style="margin:24px 0 10px">Единая история: позиция · цены Avito · расходы · результаты</h3>'+((d.integrated||[]).map(x=>{const rub=v=>v===null||v===undefined?"нет данных":Number(v).toLocaleString("ru-RU",{maximumFractionDigits:2})+" ₽";const count=v=>v===null||v===undefined?"нет данных":Number(v).toLocaleString("ru-RU");const vas=Array.isArray(x.vas?.services)?x.vas.services.map(v=>esc(v.slug)+": "+rub(v.priceRub)).join(" · "):"";const cpx=x.cpx?(x.cpx.manualRecommendedBidRub!==null?"ставка "+rub(x.cpx.manualRecommendedBidRub)+" ("+rub(x.cpx.manualMinBidRub)+"–"+rub(x.cpx.manualMaxBidRub)+")": "бюджет "+rub(x.cpx.autoMinBudgetRub)+"–"+rub(x.cpx.autoMaxBudgetRub)):"нет снимка";const crm=x.crm?"CRM: "+count(x.crm.contacts)+" контактов · "+count(x.crm.qualifiedLeads)+" квалифицированных · первый ответ "+(x.crm.avgFirstResponseSeconds===null?"нет данных":Math.round(x.crm.avgFirstResponseSeconds/60)+" мин"):"CRM: нет событий в окне / источник не подтверждён";const fin="маржа по этой строке не рассчитывается: совпадение сделки с периодом расходов не доказывает связь с лидом Avito; нужна зрелая когорта с точным leadSourceRecordId";const stats=x.avitoStats?"Avito: показы "+count(x.avitoStats.impressions)+" · просмотры "+count(x.avitoStats.views)+" · контакты "+count(x.avitoStats.contacts)+" · расход продвижения "+rub(x.avitoStats.promoSpendRub):"Avito Stats: нет точного окна";return '<article class="photo-card"><strong>'+esc(x.city)+' · '+esc(x.searchQuery)+' · позиция '+count(x.searchPosition)+'</strong><p class="photo-feedback">'+esc(x.propertyType)+' · '+count(x.rooms)+' комн. · '+esc(x.placementType)+' · '+esc(x.deviceType)+' · '+esc(x.sortOrder)+' · '+new Date(x.observedAt).toLocaleString("ru-RU")+'</p><p class="photo-feedback">Фактический расход: '+rub(x.spendRub)+' ('+esc(x.spendSource)+') · предложение Avito при замере: '+rub(x.avitoQuoteRub)+'</p><p class="photo-feedback">'+stats+'</p><p class="photo-feedback">'+crm+'</p><p class="photo-feedback">'+fin+'</p><p class="photo-feedback">CPX: '+cpx+(x.cpx?' · снимок '+new Date(x.cpx.fetchedAt).toLocaleString("ru-RU"):"")+'</p><p class="photo-feedback">VAS: '+(vas||"нет снимка или услуги не возвращены")+(x.vas?' · снимок '+new Date(x.vas.fetchedAt).toLocaleString("ru-RU"):"")+'</p></article>';}).join("")||'<p class="muted">Нет сохранённых замеров позиций. После накопления данных здесь появится связанная история по каждому окну расходов.</p>');}catch(e){promotionCostReport.textContent=e.message;}finally{promotionCostReportButton.disabled=false;promotionCostReportButton.textContent="Рассчитать исторические диапазоны";}});

refreshPromotionListings();
competitorForm.addEventListener("submit",async e=>{e.preventDefault();competitorSubmit.disabled=true;competitorSubmit.textContent="Сохраняем…";competitorStatus.textContent="";try{const data=Object.fromEntries(new FormData(competitorForm).entries());const r=await fetch("/api/competitors/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось сохранить наблюдение");competitorStatus.textContent=d.snapshotCreated?"Наблюдение сохранено.":"Данные не изменились — дубликат снимка не создан, время последней проверки обновлено.";refreshCompetitors();}catch(e){competitorStatus.textContent=e.message;}finally{competitorSubmit.disabled=false;competitorSubmit.textContent="Сохранить наблюдение";}});
refreshCompetitors();
refreshTitleExperiments();
refreshDescriptionExperiments();
refreshObjects();
refreshFinancialCenter();
loadHistory.addEventListener("click",async()=>{if(!savedObjects.value)return;loadHistory.disabled=true;try{const id=savedObjects.value;const objectResponse=await fetch("/api/objects/"+encodeURIComponent(id));const objectData=await objectResponse.json();if(!objectResponse.ok)throw new Error(objectData.error||"Ошибка загрузки объекта");for(const [key,value] of Object.entries(objectData.object||{})){const field=form.elements.namedItem(key);if(field&&value!=null)field.value=Array.isArray(value)?value.join("\n"):String(value);}form.elements.namedItem("propertyId").value=id;await loadListingsForObject(id);const r=await fetch("/api/objects/"+encodeURIComponent(id)+"/versions");const d=await r.json();if(!r.ok)throw new Error(d.error||"Ошибка загрузки");renderVersions(d.versions||[]);empty.style.display="none";meta.textContent=(d.versions||[]).length+" сохранённых версий · карточка загружена";}catch(e){notice.textContent=e.message;notice.style.display="block";}finally{loadHistory.disabled=false;}});

photoButton.addEventListener("click",async()=>{
 const files=selectedPhotoFiles;
 photoNotice.style.display="none";photoResults.innerHTML="";
 if(!files.length){photoNotice.textContent="Сначала выберите фотографии или папку.";photoNotice.style.display="block";return}
 photoButton.disabled=true;photoButton.textContent="Анализируем…";
 try{
  let completed=0;
  for(let offset=0;offset<files.length;offset+=4){
   const batch=files.slice(offset,offset+4);
   photoSelectionStatus.textContent="Анализ фотографий: "+completed+" из "+files.length+"…";
   const photos=await Promise.all(batch.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({name:file.webkitRelativePath||file.name,dataUrl:reader.result});reader.onerror=()=>reject(new Error("Не удалось прочитать файл "+file.name));reader.readAsDataURL(file)})));
   const response=await fetch("/api/photo-assess",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({photos})});
   const result=await response.json();if(!response.ok)throw new Error(result.error||"Ошибка анализа фотографий");
   photoResults.insertAdjacentHTML("beforeend",result.assessments.map((item,index)=>{const a=item.assessment;const pct=n=>Math.round(n*100)+"%";return '<article class="photo-card"><img src="'+esc(item.preview)+'" alt="'+esc(item.name)+'"><strong>'+(offset+index+1)+'. '+esc(item.name)+'</strong><div class="photo-score">Общее качество: '+pct(a.qualityScore)+' · Визуальная оценка модели: '+pct(a.attractivenessScore??0)+' (не CTR)'+'</div><p class="photo-feedback">'+esc(a.visualFeedback||"Нет дополнительных рекомендаций")+'</p><p class="photo-feedback">Свет: '+pct(a.brightnessScore)+' · Информативность: '+pct(a.informationScore??0)+' · Загруженность кадра: '+pct(a.clutterScore)+'</p><p class="photo-feedback">Сцена: '+esc(a.scene||"не определена")+' · Текст: '+(a.hasTextOverlay?"есть":"нет")+' · Водяной знак: '+(a.hasWatermark?"есть":"нет")+'</p></article>'}).join(""));
   completed+=batch.length;
  }
  photoSelectionStatus.textContent="Готово: проанализировано "+completed+" из "+files.length+" фотографий. Оценки — предварительный визуальный разбор, не прогноз CTR.";
 }catch(err){photoNotice.textContent=err.message+" Уже обработанные фотографии сохранены на экране.";photoNotice.style.display="block"}
 finally{photoButton.disabled=false;photoButton.textContent="Оценить фотографии"}
});

form.addEventListener("submit",async e=>{e.preventDefault();button.disabled=true;button.textContent="Готовим варианты…";notice.style.display="none";cards.innerHTML="";empty.style.display="none";meta.textContent="AI анализирует объект";
const data=Object.fromEntries(new FormData(form).entries());
if(window.activePassportObjectId)data.propertyPassportId=window.activePassportObjectId;
try{const response=await fetch("/api/draft",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw new Error(result.error||"Не удалось создать варианты");
const cg=result.competitorGuidance;const cgStatus=cg?.status==="MATCHED_EVIDENCE"?"Найдены редакционные гипотезы по точной конкурентной когорте":cg?.status==="INSUFFICIENT_DATA"?"Когорта совпала, но данных недостаточно — гипотезы не передавались":cg?.status==="NO_ACTIONABLE_SIGNAL"?"В сопоставимой выборке нет достаточно выраженных текстовых сигналов":"Сопоставимая конкурентная когорта не найдена — генерация без конкурентных гипотез";const cgHtml=cg?'<article class="photo-card"><h3>Конкурентные редакционные гипотезы</h3><p class="photo-feedback">'+esc(cgStatus)+' · описаний: '+esc(cg.assessedListings)+'</p>'+(cg.matchedCohort?'<p class="photo-feedback">Сегмент: '+esc(cg.matchedCohort.city)+' · '+esc(cg.matchedCohort.propertyType)+' · '+esc(cg.matchedCohort.rooms)+' комн. · '+esc(cg.matchedCohort.district)+' · '+esc(cg.matchedCohort.areaBand)+' · '+esc(cg.matchedCohort.pricePerSqmBand)+' · '+esc(cg.matchedCohort.searchQuery)+'</p>':'')+((cg.items||[]).length?'<ul>'+cg.items.map(x=>'<li><strong>'+esc(x.direction)+'</strong><br>'+esc(x.observation)+' · '+Math.round(x.prevalence*100)+'% ('+x.listings+'/'+x.denominator+')<br>Класс: '+esc(x.observationClass)+' → '+esc(x.evidenceClass)+' · эффект: не измерен<br>'+esc(x.guardrail)+'</li>').join("")+'</ul>':'')+'<p class="photo-feedback">'+esc(cg.limitation||"")+'</p></article>':"";cards.innerHTML=cgHtml+result.variants.map((v,i)=>{const status=v.complianceStatus;const cls=status==="BLOCKED"?"block":status==="REVIEW"||status==="PENDING"?"review":"";const issues=(v.critique?.issues||[]).map(x=>"<li>"+esc(x.message)+"</li>").join("");const facts=(v.usedFacts||[]).join(" · ");const intel=v.critique?.intelligence;const semantic=intel?.semantic;const quality=intel?.quality;const buyerFit=intel?.buyerFit;const intelHtml=intel?'<div class="photo-card" style="margin-top:12px"><strong>Анализ описания · диагностическая оценка '+esc(quality?.score??"н/д")+'/100</strong><p class="photo-feedback">Hook: '+esc(quality?.hook?.type??"н/д")+' · CTA: '+(quality?.cta?.present?"есть":"нет")+' · достоверность: '+esc(intel.factIntegrity?.status??"н/д")+' · неподтверждённые характеристики: '+esc((intel.factIntegrity?.unverifiedDescriptorClaims||[]).join(", ")||"нет")+'</p><p class="photo-feedback">Аудитория: '+esc(buyerFit?.segment??"н/д")+' · аргументы в тексте: '+esc((buyerFit?.expressedFactKeys||[]).join(", ")||"не обнаружены")+' · подтверждённые, но не раскрытые: '+esc((buyerFit?.notExpressedFactKeys||[]).join(", ")||"нет")+'</p><p class="photo-feedback">'+esc(buyerFit?.limitation??"")+'</p>'+((buyerFit?.argumentHypotheses||[]).length?'<ul class="issues">'+buyerFit.argumentHypotheses.map(x=>'<li><strong>'+esc(x.factKey)+'</strong> · '+esc(String(x.factValue))+'<br>Потребность: '+esc(x.buyerNeed)+'<br>Практическая ценность: '+esc(x.practicalValue)+'<br>Аргумент: '+esc(x.argument)+'<br>Черновик формулировки: «'+esc(x.suggestedCopy)+'»<br>Редакционное направление: '+esc(x.editorialDirection)+' · '+(x.status==="EXPRESSED"?"уже раскрыто":"не раскрыто")+' · эффект: не измерен</li>').join("")+'</ul>':"")+((buyerFit?.verificationQuestions||[]).length?'<p class="photo-feedback">Проверить исходные данные:</p><ul class="issues">'+buyerFit.verificationQuestions.map(x=>'<li><strong>'+esc(x.factKey)+'</strong> · приоритет: '+esc(x.priority==="CRITICAL"?"критичный":x.priority==="HIGH"?"высокий":"обычный")+' · '+esc(x.requirement==="HARD_REQUIREMENT"?"обязательный критерий":x.requirement==="PREFERENCE"?"предпочтение":"дополнительный сигнал")+' · '+esc(x.status==="MISSING"?"факт не передан":"факт не подтверждён")+'<br>'+esc(x.priorityReason)+'<br>'+esc(x.question)+'</li>').join("")+'</ul>':"")+'<p class="photo-feedback">Семантика: покрыто '+(semantic?.coveredTerms?.length??0)+' подтверждённых терминов · не раскрыто: '+esc((semantic?.missingGroundedTerms||[]).join(", ")||"нет")+'</p>'+((semantic?.clusterSummary||[]).length?'<p class="photo-feedback">Кластеры: '+semantic.clusterSummary.map(x=>esc(x.cluster)+': '+x.coveredGroundedTerms+'/'+x.groundedTerms+' раскрыто'+(x.termsNeedingVerification?' · '+x.termsNeedingVerification+' требуют проверки':"")).join(" · ")+'</p>':"")+((semantic?.unsupportedTerms||[]).length?'<p class="photo-feedback">Нужна проверка неподтверждённых слов: '+esc(semantic.unsupportedTerms.join(", "))+'</p>':"")+((semantic?.competitorObservations||[]).length?'<p class="photo-feedback">Конкурентные формулировки (только частота, не эффективность): '+semantic.competitorObservations.map(x=>esc(x.phrase)+" — "+Math.round(x.prevalence*100)+"% выборки").join(" · ")+'</p>':"")+(quality?.leadMagnet?.issues?.length?'<p class="photo-feedback">Лид-магнит: '+esc(quality.leadMagnet.issues.join(" "))+'</p>':"")+(intel.scoreDisclaimer?'<p class="photo-feedback">'+esc(intel.scoreDisclaimer)+'</p>':"")+'</div>':"";return '<article class="result" data-version-id="'+esc(v.id||"") +'"><div class="result-top"><span class="angle">'+esc(labels[v.angle]||v.angle)+'</span><span class="verdict '+cls+'">'+esc(status)+'</span></div><input aria-label="Заголовок" value="'+esc(v.title)+'"><textarea aria-label="Описание">'+esc(v.description)+'</textarea>'+(issues?'<ul class="issues">'+issues+'</ul>':'')+intelHtml+'<div class="result-actions"><button class="copy" type="button" data-copy>Копировать текст</button><button class="copy" type="button" data-save>Сохранить правки</button></div><div class="facts">Факты: '+esc(facts||"не указаны")+'</div></article>'}).join("");
meta.textContent=result.variants.length+" варианта · модель "+result.model+(result.saved?" · история сохранена":" · без БД");
wireCardActions();
await refreshObjects();
if(result.variants.length<3){notice.textContent="Модель вернула меньше трёх вариантов. Проверьте данные и повторите запрос при необходимости.";notice.style.display="block"}
}catch(err){notice.textContent=err.message;notice.style.display="block";empty.style.display="block";empty.innerHTML="<strong>Не удалось подготовить варианты</strong>Исправьте данные или проверьте подключение API." ;meta.textContent="Ошибка"}
finally{button.disabled=false;button.textContent="Создать 3 варианта объявления"}});
</script></body></html>`;

function sendJson(res: import("node:http").ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(value));
}
function readRawBody(req: import("node:http").IncomingMessage, maxBytes = 10 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks:Buffer[]=[];let total=0,tooLarge=false;
    req.on("data",(chunk:Buffer)=>{total+=chunk.length;if(total>maxBytes){tooLarge=true;chunks.length=0;return;}if(!tooLarge)chunks.push(chunk);});
    req.on("end",()=>tooLarge?reject(new Error("Файл превышает допустимый размер 10 МБ")):resolve(Buffer.concat(chunks,total)));
    req.on("error",reject);
  });
}
function readBody(req: import("node:http").IncomingMessage, maxBytes = 32_000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk: Buffer) => {
      body += chunk.toString("utf8");
      if (body.length > maxBytes) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(body)); } catch { reject(new Error("Invalid JSON request")); }
    });
    req.on("error", reject);
  });
}
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function optionalNumber(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(name + " должен быть положительным числом");
  return parsed;
}
function optionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const result = value.trim();
  return result || undefined;
}
function makeInput(raw: unknown, sourceRecordId = "content-studio-form"): { property: Property; facts: VerifiedPropertyFact[]; audience: string; searchIntent?: string; maxTitleLength: number; city: string; district?: string } {
  if (!isObject(raw)) throw new Error("Некорректная карточка объекта");
  const rooms = optionalNumber(raw.rooms, "Комнатность");
  const area = optionalNumber(raw.area, "Площадь");
  const floor = optionalNumber(raw.floor, "Этаж");
  const floorsTotal = optionalNumber(raw.floorsTotal, "Этажность");
  const price = optionalNumber(raw.price, "Цена");
  const kitchenArea = optionalNumber(raw.kitchenArea, "Площадь кухни");
  if (floor && floorsTotal && floor > floorsTotal) throw new Error("Этаж не может быть выше этажности дома");
  const city = optionalText(raw.city) ?? "";
  const district = optionalText(raw.district);
  if (city.length > 120 || (district?.length ?? 0) > 120) throw new Error("Город и район не должны превышать 120 символов");
  const searchIntent = optionalText(raw.searchIntent);
  if (searchIntent && searchIntent.length > 200) throw new Error("Поисковая фраза не должна превышать 200 символов");
  const maxTitleLength = Number(raw.maxTitleLength ?? 50);
  if (!Number.isInteger(maxTitleLength) || maxTitleLength < 10 || maxTitleLength > 100) throw new Error("Некорректный лимит заголовка");
  const observedAt = new Date().toISOString();
  const provenance: Provenance = { source: "operator", sourceRecordId, observedAt, verifiedAt: observedAt };
  const facts: VerifiedPropertyFact[] = [];
  const add = (key: string, value: string | number | undefined): void => {
    if (value !== undefined && String(value).trim()) facts.push({ key, value, provenance });
  };
  add("propertyType", optionalText(raw.propertyType) ?? "apartment"); add("rooms", rooms); add("areaM2", area); add("complex", optionalText(raw.complex));
  add("address", optionalText(raw.address)); add("floor", floor); add("floorsTotal", floorsTotal);
  add("priceRubles", price); add("kitchenAreaM2", kitchenArea); add("city", city); add("district", district); add("renovation", optionalText(raw.renovation)); add("layout", optionalText(raw.layout)); add("view", optionalText(raw.view)); add("infrastructure", optionalText(raw.infrastructure));
  const features = typeof raw.features === "string" ? raw.features.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 20) : [];
  const transport = typeof raw.transport === "string" ? raw.transport.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 20) : [];
  features.forEach((value, i) => add("feature" + (i + 1), value));
  transport.forEach((value, i) => add("transport" + (i + 1), value));
  const id = typeof raw.propertyId === "string" && /^[0-9a-f-]{36}$/i.test(raw.propertyId) ? raw.propertyId : randomUUID();
  const property: Property = {
    id, propertyType: optionalText(raw.propertyType) ?? "apartment", status: "UNKNOWN",
    ...(rooms !== undefined ? { rooms } : {}), ...(area !== undefined ? { areaM2: area } : {}),
    ...(kitchenArea !== undefined ? { kitchenAreaM2: kitchenArea } : {}),
    ...(floor !== undefined ? { floor } : {}), ...(floorsTotal !== undefined ? { floorsTotal } : {}),
    ...(price !== undefined ? { priceKopecks: Math.round(price * 100) } : {}),
    ...(optionalText(raw.complex) ? { complex: optionalText(raw.complex) } : {}),
    ...(optionalText(raw.address) ? { address: optionalText(raw.address) } : {}),
    features, advantages: [], disadvantages: [], infrastructureFacts: [], transportFacts: transport,
    targetAudiences: [String(raw.audience ?? "Покупатели квартир")], provenance: {},
    createdAt: observedAt, updatedAt: observedAt,
  };
  if (!facts.length) throw new Error("Добавьте хотя бы одну характеристику объекта");
  return { property, facts, audience: String(raw.audience ?? ""), city, ...(district ? { district } : {}), ...(searchIntent ? { searchIntent } : {}), maxTitleLength };
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(html);
      return;
    }
    if (req.method === "GET" && req.url === "/health") {
      sendJson(res, 200, { status: "ok", openaiConfigured: !!apiKey, databaseConfigured: !!contentStore, model: modelName });
      return;
    }

    if (req.method === "GET" && req.url === "/api/financial-center/latest") {
      if (!pool) { sendJson(res, 503, { error: "Для финансового центра настройте DATABASE_URL" }); return; }
      const latest = await pool.query<{
        id: string; started_at: Date | string; finished_at: Date | string | null; status: string;
        agency_financial_center: unknown; daily_listing_trend: unknown; promotion_spend_reconciliation: unknown; promotion_budget_forecast: unknown; promotion_portfolio: unknown; data_reconciliation: unknown; accounting_reconciliation: unknown;
      }>(`
        SELECT id,started_at,finished_at,status,
          summary->'agencyFinancialCenter' AS agency_financial_center,
          summary->'dailyListingTrend' AS daily_listing_trend,
          summary->'promotionSpendReconciliation' AS promotion_spend_reconciliation,
          summary->'promotionBudgetForecast' AS promotion_budget_forecast,
          summary->'promotionPortfolio' AS promotion_portfolio,
          summary->'dataReconciliation' AS data_reconciliation,
          summary->'accountingReconciliation' AS accounting_reconciliation
        FROM agent_run_history
        WHERE summary ? 'agencyFinancialCenter'
        ORDER BY started_at DESC
        LIMIT 1
      `);
      const row = latest.rows[0];
      if (!row) { sendJson(res, 404, { error: "Ежедневный финансовый отчёт ещё не сформирован" }); return; }
      sendJson(res, 200, {
        runId: row.id,
        startedAt: new Date(row.started_at).toISOString(),
        ...(row.finished_at ? { finishedAt: new Date(row.finished_at).toISOString() } : {}),
        runStatus: row.status,
        agencyFinancialCenter: row.agency_financial_center,
        dailyListingTrend: row.daily_listing_trend,
        promotionSpendReconciliation: row.promotion_spend_reconciliation,
        promotionBudgetForecast: row.promotion_budget_forecast,
        promotionPortfolio: row.promotion_portfolio,
        dataReconciliation: row.data_reconciliation,
        accountingReconciliation: row.accounting_reconciliation,
      });
      return;
    }

    const dailyTrendHistoryMatch = req.method === "GET"
      ? /^\/api\/financial-center\/trends\/([0-9a-f-]{36})(?:\?days=(\d{1,3}))?$/.exec(req.url ?? "")
      : null;
    if (dailyTrendHistoryMatch) {
      if (!pool) { sendJson(res,503,{error:"Для истории динамики настройте DATABASE_URL"}); return; }
      try {
        const days=dailyTrendHistoryMatch[2] ? Number(dailyTrendHistoryMatch[2]) : 30;
        const observations=await new PostgresDailyListingTrendStore(pool).listHistory({
          listingId:dailyTrendHistoryMatch[1]!,
          days,
        });
        sendJson(res,200,{listingId:dailyTrendHistoryMatch[1],days,observations});
      } catch(error) {
        sendJson(res,400,{error:error instanceof Error?error.message:"Некорректный запрос истории"});
      }
      return;
    }

    if(req.method==="GET"&&req.url==="/api/description-experiments"){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      sendJson(res,200,{experiments:await descriptionExperimentStore.list()});return;
    }
    const descriptionExperimentMatch=req.method==="GET"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})$/.exec(req.url??""):null;
    if(descriptionExperimentMatch){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const experiment=await descriptionExperimentStore.get(descriptionExperimentMatch[1]!);
      if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
      const [activations,events]=await Promise.all([descriptionExperimentStore.activations(experiment.id),descriptionExperimentStore.events(experiment.id)]);
      sendJson(res,200,{experiment,activations,events});return;
    }
    if(req.method==="POST"&&req.url==="/api/description-experiments/plan"){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для сохранения экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const raw=await readBody(req,512_000);
      if(!isObject(raw)||typeof raw.experimentId!=="string"||typeof raw.seed!=="string"||!Array.isArray(raw.candidates)){
        sendJson(res,400,{error:"Передайте experimentId, seed и массив candidates"});return;
      }
      try{
        const plan=planDescriptionExperiment(raw.experimentId,raw.seed,raw.candidates as DescriptionExperimentCandidate[]);
        if(plan.status!=="READY"){sendJson(res,422,{plan,error:"Недостаточно сопоставимых пар: требуется минимум 10"});return;}
        const experiment=await descriptionExperimentStore.create(plan);
        sendJson(res,201,{experiment});
      }catch(error){sendJson(res,400,{error:error instanceof Error?error.message:"Не удалось сохранить план эксперимента"});}
      return;
    }
    const descriptionExperimentStart=req.method==="POST"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})\/start$/.exec(req.url??""):null;
    if(descriptionExperimentStart){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      try{const experiment=await descriptionExperimentStore.start(descriptionExperimentStart[1]!);
       if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
       sendJson(res,200,{experiment,activations:await descriptionExperimentStore.activations(experiment.id)});
      }catch(error){sendJson(res,409,{error:error instanceof Error?error.message:"Не удалось запустить эксперимент"});}
      return;
    }
    const descriptionConfounder=req.method==="POST"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})\/confounders$/.exec(req.url??""):null;
    if(descriptionConfounder){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const raw=await readBody(req);
      if(!isObject(raw)||typeof raw.listingId!=="string"||typeof raw.type!=="string"||typeof raw.details!=="string"){
       sendJson(res,400,{error:"Передайте listingId, type и details"});return;
      }
      try{await descriptionExperimentStore.recordConfounderChange(descriptionConfounder[1]!,raw.listingId,raw.type as DescriptionConfounder,raw.details);
       sendJson(res,200,{status:"CONTAMINATED"});
      }catch(error){sendJson(res,409,{error:error instanceof Error?error.message:"Не удалось записать смешивающий фактор"});}
      return;
    }
    const descriptionExperimentClose=req.method==="POST"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})\/close$/.exec(req.url??""):null;
    if(descriptionExperimentClose){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      try{const experiment=await descriptionExperimentStore.close(descriptionExperimentClose[1]!);
       if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
       sendJson(res,200,{experiment});
      }catch(error){sendJson(res,409,{error:error instanceof Error?error.message:"Не удалось закрыть эксперимент"});}
      return;
    }

    if(req.method==="POST"&&req.url==="/api/property-passport/extract"){
      try{
        const rawName=req.headers["x-file-name"];
        if(typeof rawName!=="string"){sendJson(res,400,{error:"Передайте имя документа в заголовке X-File-Name"});return;}
        let fileName:string;try{fileName=decodeURIComponent(rawName);}catch{fileName=rawName;}
        const bytes=await readRawBody(req,10*1024*1024);
        const document=await extractPropertyPassportDocument(fileName,bytes);
        const extraction=extractPropertyPassportFacts(document.text,document.documentName,document.paragraphs.flatMap(item=>item.text.split(/\r?\n/).map(()=>({page:item.source.page,extractionMethod:item.source.extractionMethod,confidence:item.source.confidence}))));
        sendJson(res,200,{document:{format:document.format,documentName:document.documentName,paragraphs:document.paragraphs.length},extraction:{
          ...extraction,
          limitations:[...document.limitations,...extraction.limitations],
        }});
      }catch(error){sendJson(res,400,{error:error instanceof Error?error.message:"Не удалось разобрать паспорт объекта"});}
      return;
    }

    if(req.method==="GET"&&req.url==="/api/property-passports"){
      if(!propertyPassportStore){sendJson(res,503,{error:"Для сохранения паспортов настройте DATABASE_URL и примените миграции"});return;}
      sendJson(res,200,{objects:await propertyPassportStore.list()});return;
    }
    if(req.method==="POST"&&req.url==="/api/property-passports"){
      if(!propertyPassportStore){sendJson(res,503,{error:"Для сохранения паспортов настройте DATABASE_URL и примените миграции"});return;}
      try{
        const rawName=req.headers["x-file-name"];
        if(typeof rawName!=="string"){sendJson(res,400,{error:"Передайте имя документа в X-File-Name"});return;}
        let fileName:string;try{fileName=decodeURIComponent(rawName);}catch{fileName=rawName;}
        const bytes=await readRawBody(req,10*1024*1024);
        const document=await extractPropertyPassportDocument(fileName,bytes);
        const extraction=extractPropertyPassportFacts(document.text,document.documentName,document.paragraphs.flatMap(item=>item.text.split(/\r?\n/).map(()=>({page:item.source.page,extractionMethod:item.source.extractionMethod,confidence:item.source.confidence}))));
        const object=await propertyPassportStore.create({fileName:document.documentName,format:document.format,bytes,extraction});
        sendJson(res,201,{object,document:{format:document.format,documentName:document.documentName,paragraphs:document.paragraphs.length},extraction,limitations:[...document.limitations,...extraction.limitations]});return;
      }catch(error){sendJson(res,400,{error:error instanceof Error?error.message:"Не удалось сохранить паспорт объекта"});return;}
    }
    const passportObjectMatch=req.method==="GET"?/^\/api\/property-passports\/([0-9a-f-]{36})$/.exec(req.url??""):null;
    if(passportObjectMatch){
      if(!propertyPassportStore){sendJson(res,503,{error:"Для просмотра паспортов настройте DATABASE_URL"});return;}
      const object=await propertyPassportStore.get(passportObjectMatch[1]!);
      if(!object){sendJson(res,404,{error:"Объект не найден"});return;}
      sendJson(res,200,{object,confirmedFacts:await propertyPassportStore.confirmedFacts(passportObjectMatch[1]!)});return;
    }
    const passportFactReview=req.method==="POST"?/^\/api\/property-passports\/([0-9a-f-]{36})\/facts$/.exec(req.url??""):null;
    if(passportFactReview){
      if(!propertyPassportStore){sendJson(res,503,{error:"Для подтверждения фактов настройте DATABASE_URL"});return;}
      const raw=await readBody(req,32_000);
      if(!isObject(raw)||typeof raw.key!=="string"||typeof raw.status!=="string"||typeof raw.actor!=="string"){
        sendJson(res,400,{error:"Передайте key, status и actor"});return;
      }
      try{
        const updated=await propertyPassportStore.reviewFact(passportFactReview[1]!,raw.key as import("../src/application/content/property-passport.js").PassportFactKey,raw.value,raw.status as import("../src/infrastructure/db/postgres-property-passport-store.js").PassportFactReviewStatus,raw.actor);
        if(!updated){sendJson(res,404,{error:"Поле объекта не найдено"});return;}
        sendJson(res,200,{object:await propertyPassportStore.get(passportFactReview[1]!),confirmedFacts:await propertyPassportStore.confirmedFacts(passportFactReview[1]!)});return;
      }catch(error){sendJson(res,400,{error:error instanceof Error?error.message:"Не удалось обновить статус факта"});return;}
    }

    if(req.method==="POST"&&req.url==="/api/description-metric-artifacts"){
      if(!metricSourceArtifactStore){sendJson(res,503,{error:"Для загрузки исходных файлов настройте DATABASE_URL и примените миграции"});return;}
      try{
        const rawName=req.headers["x-file-name"];
        if(typeof rawName!=="string"){sendJson(res,400,{error:"Передайте имя CSV-файла в заголовке X-File-Name"});return;}
        let fileName:string;try{fileName=decodeURIComponent(rawName);}catch{fileName=rawName;}
        const bytes=await readRawBody(req);
        const artifact=await metricSourceArtifactStore.create(fileName,req.headers["content-type"]??"",bytes);
        sendJson(res,201,{artifact,usage:{artifactReference:artifact.id,artifactSha256:artifact.sha256}});
      }catch(error){sendJson(res,400,{error:error instanceof Error?error.message:"Не удалось сохранить CSV-файл"});}
      return;
    }

    const descriptionExperimentEvaluateMatch=req.method==="POST"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})\/evaluate$/.exec(req.url??""):null;
    if(descriptionExperimentEvaluateMatch){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для оценки экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const raw=await readBody(req,512_000);
      if(!isObject(raw)||!Array.isArray(raw.snapshots)){sendJson(res,400,{error:"Передайте массив snapshots"});return;}
      const id=descriptionExperimentEvaluateMatch[1]!,experiment=await descriptionExperimentStore.get(id);
      if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
      if(experiment.status!=="CLOSED"){sendJson(res,409,{error:"Оценивать можно только закрытый эксперимент"});return;}
      if(raw.snapshots.some((x:unknown)=>!isObject(x)||!isDescriptionMetricSource(x.source))){sendJson(res,400,{error:"У каждого снимка должен быть допустимый источник: SYNTHETIC, MANUAL_VERIFIED или AVITO_API"});return;}
      const [storedActivations,events]=await Promise.all([descriptionExperimentStore.activations(id),descriptionExperimentStore.events(id)]);
      for(const snapshot of raw.snapshots){
        if(isObject(snapshot)&&isObject(snapshot.sourceEvidence)){
          delete snapshot.sourceEvidence.artifactVerificationStatus;
          const verification=metricSourceArtifactStore?await metricSourceArtifactStore.verify(String(snapshot.sourceEvidence.artifactReference??""),String(snapshot.sourceEvidence.artifactSha256??"")):{status:"MISSING" as const};
          snapshot.sourceEvidence.artifactVerificationStatus=verification.status;
        }
      }
      const activations=storedActivations.map(x=>({listingId:x.listingId,arm:x.arm,contentVersionId:x.contentVersionId,assignedAt:x.assignedAt??"",endsAt:x.endsAt}));
      const snapshots=raw.snapshots as DescriptionExperimentMetricSnapshot[];
      const evaluation=evaluateDescriptionExperiment(experiment.plan,activations,snapshots,experiment.status,events);
      const auditRecord=await descriptionExperimentStore.recordEvaluation(id,snapshots,evaluation);
      sendJson(res,200,{experimentId:id,evaluation,auditRecord});return;
    }
    const descriptionExperimentEvaluationHistory=req.method==="GET"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})\/evaluations$/.exec(req.url??""):null;
    if(descriptionExperimentEvaluationHistory){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для истории оценок настройте DATABASE_URL и примените миграции"});return;}
      const id=descriptionExperimentEvaluationHistory[1]!,experiment=await descriptionExperimentStore.get(id);
      if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
      const history=await descriptionExperimentStore.evaluationHistory(id);
      sendJson(res,200,{experimentId:id,history});return;
    }

    if(req.method==="GET"&&req.url==="/api/title-experiments"){
      if(!titleExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      sendJson(res,200,{experiments:await titleExperimentStore.list()});return;
    }
    const titleExperimentMatch=req.method==="GET"?/^\/api\/title-experiments\/([a-zA-Z0-9._-]{1,100})$/.exec(req.url??""):null;
    if(titleExperimentMatch){
      if(!titleExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const experiment=await titleExperimentStore.get(titleExperimentMatch[1]!);
      if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
      const [activations,events]=await Promise.all([titleExperimentStore.activationAssignments(experiment.id),titleExperimentStore.events(experiment.id)]);
      sendJson(res,200,{experiment,activations,events});return;
    }
    if(req.method==="POST"&&req.url==="/api/title-experiments/plan"){
      if(!titleExperimentStore){sendJson(res,503,{error:"Для сохранения экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const raw=await readBody(req,256_000);
      if(!isObject(raw)||typeof raw.experimentId!=="string"||typeof raw.seed!=="string"||!Array.isArray(raw.candidates)){
        sendJson(res,400,{error:"Передайте experimentId, seed и массив candidates"});return;
      }
      try{
        const plan=planTitleExperiment(raw.experimentId,raw.seed,raw.candidates as any[]);
        if(plan.status!=="READY"){sendJson(res,422,{plan,error:"Недостаточно сопоставимых пар для запуска"});return;}
        const experiment=await titleExperimentStore.create(plan);
        sendJson(res,201,{experiment});
      }catch(error){sendJson(res,400,{error:error instanceof Error?error.message:"Не удалось сохранить план эксперимента"});}
      return;
    }
    const titleExperimentStart=req.method==="POST"?/^\/api\/title-experiments\/([a-zA-Z0-9._-]{1,100})\/start$/.exec(req.url??""):null;
    if(titleExperimentStart){
      if(!titleExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      try{
        const experiment=await titleExperimentStore.start(titleExperimentStart[1]!);
        if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
        sendJson(res,200,{experiment,activations:await titleExperimentStore.activationAssignments(experiment.id)});
      }catch(error){sendJson(res,409,{error:error instanceof Error?error.message:"Не удалось запустить эксперимент"});}
      return;
    }
    const titleExperimentEvaluate=req.method==="POST"?/^\/api\/title-experiments\/([a-zA-Z0-9._-]{1,100})\/evaluate$/.exec(req.url??""):null;
    if(titleExperimentEvaluate){
      if(!titleExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const raw=await readBody(req);
      if(!isObject(raw)||!Array.isArray(raw.metrics)){sendJson(res,400,{error:"Передайте массив metrics"});return;}
      try{
        const id=titleExperimentEvaluate[1]!,experiment=await titleExperimentStore.get(id);
        if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
        if(experiment.status!=="RUNNING"||!experiment.startedAt){sendJson(res,409,{error:"Эксперимент должен быть запущен и иметь подтверждённые назначения"});return;}
        const activations=await titleExperimentStore.activationAssignments(id);
        const byListing=new Map(activations.map(x=>[x.listingId,x]));
        for(const metric of raw.metrics as any[]){
          const activation=byListing.get(metric?.listingId);
          if(!activation?.assignedAt||typeof metric.assignedAt!=="string"||Date.parse(metric.assignedAt)!==Date.parse(activation.assignedAt)){
            sendJson(res,400,{error:"assignedAt каждого объявления должен совпадать с подтверждённым временем активной версии"});return;
          }
          const windowFrom=Date.parse(metric.windowFrom),windowTo=Date.parse(metric.windowTo);
          if(!Number.isFinite(windowFrom)||!Number.isFinite(windowTo)||windowFrom<Date.parse(experiment.startedAt)||windowTo<=windowFrom||(activation.endsAt&&windowTo>Date.parse(activation.endsAt))){
            sendJson(res,400,{error:"Окно статистики должно полностью находиться внутри периода эксперимента и активной версии объявления"});return;
          }
        }
        const evaluation=evaluateTitleExperiment(experiment.plan,raw.metrics as any[]);
        const saved=await titleExperimentStore.saveEvaluation(id,evaluation);
        sendJson(res,200,{experiment:saved,evaluation});
      }catch(error){sendJson(res,400,{error:error instanceof Error?error.message:"Не удалось оценить эксперимент"});}
      return;
    }

    if (req.method === "GET" && req.url === "/api/objects") {
      if (!contentStore) { sendJson(res, 200, { enabled: false, objects: [] }); return; }
      sendJson(res, 200, { enabled: true, objects: await contentStore.listObjects() }); return;
    }
    const objectMatch = req.method === "GET" ? /^\/api\/objects\/([0-9a-f-]+)$/.exec(req.url ?? "") : null;
    if (objectMatch) {
      if (!contentStore) { sendJson(res, 503, { error: "Для истории настройте DATABASE_URL" }); return; }
      const object = await contentStore.getObject(objectMatch[1]!);
      if (!object) { sendJson(res, 404, { error: "Объект не найден" }); return; }
      sendJson(res, 200, { object }); return;
    }
    const objectListingsMatch = req.method === "GET" ? /^\/api\/objects\/([0-9a-f-]+)\/listings$/.exec(req.url ?? "") : null;
    if (objectListingsMatch) {
      if (!assignmentStore) { sendJson(res, 503, { error: "Для связи с объявлениями настройте DATABASE_URL" }); return; }
      sendJson(res, 200, { listings: await assignmentStore.listListings(objectListingsMatch[1]!) }); return;
    }
    const historyMatch = req.method === "GET" ? /^\/api\/objects\/([0-9a-f-]+)\/versions$/.exec(req.url ?? "") : null;
    if (historyMatch) {
      if (!contentStore) { sendJson(res, 503, { error: "Для истории настройте DATABASE_URL" }); return; }
      sendJson(res, 200, { versions: await contentStore.listVersions(historyMatch[1]!) }); return;
    }

    const assignmentMatch = req.method === "POST" ? /^\/api\/objects\/([0-9a-f-]+)\/listings\/([0-9a-f-]+)\/versions\/([0-9a-f-]+)\/assign$/.exec(req.url ?? "") : null;
    if (assignmentMatch) {
      if (!assignmentStore) { sendJson(res, 503, { error: "Для связи с объявлениями настройте DATABASE_URL" }); return; }
      const result = await assignmentStore.assignVersion({
        propertyId: assignmentMatch[1]!, listingId: assignmentMatch[2]!,
        contentVersionId: assignmentMatch[3]!, assignedAt: new Date().toISOString(),
      });
      sendJson(res, 200, result); return;
    }
    const performanceMatch = req.method === "GET" ? /^\/api\/listings\/([0-9a-f-]+)\/content-performance$/.exec(req.url ?? "") : null;
    if (performanceMatch) {
      if (!assignmentStore) { sendJson(res, 503, { error: "Для аналитики настройте DATABASE_URL" }); return; }
      sendJson(res, 200, { assignments: await assignmentStore.listPerformance(performanceMatch[1]!) }); return;
    }
    const selectMatch = req.method === "POST" ? /^\/api\/objects\/([0-9a-f-]+)\/versions\/([0-9a-f-]+)\/select$/.exec(req.url ?? "") : null;
    if (selectMatch) {
      if (!contentStore) { sendJson(res, 503, { error: "Для выбора варианта настройте DATABASE_URL" }); return; }
      const selected = await contentStore.selectVersion(selectMatch[1]!,selectMatch[2]!);
      if (!selected) { sendJson(res, 404, { error: "Версия не найдена у этого объекта" }); return; }
      sendJson(res, 200, { selected: true }); return;
    }

    const updateMatch = req.method === "PUT" ? /^\/api\/versions\/([0-9a-f-]+)$/.exec(req.url ?? "") : null;
    if (updateMatch) {
      if (!contentStore) { sendJson(res, 503, { error: "Для сохранения настройте DATABASE_URL" }); return; }
      const raw = await readBody(req);
      if (!isObject(raw) || typeof raw.title !== "string" || typeof raw.description !== "string" || !raw.title.trim() || !raw.description.trim() || raw.title.length > 200 || raw.description.length > 20000) {
        sendJson(res, 400, { error: "Проверьте заголовок и описание (не более 200 и 20 000 символов)" }); return;
      }
      const versionId = await contentStore.updateVersion(updateMatch[1]!, raw.title.trim(), raw.description.trim());
      if (!versionId) { sendJson(res, 404, { error: "Версия не найдена" }); return; }
      sendJson(res, 200, { saved: true, versionId, complianceStatus: "REVIEW", historyPreserved: true }); return;
    }

    if (req.method === "GET" && req.url === "/api/promotion-intelligence/listings") {
      if (!promotionRankStore) { sendJson(res,503,{error:"Для аналитики продвижения настройте DATABASE_URL и примените миграции"}); return; }
      sendJson(res,200,{items:await promotionRankStore.listEligibleListings()}); return;
    }
    if (req.method === "POST" && req.url === "/api/promotion-intelligence/cpx-probe") {
      if (!promotionRankStore || !cpxSnapshotStore) { sendJson(res,503,{status:"DEPENDENCY_MISSING",error:"Для проверки настройте DATABASE_URL и примените миграции"}); return; }
      const raw=await readBody(req);
      if (!isObject(raw)) { sendJson(res,400,{status:"ERROR",error:"Некорректный запрос"}); return; }
      const listingId=String(raw.listingId??"");
      const listings=await promotionRankStore.listEligibleListings();
      const listing=listings.find(x=>x.id===listingId);
      if (!listing) { sendJson(res,404,{status:"ERROR",error:"Выбранное объявление не найдено среди собственных активных объявлений"}); return; }
      const itemId=Number(listing.externalItemId);
      if (!Number.isSafeInteger(itemId)||itemId<=0) { sendJson(res,400,{status:"ERROR",error:"У объявления некорректный Avito ID"}); return; }
      if (!avitoReadOnlyApi) { sendJson(res,503,{status:"NOT_CONFIGURED",error:"Настройте AVITO_CLIENT_ID и AVITO_CLIENT_SECRET на сервере"}); return; }
      try {
        const result=await avitoReadOnlyApi.cpxBids(itemId);
        if(!result.manual&&!result.auto){sendJson(res,200,{status:"NO_DATA",actionTypeId:result.actionTypeId,selectedType:result.selectedType});return;}
        const fetchedAt=new Date().toISOString();
        const manual=result.manual?{recommendedBidKopecks:result.manual.recBidPenny,minBidKopecks:result.manual.minBidPenny,maxBidKopecks:result.manual.maxBidPenny}:null;
        const auto=result.auto?{minBudgetKopecks:result.auto.minBudgetPenny,maxBudgetKopecks:result.auto.maxBudgetPenny}:null;
        const snapshotId=await cpxSnapshotStore.record({listingId,externalItemId:String(itemId),actionTypeId:result.actionTypeId,selectedType:result.selectedType,fetchedAt,manual,auto});
        sendJson(res,200,{status:"AVAILABLE",snapshotId,fetchedAt,actionTypeId:result.actionTypeId,selectedType:result.selectedType,manual,auto});
      } catch(error) {
        if(error instanceof AvitoIntegrationError&&(error.status===401||error.status===403||error.status===404)){
          sendJson(res,200,{status:"UNAVAILABLE",httpStatus:error.status}); return;
        }
        sendJson(res,502,{status:"ERROR",error:"Avito CPX probe failed: "+(error instanceof Error?error.message:"unknown error")}); return;
      }
      return;
    }
    if (req.method === "POST" && req.url === "/api/promotion-intelligence/vas-prices") {
      if (!promotionRankStore || !vasPriceStore) { sendJson(res,503,{status:"DEPENDENCY_MISSING",error:"Настройте DATABASE_URL и примените миграции"}); return; }
      const raw=await readBody(req);
      if(!isObject(raw)){sendJson(res,400,{status:"ERROR",error:"Некорректный запрос"});return;}
      const listingId=String(raw.listingId??"");
      const listing=(await promotionRankStore.listEligibleListings()).find(x=>x.id===listingId);
      if(!listing){sendJson(res,404,{status:"ERROR",error:"Выбранное объявление не найдено среди собственных активных объявлений"});return;}
      const itemId=Number(listing.externalItemId);
      if(!Number.isSafeInteger(itemId)||itemId<=0){sendJson(res,400,{status:"ERROR",error:"У объявления некорректный Avito ID"});return;}
      if(!avitoReadOnlyApi){sendJson(res,503,{status:"NOT_CONFIGURED",error:"Настройте AVITO_CLIENT_ID и AVITO_CLIENT_SECRET на сервере"});return;}
      try{
        const result=await avitoReadOnlyApi.vasPrices([itemId]);
        const item=result.items.find(x=>x.itemId===itemId);
        if(!item){sendJson(res,200,{status:"UNAVAILABLE",httpStatus:404});return;}
        const fetchedAt=new Date().toISOString();
        const saved=await vasPriceStore.record({listingId,externalItemId:String(itemId),avitoUserId:result.userId,fetchedAt,services:item.services});
        sendJson(res,200,{status:"AVAILABLE",fetchedAt,snapshotId:saved.snapshotId,serviceCount:saved.serviceCount,services:item.services,stickers:item.stickers});return;
      }catch(error){
        if(error instanceof AvitoIntegrationError&&(error.status===401||error.status===403||error.status===404)){
          sendJson(res,200,{status:"UNAVAILABLE",httpStatus:error.status});return;
        }
        sendJson(res,502,{status:"ERROR",error:"Avito VAS price lookup failed: "+(error instanceof Error?error.message:"unknown error")});return;
      }
    }
    if (req.method === "GET" && req.url === "/api/promotion-intelligence/report") {
      if (!promotionRankStore) { sendJson(res,503,{error:"Для аналитики продвижения настройте DATABASE_URL и примените миграции"}); return; }
      const observations=await promotionRankStore.listObservations();
      const reports=buildPromotionCostReports(observations as PromotionRankObservation[]);
      const integrated=await promotionRankStore.listIntegratedObservations();
      const queryPerformance=buildSearchQueryPerformanceReports(integrated.map((x:any)=>({id:x.id,listingId:x.listingId,city:x.city,searchQuery:x.searchQuery,propertyType:x.propertyType,rooms:x.rooms,areaSqm:x.areaSqm,priceRub:x.priceRub,windowFrom:x.spendWindowFrom,windowTo:x.spendWindowTo,impressions:x.avitoStats?.impressions??null,views:x.avitoStats?.views??null,contacts:x.avitoStats?.contacts??null,crmContacts:x.crm?.contacts??null,qualifiedLeads:x.crm?.qualifiedLeads??null,crmObserved:!!x.crm,placementType:x.placementType,deviceType:x.deviceType,sortOrder:x.sortOrder})));
      const queryContentComparisons=buildQueryContentComparisons(integrated.map((x:any)=>({id:x.id,listingId:x.listingId,city:x.city,searchQuery:x.searchQuery,propertyType:x.propertyType,rooms:x.rooms,areaSqm:x.areaSqm,priceRub:x.priceRub,placementType:x.placementType,deviceType:x.deviceType,sortOrder:x.sortOrder,windowFrom:x.spendWindowFrom,windowTo:x.spendWindowTo,impressions:x.avitoStats?.impressions??null,views:x.avitoStats?.views??null,contacts:x.avitoStats?.contacts??null,crmContacts:x.crm?.contacts??null,qualifiedLeads:x.crm?.qualifiedLeads??null,crmObserved:!!x.crm,contentVersionId:x.liveContent?.versionId??null,title:x.liveContent?.title??null,description:x.liveContent?.description??null,assignmentCoversWindow:x.liveContent?.assignmentCoversWindow===true})));
      const decisions=buildPromotionDecisions(integrated as unknown as PromotionDecisionInput[]);
      const eligibleListings=await promotionRankStore.listEligibleListings();
      const economicSnapshot=economicSnapshotStore
        ? await economicSnapshotStore.build(eligibleListings.map(x=>String(x.id)))
        : undefined;
      const economics=eligibleListings.map(listing=>{
        const item=economicSnapshot?.listings.get(String(listing.id));
        if(!item)return {listingId:String(listing.id),externalItemId:String(listing.externalItemId),evidence:"INCOMPLETE_COHORT",status:"INSUFFICIENT_DATA",romi:null,marginRub:null,marginKopecks:null,spendKopecks:null,qualifiedLeads:null,costPerQualifiedLeadKopecks:null,costPerDealKopecks:null,deals:null,spendRub:null,cohortMaturesAt:null,limitations:["Расчёт экономики недоступен."]};
        return {listingId:item.listingId,externalItemId:String(listing.externalItemId),evidence:item.financialEvidence,status:item.unitEconomics.status,
          romi:item.unitEconomics.romi??null,marginRub:item.unitEconomics.marginKopecks===undefined?null:item.unitEconomics.marginKopecks/100,
          marginKopecks:item.unitEconomics.marginKopecks??null,spendKopecks:item.unitEconomics.spendKopecks??null,
          qualifiedLeads:item.unitEconomics.qualifiedLeads??null,costPerQualifiedLeadKopecks:item.unitEconomics.costPerQualifiedLeadKopecks??null,
          costPerDealKopecks:item.unitEconomics.costPerDealKopecks??null,
          deals:item.financialDealCount??null,spendRub:item.unitEconomics.spendKopecks===undefined?null:item.unitEconomics.spendKopecks/100,
          cohortMaturesAt:item.cohortMaturesAt??null,limitations:item.unitEconomics.limitations};
      });
      const economicsByListing=new Map(economics.map(x=>[x.listingId,x]));
      const financiallyGatedDecisions=decisions.map(decision=>{
        const financial=economicsByListing.get(decision.listingId);
        if(decision.action!=="SCALE_CANDIDATE")return {...decision,financial};
        if(financial?.status==="FULL_ROMI"&&typeof financial.romi==="number"&&financial.romi>0)
          return {...decision,financial};
        if(financial?.status==="FULL_ROMI")
          return {...decision,action:"REVIEW_REDUCTION" as const,label:"Проверить сокращение по ROMI",
            reason:"Зрелая финансовая когорта показывает ROMI не выше нуля. Проверьте маржу, расходы и качество атрибуции до любых изменений бюджета.",financial};
        return {...decision,action:"COLLECT_DATA" as const,label:"Сначала подтвердить окупаемость",
          reason:"Стоимость квалифицированного лида выглядит конкурентной, но зрелая прямая финансовая когорта пока не подтверждает положительный ROMI. Масштабирование преждевременно.",financial};
      });
      const doseLearning=learningStore?buildPromotionDoseLearningReport({
        experiments:await learningStore.listPromotionDoseExperiments(),
        history:await learningStore.listPromotionDoseEvaluationHistory(),
        now:new Date().toISOString(),
      }):null;
      sendJson(res,200,{generatedAt:new Date().toISOString(),observations:observations.length,reports,integrated,queryPerformance,queryContentComparisons,
        decisions:financiallyGatedDecisions,economics,
        profitabilityRanking:buildProfitabilityRanking(economics.map(item=>({
          listingId:item.listingId,status:item.status,spendKopecks:item.spendKopecks??null,marginKopecks:item.marginKopecks??null,
          romi:item.romi,qualifiedLeads:item.qualifiedLeads??null,costPerQualifiedLeadKopecks:item.costPerQualifiedLeadKopecks??null,
          deals:item.deals,costPerDealKopecks:item.costPerDealKopecks??null,
        }))),
        portfolioReadiness:economicSnapshot?buildPortfolioBudgetReadiness([...economicSnapshot.listings.values()]):null,
        doseLearning,financialAttribution:economicSnapshot?.financialAttribution.coverage??null}); return;
    }
    if (req.method === "POST" && req.url === "/api/promotion-intelligence/observations") {
      if (!promotionRankStore) { sendJson(res,503,{error:"Для аналитики продвижения настройте DATABASE_URL и примените миграции"}); return; }
      const raw=await readBody(req);
      if (!isObject(raw)) { sendJson(res,400,{error:"Некорректные данные замера"}); return; }
      const spendRub=raw.spendRub===undefined||raw.spendRub===null||raw.spendRub===""?undefined:Number(raw.spendRub);
      const observation=await promotionRankStore.record({
        listingId:String(raw.listingId??""),searchQuery:String(raw.searchQuery??""),city:String(raw.city??""),
        searchPosition:Number(raw.searchPosition),windowFrom:String(raw.windowFrom??""),windowTo:String(raw.windowTo??""),
        placementType:raw.placementType==="ORGANIC"||raw.placementType==="PROMOTED"?raw.placementType:"UNKNOWN",
        deviceType:raw.deviceType==="MOBILE"||raw.deviceType==="DESKTOP"?raw.deviceType:"UNKNOWN",
        sortOrder:["RELEVANCE","PRICE_ASC","PRICE_DESC","DATE_DESC"].includes(String(raw.sortOrder))?raw.sortOrder as "RELEVANCE"|"PRICE_ASC"|"PRICE_DESC"|"DATE_DESC":"OTHER",
        searchFilters:String(raw.searchFilters??""),
        ...(spendRub===undefined?{}:{spendRub}),
        ...(raw.avitoQuoteRub===undefined||raw.avitoQuoteRub===null||raw.avitoQuoteRub===""?{}:{avitoQuoteRub:Number(raw.avitoQuoteRub)})
      });
      sendJson(res,200,{observation}); return;
    }
    if (req.method === "GET" && req.url === "/api/competitors/report") {
      if (!competitorStore) { sendJson(res, 503, { error: "Для конкурентной разведки настройте DATABASE_URL и примените миграции" }); return; }
      const items = await competitorStore.listLatest(200);
      const cohorts = analyzeCompetitorCohorts(items as unknown as CompetitorObservation[]);
      const marketContent = analyzeMarketContentPatterns(items.map((item: any) => ({
        ...item,
        observedAt: item.observedAt ?? item.lastObservedAt ?? null,
      })) as unknown as import("../src/application/competitive-intelligence/market-content-patterns.js").MarketContentRow[]);
      const titlePerformance = analyzeTitlePerformance(items.map((item: any) => ({ ...item, impressions: null, metricsWindowDays: null, metricsSourceVerified: false })));
      const photoReports = analyzeCompetitorPhotoCohorts(await competitorStore.listLatestPhotoCohort(200) as any);
      sendJson(res, 200, { generatedAt: new Date().toISOString(), observations: items.length, cohorts, marketContent, titlePerformance, photoReports });
      return;
    }
    if (req.method === "GET" && req.url === "/api/competitors") {
      if (!competitorStore) { sendJson(res, 503, { error: "Для конкурентной разведки настройте DATABASE_URL и примените миграции" }); return; }
      sendJson(res, 200, { items: await competitorStore.listLatest() }); return;
    }
    const competitorHistoryMatch = req.method === "GET" ? /^\/api\/competitors\/([0-9a-f-]+)\/history$/.exec(req.url ?? "") : null;
    if (competitorHistoryMatch) {
      if (!competitorStore) { sendJson(res, 503, { error: "Для конкурентной разведки настройте DATABASE_URL" }); return; }
      sendJson(res, 200, { items: await competitorStore.listHistory(competitorHistoryMatch[1]!) }); return;
    }
    const competitorPhotoAnalyzeMatch = req.method === "POST" ? /^\/api\/competitors\/([0-9a-f-]{36})\/photos\/analyze$/.exec(req.url ?? "") : null;
    if (competitorPhotoAnalyzeMatch) {
      if (!competitorStore) { sendJson(res,503,{error:"Для анализа конкурентных фотографий настройте DATABASE_URL и примените миграцию 0056"}); return; }
      if (!apiKey) { sendJson(res,503,{error:"На сервере не задан OPENAI_API_KEY"}); return; }
      const raw=await readBody(req,24_000_000);
      if(!isObject(raw)||typeof raw.snapshotId!=="string"||!Array.isArray(raw.photos)||raw.photos.length<1||raw.photos.length>4){
        sendJson(res,400,{error:"Передайте ID снимка и от 1 до 4 фотографий"});return;
      }
      if(!await competitorStore.snapshotBelongsToListing(competitorPhotoAnalyzeMatch[1]!,raw.snapshotId)){
        sendJson(res,404,{error:"Снимок не принадлежит выбранному объявлению конкурента"});return;
      }
      const analyzer=new OpenAIVisionCompetitorPhotoAnalyzer({
        responses:{create:async(input:Record<string,unknown>)=>{
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45_000);
          try{const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",signal:controller.signal,
            headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify(input)});
            if(!response.ok)throw new Error("OpenAI vision HTTP "+response.status);
            return await response.json() as {output_text?:string};
          }finally{clearTimeout(timer);}
        }}
      },modelName);
      const assessments=await Promise.all(raw.photos.map(async(item,index)=>{
        if(!isObject(item)||typeof item.name!=="string"||typeof item.dataUrl!=="string")throw new Error("Некорректная фотография №"+(index+1));
        const position=Number(item.position);
        if(!Number.isInteger(position)||position<1||position>40)throw new Error("Позиция фотографии должна быть от 1 до 40");
        const match=/^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(item.dataUrl);
        if(!match)throw new Error("Поддерживаются только JPEG, PNG, WEBP и GIF");
        const bytes=Buffer.from(match[2]??"","base64");
        if(!bytes.length||bytes.length>4*1024*1024)throw new Error("Каждая фотография должна быть не более 4 МБ");
        const fileName=item.name.replace(/[\\\\/]/g,"_").slice(0,160)||("photo-"+position);
        return analyzer.analyze({position,fileName,dataUrl:item.dataUrl,sha256:createHash("sha256").update(bytes).digest("hex")});
      }));
      sendJson(res,200,{model:modelName,assessments});return;
    }
    const competitorPhotoSaveMatch = req.method === "POST" ? /^\/api\/competitors\/([0-9a-f-]{36})\/photos$/.exec(req.url ?? "") : null;
    if(competitorPhotoSaveMatch){
      if(!competitorStore){sendJson(res,503,{error:"Для сохранения визуальных наблюдений настройте DATABASE_URL и примените миграцию 0056"});return;}
      const raw=await readBody(req,256_000);
      if(!isObject(raw)||typeof raw.snapshotId!=="string"||!Array.isArray(raw.photos)||raw.photos.length<1||raw.photos.length>40){
        sendJson(res,400,{error:"Передайте снимок и от 1 до 40 визуальных описаний фотографий"});return;
      }
      const photos=raw.photos.map((item,index)=>{
        if(!isObject(item))throw new Error("Некорректное описание фотографии №"+(index+1));
        const number=(key:string)=>{const value=item[key];if(typeof value!=="number"||!Number.isFinite(value)||value<0||value>1)throw new Error("Некорректная оценка "+key);return value;};
        if(typeof item.position!=="number"||!Number.isInteger(item.position)||item.position<1||item.position>40)throw new Error("Некорректная позиция фотографии");
        if(typeof item.fileName!=="string"||item.fileName.length<1||item.fileName.length>160)throw new Error("Некорректное имя файла");
        if(typeof item.sha256!=="string"||!/^[a-f0-9]{64}$/.test(item.sha256))throw new Error("Некорректный SHA-256");
        if(typeof item.scene!=="string"||!(COMPETITOR_PHOTO_SCENES as readonly string[]).includes(item.scene))throw new Error("Неизвестная сцена фотографии");
        if(typeof item.hasTextOverlay!=="boolean"||typeof item.hasWatermark!=="boolean")throw new Error("Некорректные визуальные признаки");
        for(const key of ["width","height"])if(item[key]!==null&&item[key]!==undefined&&(!Number.isInteger(item[key])||Number(item[key])<=0||Number(item[key])>30000))throw new Error("Некорректные размеры фотографии");
        if(typeof item.visualFeedback!=="string"||item.visualFeedback.length>1200)throw new Error("Некорректный комментарий модели");
        return {position:item.position,fileName:item.fileName,sha256:item.sha256,scene:item.scene,
          qualityScore:number("qualityScore"),brightnessScore:number("brightnessScore"),clutterScore:number("clutterScore"),
          informationScore:number("informationScore"),modelConfidence:number("modelConfidence"),
          hasTextOverlay:item.hasTextOverlay,hasWatermark:item.hasWatermark,width:item.width??null,height:item.height??null,
          visualFeedback:item.visualFeedback};
      });
      const result=await competitorStore.recordPhotoObservations(competitorPhotoSaveMatch[1]!,raw.snapshotId,photos,modelName);
      sendJson(res,200,{...result,note:"Сохранены только визуальные признаки и порядок. Бинарные файлы фотографий не сохранялись."});return;
    }

    if (req.method === "POST" && req.url === "/api/competitors/import") {
      if (!competitorStore) { sendJson(res, 503, { error: "Для конкурентной разведки настройте DATABASE_URL и примените миграции" }); return; }
      const raw = await readBody(req);
      if (!isObject(raw)) { sendJson(res, 400, { error: "Некорректные данные наблюдения" }); return; }
      const snapshot = buildCompetitorSnapshot(raw);
      const result = await competitorStore.recordObservation(snapshot);
      sendJson(res, 200, { ...result, note: "Метрики просмотров и контактов не получены и не предполагаются." }); return;
    }

    if (req.method === "POST" && req.url === "/api/draft") {
      if (!apiKey) { sendJson(res, 503, { error: "На сервере не задан OPENAI_API_KEY" }); return; }
      const raw = await readBody(req);
      let input: ReturnType<typeof makeInput>;
      if (isObject(raw) && typeof raw.propertyPassportId === "string" && raw.propertyPassportId.length > 0) {
        if (!/^[0-9a-f-]{36}$/i.test(raw.propertyPassportId)) { sendJson(res, 400, { error: "Некорректный ID карточки объекта" }); return; }
        if (!propertyPassportStore) { sendJson(res, 503, { error: "Для генерации из карточки объекта настройте DATABASE_URL и примените миграции" }); return; }
        const passport = await propertyPassportStore.get(raw.propertyPassportId);
        if (!passport) { sendJson(res, 404, { error: "Карточка объекта не найдена" }); return; }
        const confirmed = await propertyPassportStore.confirmedFacts(raw.propertyPassportId);
        if (!confirmed.length) { sendJson(res, 409, { error: "В карточке пока нет подтверждённых фактов. Проверьте документ и подтвердите характеристики." }); return; }
        const fieldMap: Record<string, string> = {
          propertyType:"propertyType", rooms:"rooms", areaM2:"area", kitchenAreaM2:"kitchenArea", floor:"floor",
          floorsTotal:"floorsTotal", priceRubles:"price", city:"city", district:"district", complex:"complex",
          address:"address", renovation:"renovation", layout:"layout", view:"view", transport:"transport", infrastructure:"infrastructure"
        };
        const trusted: Record<string, unknown> = {
          propertyId: passport.id, audience: raw.audience, searchIntent: raw.searchIntent, maxTitleLength: raw.maxTitleLength
        };
        for (const fact of confirmed) {
          const field = fieldMap[fact.key];
          if (field) trusted[field] = fact.value;
        }
        input = makeInput(trusted, "property-passport:" + passport.id);
      } else {
        input = makeInput(raw);
      }
      const marketReports = competitorStore
        ? analyzeMarketContentPatterns((await competitorStore.listLatest(200)).map((item: any) => ({
            ...item, observedAt: item.observedAt ?? item.lastObservedAt ?? null,
          })) as unknown as import("../src/application/competitive-intelligence/market-content-patterns.js").MarketContentRow[])
        : [];
      const competitorGuidance = buildCompetitorEditorialGuidance(marketReports, {
        city: input.city, ...(input.district ? { district: input.district } : {}),
        propertyType: "apartment", rooms: input.property.rooms ?? -1,
        ...(input.property.areaM2 !== undefined ? { areaSqm: input.property.areaM2 } : {}),
        ...(input.property.priceKopecks !== undefined ? { priceRub: input.property.priceKopecks / 100 } : {}),
        ...(input.searchIntent ? { searchQuery: input.searchIntent } : {}),
      });
      const model = new OpenAICopywriterModel(apiKey, modelName);
      const variants = await createReviewedVariants(model, {
        ...input, ...(competitorGuidance.items.length ? { editorialGuidance: competitorGuidance.items } : {}),
      });
      const saved = contentStore ? await contentStore.saveDraft(input.property, variants.map(({ angle, content }) => ({ ...content, generator: { ...content.generator, provider: "openai", model: modelName, angle } }))) : false;
      sendJson(res, 200, {
        model: modelName,
        generatedAt: new Date().toISOString(), propertyId: input.property.id, saved,
        ...(isObject(raw) && typeof raw.propertyPassportId === "string" ? { source: "CONFIRMED_PROPERTY_PASSPORT", propertyPassportId: raw.propertyPassportId } : { source: "MANUAL_FORM" }),
        competitorGuidance,
        variants: variants.map(({ angle, content, critique }) => ({
          id: content.id, angle, title: content.title, description: content.description,
          complianceStatus: content.complianceStatus, critique,
          usedFacts: content.claims.map(claim => claim.claim),
        })),
        publicationReady: variants.some(v => v.content.complianceStatus === "PASSED"),
        note: "Черновики не публикуются. Перед публикацией обязательна проверка сотрудником.",
      });
      return;
    }

    if (req.method === "POST" && req.url === "/api/photo-assess") {
      if (!apiKey) { sendJson(res, 503, { error: "На сервере не задан OPENAI_API_KEY" }); return; }
      const raw = await readBody(req, 24_000_000);
      if (!isObject(raw) || !Array.isArray(raw.photos) || raw.photos.length < 1 || raw.photos.length > 8) {
        sendJson(res, 400, { error: "Передайте от 1 до 8 фотографий" }); return;
      }
      const analyzer = new OpenAIVisionMediaAnalyzer({
        responses: { create: async (input: Record<string, unknown>) => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 45_000);
          try {
            const response = await fetch("https://api.openai.com/v1/responses", {
              method: "POST", signal: controller.signal,
              headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
              body: JSON.stringify(input),
            });
            if (!response.ok) throw new Error("OpenAI vision HTTP " + response.status);
            return await response.json() as { output_text?: string };
          } finally { clearTimeout(timer); }
        } },
      }, modelName);
      const assessments = [];
      for (let i = 0; i < raw.photos.length; i++) {
        const item = raw.photos[i];
        if (!isObject(item) || typeof item.name !== "string" || typeof item.dataUrl !== "string") {
          throw new Error("Некорректный формат фотографии №" + (i + 1));
        }
        const match = /^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(item.dataUrl);
        if (!match) throw new Error("Поддерживаются только JPEG, PNG, WEBP и GIF");
        const bytes = Buffer.from(match[2] ?? "", "base64");
        if (bytes.length === 0 || bytes.length > 4 * 1024 * 1024) throw new Error("Каждая фотография должна быть не более 4 МБ");
        const assessment = await analyzer.analyze({ mediaId: "upload-" + (i + 1), sourceUrl: item.dataUrl });
        assessments.push({ name: item.name.slice(0, 160), preview: item.dataUrl, assessment });
      }
      sendJson(res, 200, { model: modelName, assessments });
      return;
    }
    sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : "Неизвестная ошибка" });
  }
});
server.listen(port, host, () => {
  process.stdout.write("Content Studio: http://" + host + ":" + port + "\n");
  if (!apiKey) process.stdout.write("Set OPENAI_API_KEY to enable generation.\n");
});
