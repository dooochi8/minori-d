CREATE TABLE `canvas_slide` (
	`deck_id` text NOT NULL,
	`id` text NOT NULL,
	`position` integer NOT NULL,
	`title` text NOT NULL,
	`doc` text NOT NULL,
	PRIMARY KEY(`deck_id`, `id`),
	FOREIGN KEY (`deck_id`) REFERENCES `deck`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `canvas_slide_order_idx` ON `canvas_slide` (`deck_id`,`position`);--> statement-breakpoint
CREATE TABLE `template` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`theme` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `template_owner_idx` ON `template` (`owner_id`,`updated_at`);--> statement-breakpoint
ALTER TABLE `deck` ADD `kind` text DEFAULT 'html' NOT NULL;--> statement-breakpoint
ALTER TABLE `deck` ADD `rev` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `deck` ADD `theme` text;