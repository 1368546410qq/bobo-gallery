ALTER TABLE `game_scores` ADD `period` text;--> statement-breakpoint
ALTER TABLE `game_scores` ADD `assisted` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `game_scores_period_idx` ON `game_scores` (`game`,`period`);