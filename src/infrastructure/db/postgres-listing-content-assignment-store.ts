export interface ListingContentTarget {
  id: string;
  externalItemId?: string;
  state: string;
}

export interface ListingContentPerformance {
  assignmentId: string;
  listingId: string;
  contentVersionId: string;
  title: string;
  startsAt: string;
  endsAt?: string;
  eligibleMetricWindows: number;
  excludedBoundaryWindows: number;
  impressions?: number;
  views?: number;
  contacts?: number;
  viewToContactRate?: number;
  spendKopecks?: number;
  crmEvents?: number;
  crmContacts?: number;
  qualifiedLeads?: number;
  respondedContacts?: number;
  avgFirstResponseSeconds?: number;
  responseCoverage?: number;
}

interface QueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}
interface DbClient {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  release(): void;
}
interface DbPool {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  connect(): Promise<DbClient>;
}

function numberOrUndefined(value: unknown): number | undefined {
  if (value === null || value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export class PostgresListingContentAssignmentStore {
  constructor(private readonly db: DbPool) {}

  async listListings(propertyId: string): Promise<ListingContentTarget[]> {
    const result = await this.db.query(
      "SELECT id,external_item_id,state FROM listings WHERE property_id=$1 AND platform='avito' AND external_item_id IS NOT NULL AND state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING') ORDER BY updated_at DESC,id",
      [propertyId],
    );
    return result.rows.map(row => ({
      id: String(row.id),
      ...(row.external_item_id ? { externalItemId: String(row.external_item_id) } : {}),
      state: String(row.state),
    }));
  }

  async assignVersion(input: {
    propertyId: string;
    listingId: string;
    contentVersionId: string;
    assignedAt: string;
    actorUserId: string;
  }): Promise<{ id: string; startsAt: string; alreadyActive: boolean }> {
    if (!Number.isFinite(Date.parse(input.assignedAt))) throw new Error("Некорректная дата назначения версии");
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const actor = await client.query(
        "SELECT id::text,role FROM content_studio_users WHERE id=$1::uuid AND is_active=true FOR SHARE",
        [input.actorUserId],
      );
      const role = actor.rows[0]?.role;
      if (role !== "admin" && role !== "reviewer") throw new Error("Сотрудник не имеет права назначать версию объявления");
      if (role !== "admin") {
        const grant = await client.query(
          "SELECT user_id FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid FOR SHARE",
          [input.actorUserId,input.propertyId],
        );
        if (!grant.rows[0]) throw new Error("Доступ к объекту отозван или не выдан");
      }
      const property = await client.query(
        "SELECT id FROM properties WHERE id=$1::uuid FOR SHARE",
        [input.propertyId],
      );
      if (!property.rows[0]) throw new Error("Объект не найден");

      const listingResult = await client.query(
        "SELECT property_id FROM listings WHERE id=$1 AND platform='avito' FOR UPDATE",
        [input.listingId],
      );
      const listing = listingResult.rows[0];
      if (!listing) throw new Error("Объявление Avito не найдено");
      if (String(listing.property_id) !== input.propertyId) throw new Error("Объявление не относится к выбранному объекту");

      const versionResult = await client.query(
        "SELECT property_id FROM content_versions WHERE id=$1 FOR SHARE",
        [input.contentVersionId],
      );
      const version = versionResult.rows[0];
      if (!version) throw new Error("Версия объявления не найдена");
      if (String(version.property_id) !== input.propertyId) throw new Error("Версия не относится к выбранному объекту");

      const activeResult = await client.query(
        "SELECT id,content_version_id,starts_at FROM listing_content_assignments WHERE listing_id=$1 AND ends_at IS NULL FOR UPDATE",
        [input.listingId],
      );
      const active = activeResult.rows[0];
      if (active && String(active.content_version_id) === input.contentVersionId) {
        await client.query("COMMIT");
        return {
          id: String(active.id),
          startsAt: new Date(String(active.starts_at)).toISOString(),
          alreadyActive: true,
        };
      }
      if (active && Date.parse(input.assignedAt) <= Date.parse(String(active.starts_at))) {
        throw new Error("Дата новой версии должна быть позже начала текущей версии");
      }
      if (active) {
        await client.query(
          "UPDATE listing_content_assignments SET ends_at=$2 WHERE id=$1 AND ends_at IS NULL",
          [active.id, input.assignedAt],
        );
      }
      const inserted = await client.query(
        "INSERT INTO listing_content_assignments(listing_id,content_version_id,starts_at,source) VALUES($1,$2,$3,'operator') RETURNING id,starts_at",
        [input.listingId, input.contentVersionId, input.assignedAt],
      );
      const row = inserted.rows[0];
      if (!row) throw new Error("Не удалось сохранить период использования версии");
      await client.query("COMMIT");
      return {
        id: String(row.id),
        startsAt: new Date(String(row.starts_at ?? input.assignedAt)).toISOString(),
        alreadyActive: false,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listPerformance(listingId: string): Promise<ListingContentPerformance[]> {
    const result = await this.db.query(
      "SELECT a.id AS assignment_id,a.listing_id,a.content_version_id,c.title,a.starts_at,a.ends_at," +
      "m.eligible_metric_windows,m.excluded_boundary_windows,m.impressions,m.views,m.contacts,m.spend_kopecks," +
      "l.crm_events,l.crm_contacts,l.qualified_leads " +
      "FROM listing_content_assignments a " +
      "JOIN content_versions c ON c.id=a.content_version_id " +
      "LEFT JOIN LATERAL (" +
      " SELECT COUNT(*) FILTER (WHERE w.window_from >= a.starts_at AND w.window_to <= COALESCE(a.ends_at,NOW()))::int AS eligible_metric_windows," +
      " COUNT(*) FILTER (WHERE NOT (w.window_from >= a.starts_at AND w.window_to <= COALESCE(a.ends_at,NOW())))::int AS excluded_boundary_windows," +
      " SUM(w.impressions) FILTER (WHERE w.window_from >= a.starts_at AND w.window_to <= COALESCE(a.ends_at,NOW())) AS impressions," +
      " SUM(w.views) FILTER (WHERE w.window_from >= a.starts_at AND w.window_to <= COALESCE(a.ends_at,NOW())) AS views," +
      " SUM(w.contacts) FILTER (WHERE w.window_from >= a.starts_at AND w.window_to <= COALESCE(a.ends_at,NOW())) AS contacts," +
      " SUM(w.spend_kopecks) FILTER (WHERE w.window_from >= a.starts_at AND w.window_to <= COALESCE(a.ends_at,NOW())) AS spend_kopecks" +
      " FROM metric_windows w WHERE w.listing_id=a.listing_id AND w.source='avito'" +
      " AND w.window_from < COALESCE(a.ends_at,NOW()) AND w.window_to > a.starts_at" +
      ") m ON true " +
      "LEFT JOIN LATERAL (" +
      " SELECT COUNT(*)::int AS crm_events," +
      " COUNT(*) FILTER (WHERE e.stage='CONTACT')::int AS crm_contacts," +
      " COUNT(*) FILTER (WHERE e.stage='QUALIFIED')::int AS qualified_leads," +
      " COUNT(*) FILTER (WHERE e.stage='CONTACT' AND e.first_response_seconds IS NOT NULL)::int AS responded_contacts," +
      " AVG(e.first_response_seconds) FILTER (WHERE e.stage='CONTACT' AND e.first_response_seconds IS NOT NULL) AS avg_first_response_seconds" +
      " FROM lead_events e WHERE e.listing_id=a.listing_id AND e.source='crm'" +
      " AND e.occurred_at >= a.starts_at AND e.occurred_at < COALESCE(a.ends_at,NOW())" +
      ") l ON true " +
      "WHERE a.listing_id=$1 ORDER BY a.starts_at DESC",
      [listingId],
    );

    return result.rows.map(row => {
      const views = numberOrUndefined(row.views);
      const contacts = numberOrUndefined(row.contacts);
      const crmEvents = numberOrUndefined(row.crm_events) ?? 0;
      const impressions = numberOrUndefined(row.impressions);
      const spendKopecks = numberOrUndefined(row.spend_kopecks);
      const crmContacts = numberOrUndefined(row.crm_contacts);
      const respondedContacts = numberOrUndefined(row.responded_contacts);
      const avgFirstResponseSeconds = numberOrUndefined(row.avg_first_response_seconds);
      return {
        assignmentId: String(row.assignment_id),
        listingId: String(row.listing_id),
        contentVersionId: String(row.content_version_id),
        title: String(row.title),
        startsAt: new Date(String(row.starts_at)).toISOString(),
        ...(row.ends_at ? { endsAt: new Date(String(row.ends_at)).toISOString() } : {}),
        eligibleMetricWindows: numberOrUndefined(row.eligible_metric_windows) ?? 0,
        excludedBoundaryWindows: numberOrUndefined(row.excluded_boundary_windows) ?? 0,
        ...(impressions === undefined ? {} : { impressions }),
        ...(views === undefined ? {} : { views }),
        ...(contacts === undefined ? {} : { contacts }),
        ...(views !== undefined && contacts !== undefined && views > 0 ? { viewToContactRate: contacts / views } : {}),
        ...(spendKopecks === undefined ? {} : { spendKopecks }),
        ...(crmEvents === 0 ? {} : {
          crmEvents,
          crmContacts: crmContacts ?? 0,
          qualifiedLeads: numberOrUndefined(row.qualified_leads) ?? 0,
          ...(respondedContacts === undefined ? {} : { respondedContacts }),
          ...(avgFirstResponseSeconds === undefined ? {} : { avgFirstResponseSeconds }),
          ...(crmContacts !== undefined && crmContacts > 0 && respondedContacts !== undefined ? { responseCoverage: respondedContacts / crmContacts } : {}),
        }),
      };
    });
  }
}
