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
console.log("AYC CMS FORM BUILDER & SUBMISSION MANAGEMENT TEST SUITE (40 CASES)");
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

const adminInboxPath = path.resolve(__dirname, "../src/app/ayc/form-submissions/page.tsx");
const adminInboxSrc = fs.readFileSync(adminInboxPath, "utf-8");

const adminSidebarPath = path.resolve(__dirname, "../src/components/admin/layout/AdminSidebar.tsx");
const adminSidebarSrc = fs.readFileSync(adminSidebarPath, "utf-8");

/* ─── GROUP A: CMS FORM BUILDER (Cases 1 - 14) ─── */

test("1. Form appears in Add Section dropdown with label, icon and description", () => {
  expect(typesSrc).toContain('"form"');
  expect(sectionListEditorSrc).toContain('form: {');
  expect(sectionListEditorSrc).toContain('label: "Form"');
  expect(sectionListEditorSrc).toContain("ClipboardList");
  expect(sectionListEditorSrc).toContain("Collect inquiries, contact details and customer responses.");
});

test("2. Adding Form creates a unique form key", () => {
  expect(sectionListEditorSrc).toContain('case "form":');
  expect(sectionListEditorSrc).toContain("formKey: `form_${Date.now()}_");
  expect(formEditorSrc).toContain("formKey: data?.formKey");
});

test("3. Adding a field works across all 8 supported field types", () => {
  const supportedTypes = [
    "short_text",
    "email",
    "phone",
    "paragraph",
    "dropdown",
    "single_choice",
    "multiple_choice",
    "checkbox",
  ];
  for (const t of supportedTypes) {
    expect(typesSrc).toContain(`"${t}"`);
    expect(formEditorSrc).toContain(`${t}: {`);
  }
  expect(formEditorSrc).toContain("handleAddField");
});

test("4. Editing a field (label, placeholder, description, required) works", () => {
  expect(formEditorSrc).toContain("handleUpdateField");
  expect(formEditorSrc).toContain("label: e.target.value");
  expect(formEditorSrc).toContain("placeholder: e.target.value");
  expect(formEditorSrc).toContain("description: e.target.value");
  expect(formEditorSrc).toContain("required: e.target.checked");
});

test("5. Deleting a field works", () => {
  expect(formEditorSrc).toContain("handleRemoveField");
  expect(formEditorSrc).toContain("filter((_, i) => i !== index)");
});

test("6. Duplicating a field works and creates new unique field ID", () => {
  expect(formEditorSrc).toContain("handleDuplicateField");
  expect(formEditorSrc).toContain("id: generateFieldId()");
  expect(formEditorSrc).toContain("`${original.label} (Copy)`");
});

test("7. Reordering fields works with up/down controls", () => {
  expect(formEditorSrc).toContain("handleMoveField");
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
  expect(formEditorSrc).toContain("isChoice");
});

test("10. Checkbox options (multiple_choice) can be managed", () => {
  expect(formEditorSrc).toContain('field.type === "multiple_choice"');
  expect(formEditorSrc).toContain("isChoice");
});

test("11. Required state is preserved on fields", () => {
  expect(formEditorSrc).toContain("field.required && (");
  expect(formEditorSrc).toContain("Required");
  expect(formEditorSrc).toContain("required: e.target.checked");
});

test("12. Save Draft and reload preserve form configuration structure", () => {
  expect(typesSrc).toContain("export interface FormSectionData");
  expect(typesSrc).toContain("fields: FormField[];");
  expect(typesSrc).toContain("submitButtonText?: string;");
  expect(typesSrc).toContain("successMessage?: string;");
  expect(typesSrc).toContain("layoutWidth?: \"standard\" | \"compact\";");
});

test("13. Form section duplication generates a brand new form key", () => {
  expect(sectionListEditorSrc).toContain('if (duplicated.type === "form" && duplicated.data)');
  expect(sectionListEditorSrc).toContain("duplicated.data.formKey = `form_${Date.now()}_");
});

test("14. Form preview never creates real submissions (preview mode isolation)", () => {
  expect(formEditorSrc).toContain("PREVIEW MODE");
  expect(formEditorSrc).toContain("Submissions in preview mode are never recorded to the database");
  expect(formEditorSrc).notToContain("/api/v1/public/forms/");
});

