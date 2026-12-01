UPDATE `account` SET `account_id` = `id` WHERE `provider_id` = 'credential' AND `account_id` <> `user_id` AND `account_id` IN (SELECT `account_id` FROM `account` WHERE `provider_id` = 'credential' GROUP BY `account_id` HAVING count(*) > 1);
--> statement-breakpoint
DELETE FROM `account` WHERE `provider_id` <> 'credential' AND (`provider_id`, `account_id`) IN (SELECT `provider_id`, `account_id` FROM `account` GROUP BY `provider_id`, `account_id` HAVING count(DISTINCT `user_id`) > 1);
--> statement-breakpoint
DELETE FROM `account` WHERE rowid NOT IN (SELECT min(rowid) FROM `account` GROUP BY `provider_id`, `account_id`);
