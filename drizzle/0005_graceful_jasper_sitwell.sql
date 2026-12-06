CREATE TABLE `pomodoro_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`minutes` integer NOT NULL,
	`completed_at` text NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER `record_pomodoro_completion` AFTER INSERT ON `pomodoro_sessions`
BEGIN
  SELECT CASE WHEN COALESCE((SELECT minutes FROM study_times WHERE date = NEW.date), 0) + NEW.minutes > 1440
    THEN RAISE(ABORT, 'Daily study time exceeds 1440 minutes') END;
  INSERT INTO study_times(date, minutes) VALUES(NEW.date, NEW.minutes)
    ON CONFLICT(date) DO UPDATE SET minutes = minutes + NEW.minutes;
  INSERT INTO daily_notes(date, content, images, image_widths, pomodoros, updated_at)
    VALUES(NEW.date, '', '[]', '{}', 1, NEW.completed_at)
    ON CONFLICT(date) DO UPDATE SET pomodoros = pomodoros + 1;
END;