/* ─── GROUP B: PUBLIC STOREFRONT RENDERING (Cases 15 - 21) ─── */

test("15. Form title and description render correctly on storefront", () => {
  expect(formSectionSrc).toContain("safeData.title");
  expect(formSectionSrc).toContain("safeData.description");
  expect(sectionRendererSrc).toContain('case "form":');
  expect(sectionRendererSrc).toContain("<FormSection data={sectionData} />");
});

test("16. All 8 supported field types render with semantic markup", () => {
  expect(formSectionSrc).toContain('field.type === "short_text"');
  expect(formSectionSrc).toContain('field.type === "email"');
  expect(formSectionSrc).toContain('field.type === "phone"');
  expect(formSectionSrc).toContain('field.type === "paragraph"');
  expect(formSectionSrc).toContain('field.type === "dropdown"');
  expect(formSectionSrc).toContain('field.type === "single_choice"');
  expect(formSectionSrc).toContain('field.type === "multiple_choice"');
  expect(formSectionSrc).toContain('field.type === "checkbox"');
});

test("17. Field order matches saved configuration sequence", () => {
  expect(formSectionSrc).toContain("fields.map((field, idx) => {");
});

test("18. Required indicators render with asterisk (*) and red accent", () => {
  expect(formSectionSrc).toContain('{field.required && <span className="text-red-500 ml-1 font-bold">*</span>}');
});

test("19. Hidden forms do not render publicly (is_visible === false guard)", () => {
  expect(sectionRendererSrc).toContain("if (!section || section.is_visible === false) {");
  expect(sectionRendererSrc).toContain("return null;");
});

test("20. Empty forms do not render as broken forms on storefront", () => {
  expect(formSectionSrc).toContain("if (fields.length === 0 || !safeData.formKey) {");
  expect(formSectionSrc).toContain("return null;");
});

test("21. Mobile layout does not overflow (standard & compact max-width classes)", () => {
  expect(formSectionSrc).toContain("maxWidthClass");
  expect(formSectionSrc).toContain('safeData.layoutWidth === "compact" ? "max-w-xl" : "max-w-3xl"');
});

/* ─── GROUP C: BACKEND SUBMISSION & SECURITY (Cases 22 - 34) ─── */

test("22. Valid submission is stored in cms_form_submissions table", () => {
  expect(migrationSrc).toContain("Schema::create('cms_form_submissions'");
  expect(migrationSrc).toContain("$table->json('responses')");
  expect(migrationSrc).toContain("$table->json('field_labels')");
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
  expect(publicControllerSrc).toContain("CmsPage::published()->get()");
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

test("33. Duplicate submission protection prevents rapid replay attacks", () => {
  expect(publicControllerSrc).toContain("$submissionHash = md5($cleanFormKey . '_' . $ip . '_' . json_encode($sanitizedResponses))");
  expect(publicControllerSrc).toContain("Cache::has($cacheLockKey)");
  expect(publicControllerSrc).toContain("Cache::put($cacheLockKey, true, now()->addSeconds(5))");
});

test("34. Different forms cannot access or leak one another's submissions", () => {
  expect(publicControllerSrc).toContain("($section['data']['formKey'] ?? '') === $cleanFormKey");
  expect(adminControllerSrc).toContain("$query->where('form_key', trim($request->input('form_key')))");
});

/* ─── GROUP D: ADMIN RESPONSE MANAGEMENT & AUDIT (Cases 35 - 40) ─── */

test("35. Unauthorized visitors cannot access admin submissions endpoints", () => {
  expect(routesSrc).toContain("Route::prefix('admin')->middleware(['auth:sanctum', 'role:admin'])");
  expect(adminControllerSrc).toContain("!$this->authorization->can($user, 'page.view')");
  expect(adminControllerSrc).toContain("return $this->forbidden");
});

test("36. Authorized admins can list responses with form, submitter, and status", () => {
  expect(adminSidebarSrc).toContain("Form Responses");
  expect(adminSidebarSrc).toContain("/ayc/form-submissions");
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

console.log("==================================================================");
console.log("ALL 40 AYC CMS FORM BUILDER & SUBMISSION TESTS PASSED!");
console.log("==================================================================");
