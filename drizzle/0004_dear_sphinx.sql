CREATE TABLE `review_history` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`step` integer NOT NULL,
	`scheduled` text NOT NULL,
	`status` text NOT NULL,
	`next_date` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `study_times` (
	`date` text PRIMARY KEY NOT NULL,
	`minutes` integer NOT NULL
);
