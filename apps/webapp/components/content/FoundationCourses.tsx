import { getCourseBands } from "@/lib/website-courses";
import { CourseBands } from "./CourseBands";

/**
 * The website's Courses page (all three grade bands), with Edit on every fee line. Edits save to the
 * website's own values only, so the courses in Academics are not changed.
 */
export async function FoundationCourses() {
  const bands = await getCourseBands();
  return <CourseBands bands={bands} />;
}
