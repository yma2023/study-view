ALTER TABLE `daily_notes` ADD `title` text;--> statement-breakpoint
ALTER TABLE `daily_notes` ADD `images` text DEFAULT '[]' NOT NULL;