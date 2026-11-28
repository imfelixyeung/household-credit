CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY,
	`org_id` text NOT NULL,
	`actor_user_id` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text,
	`metadata` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `household_settings` (
	`org_id` text PRIMARY KEY,
	`timezone` text DEFAULT 'UTC' NOT NULL,
	`points_name` text DEFAULT 'Points' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ledger_transactions` (
	`id` text PRIMARY KEY,
	`org_id` text NOT NULL,
	`member_user_id` text NOT NULL,
	`type` text NOT NULL,
	`points` integer NOT NULL,
	`description` text NOT NULL,
	`reference_type` text,
	`reference_id` text,
	`idempotency_key` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "ledger_transactions_points_non_zero" CHECK("points" <> 0)
);
--> statement-breakpoint
CREATE TABLE `redemptions` (
	`id` text PRIMARY KEY,
	`org_id` text NOT NULL,
	`reward_id` text NOT NULL,
	`member_user_id` text NOT NULL,
	`point_cost_snapshot` integer NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`requested_at` integer NOT NULL,
	`reviewed_by` text,
	`reviewed_at` integer,
	`fulfilled_at` integer,
	CONSTRAINT "redemptions_point_cost_snapshot_positive" CHECK("point_cost_snapshot" > 0)
);
--> statement-breakpoint
CREATE TABLE `rewards` (
	`id` text PRIMARY KEY,
	`org_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`image_url` text,
	`point_cost` integer NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "rewards_point_cost_positive" CHECK("point_cost" > 0)
);
--> statement-breakpoint
CREATE TABLE `task_assignments` (
	`id` text PRIMARY KEY,
	`org_id` text NOT NULL,
	`task_id` text NOT NULL,
	`member_user_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `task_completions` (
	`id` text PRIMARY KEY,
	`org_id` text NOT NULL,
	`task_occurrence_id` text NOT NULL,
	`submitted_by` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`submitted_at` integer NOT NULL,
	`reviewed_by` text,
	`reviewed_at` integer,
	`review_reason` text
);
--> statement-breakpoint
CREATE TABLE `task_occurrences` (
	`id` text PRIMARY KEY,
	`org_id` text NOT NULL,
	`task_id` text NOT NULL,
	`assigned_member_user_id` text NOT NULL,
	`due_at` integer,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`completed_at` integer,
	`approved_at` integer,
	`approved_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY,
	`org_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`points` integer NOT NULL,
	`task_type` text NOT NULL,
	`recurrence_type` text,
	`recurrence_config` text,
	`approval_required` integer DEFAULT true NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "tasks_points_non_negative" CHECK("points" >= 0),
	CONSTRAINT "tasks_recurrence_type_consistency" CHECK((
        ("task_type" = 'ONE_OFF' AND "recurrence_type" IS NULL)
        OR
        ("task_type" = 'RECURRING' AND "recurrence_type" IS NOT NULL)
      ))
);
--> statement-breakpoint
CREATE INDEX `audit_logs_org_created_idx` ON `audit_logs` (`org_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_logs_org_entity_idx` ON `audit_logs` (`org_id`,`entity_type`,`entity_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `ledger_transactions_org_id_id_uq` ON `ledger_transactions` (`org_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `ledger_transactions_org_idempotency_uq` ON `ledger_transactions` (`org_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `ledger_transactions_org_member_created_idx` ON `ledger_transactions` (`org_id`,`member_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `ledger_transactions_org_reference_idx` ON `ledger_transactions` (`org_id`,`reference_type`,`reference_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `redemptions_org_id_id_uq` ON `redemptions` (`org_id`,`id`);--> statement-breakpoint
CREATE INDEX `redemptions_org_status_idx` ON `redemptions` (`org_id`,`status`);--> statement-breakpoint
CREATE INDEX `redemptions_org_member_idx` ON `redemptions` (`org_id`,`member_user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `rewards_org_id_id_uq` ON `rewards` (`org_id`,`id`);--> statement-breakpoint
CREATE INDEX `rewards_org_active_idx` ON `rewards` (`org_id`,`is_active`);--> statement-breakpoint
CREATE UNIQUE INDEX `task_assignments_org_task_member_uq` ON `task_assignments` (`org_id`,`task_id`,`member_user_id`);--> statement-breakpoint
CREATE INDEX `task_assignments_org_member_idx` ON `task_assignments` (`org_id`,`member_user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `task_completions_org_occurrence_uq` ON `task_completions` (`org_id`,`task_occurrence_id`);--> statement-breakpoint
CREATE INDEX `task_completions_org_status_idx` ON `task_completions` (`org_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `task_occurrences_org_id_id_uq` ON `task_occurrences` (`org_id`,`id`);--> statement-breakpoint
CREATE INDEX `task_occurrences_org_member_status_idx` ON `task_occurrences` (`org_id`,`assigned_member_user_id`,`status`);--> statement-breakpoint
CREATE INDEX `task_occurrences_org_task_due_idx` ON `task_occurrences` (`org_id`,`task_id`,`due_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `tasks_org_id_id_uq` ON `tasks` (`org_id`,`id`);--> statement-breakpoint
CREATE INDEX `tasks_org_id_active_idx` ON `tasks` (`org_id`,`is_active`);