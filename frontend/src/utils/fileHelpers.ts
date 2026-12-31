/** Read a File as UTF-8 text and parse it as JSON. */
export async function readJsonFile(file: File): Promise<unknown> {
  let rawText: string;
  if (typeof file.text === "function") {
    rawText = await file.text();
  } else {
    rawText = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
      reader.readAsText(file, "utf-8");
    });
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Malformed JSON";
    throw new Error(`Invalid JSON file: ${detail}`);
  }
}

/** Build a dated backup filename such as kinesis-backup-v1-2026-12-31.json. */
export function buildBackupFilename(schemaVersion: number, now: Date = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `kinesis-backup-v${schemaVersion}-${yyyy}-${mm}-${dd}.json`;
}

/** Trigger a browser download of formatted JSON data. */
export function downloadJsonFile(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 100);
}
