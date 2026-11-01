<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\ApiController;
use App\Models\CmsFormSubmission;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdminFormSubmissionController extends ApiController
{
    public function __construct(
        private readonly AdminAuthorizationService $authorization
    ) {}

    /**
     * List form submissions with filtering, search, and pagination.
     * Summary data only (data minimization): excludes full responses, field labels, IP address, and user agent.
     * GET /api/v1/admin/form-submissions
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user || !$this->authorization->can($user, 'page.view')) {
            return $this->forbidden("Forbidden: insufficient permission 'page.view'.");
        }

        $query = CmsFormSubmission::query()
            ->select([
                'id',
                'uuid',
                'idempotency_key',
                'form_key',
                'page_id',
                'section_id',
                'form_title',
                'submitter_name',
                'submitter_email',
                'status',
                'submitted_at',
                'created_at',
            ])
            ->with(['page:id,title,slug']);

        // Filter by specific form_key
        if ($request->filled('form_key')) {
            $query->where('form_key', trim($request->input('form_key')));
        }

        // Filter by status (new, read)
        if ($request->filled('status')) {
            $status = strtolower(trim($request->input('status')));
            if (in_array($status, [CmsFormSubmission::STATUS_NEW, CmsFormSubmission::STATUS_READ], true)) {
                $query->where('status', $status);
            }
        }

        // Search submitter name, email, or form title
        if ($request->filled('search')) {
            $term = '%' . trim($request->input('search')) . '%';
            $query->where(function ($q) use ($term) {
                $q->where('submitter_name', 'like', $term)
                  ->orWhere('submitter_email', 'like', $term)
                  ->orWhere('form_title', 'like', $term);
            });
        }

        $perPage = min(max((int) $request->input('per_page', 20), 1), 100);
        $submissions = $query->orderBy('submitted_at', 'desc')->paginate($perPage);

        return $this->success($submissions, 'Form submissions retrieved successfully.');
    }

    /**
     * View single submission details with complete responses and field labels.
     * Excludes raw IP and user agent for privacy minimization.
     * GET /api/v1/admin/form-submissions/{id}
     */
    public function show(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();
        if (!$user || !$this->authorization->can($user, 'page.view')) {
            return $this->forbidden("Forbidden: insufficient permission 'page.view'.");
        }

        $submission = CmsFormSubmission::query()
            ->select([
                'id',
                'uuid',
                'idempotency_key',
                'form_key',
                'page_id',
                'section_id',
                'form_title',
                'responses',
                'field_labels',
                'submitter_name',
                'submitter_email',
                'status',
                'submitted_at',
                'created_at',
                'updated_at',
            ])
            ->with(['page:id,title,slug'])
            ->find($id);

        if (!$submission) {
            return $this->notFound('Form submission not found.');
        }

        return $this->success($submission, 'Form submission retrieved successfully.');
    }

    /**
     * Update submission status (e.g. mark as read).
     * PATCH /api/v1/admin/form-submissions/{id}/status
     */
    public function updateStatus(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();
        if (!$user || !$this->authorization->can($user, 'page.edit')) {
            return $this->forbidden("Forbidden: insufficient permission 'page.edit'.");
        }

        $submission = CmsFormSubmission::find($id);
        if (!$submission) {
            return $this->notFound('Form submission not found.');
        }

        $status = strtolower(trim($request->input('status', 'read')));
        if (!in_array($status, [CmsFormSubmission::STATUS_NEW, CmsFormSubmission::STATUS_READ], true)) {
            return $this->error("Invalid status. Allowed values: 'new', 'read'.", Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $submission->status = $status;
        $submission->save();

        return $this->success($submission, 'Submission status updated successfully.');
    }

    /**
     * Delete submission.
     * DELETE /api/v1/admin/form-submissions/{id}
     */
    public function destroy(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();
        if (!$user || !$this->authorization->can($user, 'page.delete')) {
            return $this->forbidden("Forbidden: insufficient permission 'page.delete'.");
        }

        $submission = CmsFormSubmission::find($id);
        if (!$submission) {
            return $this->notFound('Form submission not found.');
        }

        $submission->delete();

        return $this->success(null, 'Form submission deleted successfully.');
    }

    /**
     * List distinct forms and submission counts for filtering.
     * GET /api/v1/admin/form-submissions/forms
     */
    public function formsList(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user || !$this->authorization->can($user, 'page.view')) {
            return $this->forbidden("Forbidden: insufficient permission 'page.view'.");
        }

        $forms = CmsFormSubmission::selectRaw('form_key, MAX(form_title) as form_title, COUNT(*) as count, SUM(CASE WHEN status = \'new\' THEN 1 ELSE 0 END) as new_count, SUM(CASE WHEN status = \'read\' THEN 1 ELSE 0 END) as read_count')
            ->groupBy('form_key')
            ->orderBy('form_key', 'asc')
            ->get();

        $totalCount = CmsFormSubmission::count();
        $newCount = (int) CmsFormSubmission::where('status', CmsFormSubmission::STATUS_NEW)->count();
        $readCount = (int) CmsFormSubmission::where('status', CmsFormSubmission::STATUS_READ)->count();

        return $this->success([
            'forms'  => $forms,
            'counts' => [
                'total' => $totalCount,
                'new'   => $newCount,
                'read'  => $readCount,
            ],
        ], 'Forms list retrieved successfully.');
    }
}

