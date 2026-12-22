import { createHash } from "node:crypto";
import type {
  PassportEvidence,
  PassportFactObservation,
  PassportScope,
  PassportSource,
  PassportSourceArtifact,
} from "../../domain/property-passport.js";
import { toPassportFactCandidate } from "./passport-candidate-adapter.js";
import { discoverRelevantPages, type DiscoveredPageCandidate } from "./page-discovery.js";
import { fetchPublicHtml, validatePublicHttpUrl, type SafeHtmlFetchOptions, type SafeHtmlFetchResponse } from "./safe-http-fetcher.js";
import { extractStructuredPropertyPage, type StructuredPageExtraction } from "./structured-page-extractor.js";

export interface DeveloperPageAssignment {
  scope: PassportScope;
  subjectId: string;
  basis?: "IDENTITY_MATCH" | "PROJECT_PATH";
}

export type DeveloperPageAssignments = DeveloperPageAssignment | readonly DeveloperPageAssignment[];

export interface DeveloperCollectorOptions {
  source: PassportSource;
  observedAt: string;
  /** Caller-controlled identity mapping. HTML hints and anchor labels never assign passport scope. */
  assignPage: (page: { url: string; title?: string; discovery?: DiscoveredPageCandidate; extraction?: StructuredPageExtraction }) => DeveloperPageAssignments | undefined;
  /** Explicit scope for the seed page only; discovered pages still require their own mapping. */
  seedPageAssignment?: DeveloperPageAssignment;
  onlyAssignedPages?: boolean;
  skipSeedPage?: boolean;
  createId: (kind: "artifact" | "evidence" | "fact") => string;
  maxHtmlPages?: number;
  fetchOptions?: SafeHtmlFetchOptions;
  artifactUploadedBy?: string;
  /** Reuse an already safely fetched seed response to avoid fetching the same URL twice. */
  seedPageSnapshot?: Pick<SafeHtmlFetchResponse, "finalUrl" | "body" | "bodyBytes" | "contentType">;
  /** In autonomous intake, accept only candidates whose structured entity type matches the assigned scope. */
  strictSubjectHints?: boolean;
  allowSecondarySource?: boolean;
}

export interface CollectedDeveloperPage {
  url: string;
  title?: string;
  extraction: StructuredPageExtraction;
}

export interface DeveloperCollectionResult {
  pages: CollectedDeveloperPage[];
  rawArtifacts: Array<{ artifactId: string; content: Uint8Array; fileName?: string; uploadedBy?: string }>;
  discoveredDocuments: DiscoveredPageCandidate[];
  downloadedDocuments: Array<{ url: string; artifactId: string; fileName: string; byteSize: number }>;
  artifacts: PassportSourceArtifact[];
  evidence: PassportEvidence[];
  factCandidates: PassportFactObservation[];
  skipped: Array<{ url: string; reason: string }>;
  unassignedPages: Array<{ url: string; title?: string; candidateCount: number }>;
}

/**
 * Bounded, evidence-first collection from one public developer-site seed URL.
 * Scope assignment is always provided by the caller; extracted values stay CANDIDATE.
 * DOCX and RTF documents are downloaded as original artifacts; parsing is handled by the shared editable-document workflow.
 */
function normalizedDiscoveredPageUrl(value: string): string {
  const url = new URL(value);
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  url.searchParams.sort();
  return url.toString();
}

/**
 * Use an in-origin canonical link only as a deduplication identity.
 * The fetched URL remains the evidence/source URL and the base for relative structured IDs.
 */
function normalizedCanonicalPageIdentity(canonicalUrl: string | undefined, pageUrl: string): string {
  try {
    const page = new URL(pageUrl);
    const canonical = new URL(canonicalUrl || pageUrl, page);
    if ((canonical.protocol !== "http:" && canonical.protocol !== "https:") ||
        canonical.origin !== page.origin || canonical.username || canonical.password) {
      return normalizedDiscoveredPageUrl(pageUrl);
    }
    return normalizedDiscoveredPageUrl(canonical.toString());
  } catch {
    return normalizedDiscoveredPageUrl(pageUrl);
  }
}

