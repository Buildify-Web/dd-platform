-- Grade-first names for the price-list courses. Only the name changes: fees, grades, boards and subjects stay as they are.
-- Each rename applies only while the course still has its old name, so a name an admin has changed is kept.
UPDATE "Course" SET name = 'Pre-KG to Grade 5 · Olympiad & Spell Bee' WHERE "sourceKey" = 'PL-01' AND name = 'Olympiad & Spell Bee · Pre-KG to Grade 5';
UPDATE "Course" SET name = 'Grades 6 to 8 · Olympiad & Spell Bee' WHERE "sourceKey" = 'PL-02' AND name = 'Olympiad & Spell Bee · Grades 6 to 8';
UPDATE "Course" SET name = 'LKG, UKG & Grade 1 · Group tuition' WHERE "sourceKey" = 'PL-03' AND name = 'Regular Tuition (Any 4 Subjects) · LKG, UKG & Grade 1';
UPDATE "Course" SET name = 'Grade 2 · Group tuition' WHERE "sourceKey" = 'PL-04' AND name = 'Regular Tuition (Any 4 Subjects) · Grade 2';
UPDATE "Course" SET name = 'Grade 3 · Group tuition' WHERE "sourceKey" = 'PL-05' AND name = 'Regular Tuition (Any 4 Subjects) · Grade 3';
UPDATE "Course" SET name = 'Grade 4 · Group tuition' WHERE "sourceKey" = 'PL-06' AND name = 'Regular Tuition (Any 4 Subjects) · Grade 4';
UPDATE "Course" SET name = 'Grade 5 · Group tuition' WHERE "sourceKey" = 'PL-07' AND name = 'Regular Tuition (Any 4 Subjects) · Grade 5';
UPDATE "Course" SET name = 'Grade 6 · CBSE subjects' WHERE "sourceKey" = 'PL-08' AND name = 'Per Subject · CBSE · Grade 6';
UPDATE "Course" SET name = 'Grade 7 · CBSE subjects' WHERE "sourceKey" = 'PL-09' AND name = 'Per Subject · CBSE · Grade 7';
UPDATE "Course" SET name = 'Grade 8 · CBSE subjects' WHERE "sourceKey" = 'PL-10' AND name = 'Per Subject · CBSE · Grade 8';
UPDATE "Course" SET name = 'Grade 9 · CBSE subjects' WHERE "sourceKey" = 'PL-11' AND name = 'Per Subject · CBSE · Grade 9';
UPDATE "Course" SET name = 'Grade 10 · CBSE subjects' WHERE "sourceKey" = 'PL-12' AND name = 'Per Subject · CBSE · Grade 10';
UPDATE "Course" SET name = 'Grade 6 · State board subjects' WHERE "sourceKey" = 'PL-13' AND name = 'Per Subject · State board · Grade 6';
UPDATE "Course" SET name = 'Grade 7 · State board subjects' WHERE "sourceKey" = 'PL-14' AND name = 'Per Subject · State board · Grade 7';
UPDATE "Course" SET name = 'Grade 8 · State board subjects' WHERE "sourceKey" = 'PL-15' AND name = 'Per Subject · State board · Grade 8';
UPDATE "Course" SET name = 'Grade 9 · State board subjects' WHERE "sourceKey" = 'PL-16' AND name = 'Per Subject · State board · Grade 9';
UPDATE "Course" SET name = 'Grade 10 · State board subjects' WHERE "sourceKey" = 'PL-17' AND name = 'Per Subject · State board · Grade 10';
UPDATE "Course" SET name = 'Grade 11 · CBSE subjects' WHERE "sourceKey" = 'PL-18' AND name = 'Per Subject · CBSE · Grade 11';
UPDATE "Course" SET name = 'Grade 12 · CBSE subjects' WHERE "sourceKey" = 'PL-19' AND name = 'Per Subject · CBSE · Grade 12';
UPDATE "Course" SET name = 'Grade 11 · State board subjects' WHERE "sourceKey" = 'PL-20' AND name = 'Per Subject · State board · Grade 11';
UPDATE "Course" SET name = 'Grade 12 · State board subjects' WHERE "sourceKey" = 'PL-21' AND name = 'Per Subject · State board · Grade 12';
UPDATE "Course" SET name = 'LKG to Grade 10 · One-to-one (per hour)' WHERE "sourceKey" = 'PL-22' AND name = 'Per Subject (Per Hour) · 1-to-1 · LKG to Grade 10';
UPDATE "Course" SET name = 'Grades 11 & 12 · One-to-one (per hour)' WHERE "sourceKey" = 'PL-23' AND name = 'Per Subject (Per Hour) · 1-to-1 · Grades 11 & 12';
