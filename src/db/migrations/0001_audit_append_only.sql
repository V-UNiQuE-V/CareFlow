-- FR-12 / D-05: audit_log is append-only. No UPDATE, no DELETE, ever.
CREATE TRIGGER `audit_log_no_update` BEFORE UPDATE ON `audit_log`
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `audit_log_no_delete` BEFORE DELETE ON `audit_log`
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;
--> statement-breakpoint
-- Document versions are immutable in their content (FR-05 AC-05.3): a revision is a new row.
CREATE TRIGGER `document_versions_body_immutable` BEFORE UPDATE OF `body`, `source`, `author_id`, `version` ON `document_versions`
BEGIN
  SELECT RAISE(ABORT, 'document version content is immutable; create a new version');
END;
