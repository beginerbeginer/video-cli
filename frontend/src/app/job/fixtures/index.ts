import jobsJson from "./jobs.json";

import type { JobView } from "../job-state";

// API の見本は JSON に置く（src/components/files/fixtures と同じ理由: TS では API の null を書けない）。
// JSON の "status" は string と推論されるので、API の型へはここで 1 回だけ寄せる。
export const jobViews = jobsJson as Record<keyof typeof jobsJson, JobView>;
