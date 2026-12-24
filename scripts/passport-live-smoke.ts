import { fetchPublicHtml } from "../src/integrations/property-collector/safe-http-fetcher.js";
import { HostRateLimiter } from "../src/integrations/property-collector/host-rate-limiter.js";
import { extractStructuredPropertyPage } from "../src/integrations/property-collector/structured-page-extractor.js";
import { collectDeveloperSiteCandidates } from "../src/integrations/property-collector/collect-developer-site.js";
import { isClearlyComplexScopedPage, isWithinComplexSeedPath, resolveComplexSeedIdentity } from "../src/application/property/resolve-complex-seed.js";

const SITES = [
  // Three project landing pages that passed robots preflight; two are separate projects on one developer portal.
  { id: "clouds", name: "Облака", url: "https://semya.group/oblaka" },
  { id: "dom-48", name: "Дом 48", url: "https://semya.group/dom-48" },
  { id: "eclipse", name: "Эклипс", url: "https://rzv.ru/objects/v-realizatsii/eklips/" },
  // First owner-selected real pilot. This remains an isolated public-GET smoke:
  // it does not persist a passport, register official authority, or publish a listing.
  { id: "metropol", name: "Метрополь", url: "https://rzv.ru/objects/v-realizatsii/metropol/" },
] as const;

type RobotsRule = { allow: boolean; path: string };

function robotsAllows(body: string, target: URL): { allowed: boolean; reason: string } {
  const groups: Array<{ agents: string[]; rules: RobotsRule[] }> = [];
  let current: { agents: string[]; rules: RobotsRule[] } | undefined;
  let hasRules = false;

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.split("#", 1)[0]?.trim() ?? "";
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === "user-agent") {
      if (!current || hasRules) {
        current = { agents: [], rules: [] };
        groups.push(current);
        hasRules = false;
      }
      current.agents.push(value.toLowerCase());
      continue;
    }
    if ((key === "allow" || key === "disallow") && current) {
      current.rules.push({ allow: key === "allow", path: value });
      hasRules = true;
    }
  }

  const exact = groups.filter(group => group.agents.some(agent => agent !== "*" && "avitocontentstudio/1.0".startsWith(agent)));
  const selected = exact.length ? exact : groups.filter(group => group.agents.includes("*"));
  if (!selected.length) return { allowed: true, reason: "robots.txt has no matching user-agent rules" };

  const path = target.pathname + target.search;
  const matching = selected.flatMap(group => group.rules).filter(rule => {
    if (!rule.path) return false;
    const prefix = rule.path.replace(/\*.*$/, "").replace(/\$$/, "");
    return path.startsWith(prefix);
  }).sort((a, b) => b.path.length - a.path.length);

  const strongest = matching[0];
  return strongest && !strongest.allow
    ? { allowed: false, reason: `robots.txt disallows ${path} for AvitoContentStudio` }
    : { allowed: true, reason: "robots.txt permits the requested path" };
}

async function checkRobots(url: string, limiter: HostRateLimiter): Promise<{ allowed: boolean; reason: string }> {
  const target = new URL(url);
  try {
    const robots = await fetchPublicHtml(new URL("/robots.txt", target.origin).toString(), {
      timeoutMs: 8_000,
      maxBytes: 128 * 1024,
      maxRedirects: 2,
      hostLimiter: limiter,
      acceptedContentTypes: ["text/plain", "text/html"],
    });
    return robotsAllows(robots.body, target);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("HTTP 404")) return { allowed: true, reason: "robots.txt is absent (HTTP 404)" };
    return { allowed: false, reason: `robots.txt could not be verified: ${message}` };
  }
}

const observedAt = new Date().toISOString();
const reports: Array<Record<string, unknown>> = [];
let resolvedCollections = 0;
let multiPageCollections = 0;
let totalCandidateFacts = 0;

