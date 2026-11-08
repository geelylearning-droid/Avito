import assert from "node:assert/strict";
import test from "node:test";
import { PostgresDailyAgentDataProvider } from "../src/infrastructure/db/postgres-daily-agent-data-provider.js";
import { LEAD_TO_DEAL_MATURATION_DAYS } from "../src/domain/financial-policy.js";

test("daily provider selects the latest capture for each metric-window snapshot", async () => {
  const queries: Array<{ sql: string; params?: unknown[] }> = [];
  const db = {
    async query(sql: string, params?: unknown[]) {
      queries.push({ sql, params });
      return { rows: [] };
    },
  };
  const provider = new PostgresDailyAgentDataProvider(
    db as never,
    {} as never,
  );
  const from = "2026-10-15T00:00:00.000Z";
  const to = "2026-10-29T00:00:00.000Z";

  const dataset = await provider.loadDataset({ from, to, capturedAt: to });
  const listingsQuery = queries.find((query) => query.sql.includes("FROM listings"));
  const metricsQuery = queries.find((query) => query.sql.includes("metric_windows"));
  assert.ok(queries.some((query) => query.sql.includes("crm_financial_sync_state")));
  assert.ok(queries.some((query) => query.sql.includes("crm_lead_sync_state")));
  assert.ok(queries.some((query) => query.sql.includes("crm_lead_sync_state")));

  assert.ok(listingsQuery);
  assert.ok(listingsQuery.sql.includes("p.status='AVAILABLE'"));
  assert.ok(listingsQuery.sql.includes("p.available IS DISTINCT FROM FALSE"));
  assert.ok(listingsQuery.sql.includes("l.state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING')"));
  assert.ok(listingsQuery.sql.includes("LEFT JOIN listing_work_states ws"));
  assert.ok(listingsQuery.sql.includes("ORDER BY COALESCE(ws.updated_at, to_timestamp(0)), l.id"));

  assert.ok(metricsQuery);
  assert.ok(metricsQuery.sql.includes("WHERE window_from >= $1 AND window_to <= $2"));
  assert.match(metricsQuery.sql, /SELECT DISTINCT ON \(listing_id, source, window_from, window_to\)/);
  assert.match(metricsQuery.sql, /ORDER BY listing_id, source, window_from, window_to, captured_at DESC, id DESC/);
  assert.deepEqual(metricsQuery.params, [from, to]);
  assert.deepEqual(dataset.windows, []);
});

test("daily provider includes CRM lead events in the analysis dataset", async () => {
  const from = "2026-10-15T00:00:00.000Z";
  const to = "2026-10-29T00:00:00.000Z";
  const listing = {
    id: "listing-1", property_id: "property-1", external_item_id: "external-1",
    state: "ACTIVE", autonomy_level: "L1",
    created_at: from, updated_at: to,
  };
  const property = {
    id: "property-1", property_type: "apartment", status: "AVAILABLE",
    created_at: from, updated_at: to,
  };
  const event = {
    id: "lead-1", property_id: "property-1", listing_id: "listing-1",
    person_key: "person-1", stage: "VIEWING", occurred_at: "2026-10-20T12:00:00.000Z",
    source: "crm", first_response_seconds: 120,
  };
  const queries: Array<{ sql: string; params?: unknown[] }> = [];
  const db = {
    async query(sql: string, params?: unknown[]) {
      queries.push({ sql, params });
      if (sql.includes("FROM listings")) return { rows: [listing] };
      if (sql.includes("FROM properties")) return { rows: [property] };
      if (sql.includes("FROM lead_events")) return { rows: [event] };
      return { rows: [] };
    },
  };
  const content = {
    async getCurrentForListing() {
      return {
        id: "content-1", propertyId: "property-1", listingId: "listing-1",
        title: "Квартира", description: "Описание", sellingPoints: [], claims: [],
        complianceStatus: "PASSED" as const, createdAt: from,
      };
    },
  };
  const provider = new PostgresDailyAgentDataProvider(db as never, content as never);

  const dataset = await provider.loadDataset({ from, to, capturedAt: to });
  const leadsQuery = queries.find((query) => query.sql.includes("FROM lead_events"));

  assert.ok(leadsQuery);
  assert.match(leadsQuery.sql, /le\.listing_id = ANY\(\$3::uuid\[\]\) OR le\.property_id = ANY\(\$4::uuid\[\]\)/);
  assert.deepEqual(leadsQuery.params, [from, to, ["listing-1"], ["property-1"], to, LEAD_TO_DEAL_MATURATION_DAYS]);
  assert.deepEqual(dataset.leads, [{
    id: "lead-1", propertyId: "property-1", listingId: "listing-1",
    personKey: "person-1", stage: "VIEWING", occurredAt: "2026-10-20T12:00:00.000Z",
    source: "crm", firstResponseSeconds: 120,
  }]);
});

