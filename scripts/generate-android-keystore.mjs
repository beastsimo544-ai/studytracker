import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const androidDir = path.resolve("android");
const appDir = path.join(androidDir, "app");
const keystorePath = path.join(appDir, "studytracker-release.jks");
const propsPath = path.join(androidDir, "keystore.properties");

if (fs.existsSync(keystorePath) || fs.existsSync(propsPath)) {
  console.log("[mobile:init-keystore] Release keystore or keystore.properties already exists:");
  if (fs.existsSync(keystorePath)) console.log(`  - ${path.relative(process.cwd(), keystorePath)}`);
  if (fs.existsSync(propsPath)) console.log(`  - ${path.relative(process.cwd(), propsPath)}`);
  console.log("Nothing overwritten. Ready to run `npm run mobile:release-aab` or `npm run mobile:release-apk`.");
  process.exit(0);
}

const storePassword = crypto.randomBytes(18).toString("base64url");
const keyAlias = "studytracker";

const keytoolBin = process.env.JAVA_HOME
  ? path.join(process.env.JAVA_HOME, "bin", process.platform === "win32" ? "keytool.exe" : "keytool")
  : "keytool";

console.log("[mobile:init-keystore] Generating Play Store upload keystore...");
const res = spawnSync(
  keytoolBin,
  [
    "-genkeypair",
    "-v",
    "-keystore",
    keystorePath,
    "-keyalg",
    "RSA",
    "-keysize",
    "2048",
    "-validity",
    "10000",
    "-alias",
    keyAlias,
    "-storepass",
    storePassword,
    "-keypass",
    storePassword,
    "-dname",
    "CN=StudyTracker, OU=Mobile, O=StudyTracker, L=Remote, S=Remote, C=US",
  ],
  { stdio: "inherit" }
);

if (res.error) {
  console.error("Failed to invoke keytool:", res.error.message);
  process.exit(1);
}
if (res.status !== 0) {
  process.exit(res.status ?? 1);
}

const propsContent = [
  "# Auto-generated release signing config (gitignored — keep backed up safely!)",
  "storeFile=app/studytracker-release.jks",
  `storePassword=${storePassword}`,
  `keyAlias=${keyAlias}`,
  `keyPassword=${storePassword}`,
  "",
].join("\n");

fs.writeFileSync(propsPath, propsContent, "utf8");
console.log("");
console.log("[mobile:init-keystore] Release keystore created:");
console.log(`  Keystore   : ${path.relative(process.cwd(), keystorePath)}`);
console.log(`  Properties : ${path.relative(process.cwd(), propsPath)} (gitignored)`);
console.log("IMPORTANT: Back up studytracker-release.jks & keystore.properties in a password manager before uploading to Google Play.");
console.log("Next step: npm run mobile:release-aab");
