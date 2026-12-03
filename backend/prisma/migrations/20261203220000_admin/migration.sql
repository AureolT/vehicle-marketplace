-- AlterTable
ALTER TABLE "vehicles" ADD COLUMN     "suspended_by_operator" BOOLEAN NOT NULL DEFAULT false;

-- Une annonce suspendue par l'opératrice l'est avec un motif ; elle ne sort de la suspension que par elle.
ALTER TABLE "vehicles"
  ADD CONSTRAINT "vehicles_operator_suspension_check" CHECK (
    NOT "suspended_by_operator"
    OR ("status" = 'SUSPENDED' AND "suspension_reason" IS NOT NULL AND btrim("suspension_reason") <> '')
  );

-- Journal d'audit filtré par référence (réservation, litige, virement) dans l'espace d'administration.
CREATE INDEX "audit_events_target_idx" ON "audit_events" ("target_type", "target_id", "created_at");