test("daily provider preserves same-period Avito and CRM metrics as separate evidence sources", async () => {
  const from = "2026-10-20T00:00:00.000Z";
  const to = "2026-10-21T00:00:00.000Z";
  const capturedAtAvito = "2026-10-21T01:00:00.000Z";
  const capturedAtCrm = "2026-10-21T02:00:00.000Z";
  const db = {
    async query(sql: string) {
      if (sql.includes("FROM metric_windows")) {
        return { rows: [
          {
            id: "window-avito", listing_id: "listing-1", external_item_id: "external-1",
            window_from: from, window_to: to, impressions: 1000, views: 200, contacts: 20,
            qualified_leads: null, spend_kopecks: 5000,
            source: "avito", captured_at: capturedAtAvito,
          },
          {
            id: "window-crm", listing_id: "listing-1", external_item_id: "external-1",
            window_from: from, window_to: to, impressions: null, views: null, contacts: null,
            qualified_leads: 8, spend_kopecks: null,
            source: "crm", captured_at: capturedAtCrm,
          },
        ] };
      }
      return { rows: [] };
    },
  };
  const provider = new PostgresDailyAgentDataProvider(db as never, {} as never);

  const dataset = await provider.loadDataset({ from, to, capturedAt: capturedAtCrm });

  assert.equal(dataset.windows.length, 2);
  assert.deepEqual(dataset.windows[0], {
    id: "window-avito", listingId: "listing-1", externalItemId: "external-1",
    from, to, impressions: 1000, views: 200, contacts: 20,
    spendKopecks: 5000, source: "avito", capturedAt: capturedAtAvito,
  });
  assert.deepEqual(dataset.windows[1], {
    id: "window-crm", listingId: "listing-1", externalItemId: "external-1",
    from, to, qualifiedLeads: 8, source: "crm", capturedAt: capturedAtCrm,
  });
});



