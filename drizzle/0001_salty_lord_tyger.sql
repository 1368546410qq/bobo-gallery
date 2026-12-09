CREATE TABLE `comments` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`visitor_id` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer NOT NULL,
	`deleted_at` integer,
	`deleted_by` text,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`visitor_id`) REFERENCES `visitors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `comments_item_idx` ON `comments` (`item_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `comments_visitor_idx` ON `comments` (`visitor_id`);--> statement-breakpoint
CREATE TABLE `likes` (
	`item_id` text NOT NULL,
	`visitor_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`item_id`, `visitor_id`),
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`visitor_id`) REFERENCES `visitors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `likes_item_idx` ON `likes` (`item_id`);--> statement-breakpoint
CREATE INDEX `likes_visitor_idx` ON `likes` (`visitor_id`);--> statement-breakpoint
CREATE TABLE `name_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`visitor_id` text NOT NULL,
	`from_name` text NOT NULL,
	`to_name` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`decided_at` integer,
	`decided_by` text,
	FOREIGN KEY (`visitor_id`) REFERENCES `visitors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `name_requests_status_idx` ON `name_requests` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `visitors` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`pending_name` text,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`ip_hash` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `visitors_name_unique` ON `visitors` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `visitors_name_idx` ON `visitors` (`name`);--> statement-breakpoint
ALTER TABLE `items` ADD `uploader_visitor_id` text;