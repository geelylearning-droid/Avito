import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("passport applicability endpoint remains behind the global Basic Auth gate", () => {
  const authGate = source.indexOf("if (authConfigured && !isValidBasicAuth");
  const route = source.indexOf("const passportApplicabilityMatch");
  assert.ok(authGate >= 0 && route > authGate, "the auth gate must run before the applicability endpoint");
});
test("applicability endpoint enforces optimistic versioning and persists through the application service", () => {
  const route = source.slice(source.indexOf("const passportApplicabilityMatch"), source.indexOf("const passportVersionsMatch"));
  assert.ok(route.includes("raw.expectedVersion"), "the request must include the expected version");
  assert.ok(route.includes('sendJson(res, 409'), "stale or concurrent writes must return HTTP 409");
  assert.ok(route.includes("persistPassportApplicabilityDecision"), "writes must use the versioned application service");
  assert.ok(route.includes("new PostgresPropertyPassportStore(pool)"), "writes must use the existing append-only passport store");
});

test("normalized fact registry endpoint is authenticated, read-only and validates filters", () => {
  const authGate = source.indexOf("if (authConfigured && !isValidBasicAuth");
  const route = source.indexOf("const passportFactsMatch");
  const end = source.indexOf("const passportVersionsMatch", route);
  const body = source.slice(route, end);
  assert.ok(route > authGate, "fact registry must remain behind Basic Auth");
  assert.ok(body.includes('req.method === "GET"'), "fact registry is read-only");
  assert.ok(body.includes("passportFactsUrl.pathname"), "query filters must not prevent route matching");
  assert.ok(body.includes("listNormalizedFacts"), "route must query the normalized PostgreSQL projection");
  assert.ok(body.includes("allowedStatuses"), "route must validate status filters");
  assert.ok(body.includes("rawLimit > 100"), "route must cap page size");
  assert.ok(body.includes("PASSPORT_FACT_REGISTRY_NOT_READY"), "missing migration must return an explicit setup response");
});

test("normalized fact registry validates and reads an explicit historical version", () => {
  const route = source.slice(source.indexOf("const passportFactsMatch"), source.indexOf("const passportVersionsMatch"));
  assert.ok(route.includes('url.searchParams.get("version")'), "the endpoint must accept a version filter");
  assert.ok(route.includes("Number.isSafeInteger(requestedVersion)"), "version must be a positive safe integer");
  assert.ok(route.includes("store.listVersions"), "selected version must belong to this passport");
  assert.ok(route.includes("Версия паспорта не найдена"), "unknown version must return a not-found response");
  assert.ok(route.includes("{ version: requestedVersion }"), "the exact requested version must reach the read model");
});

test("Content Studio exposes a read-only historical version selector for the fact registry", () => {
  assert.ok(source.includes('id="passport-facts-version"'), "fact registry must expose a version selector");
  const refresh = source.slice(source.indexOf("async function passportRefreshFactRegistry()"), source.indexOf('document.getElementById("passport-facts-refresh")'));
  assert.ok(refresh.includes('query.set("version",version)'), "selected version must be sent to the read API");
  const versions = source.slice(source.indexOf("async function passportRefreshVersions()"), source.indexOf('document.getElementById("passport-open")'));
  assert.ok(versions.includes("versionSelect.innerHTML"), "selector options must come from persisted passport history");
  assert.ok(versions.includes('versionSelect.value=""'), "the latest version must remain the default");
  assert.ok(source.includes('document.getElementById("passport-facts-version").addEventListener("change",passportRefreshFactRegistry)'), "changing version must refresh the fact register");
});

test("Content Studio can reopen a saved passport and restore its fact review queue", () => {
  assert.ok(source.includes('id="passport-open-id"'), "operator must be able to enter a saved passport ID");
  assert.ok(source.includes('id="passport-open"'), "operator must have an explicit open action");
  assert.ok(source.includes('fetch("/api/property-passport/"+encodeURIComponent(passportId)'), "saved passport must be loaded from the authenticated latest-snapshot API");
  assert.ok(source.includes("passportRenderReviewCards(data.passport.facts||[])"), "reopened snapshots must restore the manager review queue");
  assert.ok(source.includes("await passportRefreshFactRegistry()"), "reopened passports must refresh the normalized read view");
});

