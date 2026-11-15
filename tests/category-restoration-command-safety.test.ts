import fs from "fs";
import path from "path";

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✅ [PASS] ${name}`);
  } catch (error: any) {
    console.error(`❌ [FAIL] ${name}\n       Error: ${error.message}`);
    process.exit(1);
  }
}

function expect(actual: any) {
  return {
    toBe(expected: any) {
      if (actual !== expected) {
        throw new Error(`Expected ${JSON.stringify(actual)} to be ${JSON.stringify(expected)}`);
      }
    },
    toContain(expected: string) {
      if (!actual.includes(expected)) {
        throw new Error(`Expected content to contain ${JSON.stringify(expected)}`);
      }
    },
    notToContain(expected: string) {
      if (actual.includes(expected)) {
        throw new Error(`Expected content NOT to contain ${JSON.stringify(expected)}`);
      }
    },
  };
}

console.log("==================================================");
console.log("CATEGORY RESTORATION COMMAND SAFETY AUDIT TESTS");
console.log("==================================================");

const commandPath = path.resolve(__dirname, "../backend/app/Console/Commands/RestoreCategoryImagesCommand.php");
const commandSrc = fs.readFileSync(commandPath, "utf-8");

// ▶ Suite 1: CLI Flags, Signature & Dry-Run by Default
console.log("\n▶ Suite 1: CLI Flags, Signature & Dry-Run by Default");

test("Command signature includes --execute, --dry-run, and --force options", () => {
  expect(commandSrc).toContain("{--execute :");
  expect(commandSrc).toContain("{--dry-run :");
  expect(commandSrc).toContain("{--force :");
});

test("Command defaults to dry-run when --execute is omitted", () => {
  expect(commandSrc).toContain("$isExecute = (bool) $this->option('execute');");
  expect(commandSrc).toContain("$dryRun = !$isExecute || $isDryRunExplicit;");
});

test("Command requires interactive confirmation or --force when --execute is passed", () => {
  expect(commandSrc).toContain("if (!$this->option('force')) {");
  expect(commandSrc).toContain("if ($this->input->isInteractive()) {");
  expect(commandSrc).toContain("Safety abort: In non-interactive mode, --execute requires --force to proceed.");
});

// ▶ Suite 2: Allowlist Enforcement & Isolation
console.log("\n▶ Suite 2: Allowlist Enforcement & Isolation");

test("Command restricts authorized category files to exact 5 IDs (3, 4, 7, 8, 9)", () => {
  expect(commandSrc).toContain("public const AUTHORIZED_CATEGORY_FILES = [");
  expect(commandSrc).toContain("3 => 'YrLugg9z2oA8uCVqpSF0N7axTonSPFus49FNJOyq.webp'");
  expect(commandSrc).toContain("4 => '1GuqbnYQwarYdMZSMYo3iJvzJccf3DpcGvlPJWcI.webp'");
  expect(commandSrc).toContain("7 => 'fwEF9u6hF5USS0KFYRZQtftIdwCpCfm7Q4yrN4u6.webp'");
  expect(commandSrc).toContain("8 => 'lj8GQX7umKjcDz6YsYf3OTUVjchCKfcNiYH1hkvH.webp'");
  expect(commandSrc).toContain("9 => 'Xk6RiHB1mfqT9RmG55vtfHKpIbB3zXIlPqHIakXP.webp'");
});

test("Command documents and isolates 3 shared product images in /storage/products/", () => {
  expect(commandSrc).toContain("public const SHARED_PRODUCT_IMAGES = [");
  expect(commandSrc).toContain("1  => 'VFFAzhvcv2VAIusoIsuH4b8FmJUeUsjnS75LzZ5t.webp'");
  expect(commandSrc).toContain("2  => 'EcwHoHJ8nKejBKymgYWlNImJSQt4XvFr4SCI4a6i.webp'");
  expect(commandSrc).toContain("29 => '93aoGiUsCL0pjMxnj5lTc2Lo.webp'");
});

test("Command documents and isolates 4 orphaned historical uploads", () => {
  expect(commandSrc).toContain("public const ORPHANED_HISTORICAL_UPLOADS = [");
  expect(commandSrc).toContain("'1b0BztfAS0imUwa7fTbPJ9Fp.webp'");
  expect(commandSrc).toContain("'UaZIriXYGPCYtsYAEHelwO0Y.webp'");
  expect(commandSrc).toContain("'W2RpC8ZkXvZnsVggEf7kKrUA.webp'");
  expect(commandSrc).toContain("'lDbeeB7lJj5XDKACO16EsL2Q.webp'");
});

// ▶ Suite 3: Path Traversal, Symlink & File Header Validation
console.log("\n▶ Suite 3: Path Traversal, Symlink & File Header Validation");

test("Command checks for directory traversal characters in filenames", () => {
  expect(commandSrc).toContain("basename($filename) !== $filename");
  expect(commandSrc).toContain("str_contains($filename, '..')");
  expect(commandSrc).toContain("Security violation: Malformed filename detected");
});

test("Command verifies WebP RIFF/WEBP magic bytes", () => {
  expect(commandSrc).toContain("substr($content, 0, 4) !== 'RIFF'");
  expect(commandSrc).toContain("substr($content, 8, 4) !== 'WEBP'");
  expect(commandSrc).toContain("is not a valid WebP image");
});

test("Command rejects destination paths that are symbolic links", () => {
  expect(commandSrc).toContain("is_link($fullDestPath)");
  expect(commandSrc).toContain("is a symbolic link. Aborting.");
});

// ▶ Suite 4: Atomic Transactions & Compensating Filesystem Rollback
console.log("\n▶ Suite 4: Atomic Transactions & Compensating Filesystem Rollback");

test("Command detects existing destination files and aborts on checksum mismatch", () => {
  expect(commandSrc).toContain("$existingSha = hash('sha256', $existingContent);");
  expect(commandSrc).toContain("Conflict: Destination file {$destPath} exists with DIFFERENT checksum! Aborting.");
});

test("Command wraps database restoration in DB::transaction", () => {
  expect(commandSrc).toContain("DB::transaction(function () use ($backupRows) {");
  expect(commandSrc).toContain("->where('id', $catId)");
  expect(commandSrc).toContain("->whereNull('image_url')");
});

test("Command tracks newly created files and compensates by deleting only newly copied files on failure", () => {
  expect(commandSrc).toContain("$newlyCreatedFiles = [];");
  expect(commandSrc).toContain("$newlyCreatedFiles[] = $item['dest'];");
  expect(commandSrc).toContain("Compensating: rolling back newly created files...");
  expect(commandSrc).toContain("foreach ($newlyCreatedFiles as $f) {");
  expect(commandSrc).toContain("$publicDisk->delete($f);");
});

console.log("\n==================================================");
console.log("ALL CATEGORY RESTORATION COMMAND TESTS PASSED!");
console.log("==================================================");
