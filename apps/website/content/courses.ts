/**
 * Types for the course cards on the Courses page and the home page. The courses themselves come
 * from the backend (admin-managed, see lib/courses.ts); nothing is hard-coded here.
 */
export type Tone = "brand" | "ink" | "sun" | "sage";
export type CourseIcon = "book" | "trophy" | "flask" | "spell" | "abc" | "cap" | "calc" | "globe" | "code" | "chart";

export type CourseCard = {
  title: string;
  description: string;
  tone: Tone;
  icon: CourseIcon;
  tags: string[];
};

export type GradeBand = {
  id: "foundation" | "9-10" | "11-12";
  tab: string;
  eyebrow: string;
  heading: string;
  note: string;
  courses: CourseCard[];
};
