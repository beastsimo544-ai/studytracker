import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const modeArg = (process.argv[2] || "apk").trim().toLowerCase();
if (modeArg !== "apk" && modeArg !== "aab") {
  console.error(
    `Invalid mode "${modeArg}". Usage: node scripts/android-release.mjs [apk|aab]`
  );
  process.exit(1);
}

const isWin = process.platform === "win32";

function runCommand(command, args, cwd, extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  const res = isWin
    ? spawnSync("cmd.exe", ["/c", command, ...args], {
        cwd,
        env,
        stdio: "inherit",
      })
    : spawnSync(command, args, {
        cwd,
        env,
        stdio: "inherit",
      });

  if (res.error) {
    console.error(`Failed to run ${command}:`, res.error.message);
    process.exit(1);
  }
  if (typeof res.status === "number" && res.status !== 0) {
    process.exit(res.status);
  }
}

console.log("[android-release] Syncing web bundle with Capacitor Android...");
runCommand(
  isWin ? "npm.cmd" : "npm",
  ["run", "mobile:sync"],
  process.cwd(),
  { NEXT_PUBLIC_PLAY_STORE_BUILD: modeArg === "aab" ? "true" : "false" }
);

const androidDir = path.resolve("android");
const gradleCmd = isWin ? "gradlew.bat" : "./gradlew";
const gradleTask = modeArg === "aab" ? "bundleRelease" : "assembleRelease";

console.log(`[android-release] Running Gradle task ${gradleTask}...`);
runCommand(gradleCmd, [gradleTask], androidDir);

const keystorePropsPath = path.join(androidDir, "keystore.properties");
const hasEnvSigning = Boolean(
  process.env.STUDYTRACKER_KEYSTORE_PATH &&
    process.env.STUDYTRACKER_KEYSTORE_PASSWORD &&
    process.env.STUDYTRACKER_KEY_ALIAS &&
    process.env.STUDYTRACKER_KEY_PASSWORD
);
const hasPropsSigning = fs.existsSync(keystorePropsPath);
const signingStatus =
  hasEnvSigning || hasPropsSigning
    ? "Signed (release keystore detected)"
    : "Unsigned (no android/keystore.properties or STUDYTRACKER_KEYSTORE_* env vars configured)";

const candidatePaths =
  modeArg === "aab"
    ? [
        path.join(
          androidDir,
          "app/build/outputs/bundle/release/app-release.aab"
        ),
      ]
    : [
        path.join(androidDir, "app/build/outputs/apk/release/app-release.apk"),
        path.join(
          androidDir,
          "app/build/outputs/apk/release/app-release-unsigned.apk"
        ),
      ];

const builtPath = candidatePaths.find((p) => fs.existsSync(p));
if (!builtPath) {
  console.error(
    `[android-release] Expected release artifact was not found in: ${candidatePaths.join(", ")}`
  );
  process.exit(1);
}

const sizeMb = (fs.statSync(builtPath).size / (1024 * 1024)).toFixed(2);
console.log("");
console.log("[android-release] Release build complete:");
console.log(`  Artifact : ${path.relative(process.cwd(), builtPath)}`);
console.log(`  Size     : ${sizeMb} MB`);
console.log(`  Signing  : ${signingStatus}`);