test("passport-backed draft endpoint is authenticated and uses only the latest selected-lot snapshot", () => {
  const authGate = source.indexOf("if (authConfigured && !isValidBasicAuth");
  const route = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/draft")');
  const end = source.indexOf('if (req.method === "POST" && req.url === "/api/draft")', route);
  const body = source.slice(route, end);
  assert.ok(route > authGate, "passport-backed generation must remain behind Basic Auth");
  assert.ok(body.includes("generateNewBuildVariantsFromLatestPassport"), "route must use the shared copywriting pipeline adapter");
  assert.ok(body.includes("getLatestVersion") || body.includes("PostgresPropertyPassportStore"), "route must load persisted passport data");
  assert.ok(body.includes("selectedLotId"), "the operator must explicitly select one lot");
  assert.ok(body.includes("constructionStage"), "construction stage must be explicit");
  assert.ok(body.includes('sendJson(res, 422'), "blocked passports must not generate a draft");
  assert.ok(body.includes("contentStore.saveDraft"), "generated variants must enter the existing draft store");
  assert.ok(body.includes("provenance: claim.provenance"), "response must preserve claim evidence lineage");
  assert.ok(body.includes("managerDecision: \"NOT_REVIEWED\""), "generation must leave manager decision unreviewed");
  assert.ok(body.includes("exportAvailable: true"), "draft export remains available independently of publication readiness");
  assert.ok(body.includes("publicationReady: !!brokerPersona"), "publication readiness must require the configured responsible agent");
});

test("Content Studio keeps export owner-controlled and removes employee publication approval", () => {
  assert.ok(source.includes("exportAvailable: true"), "saved drafts remain exportable independently of publication readiness");
  assert.ok(source.includes("publicationReady: !!brokerPersona"), "publication readiness must require a configured responsible agent");
  assert.ok(!source.includes("решение менеджера: не принято"), "the operator UI must not ask for a manager decision");
  assert.ok(!source.includes("data-open-manager-review"), "manager approval is not an operator action");
});

test("Content Studio exposes passport-backed listing generation for one explicitly selected lot", () => {
  assert.ok(source.includes('id="passport-copy-lot"'), "operator must choose a concrete apartment");
  assert.ok(source.includes('id="passport-copy-stage"'), "construction stage must be selected");
  assert.ok(source.includes('id="passport-copy-generate"'), "operator must have an explicit generation action");
  assert.ok(source.includes('fetch("/api/property-passport/draft"'), "UI must call the passport-backed draft endpoint");
  assert.ok(source.includes("passportRenderCopyLotOptions()"), "lot choices must come from the currently opened passport");
});

