import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function readJson(relPath) {
  const full = path.join(root, relPath);
  assert.ok(fs.existsSync(full), `Missing file: ${relPath}`);
  return JSON.parse(fs.readFileSync(full, "utf8"));
}

// 1. Validate app-version.json
const versionManifest = readJson("public/app-version.json");
assert.match(versionManifest.version, /^\d+\.\d+\.\d+$/, "Invalid app version semver");
assert.ok(
  Number.isInteger(versionManifest.buildCode) && versionManifest.buildCode > 0,
  "buildCode must be positive integer"
);

// 2. Validate Chrome extension manifest and files
const extManifest = readJson("extension/manifest.json");
assert.equal(extManifest.manifest_version, 3, "Extension must use MV3");
for (const file of ["background.js", "popup.html", "popup.js", "blocked.html", "blocked.js", "content-bridge.js"]) {
  assert.ok(
    fs.existsSync(path.join(root, "extension", file)),
    `Missing extension file: extension/${file}`
  );
}
assert.ok(
  fs.existsSync(path.join(root, "public/StudyTracker-Extension.zip")) &&
    fs.statSync(path.join(root, "public/StudyTracker-Extension.zip")).size > 1024,
  "public/StudyTracker-Extension.zip missing or empty"
);

// 2b. Validate Windows Desktop PC Guard source & bundle
assert.ok(
  fs.existsSync(path.join(root, "desktop/StudyTrackerPCGuard.cs")),
  "Missing desktop source: desktop/StudyTrackerPCGuard.cs"
);
assert.ok(
  fs.existsSync(path.join(root, "public/StudyTracker-PC-Guard.zip")) &&
    fs.statSync(path.join(root, "public/StudyTracker-PC-Guard.zip")).size > 10240,
  "public/StudyTracker-PC-Guard.zip missing or empty"
);

// 3. Validate core Next.js routes & error boundaries
for (const routeFile of [
  "src/app/dashboard/page.tsx",
  "src/app/timer/page.tsx",
  "src/app/friends/page.tsx",
  "src/app/history/page.tsx",
  "src/app/subject/page.tsx",
  "src/app/settings/page.tsx",
  "src/app/pricing/page.tsx",
  "src/app/u/[username]/page.tsx",
  "src/app/u/[username]/opengraph-image.tsx",
  "src/app/api/cron/weekly-recap/route.ts",
  "src/app/error.tsx",
  "src/app/global-error.tsx",
]) {
  assert.ok(fs.existsSync(path.join(root, routeFile)), `Missing route: ${routeFile}`);
}

for (const scriptFile of [
  "scripts/mobile-build.mjs",
  "scripts/android-release.mjs",
  "scripts/generate-android-keystore.mjs",
  "public/sw.js",
  "tests/core-math.test.ts",
]) {
  assert.ok(fs.existsSync(path.join(root, scriptFile)), `Missing file: ${scriptFile}`);
}

// 4. Validate Android native service & plugin exist
for (const androidFile of [
  "android/app/src/main/AndroidManifest.xml",
  "android/app/src/main/java/com/studytracker/app/ScreenTimePlugin.java",
  "android/app/src/main/java/com/studytracker/app/FocusBlockerService.java",
  "android/app/src/main/java/com/studytracker/app/StudyTrackerWidgetProvider.java",
  "android/app/src/main/java/com/studytracker/app/StudyTileService.java",
]) {
  assert.ok(fs.existsSync(path.join(root, androidFile)), `Missing Android file: ${androidFile}`);
}

// 5. Sanity-check Supabase migrations
const migrationsDir = path.join(root, "supabase/migrations");
const sqlFiles = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql"));
assert.ok(sqlFiles.length >= 5, "Expected Supabase migrations present");
for (const file of sqlFiles) {
  const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  assert.ok(
    !sql.match(/INSERT\s+INTO\s+public\.profiles[\s\S]*?ON\s+CONFLICT\s*\(\s*user_id\s*\)/i),
    `Unsafe ON CONFLICT (user_id) on profiles in ${file}`
  );
}

console.log(`Smoke tests passed (${sqlFiles.length} migrations, extension MV3, Android native files, and app routes verified).`);
