ALTER TABLE `fuel_logs` ADD `energy` text DEFAULT 'fuel' NOT NULL;--> statement-breakpoint
-- Added by hand: the logs of electric vehicles were already in kWh.
UPDATE `fuel_logs` SET `energy` = 'electricity' WHERE `vehicle_id` IN (SELECT `id` FROM `vehicles` WHERE `fuel_type` = 'electric');
