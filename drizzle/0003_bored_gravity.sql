CREATE TABLE `game_scores` (
	`id` text PRIMARY KEY NOT NULL,
	`game` text NOT NULL,
	`visitor_id` text NOT NULL,
	`score` integer NOT NULL,
	`set_hash` text NOT NULL,
	`duration_ms` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`visitor_id`) REFERENCES `visitors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `game_scores_best_idx` ON `game_scores` (`game`,`visitor_id`,`score`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `game_scores_visitor_idx` ON `game_scores` (`visitor_id`,`created_at`);