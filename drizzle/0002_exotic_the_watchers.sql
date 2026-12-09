ALTER TABLE `collections` ADD `owner_visitor_id` text REFERENCES visitors(id);--> statement-breakpoint
ALTER TABLE `collections` ADD `pending_review` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `collections` ADD `rejected_reason` text;