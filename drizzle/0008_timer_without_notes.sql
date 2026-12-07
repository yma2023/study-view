DROP TRIGGER `record_pomodoro_completion`;
--> statement-breakpoint
CREATE TRIGGER `record_pomodoro_completion` AFTER INSERT ON `pomodoro_sessions`
BEGIN
  SELECT CASE WHEN COALESCE((SELECT minutes FROM study_times WHERE date = NEW.date), 0) + NEW.minutes > 1440
    THEN RAISE(ABORT, 'Daily study time exceeds 1440 minutes') END;
  INSERT INTO study_times(date, minutes) VALUES(NEW.date, NEW.minutes)
    ON CONFLICT(date) DO UPDATE SET minutes = minutes + NEW.minutes;
  UPDATE daily_notes SET pomodoros = pomodoros + CASE WHEN NEW.minutes = 25 THEN 1 ELSE 0 END WHERE date = NEW.date;
END;
