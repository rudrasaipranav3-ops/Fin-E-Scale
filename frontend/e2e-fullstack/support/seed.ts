import { execFileSync } from "node:child_process";
import path from "node:path";

const backendDirectory = path.resolve(__dirname, "../../../backend");

/**
 * Restore the deterministic full-stack fixture account before a spec runs.
 *
 * Several specs load the analytics modules, which persist generated
 * notifications. Reseeding before each spec keeps fixture assertions (such as
 * the seeded notifications appearing in the dashboard list) independent of
 * the order Playwright runs the spec files in.
 */
export function resetE2EData() {
  execFileSync(process.execPath, ["scripts/seed-e2e.js"], {
    cwd: backendDirectory,
    env: process.env,
    stdio: "pipe",
  });
}