export async function collectDeveloperSiteCandidates(
  seedUrl: string,
  options: DeveloperCollectorOptions,
): Promise<DeveloperCollectionResult> {
  const officialDeveloperSource = options.source.kind === "DEVELOPER_WEBSITE" && options.source.authority === "OFFICIAL_DEVELOPER";
  const explicitlyAllowedSecondarySource = options.allowSecondarySource === true &&
    options.source.kind === "SECONDARY" && options.source.authority === "SECONDARY";
  if (!options.source.id.trim() || options.source.accessStatus !== "ALLOWED" ||
      (!officialDeveloperSource && !explicitlyAllowedSecondarySource) ||
      !options.source.url || !Number.isFinite(Date.parse(options.observedAt))) {
    throw new Error("An allowed, registered official developer website source and valid observation timestamp are required.");
  }
  const maxHtmlPages = options.maxHtmlPages ?? 8;
  if (!Number.isSafeInteger(maxHtmlPages) || maxHtmlPages < 1 || maxHtmlPages > 20) {
    throw new Error("maxHtmlPages must be an integer from 1 to 20.");
  }

  const registeredOrigin = validatePublicHttpUrl(options.source.url).origin;
  const seedOrigin = validatePublicHttpUrl(seedUrl).origin;
  if (registeredOrigin !== seedOrigin) {
    throw new Error("Seed URL must belong to the registered developer source origin.");
  }
  const fetchOptions = { ...options.fetchOptions, allowedOrigins: [registeredOrigin] };
  const seed = options.seedPageSnapshot ?? await fetchPublicHtml(seedUrl, fetchOptions);
  const discovered = discoverRelevantPages(seed.body, seed.finalUrl, { maxCandidates: 40 });
  const seenDiscoveredPageUrls = new Set([normalizedDiscoveredPageUrl(seed.finalUrl)]);
  const htmlPages = discovered.filter((page) => {
    if (page.kind !== "HTML_PAGE") return false;
    const key = normalizedDiscoveredPageUrl(page.url);
    if (seenDiscoveredPageUrls.has(key)) return false;
    seenDiscoveredPageUrls.add(key);
    return true;
  }).slice(0, maxHtmlPages);
  const discoveredDocuments = discovered.filter((page) => page.kind === "DOCUMENT_CANDIDATE");
  const fetched = [{ url: seed.finalUrl, body: seed.body, bodyBytes: seed.bodyBytes, contentType: seed.contentType, discovery: undefined as DiscoveredPageCandidate | undefined }];
  const skipped: DeveloperCollectionResult["skipped"] = [];
  const downloadedDocuments: DeveloperCollectionResult["downloadedDocuments"] = [];
  const documentArtifacts: PassportSourceArtifact[] = [];
  const documentRawArtifacts: DeveloperCollectionResult["rawArtifacts"] = [];
  if (!options.onlyAssignedPages) {
    const editableCandidates = discoveredDocuments.filter((item) => /\.(?:docx|rtf)$/i.test(new URL(item.url).pathname)).slice(0, 3);
    for (const candidate of editableCandidates) {
      try {
        const isRtf = /\.rtf$/i.test(new URL(candidate.url).pathname);
        const document = await fetchPublicHtml(candidate.url, {
          ...fetchOptions,
          maxBytes: 5 * 1024 * 1024,
          acceptedContentTypes: isRtf
            ? ["application/rtf", "text/rtf", "application/octet-stream"]
            : ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/octet-stream", "application/zip"],
        });
        if (isRtf) {
          const header = Buffer.from(document.bodyBytes.subarray(0, 64)).toString("latin1").trimStart();
          if (!header.startsWith("{\\rtf")) throw new Error("Downloaded RTF does not have a valid RTF document header.");
        } else if (document.bodyBytes.byteLength < 4 || document.bodyBytes[0] !== 0x50 || document.bodyBytes[1] !== 0x4b) {
          throw new Error("Downloaded DOCX does not have a valid ZIP container signature.");
        }
        const artifactId = options.createId("artifact");
        const pathName = new URL(document.finalUrl).pathname.split("/").pop() || "";
        let fileName = pathName;
        try { fileName = decodeURIComponent(pathName); } catch { /* retain URL path segment */ }
        fileName = fileName.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 240);
        if (isRtf ? !fileName.toLowerCase().endsWith(".rtf") : !fileName.toLowerCase().endsWith(".docx")) {
          fileName = "developer-document-" + downloadedDocuments.length + (isRtf ? ".rtf" : ".docx");
        }
        documentArtifacts.push({
          id: artifactId,
          sourceId: options.source.id,
          storageRef: "artifact:" + artifactId,
          originUrl: document.finalUrl,
          mediaType: isRtf ? "application/rtf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          sha256: createHash("sha256").update(document.bodyBytes).digest("hex"),
          byteSize: document.bodyBytes.byteLength,
          capturedAt: options.observedAt,
        });
        documentRawArtifacts.push({
          artifactId,
          content: document.bodyBytes,
          fileName,
          uploadedBy: options.artifactUploadedBy ?? "content-studio",
        });
        downloadedDocuments.push({ url: document.finalUrl, artifactId, fileName, byteSize: document.bodyBytes.byteLength });
      } catch (error) {
        skipped.push({ url: candidate.url, reason: error instanceof Error ? error.message : "Document download failed." });
      }
    }
  }

  for (const candidate of htmlPages) {
    try {
      const page = await fetchPublicHtml(candidate.url, fetchOptions);
      fetched.push({ url: page.finalUrl, body: page.body, bodyBytes: page.bodyBytes, contentType: page.contentType, discovery: candidate });
    } catch (error) {
      skipped.push({
        url: candidate.url,
        reason: error instanceof Error ? error.message : "Page fetch failed.",
      });
    }
  }

  const uniqueFetchedPages = new Map<string, (typeof fetched)[number]>();
  for (const page of fetched) {
    const key = normalizedDiscoveredPageUrl(page.url);
    if (!uniqueFetchedPages.has(key)) uniqueFetchedPages.set(key, page);
    else skipped.push({ url: page.url, reason: "Duplicate canonical page URL; already collected." });
  }
  fetched.splice(0, fetched.length, ...uniqueFetchedPages.values());

  const pages: CollectedDeveloperPage[] = [];
  const artifacts: PassportSourceArtifact[] = [];
  const rawArtifacts: DeveloperCollectionResult["rawArtifacts"] = [];
  const evidence: PassportEvidence[] = [];
  const factCandidates: PassportFactObservation[] = [];
  const unassignedPages: DeveloperCollectionResult["unassignedPages"] = [];

  const processedPageUrls = new Set<string>();
  const assignedPageUrls = new Set<string>();
  for (const page of fetched) {
    const sourcePageKey = normalizedDiscoveredPageUrl(page.url);
    const extraction = extractStructuredPropertyPage(page.body, page.url);
    const pageKey = normalizedCanonicalPageIdentity(extraction.canonicalUrl, page.url);
    if (processedPageUrls.has(pageKey)) {
      skipped.push({ url: page.url, reason: "Duplicate canonical page URL; duplicate response ignored." });
      continue;
    }
    processedPageUrls.add(pageKey);
    pages.push({ url: page.url, ...(extraction.pageTitle ? { title: extraction.pageTitle } : {}), extraction });
    if (page.discovery === undefined && options.skipSeedPage) continue;

    const assignmentResult = page.discovery === undefined && options.seedPageAssignment
      ? options.seedPageAssignment
      : options.assignPage({
          url: page.url,
          ...(extraction.pageTitle ? { title: extraction.pageTitle } : {}),
          ...(page.discovery ? { discovery: page.discovery } : {}),
          extraction,
        });
    const requestedAssignments: readonly DeveloperPageAssignment[] = assignmentResult === undefined
      ? []
      : Array.isArray(assignmentResult) ? assignmentResult : [assignmentResult as DeveloperPageAssignment];
    const assignments = [...new Map(requestedAssignments.map((assignment) => [
      assignment.scope + "::" + assignment.subjectId,
      assignment,
    ])).values()];
    if (assignments.length > 0) assignedPageUrls.add(sourcePageKey);
    if (assignments.length === 0) {
      skipped.push({ url: page.url, reason: "No explicit passport subject/scope assignment was provided." });
      unassignedPages.push({ url: page.url, ...(extraction.pageTitle ? { title: extraction.pageTitle } : {}), candidateCount: extraction.candidates.length });
      if (options.onlyAssignedPages) continue;
    }

    const artifactId = options.createId("artifact");
    artifacts.push({
      id: artifactId,
      sourceId: options.source.id,
      url: page.url,
      mediaType: page.contentType,
      sha256: createHash("sha256").update(page.bodyBytes).digest("hex"),
      byteSize: page.bodyBytes.byteLength,
      capturedAt: options.observedAt,
    });
    rawArtifacts.push({ artifactId, content: page.bodyBytes });
    if (assignments.length === 0) continue;

    // Preserve all visible copy as context; only explicit labels are separately mapped as CANDIDATE facts.
    for (const block of extraction.visibleTextBlocks) {
      evidence.push({
        id: options.createId("evidence"),
        sourceId: options.source.id,
        artifactId,
        locatorKind: "TEXT_EXCERPT",
        locator: block.locator,
        excerpt: block.text.slice(0, 500),
      });
    }

    for (const assignment of assignments) {
      const scopedCandidates = options.strictSubjectHints
        ? extraction.candidates.filter((candidate) => candidate.subjectHint === assignment.scope)
        : extraction.candidates;
      for (const candidate of scopedCandidates) {
        try {
          const evidenceId = options.createId("evidence");
          const locatorKind = candidate.strategy === "JSON_LD" ? "JSON_PATH" : candidate.strategy === "MICRODATA" || candidate.strategy === "VISIBLE_TEXT" ? "TEXT_EXCERPT" : "CSS_SELECTOR";
          evidence.push({
            id: evidenceId,
            sourceId: options.source.id,
            artifactId,
            locatorKind,
            locator: candidate.locator,
            excerpt: (candidate.sourceExcerpt ?? candidate.value).slice(0, 500),
          });
          factCandidates.push(toPassportFactCandidate(candidate, {
            id: options.createId("fact"),
            scope: assignment.scope,
            subjectId: assignment.subjectId,
            sourceId: options.source.id,
            evidenceId,
            observedAt: options.observedAt,
          }));
        } catch (error) {
          skipped.push({
            url: page.url,
            reason: error instanceof Error ? error.message : "Candidate mapping failed.",
          });
        }
      }
    }
  }

  artifacts.push(...documentArtifacts);
  rawArtifacts.push(...documentRawArtifacts);
  const uniqueUnassignedPages = [...new Map(
    unassignedPages
      .filter((page) => !assignedPageUrls.has(normalizedDiscoveredPageUrl(page.url)))
      .map((page) => [normalizedDiscoveredPageUrl(page.url), page] as const),
  ).values()];
  return { pages, rawArtifacts, discoveredDocuments, downloadedDocuments, artifacts, evidence, factCandidates, skipped, unassignedPages: uniqueUnassignedPages };
}
