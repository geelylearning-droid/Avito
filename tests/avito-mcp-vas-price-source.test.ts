import test from "node:test";
import assert from "node:assert/strict";
import { AvitoMcpVasPriceSource } from "../src/integrations/avito/mcp-vas-price-source.js";
import type { AvitoMcpReadClient } from "../src/integrations/avito/mcp-read-client.js";

function sourceWith(identity: unknown, response: unknown) {
  const calls: unknown[] = [];
  const client = {
    accountProfile: async () => identity,
    vasPrices: async (itemIds: readonly number[], userId?: number) => {
      calls.push({ itemIds, userId });
      return response;
    },
  } as unknown as AvitoMcpReadClient;
  return { source: new AvitoMcpVasPriceSource(client), calls };
}

test("Avito MCP VAS source preserves the existing normalized price contract", async () => {
  const { source, calls } = sourceWith(
    { id: 77 },
    [{
      itemId: 123,
      vas: [{ slug: "xl", price: 1500, priceOld: 2000 }],
      stickers: [{ id: 4, title: "Premium", description: "Fixture sticker" }],
    }],
  );
  assert.deepEqual(await source.vasPrices([123]), {
    userId: 77,
    items: [{
      itemId: 123,
      services: [{ slug: "xl", priceRub: 1500, priceOldRub: 2000 }],
      stickers: [{ id: 4, title: "Premium", description: "Fixture sticker" }],
    }],
  });
  assert.deepEqual(calls, [{ itemIds: [123], userId: 77 }]);
});

test("Avito MCP VAS source rejects invalid identities, duplicate IDs and malformed money", async () => {
  const badIdentity = sourceWith({ id: 0 }, []);
  await assert.rejects(badIdentity.source.vasPrices([123]), /Invalid Avito account identity/);

  const duplicate = sourceWith({ id: 77 }, [
    { itemId: 123, vas: [], stickers: [] },
    { itemId: 123, vas: [], stickers: [] },
  ]);
  await assert.rejects(duplicate.source.vasPrices([123]), /duplicate or unrequested VAS itemId/);

  const badMoney = sourceWith({ id: 77 }, [
    { itemId: 123, vas: [{ slug: "xl", price: -1 }], stickers: [] },
  ]);
  await assert.rejects(badMoney.source.vasPrices([123]), /Invalid VAS price/);

  const invalidRequest = sourceWith({ id: 77 }, []);
  await assert.rejects(invalidRequest.source.vasPrices([123, 123]), /unique positive safe integers/);
  assert.equal(invalidRequest.calls.length, 0);
});