test("daily provider loads property-scoped financial outcomes and exposes active listing scope", async () => {
  const from = "2026-10-15T00:00:00.000Z";
  const to = "2026-10-29T00:00:00.000Z";
  const listings = [
    {id:"listing-1",property_id:"property-1",external_item_id:"e1",state:"ACTIVE",autonomy_level:"L1",created_at:from,updated_at:to},
    {id:"listing-2",property_id:"property-1",external_item_id:"e2",state:"ACTIVE",autonomy_level:"L1",created_at:from,updated_at:to},
  ];
  const property = {id:"property-1",property_type:"apartment",status:"AVAILABLE",created_at:from,updated_at:to};
  const queries: Array<{sql:string;params?:unknown[]}> = [];
  const db = {
    async query(sql:string, params?:unknown[]) {
      queries.push({sql,params});
      if(sql.includes("FROM listings")) return {rows:listings};
      if(sql.includes("FROM properties")) return {rows:[property]};
      if(sql.includes("FROM deal_financial_outcomes")) return {rows:[{
        id:"finance-1",deal_id:"deal-1",property_id:"property-1",listing_id:null,person_key:"p1",
        margin_kopecks:500000,occurred_at:"2026-10-20T12:00:00.000Z",source:"crm",source_record_id:"crm-deal-1",revenue_kopecks:null,
      }]};
      return {rows:[]};
    },
  };
  const content = { async getCurrentForListing(id:string) {
    return {id:"content-"+id,propertyId:"property-1",listingId:id,title:"Квартира",description:"Описание",sellingPoints:[],claims:[],complianceStatus:"PASSED" as const,createdAt:from};
  }};
  const provider = new PostgresDailyAgentDataProvider(db as never, content as never);
  const dataset = await provider.loadDataset({from,to,capturedAt:to});
  const financeQuery = queries.find((q) => q.sql.includes("FROM deal_financial_outcomes"));
  assert.ok(financeQuery);
  assert.match(financeQuery!.sql, /listing_id = ANY\(\$3::uuid\[\]\) OR property_id = ANY\(\$4::uuid\[\]\)/);
  assert.deepEqual(financeQuery!.params, [from,to,["listing-1","listing-2"],["property-1"],to,LEAD_TO_DEAL_MATURATION_DAYS]);
  assert.deepEqual(dataset.activeListingIdsByProperty?.get("property-1"),["listing-1","listing-2"]);
  assert.deepEqual(dataset.inventory?.financialEvidenceListingIds,["listing-1","listing-2"]);
  assert.deepEqual(dataset.inventory?.financialEvidencePropertyIds,["property-1"]);
  assert.equal(dataset.dealFinancialOutcomes?.length,1);
  assert.equal(dataset.dealFinancialOutcomes?.[0]?.propertyId,"property-1");
  assert.equal(dataset.dealFinancialOutcomes?.[0]?.listingId,undefined);
});


test("daily provider does not drop property-scoped CRM lead events", async () => {
  const from = "2026-10-15T00:00:00.000Z";
  const to = "2026-10-29T00:00:00.000Z";
  const listing = {id:"listing-1",property_id:"property-1",external_item_id:"e1",state:"ACTIVE",autonomy_level:"L1",created_at:from,updated_at:to};
  const property = {id:"property-1",property_type:"apartment",status:"AVAILABLE",created_at:from,updated_at:to};
  const event = {id:"lead-property",property_id:"property-1",listing_id:null,person_key:"person-1",stage:"QUALIFIED",occurred_at:"2026-10-20T12:00:00.000Z",source:"crm",first_response_seconds:null};
  const db = { async query(sql:string) {
    if (sql.includes("FROM listings")) return {rows:[listing]};
    if (sql.includes("FROM properties")) return {rows:[property]};
    if (sql.includes("FROM lead_events")) return {rows:[event]};
    return {rows:[]};
  }};
  const content = { async getCurrentForListing() {
    return {id:"content-1",propertyId:"property-1",listingId:"listing-1",title:"Квартира",description:"Описание",sellingPoints:[],claims:[],complianceStatus:"PASSED" as const,createdAt:from};
  }};
  const provider = new PostgresDailyAgentDataProvider(db as never, content as never);
  const dataset = await provider.loadDataset({from,to,capturedAt:to});
  assert.equal(dataset.leads.length,1);
  assert.equal(dataset.leads[0]?.propertyId,"property-1");
  assert.equal(dataset.leads[0]?.listingId,undefined);
});


test("daily provider loads CRM financial completeness watermark into analytics dataset",async()=>{
 const completeThrough="2026-11-08T10:00:00.000Z";
 const db={async query(sql:string){
  if(sql.includes("crm_financial_sync_state")) return {rows:[{complete_through:completeThrough}]};
  return {rows:[]};
 }};
 const provider=new PostgresDailyAgentDataProvider(db as never,{} as never);
 const dataset=await provider.loadDataset({from:"2026-11-01T00:00:00Z",to:"2026-11-08T00:00:00Z",capturedAt:"2026-11-08T12:00:00Z"});
 assert.equal(dataset.crmFinancialsCompleteThrough,completeThrough);
});

