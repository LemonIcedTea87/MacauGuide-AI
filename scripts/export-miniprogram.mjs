#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

function parseOutDir(argv) {
  const outIdx = argv.indexOf("--out");
  if (outIdx !== -1 && argv[outIdx + 1]) {
    return path.resolve(ROOT_DIR, argv[outIdx + 1]);
  }
  return path.join(ROOT_DIR, "dist", "miniprogram-export");
}

function copyDirClean(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  let files = 0;
  let bytes = 0;

  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".DS_Store" || entry.name === "Thumbs.db") {
      continue;
    }

    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (entry.isDirectory()) {
      const sub = copyDirClean(srcPath, destPath);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
      files += 1;
      bytes += fs.statSync(destPath).size;
    }
  }

  return { files, bytes };
}

function main() {
  const outDir = parseOutDir(process.argv.slice(2));
  const miniprogramSrc = path.join(ROOT_DIR, "miniprogram");
  const projectConfigSrc = path.join(ROOT_DIR, "project.config.json");
  const privateConfigSrc = path.join(ROOT_DIR, "project.private.config.json");

  if (!fs.existsSync(miniprogramSrc) || !fs.existsSync(projectConfigSrc)) {
    throw new Error("Missing miniprogram/ or project.config.json in repository root.");
  }

  // Recreate a completely clean export folder (zero workers/, node_modules/, .git/, or local secrets).
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const mpStats = copyDirClean(miniprogramSrc, path.join(outDir, "miniprogram"));

  const projectConfig = JSON.parse(fs.readFileSync(projectConfigSrc, "utf8"));
  // Clean export only contains miniprogram/ and config files, so keep packOptions tidy.
  const exportedProjectConfig = {
    ...projectConfig,
    projectname: "MacauGuide-AI-Export",
    packOptions: {
      ignore: [],
      include: []
    }
  };
  const projectConfigDest = path.join(outDir, "project.config.json");
  fs.writeFileSync(projectConfigDest, `${JSON.stringify(exportedProjectConfig, null, 2)}\n`, "utf8");

  let totalFiles = mpStats.files + 1;
  let totalBytes = mpStats.bytes + fs.statSync(projectConfigDest).size;

  if (fs.existsSync(privateConfigSrc)) {
    const privateConfig = JSON.parse(fs.readFileSync(privateConfigSrc, "utf8"));
    const exportedPrivateConfig = {
      ...privateConfig,
      projectname: "MacauGuide-AI-Export"
    };
    const privateConfigDest = path.join(outDir, "project.private.config.json");
    fs.writeFileSync(privateConfigDest, `${JSON.stringify(exportedPrivateConfig, null, 2)}\n`, "utf8");
    totalFiles += 1;
    totalBytes += fs.statSync(privateConfigDest).size;
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        outputDir: outDir,
        files: totalFiles,
        sizeKB: Number((totalBytes / 1024).toFixed(2)),
        sizeMB: Number((totalBytes / (1024 * 1024)).toFixed(3))
      },
      null,
      2
    )
  );
}

main();
