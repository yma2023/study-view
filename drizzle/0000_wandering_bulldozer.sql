CREATE TABLE `daily_notes` (
	`date` text PRIMARY KEY NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`pomodoros` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);