test("daily provider leaves financial watermark absent until CRM explicitly asserts completeness",async()=>{
 const db={async query(){return {rows:[]};}};
 const provider=new PostgresDailyAgentDataProvider(db as never,{} as never);
 const dataset=await provider.loadDataset({from:"2026-11-01T00:00:00Z",to:"2026-11-08T00:00:00Z",capturedAt:"2026-11-08T12:00:00Z"});
 assert.equal(dataset.crmFinancialsCompleteThrough,undefined);
});


test("daily provider retains historical listings assigned to unfinished dose experiments after sale",async()=>{
 const from="2026-10-30T00:00:00.000Z"; const to="2027-01-29T00:00:00.000Z";
 const queries:Array<{sql:string;params?:unknown[]}>=[];
 const historical={id:"listing-sold",property_id:"property-sold"};
 const finance={id:"finance-late",deal_id:"deal-late",property_id:"property-sold",listing_id:"listing-sold",person_key:"p1",lead_source_record_id:"lead-1",margin_kopecks:500000,occurred_at:"2027-01-15T10:00:00.000Z",source:"crm",source_record_id:"deal-1"};
 const lead={id:"lead-1",property_id:"property-sold",listing_id:"listing-sold",person_key:"p1",stage:"CONTACT",occurred_at:"2026-10-30T10:00:00.000Z",source:"crm",source_record_id:"lead-1"};
 const db={async query(sql:string,params?:unknown[]){
  queries.push({sql,params});
  if(sql.includes("FROM promotion_dose_assignments")) return {rows:[historical]};
  if(sql.includes("FROM lead_events")) return {rows:[lead]};
  if(sql.includes("FROM deal_financial_outcomes")) return {rows:[finance]};
  if(sql.includes("FROM properties")) return {rows:[{id:"property-sold",property_type:"apartment",status:"SOLD",created_at:from,updated_at:to}]};
  return {rows:[]};
 }};
 const provider=new PostgresDailyAgentDataProvider(db as never,{} as never);
 const dataset=await provider.loadDataset({from,to,capturedAt:to});
 const financeQuery=queries.find(q=>q.sql.includes("FROM deal_financial_outcomes"));
 assert.deepEqual(financeQuery?.params,[from,to,["listing-sold"],["property-sold"],to,LEAD_TO_DEAL_MATURATION_DAYS]);
 assert.equal(dataset.items.length,0);
 assert.equal(dataset.dealFinancialOutcomes?.[0]?.listingId,"listing-sold");
 assert.equal(dataset.dealFinancialOutcomes?.[0]?.leadSourceRecordId,"lead-1");
 assert.equal(dataset.leads[0]?.listingId,"listing-sold");
});


