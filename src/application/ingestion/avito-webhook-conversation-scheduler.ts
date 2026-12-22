import { randomUUID } from "node:crypto";

export interface AvitoWebhookBatchProcessor {
  processBatch(input:{owner:string;limit:number}):Promise<{
    claimed:number;processed:number;retried:number;deadLettered:number;leaseLost:number;
  }>;
}

export interface AvitoWebhookSchedulerStatus {
  running:boolean;
  inFlight:boolean;
  lastStartedAt?:string;
  lastCompletedAt?:string;
  lastErrorCode?:string;
  lastResult?:{
    claimed:number;processed:number;retried:number;deadLettered:number;leaseLost:number;
  };
}

/**
 * Supervised, single-flight poller for the durable webhook inbox.
 * It is inert until start() is explicitly called by the runtime.
 */
export class AvitoWebhookConversationScheduler {
  private timer?:ReturnType<typeof setInterval>;
  private inFlight?:Promise<void>;
  private stopped=true;
  private lastStartedAt?:string;
  private lastCompletedAt?:string;
  private lastErrorCode?:string;
  private lastResult?:AvitoWebhookSchedulerStatus["lastResult"];

  constructor(
    private readonly processor:AvitoWebhookBatchProcessor,
    private readonly options:{intervalMs?:number;batchSize?:number;now?:()=>Date}={},
  ) {
    const intervalMs=options.intervalMs??5_000;
    const batchSize=options.batchSize??10;
    if(!Number.isSafeInteger(intervalMs)||intervalMs<250||
        !Number.isSafeInteger(batchSize)||batchSize<1||batchSize>100) {
      throw new Error("Avito webhook scheduler configuration is invalid");
    }
  }

  start():void {
    if(this.timer)return;
    this.stopped=false;
    const intervalMs=this.options.intervalMs??5_000;
    this.timer=setInterval(()=>{void this.runOnce();},intervalMs);
    this.timer.unref();
    void this.runOnce();
  }

  async stop():Promise<void> {
    this.stopped=true;
    if(this.timer){clearInterval(this.timer);this.timer=undefined;}
    if(this.inFlight)await this.inFlight;
  }

  async runOnce():Promise<boolean> {
    if(this.stopped&&this.timer===undefined&&this.lastStartedAt!==undefined) return false;
    if(this.inFlight)return false;
    const now=this.options.now??(()=>new Date());
    const startedAt=now().toISOString();
    this.lastStartedAt=startedAt;
    this.lastErrorCode=undefined;
    const work=(async()=>{
      try{
        const result=await this.processor.processBatch({
          owner:randomUUID(),limit:this.options.batchSize??10,
        });
        this.lastResult=result;
      }catch{
        // Persist only a bounded code, never provider payloads or customer text.
        this.lastErrorCode="WEBHOOK_PROCESSOR_FAILED";
      }finally{
        this.lastCompletedAt=now().toISOString();
      }
    })();
    this.inFlight=work;
    try{await work;return true;}
    finally{if(this.inFlight===work)this.inFlight=undefined;}
  }

  status():AvitoWebhookSchedulerStatus {
    return {
      running:!this.stopped&&this.timer!==undefined,
      inFlight:this.inFlight!==undefined,
      ...(this.lastStartedAt?{lastStartedAt:this.lastStartedAt}:{}),
      ...(this.lastCompletedAt?{lastCompletedAt:this.lastCompletedAt}:{}),
      ...(this.lastErrorCode?{lastErrorCode:this.lastErrorCode}:{}),
      ...(this.lastResult?{lastResult:this.lastResult}:{}),
    };
  }
}
