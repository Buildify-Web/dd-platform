-- The two one-to-one (hourly) price-list courses use the same name as the catalogue: "One-to-one · Hourly".
-- Only rows still carrying the old names are changed, so re-running this is a no-op.
UPDATE "Course" SET name = 'One-to-one · Hourly' WHERE "sourceKey" = 'PL-22' AND name = 'LKG to Grade 10 · One-to-one (per hour)';
UPDATE "Course" SET name = 'One-to-one · Hourly' WHERE "sourceKey" = 'PL-23' AND name = 'Grades 11 & 12 · One-to-one (per hour)';
