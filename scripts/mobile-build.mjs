import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const versionPath = path.resolve("public/app-version.json");
const gradlePath = path.resolve("android/app/build.gradle");
if (fs.existsSync(versionPath) && fs.existsSync(gradlePath)) {
  try {
    const versionData = JSON.parse(fs.readFileSync(versionPath, "utf8"));
    const buildCode = Number(versionData.buildCode);
    const versionName =
      typeof versionData.version === "string" ? versionData.version.trim() : "";

    if (Number.isInteger(buildCode) && buildCode > 0 && versionName) {
      const prevGradle = fs.readFileSync(gradlePath, "utf8");
      const nextGradle = prevGradle
        .replace(/versionCode\s+\d+/, `versionCode ${buildCode}`)
        .replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`);

      if (nextGradle !== prevGradle) {
        fs.writeFileSync(gradlePath, nextGradle, "utf8");
      }
    }
  } catch (err) {
    console.warn("Could not sync app-version.json to build.gradle:", err);
  }
}

const nextBin = path.resolve("node_modules/next/dist/bin/next");

const stashTargets = [
  {
    src: path.resolve("public/StudyTracker.apk"),
    stash: path.resolve(".stashed-StudyTracker.apk"),
  },
  {
    src: path.resolve("public/StudyTracker-Extension.zip"),
    stash: path.resolve(".stashed-StudyTracker-Extension.zip"),
  },
  {
    src: path.resolve("public/StudyTracker-PC-Guard.zip"),
    stash: path.resolve(".stashed-StudyTracker-PC-Guard.zip"),
  },
  {
    src: path.resolve("public/og-image.jpg"),
    stash: path.resolve(".stashed-og-image.jpg"),
  },
  {
    src: path.resolve("public/playstore-icon-512.png"),
    stash: path.resolve(".stashed-playstore-icon-512.png"),
  },
  {
    src: path.resolve("public/icons/icon-512x512.png"),
    stash: path.resolve(".stashed-icon-512x512.png"),
  },
  {
    src: path.resolve("public/icons/icon-512x512-maskable.png"),
    stash: path.resolve(".stashed-icon-512x512-maskable.png"),
  },
  {
    src: path.resolve("public/apple-touch-icon.png"),
    stash: path.resolve(".stashed-apple-touch-icon.png"),
  },
  {
    src: path.resolve("public/sw.js"),
    stash: path.resolve(".stashed-sw.js"),
  },
  {
    src: path.resolve("public/next.svg"),
    stash: path.resolve(".stashed-next.svg"),
  },
  {
    src: path.resolve("public/vercel.svg"),
    stash: path.resolve(".stashed-vercel.svg"),
  },
  {
    src: path.resolve("public/file.svg"),
    stash: path.resolve(".stashed-file.svg"),
  },
  {
    src: path.resolve("public/globe.svg"),
    stash: path.resolve(".stashed-globe.svg"),
  },
  {
    src: path.resolve("public/window.svg"),
    stash: path.resolve(".stashed-window.svg"),
  },
  {
    src: path.resolve("src/app/api"),
    stash: path.resolve(".stashed-api"),
  },
  {
    src: path.resolve("src/app/invite/[code]"),
    stash: path.resolve(".stashed-invite-code"),
  },
  {
    src: path.resolve("src/app/u"),
    stash: path.resolve(".stashed-u"),
  },
];

// Temporarily stash large downloadable archives and Next.js server API routes
// during mobile static export so the Android APK never bundles them or fails export.
const stashedItems = [];
for (const target of stashTargets) {
  if (fs.existsSync(target.src)) {
    fs.renameSync(target.src, target.stash);
    stashedItems.push(target);
  }
}

let exitCode = 1;
try {
  const result = spawnSync(process.execPath, [nextBin, "build", "--webpack"], {
    stdio: "inherit",
    env: {
      ...process.env,
      CAPACITOR_BUILD: "true",
    },
  });
  exitCode = result.status ?? 1;
} finally {
  for (const target of stashedItems) {
    if (fs.existsSync(target.stash)) {
      fs.renameSync(target.stash, target.src);
    }
  }
}

process.exit(exitCode);
