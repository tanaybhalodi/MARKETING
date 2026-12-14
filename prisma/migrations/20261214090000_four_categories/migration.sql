-- The app now has four flat categories: LED, Home, Electric and Clock.
-- Rename the old ones and fold Power Strip into Electric, keeping every dealer's ticks.
UPDATE "ProductCategory" SET "name" = 'LED' WHERE "name" = 'LED Lighting';
UPDATE "ProductCategory" SET "name" = 'Home' WHERE "name" = 'Home Appliances';

INSERT INTO "ProductCategory" ("id", "name", "sortOrder")
SELECT md5(random()::text || n), n, 0 FROM unnest(ARRAY['LED', 'Home', 'Electric', 'Clock']) AS n
WHERE EXISTS (SELECT 1 FROM "ProductCategory")
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "DealerCategory" ("dealerId", "categoryId")
SELECT dc."dealerId", e."id"
FROM "DealerCategory" dc
JOIN "ProductCategory" p ON p."id" = dc."categoryId" AND p."name" = 'Power Strip'
CROSS JOIN (SELECT "id" FROM "ProductCategory" WHERE "name" = 'Electric') e
ON CONFLICT DO NOTHING;

UPDATE "Campaign" SET "categoryId" = (SELECT "id" FROM "ProductCategory" WHERE "name" = 'Electric')
WHERE "categoryId" IN (SELECT "id" FROM "ProductCategory" WHERE "name" = 'Power Strip');
UPDATE "MediaFile" SET "categoryId" = (SELECT "id" FROM "ProductCategory" WHERE "name" = 'Electric')
WHERE "categoryId" IN (SELECT "id" FROM "ProductCategory" WHERE "name" = 'Power Strip');

UPDATE "ProductCategory" SET "parentId" = NULL;
DELETE FROM "ProductCategory" WHERE "name" NOT IN ('LED', 'Home', 'Electric', 'Clock');

UPDATE "ProductCategory" SET "sortOrder" = array_position(ARRAY['LED', 'Home', 'Electric', 'Clock'], "name");
