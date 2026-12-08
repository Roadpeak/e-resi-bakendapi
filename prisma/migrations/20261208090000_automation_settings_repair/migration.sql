-- Turning automatic emails on saved every other setting at its minimum (a bug,
-- fixed in the same release). Put the pace back to the defaults; the on/off
-- switch is left as it is.
UPDATE "PlatformSetting" SET "value" = '90'  WHERE "key" = 'automations_gap_seconds';
UPDATE "PlatformSetting" SET "value" = '300' WHERE "key" = 'automations_daily_limit';
UPDATE "PlatformSetting" SET "value" = '8'   WHERE "key" = 'automations_start_hour';
UPDATE "PlatformSetting" SET "value" = '19'  WHERE "key" = 'automations_end_hour';
UPDATE "PlatformSetting" SET "value" = '5'   WHERE "key" = 'automations_rest_days';
UPDATE "PlatformSetting" SET "value" = 'true' WHERE "key" = 'automations_verified_only' AND "value" NOT IN ('true', 'false');
UPDATE "PlatformSetting" SET "value" = 'false' WHERE "key" = 'automations_enabled' AND "value" NOT IN ('true', 'false');
