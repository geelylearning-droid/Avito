BEGIN;

-- Re-run the semantic reset as a separate forward migration so installations
-- that already applied 0047 cannot keep legacy status-date counts as if they
-- were verified originating-CONTACT cohorts.
UPDATE daily_listing_trend_observations
SET crm_contacts = NULL,
    qualified_leads = NULL,
    viewings = NULL,
    reservations = NULL,
    deals = NULL,
    lost = NULL,
    qualified_lead_coverage = 'INCOMPLETE',
    crm_leads_complete_through = NULL
WHERE qualified_lead_coverage = 'COMPLETE'
  AND crm_contacts IS NULL;

COMMIT;
