-- Course names on fee lines follow the renamed course. Only lines still carrying the old course name change;
-- the amount, the course and the month are not touched.
UPDATE "FeeCharge" AS fc
SET label = m.new_name
FROM "Course" AS c, (VALUES
  ('PL-01', 'Olympiad & Spell Bee · Pre-KG to Grade 5', 'Pre-KG to Grade 5 · Olympiad & Spell Bee'),
  ('PL-02', 'Olympiad & Spell Bee · Grades 6 to 8', 'Grades 6 to 8 · Olympiad & Spell Bee'),
  ('PL-03', 'Regular Tuition (Any 4 Subjects) · LKG, UKG & Grade 1', 'LKG, UKG & Grade 1 · Group tuition'),
  ('PL-04', 'Regular Tuition (Any 4 Subjects) · Grade 2', 'Grade 2 · Group tuition'),
  ('PL-05', 'Regular Tuition (Any 4 Subjects) · Grade 3', 'Grade 3 · Group tuition'),
  ('PL-06', 'Regular Tuition (Any 4 Subjects) · Grade 4', 'Grade 4 · Group tuition'),
  ('PL-07', 'Regular Tuition (Any 4 Subjects) · Grade 5', 'Grade 5 · Group tuition'),
  ('PL-08', 'Per Subject · CBSE · Grade 6', 'Grade 6 · CBSE subjects'),
  ('PL-09', 'Per Subject · CBSE · Grade 7', 'Grade 7 · CBSE subjects'),
  ('PL-10', 'Per Subject · CBSE · Grade 8', 'Grade 8 · CBSE subjects'),
  ('PL-11', 'Per Subject · CBSE · Grade 9', 'Grade 9 · CBSE subjects'),
  ('PL-12', 'Per Subject · CBSE · Grade 10', 'Grade 10 · CBSE subjects'),
  ('PL-13', 'Per Subject · State board · Grade 6', 'Grade 6 · State board subjects'),
  ('PL-14', 'Per Subject · State board · Grade 7', 'Grade 7 · State board subjects'),
  ('PL-15', 'Per Subject · State board · Grade 8', 'Grade 8 · State board subjects'),
  ('PL-16', 'Per Subject · State board · Grade 9', 'Grade 9 · State board subjects'),
  ('PL-17', 'Per Subject · State board · Grade 10', 'Grade 10 · State board subjects'),
  ('PL-18', 'Per Subject · CBSE · Grade 11', 'Grade 11 · CBSE subjects'),
  ('PL-19', 'Per Subject · CBSE · Grade 12', 'Grade 12 · CBSE subjects'),
  ('PL-20', 'Per Subject · State board · Grade 11', 'Grade 11 · State board subjects'),
  ('PL-21', 'Per Subject · State board · Grade 12', 'Grade 12 · State board subjects'),
  ('PL-22', 'Per Subject (Per Hour) · 1-to-1 · LKG to Grade 10', 'LKG to Grade 10 · One-to-one (per hour)'),
  ('PL-23', 'Per Subject (Per Hour) · 1-to-1 · Grades 11 & 12', 'Grades 11 & 12 · One-to-one (per hour)')
) AS m(key, old_name, new_name)
WHERE fc."courseId" = c.id AND c."sourceKey" = m.key AND fc.label = m.old_name;
