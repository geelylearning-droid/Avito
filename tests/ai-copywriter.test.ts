test("copy critique receives the same Buyer Brief and ready lead-magnet assets as generation", async () => {
  const buyerBrief = {
    audienceContext: "Покупатель работает из дома",
    primaryGoal: "Найти квартиру с отдельной рабочей зоной",
    hardRequirements: ["Нужна отдельная комната"],
  };
  const asset = {
    kind: "FLOOR_PLAN" as const,
    title: "Планировка с размерами",
    ready: true,
    approved: true,
    deliverable: true,
    deliverySla: "в течение 10 минут",
    deliverableSummary: "планировку с размерами",
    operationalEvidence: {
      passportMediaId: "media-floor-plan",
      passportArtifactId: "artifact-floor-plan",
      assetLocator: "artifact:artifact-floor-plan",
      sha256: "c".repeat(64),
    },
  };
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира 56 м²",
        description: "Площадь квартиры — 56 м². За сопровождение сделки отвечает Анна Смирнова, персональный брокер. Напишите в чат, отправим планировку с размерами в течение 10 минут.",
        usedFactKeys: ["areaM2"],
      }];
    },
  };
  const facts = [
    { key: "areaM2", value: 56, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
  ];
  const brokerPersona = { fullName: "Анна Смирнова", role: "персональный брокер", responsibility: "сопровождение сделки" };
  const [reviewed] = await createReviewedVariants(model, { property, facts, buyerBrief, newBuild: true, leadMagnetAssets: [asset], brokerPersona });
  assert.equal(reviewed?.critique.intelligence.buyerBrief.supplied, true);
  assert.equal(reviewed?.critique.intelligence.quality.leadMagnet.readyAssetCount, 1);
  assert.equal(reviewed?.newBuildAcceptance?.checks.find((check) => check.id === "C3_PERSONAL_BROKER")?.passed, true, "the configured broker profile must reach acceptance through the content pipeline");
  const goal = reviewed?.critique.intelligence.buyerBrief.items.find((item) => item.classification === "PRIMARY_GOAL");
  assert.equal(goal?.statement, buyerBrief.primaryGoal);
  assert.deepEqual(goal?.evidenceFactKeys, ["areaM2"]);
  assert.ok(goal?.evidenceGaps.includes("layout"));
  assert.equal(goal?.evidenceStatus, "GROUNDED");
  assert.match(goal?.groundedCopyDirection ?? "", /не обещая, что они автоматически решают задачу покупателя/);
});