test("passport-backed generation exposes and forwards the existing Buyer Brief fields", () => {
  const route = source.slice(source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/draft")'), source.indexOf('if (req.method === "POST" && req.url === "/api/draft")'));
  for (const id of [
    "passport-copy-buyer-context",
    "passport-copy-buyer-goal",
    "passport-copy-buyer-hard",
    "passport-copy-buyer-preferences",
    "passport-copy-buyer-concerns",
  ]) {
    assert.ok(source.includes('id="' + id + '"'), "passport form must expose " + id);
  }
  assert.ok(source.includes("buyerAudienceContext:document.getElementById"), "UI must send buyer context");
  assert.ok(source.includes("buyerHardRequirements:document.getElementById"), "UI must send hard requirements");
  assert.ok(source.includes("buyerPreferences:document.getElementById"), "UI must send preferences");
  assert.ok(source.includes("buyerConcerns:document.getElementById"), "UI must send concerns");
  for (const id of [
    "passport-copy-buyer-situation", "passport-copy-buyer-trigger",
    "passport-copy-buyer-financial", "passport-copy-buyer-progress",
    "passport-copy-buyer-criteria", "passport-copy-buyer-alternatives",
    "passport-copy-buyer-reported", "passport-copy-buyer-observed",
    "passport-copy-buyer-inferences", "passport-copy-buyer-hypotheses",
    "passport-copy-buyer-evidence-source", "passport-copy-buyer-evidence-date",
  ]) {
    assert.ok(source.includes('id="' + id + '"'), "Buyer Brief must expose " + id);
  }
  for (const [field, inputId] of [
    ["buyerSituation", "passport-copy-buyer-situation"],
    ["buyerTrigger", "passport-copy-buyer-trigger"],
    ["buyerFinancialContext", "passport-copy-buyer-financial"],
    ["buyerDecisionProgress", "passport-copy-buyer-progress"],
    ["buyerDecisionCriteria", "passport-copy-buyer-criteria"],
    ["buyerAlternativesConsidered", "passport-copy-buyer-alternatives"],
    ["buyerReportedStatements", "passport-copy-buyer-reported"],
    ["buyerObservedActions", "passport-copy-buyer-observed"],
    ["buyerInferences", "passport-copy-buyer-inferences"],
    ["buyerHypotheses", "passport-copy-buyer-hypotheses"],
    ["buyerEvidenceSource", "passport-copy-buyer-evidence-source"],
    ["buyerEvidenceCapturedAt", "passport-copy-buyer-evidence-date"],
  ] as const) {
    assert.ok(source.includes(field + ":document.getElementById(\"" + inputId + "\")"), "UI must send " + field);
  }
  assert.ok(route.includes("parseBuyerBriefInput(raw)"), "HTTP route must validate and parse Buyer Brief");
  assert.ok(route.includes("buyerBrief ? { buyerBrief }"), "route must pass the parsed brief into the shared copywriter");
  const parser = source.slice(source.indexOf("function parseBuyerBriefInput"), source.indexOf("function makeInput"));
  for (const field of [
    "situation", "trigger", "financialContext", "decisionProgress", "decisionCriteria",
    "alternativesConsidered", "reportedStatements", "observedActions", "inferences",
    "hypotheses", "evidenceSource", "evidenceCapturedAt",
  ]) {
    assert.ok(parser.includes(field), "Buyer Brief parser must preserve " + field);
  }
  const editRouteStart = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/review-edit")');
  const editRouteEnd = source.indexOf('if (req.method === "POST" && req.url === "/api/synthetic-demo")', editRouteStart);
  const editRoute = source.slice(editRouteStart, editRouteEnd);
  assert.ok(editRoute.includes("contentStore.updateVersion"), "saving an edit must preserve the original stored Buyer Brief as part of version metadata");
  const storeSource = readFileSync(new URL("../src/infrastructure/db/postgres-content-studio-store.ts", import.meta.url), "utf8");
  const updateStart = storeSource.indexOf("async updateVersion");
  const updateEnd = storeSource.indexOf("\n  }", updateStart);
  const update = storeSource.slice(updateStart, updateEnd);
  assert.ok(update.includes("...((previous.generator ?? {}) as Record<string,unknown>)"), "all stored Buyer Brief fields must carry forward without rebuilding or rechecking them");
  assert.ok(update.includes("editedFromVersionId: id"), "the saved edit must retain exact source-version lineage");
});

test("manager fact-review endpoint is authenticated, version-checked and append-only", () => {
  const authGate = source.indexOf("if (authConfigured && !isValidBasicAuth");
  const routeStart = source.indexOf("const passportReviewMatch");
  const routeEnd = source.indexOf("const passportApplicabilityMatch", routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(routeStart > authGate, "manager decisions must remain behind Basic Auth");
  assert.ok(route.includes("raw.expectedVersion"), "every decision must carry the expected passport version");
  assert.ok(route.includes("raw.factId"), "the decision must target one explicit fact");
  assert.ok(route.includes("APPROVE") && route.includes("RECHECK") && route.includes("REJECT") && route.includes("CORRECT"), "only explicit manager actions are accepted");
  assert.ok(route.includes('sendJson(res, 409'), "stale manager screens must receive HTTP 409");
  assert.ok(route.includes("latest.version !== Number(raw.expectedVersion)"), "the latest persisted version must be compared before writing");
  assert.ok(route.includes("reviewPassportFact("), "decisions must use the existing domain/application decision core");
  assert.ok(route.includes("store.saveVersion({ version, rawArtifacts: [] })"), "each decision must create a new immutable passport version");
  assert.ok(route.includes('sendJson(res, 201'), "a persisted decision must return the new version");
});

test("manager review controls submit the current version and refresh the existing passport workspace", () => {
  const handlerStart = source.indexOf('document.getElementById("passport-candidate-results").addEventListener("click"');
  const handlerEnd = source.indexOf("</script></body></html>", handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('"/review"'), "review controls must call the authenticated review endpoint");
  assert.ok(handler.includes("const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version"), "the UI must capture the exact passport and version before sending a review");
  assert.ok(handler.includes("const payload={expectedVersion,factId:card.dataset.passportFact,action"), "the UI must submit the captured expected version");
  assert.ok(handler.includes("encodeURIComponent(requestedPassportId)+\"/review\""), "the UI must submit the decision to the captured passport");
  assert.ok(handler.includes("passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion"), "late responses must not overwrite a switched or advanced passport workspace");
  assert.ok(handler.includes("passportWorkspaceState.version=data.version.version"), "the UI must adopt the new immutable version");
  assert.ok(handler.includes("passportRefreshVersions()"), "the UI must refresh version history after a decision");
  assert.ok(handler.includes('action==="RECHECK"?'), "recheck must remain distinct from approval");
});

test("manager fact decisions refresh the canonical review queue without redundant preflight", () => {
  const handlerStart = source.indexOf('document.getElementById("passport-candidate-results").addEventListener("click"');
  const handlerEnd = source.indexOf("</script></body></html>", handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes("passportRenderReviewCards(data.passport.facts||[])"), "all review cards must be rebuilt from the returned immutable snapshot");
  assert.ok(!handler.includes("passportRefreshCopyReadiness()"), "fact decisions do not trigger a redundant generation preflight");
  assert.ok(handler.includes("passportWorkspaceState?.version!==data.version.version"), "late refreshes must not overwrite a newer workspace");
  const rendererStart = source.indexOf("function passportRenderReviewCards(facts)");
  const rendererEnd = source.indexOf("function passportRenderApplicability()", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes("!f.checkedAt") && renderer.includes('f.status==="STALE"'), "a completed candidate recheck should not keep offering a duplicate recheck action");
});

test("fact registry displays the persisted manager review rationale from the canonical snapshot", () => {
  const start = source.indexOf("async function passportRefreshFactRegistry()");
  const end = source.indexOf('document.getElementById("passport-facts-refresh")', start);
  const renderer = source.slice(start, end);
  assert.ok(renderer.includes("snapshotFact?.reviewRationale"), "the registry must read the persisted rationale from the canonical passport snapshot");
  assert.ok(renderer.includes("Основание решения:"), "the manager decision rationale must be visible to operators");
});

test("manager fact-review cards show source authority, evidence locator and excerpt before a decision", () => {
  const start = source.indexOf("function passportRenderReviewCards(facts)");
  const end = source.indexOf("function passportRenderApplicability()", start);
  const renderer = source.slice(start, end);
  assert.ok(renderer.includes("passportWorkspaceState?.passport"), "review cards must resolve evidence from the opened passport");
  assert.ok(renderer.includes("source?.authority"), "manager must see source authority");
  assert.ok(renderer.includes("source?.evidenceClass"), "manager must see evidence class");
  assert.ok(renderer.includes("evidence?.locator"), "manager must see the exact evidence locator");
  assert.ok(renderer.includes("evidence?.excerpt"), "manager must see the source excerpt when available");
  assert.ok(renderer.includes("passportSafeSourceUrl(source?.url)"), "source links must pass through the safe URL policy");
});


test("DOCX upload and mapping APIs reject stale passport snapshots", () => {
  const uploadStart = source.indexOf("const passportUploadMatch");
  const mapStart = source.indexOf("const passportMapMatch", uploadStart);
  const uploadRoute = source.slice(uploadStart, mapStart);
  assert.ok(uploadRoute.includes("Number.isSafeInteger(raw.expectedVersion)"), "DOCX upload must require a positive safe expected version");
  assert.ok(uploadRoute.includes("latest.version !== Number(raw.expectedVersion)"), "DOCX upload must compare the submitted snapshot with the latest passport");
  assert.ok(uploadRoute.includes("sendJson(res, 409"), "DOCX upload must return conflict instead of ingesting into a newer snapshot");

  const mapEnd = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/docx")', mapStart);
  const mapRoute = source.slice(mapStart, mapEnd);
  assert.ok(mapRoute.includes("Number.isSafeInteger(raw.expectedVersion)"), "DOCX mapping must require a positive safe expected version");
  assert.ok(mapRoute.includes("latest.version !== Number(raw.expectedVersion)"), "DOCX mapping must compare the submitted snapshot with the latest passport");
  assert.ok(mapRoute.includes("sendJson(res, 409"), "DOCX mapping must reject stale snapshot writes with a conflict");
});


test("stored DOCX extraction endpoint rehydrates only artifacts belonging to the latest passport snapshot", () => {
  const start = source.indexOf("const passportArtifactExtractionMatch");
  const end = source.indexOf("const passportArtifactMatch", start);
  const route = source.slice(start, end);
  assert.ok(route.includes("\\/artifacts\\/([A-Za-z0-9_-]+)\\/extract"), "stored extraction must have a dedicated read-only route");
  assert.ok(route.includes("^\\/api\\/property-passport"), "the extraction route must use a valid escaped-slash URL matcher");
  assert.ok(route.includes("getLatestVersion(passportId)"), "the endpoint must load the latest passport snapshot");
  assert.ok(route.includes("latest.snapshot.artifacts.find"), "the artifact must belong to that passport snapshot");
  assert.ok(route.includes("getUploadArtifact(passportId, artifactId)"), "the original bytes must be loaded by exact passport and artifact ID");
  assert.ok(route.includes("metadata.sha256 !== artifact.sha256"), "the artifact hash must match passport metadata before extraction");
  assert.ok(route.includes("extractDocxDocument(artifact.content)"), "the original bytes must be re-extracted rather than trusting stale client blocks");
});

test("passport workspace offers a recent saved-passport picker backed by the authenticated list route", () => {
  assert.ok(source.includes('id="passport-recent-list"'), "the primary passport workspace must expose a saved-passport selector");
  assert.ok(source.includes('id="passport-refresh-list"'), "the operator must be able to refresh the saved-passport list");
  assert.ok(source.includes('fetch("/api/property-passports?limit=50"'), "the selector must load real persisted passports");
  assert.ok(source.includes('passport-open-id").value=passportId'), "choosing a saved passport must reuse the existing open flow");
  const routeStart = source.indexOf('passportCollectionUrl.pathname === "/api/property-passports"');
  const routeEnd = source.indexOf("const passportFactsUrl", routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(routeStart >= 0 && route.includes("listLatestPassports(limit, offset)"), "the list API must return latest stored passport snapshots");
  assert.ok(route.includes("Number.isSafeInteger(limit)") && route.includes("Number.isSafeInteger(offset)"), "pagination must be validated");
});

test("applicability target selection excludes already-linked current targets and shows remaining counts", () => {
  assert.ok(source.includes('id="passport-app-target-status"'), "the operator must see how many targets remain available");
  const rendererStart = source.indexOf("function passportRenderApplicability()");
  const rendererEnd = source.indexOf('document.getElementById("passport-app-create").addEventListener', rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes("const hierarchyEligible=rows.filter"), "target candidates must first be bounded by the real passport hierarchy");
  assert.ok(renderer.includes("function currentLinkedIds(factId,targetScope)"), "current relations must be represented as unique target IDs");
  assert.ok(renderer.includes("const linkedIds=currentLinkedIds(fact?.id,allowedScope)"), "current relations for the same fact and target scope must be identified");
  assert.ok(renderer.includes("a.factId===factId&&a.targetScope===targetScope"), "existing links for other facts or scopes must not hide valid targets");
  assert.ok(renderer.includes("(!a.effectiveAt||Date.parse(a.effectiveAt)<=now)&&(!a.expiresAt||Date.parse(a.expiresAt)>now)"), "expired or not-yet-effective relations must not hide targets");
  assert.ok(renderer.includes("const eligible=hierarchyEligible.filter(x=>!linkedIds.has(x.id))"), "already-linked targets must not be offered again");
  assert.ok(renderer.includes("доступно для новой связи")&&renderer.includes("уже связано"), "the UI must explain remaining and already-linked counts");
  assert.ok(renderer.includes("targets.onchange=()=>updateStatus"), "the selected count must update as the operator changes selection");
  assert.ok(renderer.includes("currentLinkedIds(select.value"), "linked counts must count unique objects rather than duplicate relation entries");
  assert.ok(renderer.includes('document.getElementById("passport-app-select-all").onclick='), "bulk selection must be wired without accumulating duplicate listeners");
  assert.ok(renderer.includes("for(const option of targets.options)option.selected=true"), "bulk selection must only select the remaining eligible targets");
  assert.ok(renderer.includes('document.getElementById("passport-app-clear").onclick='), "clear action must be wired");
  assert.ok(renderer.includes("for(const option of targets.options)option.selected=false"), "clear action must not persist a relationship");
});
test("applicability fact selection previews its exact source and evidence before creating a relation", () => {
  assert.ok(source.includes('id="passport-app-fact-evidence"'), "the applicability workspace must expose a fact evidence preview");
  const rendererStart = source.indexOf("function passportRenderApplicability()");
  const rendererEnd = source.indexOf('document.getElementById("passport-app-create").addEventListener', rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes("function updateFactEvidence()"), "the preview must be rendered from the selected fact");
  assert.ok(renderer.includes("find(item=>item.id===fact.sourceId)"), "the preview must resolve the exact registered source");
  assert.ok(renderer.includes("find(item=>item.id===fact.evidenceId)"), "the preview must resolve the exact evidence record");
  assert.ok(renderer.includes("passportSafeSourceUrl(source?.url)"), "external source links must use the existing safe URL policy");
  assert.ok(renderer.includes("evidence?.locator")&&renderer.includes("evidence?.excerpt"), "the preview must show locator and source excerpt");
  assert.ok(renderer.includes("select.onchange=()=>{updateTargets();updateFactEvidence();}"), "changing the source fact must refresh the evidence preview");
  assert.ok(renderer.includes("updateTargets();updateFactEvidence();"), "the preview must be initialized for the default selected fact");
  assert.ok(renderer.includes("Фрагмент доказательства не сохранён."), "missing excerpts must be shown honestly rather than inferred");
});


test("complex-to-lot applicability targets are grouped under their exact building", () => {
  const rendererStart = source.indexOf("function passportRenderApplicability()");
  const rendererEnd = source.indexOf('document.getElementById("passport-app-create").addEventListener', rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes('fact?.scope==="COMPLEX"&&allowedScope==="LOT"'), "grouping must apply only to complex facts targeting lots");
  assert.ok(renderer.includes('.filter(building=>building.complexId===fact.subjectId)'), "only buildings belonging to the selected complex may be displayed");
  assert.ok(renderer.includes("eligible.filter(lot=>lot.buildingId===building.id)"), "each group must contain only lots belonging to that exact building");
  assert.ok(renderer.includes('<optgroup label="'), "the multi-select must visually separate lots by building");
  assert.ok(renderer.includes('targets.innerHTML=fact?.scope==="COMPLEX"&&allowedScope==="LOT"'), "building grouping must not alter other applicability directions");
});

test("applicability fact choices identify the exact complex, building or lot by human-readable name", () => {
  const rendererStart = source.indexOf("function passportRenderApplicability()");
  const rendererEnd = source.indexOf('document.getElementById("passport-app-create").addEventListener', rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes("function factSubjectLabel(fact)"), "the fact's exact source subject must be resolved");
  assert.ok(renderer.includes('if(fact.scope==="COMPLEX")return p.complex.name||fact.subjectId'), "complex facts must show the complex name");
  assert.ok(renderer.includes('if(fact.scope==="BUILDING")return (p.buildings||[]).find(item=>item.id===fact.subjectId)?.name||fact.subjectId'), "building facts must show their exact building name");
  assert.ok(renderer.includes('if(fact.scope==="LOT")return (p.lots||[]).find(item=>item.id===fact.subjectId)?.unitReference||fact.subjectId'), "lot facts must show their exact unit reference");
  assert.ok(renderer.includes("esc(passportScopeLabel(f.scope))")&&renderer.includes("esc(factSubjectLabel(f))"), "fact options must show readable scope and subject identity");
  assert.ok(renderer.includes("esc(factSubjectLabel(fact))"), "the evidence preview must use the same exact subject label");
});
