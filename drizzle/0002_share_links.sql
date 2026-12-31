CREATE TABLE `share_link` (
	`id` text PRIMARY KEY NOT NULL,
	`deck_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`revoked_at` integer,
	FOREIGN KEY (`deck_id`) REFERENCES `deck`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `share_link_token_hash_unique` ON `share_link` (`token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `share_link_one_active` ON `share_link` (`deck_id`) WHERE "share_link"."revoked_at" is null;