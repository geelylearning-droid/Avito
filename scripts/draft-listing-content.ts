import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Property, Provenance, SourceKind } from "../src/domain/model.js";
import type { VerifiedPropertyFact } from "../src/application/content/content-engine.js";
import { createReviewedVariants } from "../src/application/content/content-pipeline.js";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";

interface DraftRequest {
  property: Property;
  facts: VerifiedPropertyFact[];
  audience?: string;
  listingId?: string;
  maxTitleLength?: number;
}

const sourceKinds: SourceKind[] = ["property_system", "crm", "avito", "operator", "derived", "ai"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRequest(value: unknown): DraftRequest {
  if (!isRecord(value) || !isRecord(value.property) || !Array.isArray(value.facts)) {
    throw new Error("Input must contain property object and facts array");
  }
  const property = value.property;
  if (typeof property.id !== "string" || typeof property.propertyType !== "string" ||
      typeof property.status !== "string" || !Array.isArray(property.features) ||
      !Array.isArray(property.advantages) || !Array.isArray(property.disadvantages) ||
      !Array.isArray(property.infrastructureFacts) || !Array.isArray(property.transportFacts) ||
      !Array.isArray(property.targetAudiences) || !isRecord(property.provenance) ||
      typeof property.createdAt !== "string" || typeof property.updatedAt !== "string") {
    throw new Error("Property is missing required canonical fields");
  }

  const facts = value.facts.map((raw, index): VerifiedPropertyFact => {
    if (!isRecord(raw) || typeof raw.key !== "string" ||
        (typeof raw.value !== "string" && typeof raw.value !== "number") ||
        !isRecord(raw.provenance)) {
      throw new Error(`Invalid fact at index ${index}`);
    }
    const provenance = raw.provenance;
    if (typeof provenance.source !== "string" || !sourceKinds.includes(provenance.source as SourceKind) ||
        typeof provenance.observedAt !== "string" ||
        (provenance.verifiedAt !== undefined && typeof provenance.verifiedAt !== "string")) {
      throw new Error(`Invalid provenance for fact ${raw.key}`);
    }
    return { key: raw.key, value: raw.value, provenance: provenance as unknown as Provenance };
  });

  if (value.audience !== undefined && typeof value.audience !== "string") {
    throw new Error("audience must be a string");
  }
  if (value.listingId !== undefined && typeof value.listingId !== "string") {
    throw new Error("listingId must be a string");
  }
  if (value.maxTitleLength !== undefined &&
      (!Number.isSafeInteger(value.maxTitleLength) || Number(value.maxTitleLength) < 10 || Number(value.maxTitleLength) > 100)) {
    throw new Error("maxTitleLength must be an integer from 10 to 100");
  }

  return {
    property: property as unknown as Property,
    facts,
    ...(typeof value.audience === "string" ? { audience: value.audience } : {}),
    ...(typeof value.listingId === "string" ? { listingId: value.listingId } : {}),
    ...(typeof value.maxTitleLength === "number" ? { maxTitleLength: value.maxTitleLength } : {}),
  };
}

async function main(): Promise<void> {
  const inputPath = process.argv[2];
  if (!inputPath) {
    throw new Error("Usage: npm run content:draft -- <path-to-input.json>");
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is required");
  const modelName = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
  const raw = JSON.parse(await readFile(resolve(inputPath), "utf8")) as unknown;
  const request = parseRequest(raw);
  const model = new OpenAICopywriterModel(apiKey, modelName);
  const variants = await createReviewedVariants(model, request);

  const output = {
    propertyId: request.property.id,
    model: modelName,
    generatedAt: new Date().toISOString(),
    publicationReady: variants.some((variant) => variant.content.complianceStatus === "PASSED"),
    variants: variants.map(({ content, critique }) => ({
      angle: content.generator?.promptVersion === "copywriter-v1" ? undefined : undefined,
      title: content.title,
      description: content.description,
      audience: content.audience,
      complianceStatus: content.complianceStatus,
      critique,
      usedFacts: content.claims.map((claim) => claim.claim),
    })),
    note: "Drafts are not published. Review facts, copy and Avito requirements before any publication.",
  };
  process.stdout.write(JSON.stringify(output, null, 2) + "\n");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Content draft failed: ${message}\n`);
  process.exitCode = 1;
});
