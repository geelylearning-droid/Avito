import test from "node:test";
test("budget optimizer loads", async () => {
  const module = await import("../src/application/promotion/budget-optimizer.js");
  if (typeof module.rankBudgetOpportunities !== "function") throw new Error("missing export");
});
