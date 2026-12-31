import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const backendDir = join(rootDir, "backend");
const frontendDir = join(rootDir, "frontend");
const venvPython = join(backendDir, ".venv", "bin", "python");
const pythonBin = existsSync(venvPython) ? venvPython : "python3";
const openapiBin = join(frontendDir, "node_modules", ".bin", "openapi-typescript");
const outFile = join(frontendDir, "src", "api", "schema.d.ts");

const tmpDir = mkdtempSync(join(tmpdir(), "kinesis-openapi-"));
const schemaJsonPath = join(tmpDir, "openapi.json");

try {
  const pyCode = [
    "import json",
    "from app.main import app",
    "print(json.dumps(app.openapi(), indent=2))",
  ].join("; ");

  const rawSchema = execFileSync(pythonBin, ["-c", pyCode], {
    cwd: backendDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    env: {
      ...process.env,
      KINESIS_DATABASE_URL: "sqlite:///:memory:",
    },
  });

  writeFileSync(schemaJsonPath, rawSchema, "utf8");

  execFileSync(openapiBin, [schemaJsonPath, "-o", outFile], {
    cwd: frontendDir,
    stdio: "inherit",
  });

  console.log(`Generated ${outFile}`);
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