for (const site of SITES) {
  const limiter = new HostRateLimiter({ minIntervalMs: 1_000, maxConcurrentPerHost: 1 });
  const permission = await checkRobots(site.url, limiter);
  if (!permission.allowed) {
    reports.push({ site: site.name, status: "SKIPPED_ROBOTS", reason: permission.reason });
    continue;
  }

  try {
    const seed = await fetchPublicHtml(site.url, {
      timeoutMs: 12_000,
      maxBytes: 2 * 1024 * 1024,
      maxRedirects: 4,
      hostLimiter: limiter,
    });
    const extraction = extractStructuredPropertyPage(seed.body, seed.finalUrl);
    const identity = resolveComplexSeedIdentity(extraction, seed.finalUrl);

    if (identity.status !== "RESOLVED" || !isClearlyComplexScopedPage(extraction, identity.status === "RESOLVED" ? identity.identity : undefined)) {
      reports.push({
        site: site.name,
        status: "IDENTITY_UNRESOLVED",
        httpStatus: seed.statusCode,
        contentType: seed.contentType,
        bytes: seed.bodyBytes.byteLength,
        candidateCount: extraction.candidates.length,
        complexCandidates: extraction.candidates.filter(candidate => candidate.subjectHint === "COMPLEX").length,
        pageTitle: extraction.pageTitle ?? null,
        canonicalUrl: extraction.canonicalUrl ?? null,
        candidates: extraction.candidates.map(candidate => ({
          fieldKey: candidate.fieldKey,
          value: candidate.value.slice(0, 180),
          strategy: candidate.strategy,
          subjectHint: candidate.subjectHint,
          locator: candidate.locator,
        })),
        visibleTextBlocks: extraction.visibleTextBlocks.slice(0, 12),
        reason: identity.status === "UNRESOLVED" ? identity.reason : "Seed page also contains narrower building/lot subjects.",
      });
      continue;
    }

    const source = {
      id: `live-smoke-${site.id}`,
      kind: "DEVELOPER_WEBSITE" as const,
      authority: "OFFICIAL_DEVELOPER" as const,
      evidenceClass: "A" as const,
      title: `Official developer website — ${site.name}`,
      url: new URL(site.url).origin,
      accessStatus: "ALLOWED" as const,
      registeredAt: observedAt,
    };

    let id = 0;
    const collection = await collectDeveloperSiteCandidates(site.url, {
      source,
      observedAt,
      seedPageSnapshot: seed,
      seedPageAssignment: { scope: "COMPLEX", subjectId: `complex-${site.id}` },
      assignPage: ({ url: pageUrl, extraction: pageExtraction }) => {
        if (!pageExtraction) return undefined;
        const pathScoped = isWithinComplexSeedPath(seed.finalUrl, pageUrl);
        return isClearlyComplexScopedPage(pageExtraction, identity.identity, { seedUrl: seed.finalUrl, pageUrl })
          ? { scope: "COMPLEX", subjectId: `complex-${site.id}`, basis: pathScoped ? "PROJECT_PATH" : "IDENTITY_MATCH" }
          : undefined;
      },
      createId: kind => `${kind}-${site.id}-${++id}`,
      maxHtmlPages: 8,
      onlyAssignedPages: true,
      strictSubjectHints: true,
      fetchOptions: {
        timeoutMs: 12_000,
        maxBytes: 2 * 1024 * 1024,
        maxRedirects: 4,
        hostLimiter: limiter,
      },
    });

    const invalidFacts = collection.factCandidates.filter(fact =>
      fact.status !== "CANDIDATE" || fact.scope !== "COMPLEX" || fact.subjectId !== `complex-${site.id}` ||
      fact.sourceId !== source.id,
    );
    if (invalidFacts.length) throw new Error(`Scope/provenance invariant failed for ${invalidFacts.length} fact candidates.`);

    if (collection.factCandidates.length === 0) throw new Error(`Identity resolved but no sourced CANDIDATE facts were produced for ${site.name}.`);
    resolvedCollections += 1;
    totalCandidateFacts += collection.factCandidates.length;
    const assignedPageUrls = [...new Set(collection.artifacts.map(artifact => artifact.url).filter((url): url is string => !!url))];
    if (assignedPageUrls.length >= 2 && collection.factCandidates.length > 0) multiPageCollections += 1;
    reports.push({
      site: site.name,
      status: "COLLECTED",
      identity: identity.identity,
      pageCount: collection.pages.length,
      assignedArtifacts: collection.artifacts.length,
      assignedPageUrls,
      evidenceCount: collection.evidence.length,
      candidateFacts: collection.factCandidates.length,
      unassignedPages: collection.unassignedPages.map(page => ({ url: page.url, title: page.title ?? null, candidateCount: page.candidateCount })),
      skipped: collection.skipped.map(item => ({ url: item.url, reason: item.reason })),
    });
  } catch (error) {
    reports.push({ site: site.name, status: "FETCH_OR_COLLECTION_FAILED", reason: error instanceof Error ? error.message : String(error) });
  }
}

const accessProbes = [
  { id: "metropol-lot-131", url: "https://rzv.ru/flat/flat-6997383/" },
  { id: "metropol-developer-brochure", url: "https://rzv.ru/upload/iblock/aa8/4hoq0hsnqqbx0wu523nrt0u6y8hlc0iv/630KH300_buklet_Metropol_27.10_03.pdf" },
];
const accessProbeReports: Array<Record<string, unknown>> = [];
for (const probe of accessProbes) {
  const limiter = new HostRateLimiter({ minIntervalMs: 1_000, maxConcurrentPerHost: 1 });
  const permission = await checkRobots(probe.url, limiter);
  accessProbeReports.push({
    id: probe.id,
    url: probe.url,
    status: permission.allowed ? "ROBOTS_ALLOW" : "ROBOTS_DISALLOW_OR_UNVERIFIED",
    reason: permission.reason,
  });
}

console.log(JSON.stringify({ observedAt, reports, accessProbeReports, totals: { resolvedCollections, multiPageCollections, totalCandidateFacts } }, null, 2));
if (resolvedCollections < 3 || multiPageCollections < 2 || totalCandidateFacts < 12) {
  throw new Error("Live-site acceptance not met: three permitted developer project pages, including two multi-page collections, must produce sourced candidate facts.");
}
