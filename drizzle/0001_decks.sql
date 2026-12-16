CREATE TABLE `deck` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`memo` text,
	`visibility` text DEFAULT 'private' NOT NULL,
	`slide_count` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived_at` integer,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `deck_owner_idx` ON `deck` (`owner_id`,`archived_at`,`updated_at`);--> statement-breakpoint
CREATE TABLE `slide` (
	`deck_id` text NOT NULL,
	`position` integer NOT NULL,
	`title` text NOT NULL,
	`html` text NOT NULL,
	`notes` text,
	PRIMARY KEY(`deck_id`, `position`),
	FOREIGN KEY (`deck_id`) REFERENCES `deck`(`id`) ON UPDATE no action ON DELETE cascade
);
