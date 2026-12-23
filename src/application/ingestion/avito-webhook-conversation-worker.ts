import type { AvitoWebhookInboxWorker } from "./avito-webhook-inbox.js";
import type { AvitoWebhookConversationHandler } from "./avito-webhook-conversation-handler.js";

/** Runtime-facing composition: durable inbox delivery → exact conversation sync. */
export class AvitoWebhookConversationWorker {
  constructor(
    private readonly inboxWorker:AvitoWebhookInboxWorker,
    private readonly conversationHandler:AvitoWebhookConversationHandler,
  ) {}

  processBatch(input:{owner:string;limit:number}):Promise<{
    claimed:number;processed:number;retried:number;deadLettered:number;leaseLost:number;
  }> {
    return this.inboxWorker.processBatch({
      ...input,
      handle:async event=>{
        await this.conversationHandler.handle({
          metadata:event.metadata,
          payload:event.payload,
        });
      },
    });
  }
}
