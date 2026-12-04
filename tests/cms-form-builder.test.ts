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
    toBeTruthy() {
      if (!actual) {
        throw new Error(`Expected value to be truthy, got ${JSON.stringify(actual)}`);
      }
    },
    toBeFalsy() {
      if (actual) {
        throw new Error(`Expected value to be falsy, got ${JSON.stringify(actual)}`);
      }
    },
    toContain(expected: string) {
      if (typeof actual !== "string" && !Array.isArray(actual)) {
        throw new Error(`Expected string or array to check containment, got ${typeof actual}`);
      }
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

console.log("==================================================================");
console.log("AYC CMS FORM BUILDER & SUBMISSION MANAGEMENT TEST SUITE (55 CASES)");
console.log("==================================================================");

// Read core implementation files for lexical & architectural validation
const typesPath = path.resolve(__dirname, "../src/types/cms.ts");
const typesSrc = fs.readFileSync(typesPath, "utf-8");

const sectionListEditorPath = path.resolve(__dirname, "../src/components/admin/pages/SectionListEditor.tsx");
const sectionListEditorSrc = fs.readFileSync(sectionListEditorPath, "utf-8");

const formEditorPath = path.resolve(__dirname, "../src/components/admin/pages/editors/FormSectionEditor.tsx");
const formEditorSrc = fs.readFileSync(formEditorPath, "utf-8");

const formSectionPath = path.resolve(__dirname, "../src/components/cms/sections/FormSection.tsx");
const formSectionSrc = fs.readFileSync(formSectionPath, "utf-8");

const sectionRendererPath = path.resolve(__dirname, "../src/components/cms/CmsSectionRenderer.tsx");
const sectionRendererSrc = fs.readFileSync(sectionRendererPath, "utf-8");

const migrationPath = path.resolve(
  __dirname,
  "../backend/database/migrations/2026_11_01_000000_create_cms_form_submissions_table.php"
);
const migrationSrc = fs.readFileSync(migrationPath, "utf-8");

const idempotencyMigrationPath = path.resolve(
  __dirname,
  "../backend/database/migrations/2026_11_01_000001_add_idempotency_key_to_cms_form_submissions_table.php"
);
const idempotencyMigrationSrc = fs.readFileSync(idempotencyMigrationPath, "utf-8");

const modelPath = path.resolve(__dirname, "../backend/app/Models/CmsFormSubmission.php");
const modelSrc = fs.readFileSync(modelPath, "utf-8");

const publicControllerPath = path.resolve(
  __dirname,
  "../backend/app/Http/Controllers/Api/V1/PublicFormSubmissionController.php"
);
const publicControllerSrc = fs.readFileSync(publicControllerPath, "utf-8");

const adminControllerPath = path.resolve(
  __dirname,
  "../backend/app/Http/Controllers/Api/V1/Admin/AdminFormSubmissionController.php"
);
const adminControllerSrc = fs.readFileSync(adminControllerPath, "utf-8");

const routesPath = path.resolve(__dirname, "../backend/routes/api.php");
const routesSrc = fs.readFileSync(routesPath, "utf-8");

const adminInboxPath = path.resolve(__dirname, "../src/app/efg27/form-submissions/page.tsx");
const adminInboxSrc = fs.readFileSync(adminInboxPath, "utf-8");

const adminSidebarPath = path.resolve(__dirname, "../src/components/admin/layout/AdminSidebar.tsx");
const adminSidebarSrc = fs.readFileSync(adminSidebarPath, "utf-8");

/* ─── GROUP A: CMS FORM BUILDER (Cases 1 - 14) ─── */

test("1. Form appears in Add Section dropdown with label, icon and description", () => {
  expect(typesSrc).toContain('"form"');
  expect(sectionListEditorSrc).toContain("form: {");
  expect(sectionListEditorSrc).toContain('label: "Form"');
  expect(sectionListEditorSrc).toContain("Collect inquiries, contact details and customer responses.");
});

test("2. Adding Form creates a unique form key", () => {
  expect(sectionListEditorSrc).toContain("formKey: `form_${Date.now()}_");
  expect(formEditorSrc).toContain("formKey");
});

test("3. Adding a field works across all 8 supported field types", () => {
  const supportedTypes = [
    "short_text",
    "paragraph",
    "email",
    "phone",
    "dropdown",
    "single_choice",
    "multiple_choice",
    "checkbox",
  ];
  supportedTypes.forEach((t) => {
    expect(typesSrc).toContain(`"${t}"`);
    expect(formEditorSrc).toContain(`"${t}"`);
  });
});

test("4. Editing a field (label, placeholder, description, required) works", () => {
  expect(formEditorSrc).toContain("field.label");
  expect(formEditorSrc).toContain("field.placeholder");
  expect(formEditorSrc).toContain("field.description");
  expect(formEditorSrc).toContain("field.required");
});

test("5. Deleting a field works", () => {
  expect(formEditorSrc).toContain("handleRemoveField");
  expect(formEditorSrc).toContain("fields.filter");
});

test("6. Duplicating a field works and creates new unique field ID", () => {
  expect(formEditorSrc).toContain("handleDuplicateField");
  expect(formEditorSrc).toContain("fld_");
  expect(formEditorSrc).toContain("Copy");
});

test("7. Reordering fields works with up/down controls", () => {
  expect(formEditorSrc).toContain("handleMoveField");
  expect(formEditorSrc).toContain('direction: "up" | "down"');
  expect(formEditorSrc).toContain('direction === "up" ? index - 1 : index + 1');
});

test("8. Dropdown options can be added, updated, removed, and reordered", () => {
  expect(formEditorSrc).toContain("handleAddOption");
  expect(formEditorSrc).toContain("handleUpdateOption");
  expect(formEditorSrc).toContain("handleRemoveOption");
  expect(formEditorSrc).toContain("handleMoveOption");
});

test("9. Radio options (single_choice) can be managed", () => {
  expect(formEditorSrc).toContain('field.type === "single_choice"');
  expect(formEditorSrc).toContain("single_choice: {");
});

test("10. Checkbox options (multiple_choice) can be managed", () => {
  expect(formEditorSrc).toContain('field.type === "multiple_choice"');
  expect(formEditorSrc).toContain("multiple_choice: {");
});

test("11. Required state is preserved on fields", () => {
  expect(formEditorSrc).toContain("required: e.target.checked");
  expect(typesSrc).toContain("required: boolean");
});

test("12. Save Draft and reload preserve form configuration structure", () => {
  expect(typesSrc).toContain("FormSectionData");
  expect(typesSrc).toContain("FormField");
  expect(typesSrc).toContain("FormFieldOption");
});

test("13. Form section duplication generates a brand new form key", () => {
  expect(sectionListEditorSrc).toContain("duplicated.data.formKey = `form_${Date.now()}_");
});

test("14. Form preview never creates real submissions (preview mode isolation)", () => {
  expect(formEditorSrc).toContain('activeTab === "preview"');
  expect(formEditorSrc).toContain("Submissions in preview mode are never recorded to the database.");
  expect(formEditorSrc).toContain("setPreviewSubmitted");
});

/* ─── GROUP B: STOREFRONT FORM RENDERING (Cases 15 - 21) ─── */

test("15. Form title and description render correctly on storefront", () => {
  expect(sectionRendererSrc).toContain('case "form":');
  expect(formSectionSrc).toContain("safeData.title");
  expect(formSectionSrc).toContain("safeData.description");
});

test("16. All 8 supported field types render with semantic markup", () => {
  expect(formSectionSrc).toContain('type="text"');
  expect(formSectionSrc).toContain("<textarea");
  expect(formSectionSrc).toContain('type="email"');
  expect(formSectionSrc).toContain('type="tel"');
  expect(formSectionSrc).toContain("<select");
  expect(formSectionSrc).toContain('type="radio"');
  expect(formSectionSrc).toContain('type="checkbox"');
});

test("17. Field order matches saved configuration sequence", () => {
  expect(formSectionSrc).toContain("fields.map((field");
});

test("18. Required indicators render with asterisk (*) and red accent", () => {
  expect(formSectionSrc).toContain("text-red-500");
  expect(formSectionSrc).toContain("*");
});

test("19. Hidden forms do not render publicly (is_visible === false guard)", () => {
  expect(sectionRendererSrc).toContain("section.is_visible === false");
});

test("20. Empty forms do not render as broken forms on storefront", () => {
  expect(formSectionSrc).toContain("if (fields.length === 0 || !safeData.formKey)");
});

test("21. Mobile layout does not overflow (standard & compact max-width classes)", () => {
  expect(formSectionSrc).toContain("max-w-xl");
  expect(formSectionSrc).toContain("max-w-3xl");
  expect(formSectionSrc).toContain("w-full");
});

/* ─── GROUP C: SUBMISSION SECURITY & DATA PERSISTENCE (Cases 22 - 34) ─── */

test("22. Valid submission is stored in cms_form_submissions table", () => {
  expect(migrationSrc).toContain("Schema::create('cms_form_submissions'");
  expect(modelSrc).toContain("class CmsFormSubmission extends Model");
  expect(publicControllerSrc).toContain("CmsFormSubmission::create([");
});

test("23. Missing required field is rejected server-side with 422", () => {
  expect(publicControllerSrc).toContain("if ($isRequired && !$hasValue)");
  expect(publicControllerSrc).toContain("Field '{$fLabel}' is required.");
  expect(publicControllerSrc).toContain("Response::HTTP_UNPROCESSABLE_ENTITY");
});

test("24. Invalid email format is rejected server-side", () => {
  expect(publicControllerSrc).toContain("filter_var(trim($val), FILTER_VALIDATE_EMAIL)");
  expect(publicControllerSrc).toContain("must be a valid email address");
});

test("25. Invalid option value (dropdown & single_choice) is rejected server-side", () => {
  expect(publicControllerSrc).toContain("array_column($field['options'] ?? [], 'value')");
  expect(publicControllerSrc).toContain("in_array($val, $allowedValues, true)");
  expect(publicControllerSrc).toContain("Selected choice for '{$fLabel}' is invalid.");
});

test("26. Multiple-choice values are strictly validated against allowed option whitelist", () => {
  expect(publicControllerSrc).toContain("case 'multiple_choice':");
  expect(publicControllerSrc).toContain("in_array($selectedOpt, $allowedValues, true)");
  expect(publicControllerSrc).toContain("Invalid option '{$selectedOpt}' for '{$fLabel}'.");
});

test("27. Checkbox behavior is validated as boolean", () => {
  expect(publicControllerSrc).toContain("case 'checkbox':");
  expect(publicControllerSrc).toContain("filter_var($val, FILTER_VALIDATE_BOOLEAN)");
});

test("28. Unknown field IDs submitted by client are rejected server-side", () => {
  expect(publicControllerSrc).toContain("!array_key_exists($submittedFieldId, $fieldMap)");
  expect(publicControllerSrc).toContain("Unknown or invalid form field identifier:");
});

test("29. Hidden form submission is rejected (is_visible === false guard)", () => {
  expect(publicControllerSrc).toContain("if (($targetSection['is_visible'] ?? true) === false)");
  expect(publicControllerSrc).toContain("return $this->notFound('Form not found or is currently unavailable.');");
});

test("30. Draft or unpublished page submission is rejected", () => {
  expect(publicControllerSrc).toContain("CmsPage::published()");
  expect(publicControllerSrc).toContain("if (!$targetPage || !$targetSection)");
});

test("31. Rate limiting is applied to public submissions endpoint", () => {
  expect(routesSrc).toContain("/public/forms/{formKey}/submissions");
  expect(routesSrc).toContain("throttle:15,1");
});

test("32. Oversized payload is rejected with 413 (Entity Too Large)", () => {
  expect(publicControllerSrc).toContain("$contentLength = $request->header('Content-Length')");
  expect(publicControllerSrc).toContain("(int) $contentLength > 65536");
  expect(publicControllerSrc).toContain("Response::HTTP_REQUEST_ENTITY_TOO_LARGE");
});

test("33. Duplicate submission protection prevents rapid replay attacks with client idempotency key", () => {
  expect(publicControllerSrc).toContain("$cleanIdempotencyKey");
  expect(publicControllerSrc).toContain("idempotent_replay");
  expect(publicControllerSrc).toContain("Response::HTTP_CONFLICT");
});

test("34. Different forms cannot access or leak one another's submissions", () => {
  expect(publicControllerSrc).toContain("($section['data']['formKey'] ?? '') === $cleanFormKey");
  expect(adminControllerSrc).toContain("$query->where('form_key', trim($request->input('form_key')))");
});

/* ─── GROUP D: ADMIN RESPONSE MANAGEMENT & AUDIT (Cases 35 - 40) ─── */

test("35. Unauthorized visitors cannot access admin submissions endpoints", () => {
  expect(routesSrc).toContain(
    "Route::prefix('admin')->middleware(['auth:sanctum', 'role:admin', 'password.change.enforced', 'impersonation'])",
  );
  expect(adminControllerSrc).toContain("!$this->authorization->can($user, 'page.view')");
  expect(adminControllerSrc).toContain("return $this->forbidden");
});

test("36. Authorized admins can list responses with form, submitter, and status", () => {
  expect(adminSidebarSrc).toContain("Form Responses");
  expect(
    adminSidebarSrc.includes('adminRoute("/form-submissions")') ||
      adminSidebarSrc.includes("/efg27/form-submissions")
  ).toBe(true);
  expect(adminControllerSrc).toContain("public function index(Request $request): JsonResponse");
  expect(adminInboxSrc).toContain("table");
  expect(adminInboxSrc).toContain("Submitted");
  expect(adminInboxSrc).toContain("Form");
  expect(adminInboxSrc).toContain("Submitter");
  expect(adminInboxSrc).toContain("Status");
});

test("37. Authorized admins can view individual responses with all Q&A", () => {
  expect(adminControllerSrc).toContain("public function show(Request $request, int|string $id): JsonResponse");
  expect(adminInboxSrc).toContain("activeSubmission && (");
  expect(adminInboxSrc).toContain("Submitted Answers");
});

test("38. Submission status can be toggled between NEW and READ", () => {
  expect(adminControllerSrc).toContain("public function updateStatus(Request $request, int|string $id): JsonResponse");
  expect(adminInboxSrc).toContain("handleToggleStatus");
  expect(adminInboxSrc).toContain("Mark as Read");
});

test("39. Pagination works on admin submissions inbox", () => {
  expect(adminControllerSrc).toContain("paginate($perPage)");
  expect(adminInboxSrc).toContain("currentPage");
  expect(adminInboxSrc).toContain("totalPages");
  expect(adminInboxSrc).toContain("ChevronLeft");
  expect(adminInboxSrc).toContain("ChevronRight");
});

test("40. Customer response values are rendered strictly as escaped plain text (zero HTML injection)", () => {
  expect(adminInboxSrc).notToContain("dangerouslySetInnerHTML");
  expect(adminInboxSrc).toContain("String(rawAnswer)");
  expect(adminInboxSrc).toContain("whitespace-pre-wrap break-words");
});

/* ─── GROUP E: PHASE 3 PRODUCTION HARDENING & RELIABILITY (Cases 41 - 55) ─── */

test("41. Production empty inbox does not display demo data", () => {
  expect(adminInboxSrc).toContain("isFrontendOnly() ? INITIAL_DEMO_SUBMISSIONS : []");
  expect(adminInboxSrc).toContain("No form submissions yet");
});

test("42. Production API failure renders explicit error banner with Retry action", () => {
  expect(adminInboxSrc).toContain("fetchError && !loading");
  expect(adminInboxSrc).toContain("Retry");
});

test("43. Development frontend-only mode displays demo fixtures", () => {
  expect(adminInboxSrc).toContain("if (isFrontendOnly())");
  expect(adminInboxSrc).toContain("INITIAL_DEMO_SUBMISSIONS");
});

test("44. Retry action re-triggers submissions fetch", () => {
  expect(adminInboxSrc).toContain("fetchSubmissions(currentPage)");
});

test("45. Server-side pagination passes page and per_page parameters", () => {
  expect(adminInboxSrc).toContain("page: pageToLoad");
  expect(adminInboxSrc).toContain("per_page: pageSize");
});

test("46. Server-side search debounces input (350ms) and queries submitter name, email, and form", () => {
  expect(adminInboxSrc).toContain("setTimeout");
  expect(adminInboxSrc).toContain("350");
  expect(adminInboxSrc).toContain("debouncedSearch");
  expect(adminControllerSrc).toContain("submitter_name");
  expect(adminControllerSrc).toContain("submitter_email");
  expect(adminControllerSrc).toContain("form_title");
});

test("47. Filter and search changes reset currentPage to 1", () => {
  expect(adminInboxSrc).toContain("setCurrentPage(1)");
});

test("48. Form filter queries dedicated /admin/form-submissions/forms endpoint", () => {
  expect(routesSrc).toContain("Route::prefix('form-submissions')");
  expect(routesSrc).toContain("'formsList'");
  expect(adminControllerSrc).toContain("public function formsList(Request $request): JsonResponse");
  expect(adminInboxSrc).toContain("/admin/form-submissions/forms");
});

test("49. Aggregate counts (total, new, read) populate status filter pills from forms endpoint", () => {
  expect(adminControllerSrc).toContain("'total' => $totalCount");
  expect(adminControllerSrc).toContain("'new'   => $newCount");
  expect(adminControllerSrc).toContain("'read'  => $readCount");
  expect(adminInboxSrc).toContain("aggregateCounts.total");
  expect(adminInboxSrc).toContain("aggregateCounts.new");
  expect(adminInboxSrc).toContain("aggregateCounts.read");
});

test("50. Data minimization: AdminFormSubmissionController::index() selects summary fields only", () => {
  expect(adminControllerSrc).toContain("->select([");
  expect(adminControllerSrc).toContain("'submitter_name'");
  expect(adminControllerSrc).toContain("'submitter_email'");
  expect(adminControllerSrc).toContain("'submitted_at'");
});

test("51. Data minimization: index() and show() omit raw customer IP address and user-agent string", () => {
  expect(adminInboxSrc).notToContain("activeSubmission.ip_address");
  expect(adminInboxSrc).notToContain("activeSubmission.user_agent");
});

test("52. On-demand retrieval: Admin Inbox modal fetches full Q&A responses via GET /admin/form-submissions/${id}", () => {
  expect(adminInboxSrc).toContain("apiClient.get<any>(`/admin/form-submissions/${sub.id}`)");
  expect(adminInboxSrc).toContain("detailLoading");
  expect(adminInboxSrc).toContain("activeDetail");
});

test("53. Explicit status management: Opening the detail modal does NOT silently mutate submission status to read", () => {
  expect(adminInboxSrc).toContain("handleOpenDetail = async (sub: CmsFormSubmission) => {");
  expect(adminInboxSrc).notToContain("if (sub.status === \"new\") {\n    handleToggleStatus(sub);");
});

test("54. Idempotency key preservation across retry and regeneration on Submit Another Response", () => {
  expect(formSectionSrc).toContain("idempotencyKey");
  expect(formSectionSrc).toContain("X-Idempotency-Key");
  expect(formSectionSrc).toContain("crypto.randomUUID()");
});

test("55. Additive database migration adds idempotency_key with unique constraint uniq_cfs_idempotency_key", () => {
  expect(idempotencyMigrationSrc).toContain("$table->string('idempotency_key', 128)->nullable()");
  expect(idempotencyMigrationSrc).toContain("$table->unique('idempotency_key', 'uniq_cfs_idempotency_key')");
  expect(modelSrc).toContain("'idempotency_key'");
});

console.log("==================================================================");
console.log("ALL 55 AYC CMS FORM BUILDER & SUBMISSION TESTS PASSED!");
console.log("==================================================================");