test("daily provider exposes CRM lead completeness watermark separately from financial completeness",async()=>{
 const leadsThrough="2026-10-30T00:00:00.000Z";
 const financialsThrough="2027-01-28T00:00:00.000Z";
 const db={async query(sql:string){
  if(sql.includes("crm_lead_sync_state")) return {rows:[{complete_through:leadsThrough}]};
  if(sql.includes("crm_financial_sync_state")) return {rows:[{complete_through:financialsThrough}]};
  return {rows:[]};
 }};
 const provider=new PostgresDailyAgentDataProvider(db as never,{} as never);
 const dataset=await provider.loadDataset({from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",capturedAt:"2027-01-30T00:00:00Z"});
 assert.equal(dataset.crmLeadsCompleteThrough,leadsThrough);
 assert.equal(dataset.crmFinancialsCompleteThrough,financialsThrough);
});


test("daily provider loads late financial outcomes and their originating leads through the maturation horizon",async()=>{
 const from="2026-10-01T00:00:00.000Z",to="2026-10-30T00:00:00.000Z",capturedAt="2027-01-30T00:00:00.000Z";
 const finance={id:"f-late",deal_id:"d-late",listing_id:"listing-1",property_id:"property-1",person_key:"p1",lead_source_record_id:"lead-origin",margin_kopecks:400000,occurred_at:"2026-11-20T00:00:00.000Z",source:"crm",source_record_id:"deal-origin"};
 const lead={id:"lead-origin",listing_id:"listing-1",property_id:"property-1",person_key:"p1",stage:"CONTACT",occurred_at:"2026-10-15T00:00:00.000Z",source:"crm",source_record_id:"lead-origin"};
 const queries:Array<{sql:string;params?:unknown[]}>=[];
 const listing={id:"listing-1",property_id:"property-1",external_item_id:"e1",state:"ACTIVE",autonomy_level:"L1",created_at:from,updated_at:to};
 const property={id:"property-1",property_type:"apartment",status:"AVAILABLE",created_at:from,updated_at:to};
 const db={async query(sql:string,params?:unknown[]){
  queries.push({sql,params});
  if(sql.includes("FROM listings")) return {rows:[listing]};
  if(sql.includes("FROM properties")) return {rows:[property]};
  if(sql.includes("FROM lead_events")) return {rows:[lead]};
  if(sql.includes("FROM deal_financial_outcomes")) return {rows:[finance]};
  return {rows:[]};
 }};
 const content={async getCurrentForListing(){return{id:"c",propertyId:"property-1",listingId:"listing-1",title:"T",description:"D",sellingPoints:[],claims:[],complianceStatus:"PASSED" as const,createdAt:from};}};
 const provider=new PostgresDailyAgentDataProvider(db as never,content as never);
 const dataset=await provider.loadDataset({from,to,capturedAt});
 const financeQuery=queries.find(q=>q.sql.includes("FROM deal_financial_outcomes"));
 const leadsQuery=queries.find(q=>q.sql.includes("FROM lead_events"));
 assert.ok(financeQuery?.sql.includes("$6::int * INTERVAL '1 day'"));
 assert.deepEqual(financeQuery?.params,[from,to,["listing-1"],["property-1"],capturedAt,LEAD_TO_DEAL_MATURATION_DAYS]);
 assert.ok(leadsQuery?.sql.includes("source_record_id IN (SELECT d.lead_source_record_id"));
 assert.deepEqual(leadsQuery?.params,[from,to,["listing-1"],["property-1"],capturedAt,LEAD_TO_DEAL_MATURATION_DAYS]);
 assert.equal(dataset.dealFinancialOutcomes?.[0]?.occurredAt,finance.occurred_at);
 assert.equal(dataset.leads[0]?.sourceRecordId,"lead-origin");
});

test("daily provider exposes CRM lead completeness watermark separately from financial completeness",async()=>{
 const leadsThrough="2026-10-30T00:00:00.000Z";
 const financialsThrough="2027-01-28T00:00:00.000Z";
 const db={async query(sql:string){
  if(sql.includes("crm_lead_sync_state")) return {rows:[{complete_through:leadsThrough}]};
  if(sql.includes("crm_financial_sync_state")) return {rows:[{complete_through:financialsThrough}]};
  return {rows:[]};
 }};
 const provider=new PostgresDailyAgentDataProvider(db as never,{} as never);
 const dataset=await provider.loadDataset({from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",capturedAt:"2027-01-30T00:00:00Z"});
 assert.equal(dataset.crmLeadsCompleteThrough,leadsThrough);
 assert.equal(dataset.crmFinancialsCompleteThrough,financialsThrough);
});


test("daily provider rejects metric money and counters that exceed safe integer precision", async () => {
  const db = {
    async query(sql: string) {
      if (sql.includes("FROM metric_windows")) return { rows: [{
        id: "unsafe-window", listing_id: "listing-1", window_from: "2026-10-20T00:00:00Z",
        window_to: "2026-10-21T00:00:00Z", impressions: 1, views: 1, contacts: 1,
        qualified_leads: null, spend_kopecks: "9007199254740993", source: "avito",
        captured_at: "2026-10-21T01:00:00Z",
      }] };
      return { rows: [] };
    },
  };
  const provider = new PostgresDailyAgentDataProvider(db as never, {} as never);
  await assert.rejects(
    provider.loadDataset({ from: "2026-10-20T00:00:00Z", to: "2026-10-21T00:00:00Z", capturedAt: "2026-10-21T02:00:00Z" }),
    /spend_kopecks.*unsafe-window.*safe integer/,
  );
});

test("daily provider rejects financial outcomes that exceed safe integer precision", async () => {
  const from = "2026-10-20T00:00:00Z";
  const to = "2026-10-21T00:00:00Z";
  const listing = { id: "listing-1", property_id: "property-1", state: "ACTIVE", autonomy_level: "L1", created_at: from, updated_at: to };
  const property = { id: "property-1", property_type: "apartment", status: "AVAILABLE", created_at: from, updated_at: to };
  const finance = {
    id: "unsafe-finance", deal_id: "deal-1", property_id: "property-1", listing_id: "listing-1",
    person_key: "person-1", margin_kopecks: "9007199254740993", occurred_at: to,
    source: "crm", source_record_id: "crm-deal-1",
  };
  const db = {
    async query(sql: string) {
      if (sql.includes("FROM listings")) return { rows: [listing] };
      if (sql.includes("FROM properties")) return { rows: [property] };
      if (sql.includes("FROM deal_financial_outcomes")) return { rows: [finance] };
      return { rows: [] };
    },
  };
  const content = {
    async getCurrentForListing() {
      return {
        id: "content-1", propertyId: "property-1", listingId: "listing-1",
        title: "Квартира", description: "Описание", sellingPoints: [], claims: [],
        complianceStatus: "PASSED" as const, createdAt: from,
      };
    },
  };
  const provider = new PostgresDailyAgentDataProvider(db as never, content as never);
  await assert.rejects(
    provider.loadDataset({ from, to, capturedAt: to }),
    /margin_kopecks.*unsafe-finance.*safe integer/,
  );
});


test("daily provider keeps platform-active listings whose property is sold in inventory reconciliation",async()=>{
 const from="2026-11-01T00:00:00.000Z",to="2026-11-08T00:00:00.000Z";
 const queries:string[]=[];
 const db={async query(sql:string){queries.push(sql);
  if(sql.includes("LEFT JOIN properties p ON p.id=l.property_id")) return {rows:[{id:"listing-sold",property_id:"property-sold",matched_property_id:"property-sold",property_status:"SOLD",property_available:false}]};
  if(sql.includes("FROM promotion_dose_assignments")) return {rows:[]};
  return {rows:[]};
 }};
 const content={async getCurrentForListing(){return null;}};
 const provider=new PostgresDailyAgentDataProvider(db as never,content as never);
 const dataset=await provider.loadDataset({from,to,capturedAt:to});
 assert.deepEqual(dataset.inventory?.activeListingIds,["listing-sold"]);
 assert.deepEqual(dataset.inventory?.activeListingsWithNonAvailablePropertyIds,["listing-sold"]);
 assert.deepEqual(dataset.inventory?.activeListingsMissingContentIds,["listing-sold"]);
 assert.equal(dataset.items.length,0);
 assert.ok(queries.some(sql=>sql.includes("LEFT JOIN properties p ON p.id=l.property_id")));
});


test("daily provider reports duplicate active publications, historical states and orphan content separately",async()=>{
 const from="2026-11-01T00:00:00.000Z",to="2026-11-08T00:00:00.000Z";
 const db={async query(sql:string){
  if(sql.includes("LEFT JOIN properties p ON p.id=l.property_id")) return {rows:[
   {id:"listing-a",property_id:"property-1",matched_property_id:"property-1",property_status:"AVAILABLE",property_available:true},
   {id:"listing-b",property_id:"property-1",matched_property_id:"property-1",property_status:"AVAILABLE",property_available:true},
  ]};
  if(sql.includes('FROM "listings"')) return {rows:[{state:"ACTIVE",count:2},{state:"ARCHIVED",count:1},{state:"CUSTOM_UNKNOWN",count:1}]};
  if(sql.includes("FROM content_versions")) return {rows:[{count:2}]};
  return {rows:[]};
 }};
 const provider=new PostgresDailyAgentDataProvider(db as never,{async getCurrentForListing(){return null;}} as never);
 const dataset=await provider.loadDataset({from,to,capturedAt:to});
 assert.deepEqual(dataset.inventory?.propertiesWithMultipleActiveListings,[{propertyId:"property-1",listingIds:["listing-a","listing-b"]}]);
 assert.deepEqual(dataset.inventory?.listingStateCounts,{ACTIVE:2,ARCHIVED:1,CUSTOM_UNKNOWN:1});
 assert.equal(dataset.inventory?.orphanContentVersionCount,2);
 assert.equal(dataset.inventory?.agencyOwnershipVerification,"NOT_CONFIGURED");
});


test("daily provider includes pipeline events with no listing/property when linked to an in-scope CONTACT", async () => {
  const from = "2026-10-15T00:00:00.000Z";
  const to = "2026-10-29T00:00:00.000Z";
  const listing = {id:"listing-1",property_id:"property-1",external_item_id:"e1",state:"ACTIVE",autonomy_level:"L1",created_at:from,updated_at:to};
  const property = {id:"property-1",property_type:"apartment",status:"AVAILABLE",created_at:from,updated_at:to};
  const contact = {
    id:"contact-1",property_id:"property-1",listing_id:"listing-1",person_key:"person-1",stage:"CONTACT",
    occurred_at:"2026-10-20T10:00:00.000Z",source:"crm",source_record_id:"crm-contact-1",
  };
  const stage = {
    id:"qualified-1",property_id:null,listing_id:null,person_key:"person-1",stage:"QUALIFIED",
    occurred_at:"2026-10-20T11:00:00.000Z",source:"crm",source_record_id:"crm-qualified-1",
    originating_contact_source_record_id:"crm-contact-1",
  };
  const queries: Array<{sql:string;params?:unknown[]}> = [];
  const db = { async query(sql:string, params?:unknown[]) {
    queries.push({sql,params});
    if (sql.includes("FROM listings")) return {rows:[listing]};
    if (sql.includes("FROM properties")) return {rows:[property]};
    if (sql.includes("FROM lead_events")) return {rows:[contact,stage]};
    return {rows:[]};
  }};
  const content = { async getCurrentForListing() {
    return {id:"content-1",propertyId:"property-1",listingId:"listing-1",title:"Квартира",description:"Описание",sellingPoints:[],claims:[],complianceStatus:"PASSED" as const,createdAt:from};
  }};
  const provider = new PostgresDailyAgentDataProvider(db as never, content as never);
  const dataset = await provider.loadDataset({from,to,capturedAt:to});
  const leadsQuery = queries.find((query) => query.sql.includes("FROM lead_events"));
  assert.ok(leadsQuery);
  assert.match(leadsQuery.sql, /originating_contact\.source_record_id=le\.originating_contact_source_record_id/);
  assert.match(leadsQuery.sql, /le\.source='crm' AND le\.listing_id IS NULL AND le\.property_id IS NULL/);
  assert.equal(dataset.leads.length,2);
  assert.equal(dataset.leads.find((lead) => lead.stage === "QUALIFIED")?.originatingContactSourceRecordId,"crm-contact-1");
});
