import pg from "pg";

const targetInsertNumber = Number(process.env.CONTENT_STUDIO_TEST_DROP_COMMIT_ACK_AFTER_VERSION_INSERT ?? 0);
if (Number.isSafeInteger(targetInsertNumber) && targetInsertNumber > 0) {
  let versionInsertCount = 0;
  const patchedClients = new WeakSet();
  const originalConnect = pg.Pool.prototype.connect;

  pg.Pool.prototype.connect = function (...args) {
    const connection = originalConnect.apply(this, args);
    if (!connection || typeof connection.then !== "function" || args.some((arg) => typeof arg === "function")) {
      return connection;
    }
    return connection.then((client) => {
      if (patchedClients.has(client)) return client;
      patchedClients.add(client);
      const originalQuery = client.query.bind(client);
      let dropNextCommitAcknowledgement = false;

      client.query = (...queryArgs) => {
        const first = queryArgs[0];
        const sql = typeof first === "string" ? first : first && typeof first === "object" ? first.text ?? "" : "";
        const result = originalQuery(...queryArgs);

        if (/^\\s*INSERT\\s+INTO\\s+property_passport_versions\\b/i.test(sql) &&
            !queryArgs.some((arg) => typeof arg === "function")) {
          return result.then((value) => {
            versionInsertCount += 1;
            dropNextCommitAcknowledgement = versionInsertCount === targetInsertNumber;
            return value;
          });
        }

        if (/^\\s*COMMIT\\s*;?\\s*$/i.test(sql) && dropNextCommitAcknowledgement &&
            !queryArgs.some((arg) => typeof arg === "function")) {
          return result.then((value) => {
            dropNextCommitAcknowledgement = false;
            process.stderr.write("TEST_FAULT: PostgreSQL COMMIT succeeded but its acknowledgement was dropped.\\n");
            throw new Error("TEST_FAULT: lost PostgreSQL COMMIT acknowledgement after successful commit");
          });
        }

        return result;
      };
      return client;
    });
  };
}
