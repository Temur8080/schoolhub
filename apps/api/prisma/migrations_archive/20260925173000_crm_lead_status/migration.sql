-- CrmLead.status was incorrectly typed as StudentStatus (LEAD/ENROLLED/ACTIVE/...).
-- Mobile CRM filters use a lead pipeline: LEAD/CONTACTED/QUALIFIED/ENROLLED/LOST.

CREATE TYPE "CrmLeadStatus" AS ENUM ('LEAD', 'CONTACTED', 'QUALIFIED', 'ENROLLED', 'LOST');

ALTER TABLE "CrmLead" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "CrmLead"
  ALTER COLUMN "status" TYPE "CrmLeadStatus"
  USING (
    CASE ("status"::text)
      WHEN 'LEAD' THEN 'LEAD'::"CrmLeadStatus"
      WHEN 'CONTACTED' THEN 'CONTACTED'::"CrmLeadStatus"
      WHEN 'QUALIFIED' THEN 'QUALIFIED'::"CrmLeadStatus"
      WHEN 'ENROLLED' THEN 'ENROLLED'::"CrmLeadStatus"
      WHEN 'LOST' THEN 'LOST'::"CrmLeadStatus"
      WHEN 'DROPPED' THEN 'LOST'::"CrmLeadStatus"
      WHEN 'SUSPENDED' THEN 'LOST'::"CrmLeadStatus"
      WHEN 'ACTIVE' THEN 'ENROLLED'::"CrmLeadStatus"
      WHEN 'GRADUATED' THEN 'ENROLLED'::"CrmLeadStatus"
      ELSE 'LEAD'::"CrmLeadStatus"
    END
  );

ALTER TABLE "CrmLead" ALTER COLUMN "status" SET DEFAULT 'LEAD'::"CrmLeadStatus";
