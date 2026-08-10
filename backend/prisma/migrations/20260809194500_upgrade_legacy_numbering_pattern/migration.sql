UPDATE "numbering_rules"
SET "pattern" = '{TYPE}-{DAY}{MONTH}{YEAR}'
WHERE "pattern" = '{AUTO}/{YEAR}';
