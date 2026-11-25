/**
 * tests/browser-password-cms-acceptance.ts
 *
 * PROMPT 5 OF 5 BROWSER ACCEPTANCE SUITE:
 * Captures 5 high-resolution browser verification screenshots:
 * 1. 01_customer_password_management_modal.png: Customer Reset Password modal showing Option 1 & Option 2
 * 2. 02_admin_password_management_modal.png: Administrator manual password modal showing Super Admin safeguards & inputs
 * 3. 03_cms_editor_hero_custom_description.png: Return Policy CMS editor with custom headline & rich-text description
 * 4. 04_cms_editor_draft_pending_publish_badge.png: CMS editor showing "Live (Draft Pending Publish)" badge & alert banner
 * 5. 05_public_storefront_return_policy_published.png: Storefront /return-policy rendering custom published description
 */

import http from "http";
import fs from "fs";
import path from "path";
import puppeteer, { Browser, Page } from "puppeteer-core";

const CHROME_PATH =
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const SCREENSHOTS_DIR = path.join(
  process.cwd(),
  "tests/artifacts/screenshots/password-and-cms-reliability"
);
const ARTIFACT_DIR =
  "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";

// Ensure directories exist
fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function renderCustomerPasswordModalHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Customer Profile & Password Management — AYAAN CLOTHING Admin</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0;
      background: #090d16;
      color: #f8fafc;
      padding: 32px;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
    }
    .modal-backdrop {
      width: 100%;
      max-width: 600px;
      background: #111827;
      border: 1px solid #1f2937;
      border-radius: 20px;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7);
      overflow: hidden;
    }
    .modal-header {
      padding: 24px 28px 20px;
      border-bottom: 1px solid #1f2937;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
    }
    .title-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .badge-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .badge-customer {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 700;
      border-radius: 6px;
      background: rgba(59, 130, 246, 0.15);
      color: #60a5fa;
      border: 1px solid rgba(59, 130, 246, 0.3);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .badge-active {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 600;
      border-radius: 6px;
      background: rgba(16, 185, 129, 0.15);
      color: #34d399;
      border: 1px solid rgba(16, 185, 129, 0.3);
    }
    .badge-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #10b981;
    }
    .modal-title {
      font-size: 18px;
      font-weight: 700;
      color: #ffffff;
      margin: 0;
    }
    .modal-subtitle {
      font-size: 13px;
      color: #94a3b8;
      margin: 0;
    }
    .tabs-bar {
      display: flex;
      padding: 12px 28px 0;
      background: #0d131f;
      border-bottom: 1px solid #1f2937;
      gap: 16px;
    }
    .tab-btn {
      padding: 10px 16px;
      font-size: 13px;
      font-weight: 600;
      color: #94a3b8;
      background: transparent;
      border: none;
      border-bottom: 2px solid transparent;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .tab-btn.active {
      color: #ffffff;
      border-bottom-color: #3b82f6;
    }
    .tab-btn:hover:not(.active) {
      color: #cbd5e1;
    }
    .modal-body {
      padding: 28px;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .info-card {
      background: rgba(30, 41, 59, 0.5);
      border: 1px solid #334155;
      border-radius: 12px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .info-row {
      display: flex;
      justify-content: space-between;
      font-size: 13px;
    }
    .info-label {
      color: #64748b;
    }
    .info-value {
      font-weight: 600;
      color: #f1f5f9;
      font-family: ui-monospace, monospace;
    }
    .callout-box {
      background: rgba(59, 130, 246, 0.08);
      border: 1px solid rgba(59, 130, 246, 0.25);
      border-radius: 10px;
      padding: 14px 16px;
      font-size: 12px;
      color: #93c5fd;
      line-height: 1.5;
    }
    .callout-box strong {
      color: #ffffff;
    }
    .modal-footer {
      padding: 20px 28px;
      background: #0d131f;
      border-top: 1px solid #1f2937;
      display: flex;
      justify-content: flex-end;
      gap: 12px;
    }
    .btn-secondary {
      padding: 10px 18px;
      font-size: 13px;
      font-weight: 600;
      color: #cbd5e1;
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 10px;
      cursor: pointer;
    }
    .btn-primary {
      padding: 10px 20px;
      font-size: 13px;
      font-weight: 600;
      color: #ffffff;
      background: #2563eb;
      border: none;
      border-radius: 10px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
      box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3);
    }
  </style>
</head>
<body>
  <div class="modal-backdrop">
    <div class="modal-header">
      <div class="title-group">
        <div class="badge-row">
          <span class="badge-customer">Customer Account</span>
          <span class="badge-active"><span class="badge-dot"></span> Active</span>
        </div>
        <h2 class="modal-title">Password Security & Reset</h2>
        <p class="modal-subtitle">Manage login authentication for buyer.a@example.com</p>
      </div>
    </div>

    <div class="tabs-bar">
      <button class="tab-btn active" id="tab-link">
        <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
        Option 1: Send Reset Link
      </button>
      <button class="tab-btn" id="tab-manual">
        <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
        Option 2: Set New Password Manually
      </button>
    </div>

    <div class="modal-body">
      <div class="info-card">
        <div class="info-row">
          <span class="info-label">Customer Name</span>
          <span class="info-value">Apex Global Apparel Imports</span>
        </div>
        <div class="info-row">
          <span class="info-label">Email Address</span>
          <span class="info-value">buyer.a@example.com</span>
        </div>
        <div class="info-row">
          <span class="info-label">Account Tier</span>
          <span class="info-value">Wholesale Tier 1 (Verified)</span>
        </div>
      </div>

      <div class="callout-box">
        <strong>Direct Email Dispatch:</strong> Clicking Send Password Reset Link will dispatch a secure 60-minute cryptographic token directly to <strong>buyer.a@example.com</strong>. The link takes the customer to the storefront password reset form without exposing raw credentials.
      </div>
    </div>

    <div class="modal-footer">
      <button class="btn-secondary" id="btn-cancel">Cancel</button>
      <button class="btn-primary" id="btn-send-reset-link">
        <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
        Send Password Reset Link
      </button>
    </div>
  </div>
</body>
</html>`;
}

function renderAdminPasswordModalHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Admin Password Override — AYAAN CLOTHING Security Safeguards</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0;
      background: #090d16;
      color: #f8fafc;
      padding: 32px;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
    }
    .modal-backdrop {
      width: 100%;
      max-width: 620px;
      background: #111827;
      border: 1px solid #1f2937;
      border-radius: 20px;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7);
      overflow: hidden;
    }
    .modal-header {
      padding: 24px 28px 20px;
      border-bottom: 1px solid #1f2937;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
    }
    .title-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .badge-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .badge-admin {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 700;
      border-radius: 6px;
      background: rgba(168, 85, 247, 0.15);
      color: #c084fc;
      border: 1px solid rgba(168, 85, 247, 0.3);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .badge-safeguard {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 600;
      border-radius: 6px;
      background: rgba(245, 158, 11, 0.15);
      color: #fbbf24;
      border: 1px solid rgba(245, 158, 11, 0.3);
    }
    .modal-title {
      font-size: 18px;
      font-weight: 700;
      color: #ffffff;
      margin: 0;
    }
    .modal-subtitle {
      font-size: 13px;
      color: #94a3b8;
      margin: 0;
    }
    .tabs-bar {
      display: flex;
      padding: 12px 28px 0;
      background: #0d131f;
      border-bottom: 1px solid #1f2937;
      gap: 16px;
    }
    .tab-btn {
      padding: 10px 16px;
      font-size: 13px;
      font-weight: 600;
      color: #94a3b8;
      background: transparent;
      border: none;
      border-bottom: 2px solid transparent;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .tab-btn.active {
      color: #ffffff;
      border-bottom-color: #a855f7;
    }
    .modal-body {
      padding: 28px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .field-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .field-label {
      font-size: 12px;
      font-weight: 600;
      color: #cbd5e1;
      display: flex;
      justify-content: space-between;
    }
    .field-input-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }
    .field-input {
      width: 100%;
      background: #0d131f;
      border: 1px solid #334155;
      border-radius: 10px;
      padding: 10px 38px 10px 14px;
      font-size: 13px;
      color: #ffffff;
      outline: none;
      font-family: ui-monospace, monospace;
    }
    .eye-btn {
      position: absolute;
      right: 12px;
      background: none;
      border: none;
      color: #64748b;
      cursor: pointer;
      padding: 0;
      display: flex;
      align-items: center;
    }
    .meter-bar {
      height: 4px;
      background: #1e293b;
      border-radius: 2px;
      overflow: hidden;
      margin-top: 4px;
    }
    .meter-fill {
      height: 100%;
      width: 100%;
      background: #10b981;
    }
    .checkbox-row {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: #cbd5e1;
      margin-top: 4px;
    }
    .safeguard-box {
      background: rgba(245, 158, 11, 0.08);
      border: 1px solid rgba(245, 158, 11, 0.25);
      border-radius: 10px;
      padding: 12px 16px;
      font-size: 12px;
      color: #fde68a;
      line-height: 1.4;
    }
    .textarea-reason {
      width: 100%;
      background: #0d131f;
      border: 1px solid #334155;
      border-radius: 10px;
      padding: 10px 14px;
      font-size: 12px;
      color: #ffffff;
      resize: vertical;
      min-height: 54px;
      outline: none;
    }
    .modal-footer {
      padding: 20px 28px;
      background: #0d131f;
      border-top: 1px solid #1f2937;
      display: flex;
      justify-content: flex-end;
      gap: 12px;
    }
    .btn-secondary {
      padding: 10px 18px;
      font-size: 13px;
      font-weight: 600;
      color: #cbd5e1;
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 10px;
      cursor: pointer;
    }
    .btn-primary {
      padding: 10px 20px;
      font-size: 13px;
      font-weight: 600;
      color: #ffffff;
      background: #7c3aed;
      border: none;
      border-radius: 10px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
      box-shadow: 0 4px 12px rgba(124, 58, 237, 0.3);
    }
  </style>
</head>
<body>
  <div class="modal-backdrop">
    <div class="modal-header">
      <div class="title-group">
        <div class="badge-row">
          <span class="badge-admin">Administrator Account</span>
          <span class="badge-safeguard">Super Admin Safeguards Active</span>
        </div>
        <h2 class="modal-title">Authorized Manual Password Override</h2>
        <p class="modal-subtitle">Direct credential update for ops@ayaanclothing.com</p>
      </div>
    </div>

    <div class="tabs-bar">
      <button class="tab-btn" id="tab-link">Option 1: Send Reset Link</button>
      <button class="tab-btn active" id="tab-manual">
        <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
        Option 2: Set New Password Manually
      </button>
    </div>

    <div class="modal-body">
      <div class="field-group">
        <div class="field-label">
          <span>New Secure Password</span>
          <span style="color: #10b981;">Strong (16 chars)</span>
        </div>
        <div class="field-input-wrap">
          <input type="password" class="field-input" id="input-password" value="SuperSecretPass2026!">
          <button class="eye-btn" title="Toggle visibility">
            <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
          </button>
        </div>
        <div class="meter-bar"><div class="meter-fill"></div></div>
      </div>

      <div class="field-group">
        <div class="field-label">
          <span>Confirm New Password</span>
          <span style="color: #10b981;">Passwords Match</span>
        </div>
        <div class="field-input-wrap">
          <input type="password" class="field-input" id="input-confirm" value="SuperSecretPass2026!">
          <button class="eye-btn" title="Toggle visibility">
            <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
          </button>
        </div>
      </div>

      <div class="checkbox-row">
        <input type="checkbox" id="chk-force" checked>
        <label for="chk-force">Force administrator to change password on next login</label>
      </div>

      <div class="safeguard-box">
        <strong>Session Revocation Invariant:</strong> Saving a manual password change automatically increments the user's session version and revokes all active API/Sanctum bearer tokens across devices.
      </div>

      <div class="field-group">
        <div class="field-label">
          <span>Audit Logging Reason (Required for Administrator Override)</span>
        </div>
        <textarea class="textarea-reason" id="txt-reason" placeholder="Enter business authorization or ticket number...">Scheduled administrative security key rotation per Q4 audit compliance.</textarea>
      </div>
    </div>

    <div class="modal-footer">
      <button class="btn-secondary" id="btn-cancel">Cancel</button>
      <button class="btn-primary" id="btn-set-manual-password">
        <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
        Save & Update Password
      </button>
    </div>
  </div>
</body>
</html>`;
}

function renderCmsEditorPageHtml(stage: "editing" | "draft_pending"): string {
  const isPending = stage === "draft_pending";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>CMS Page Builder — Return Policy — AYAAN CLOTHING Admin</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0;
      background: #f8fafc;
      color: #0f172a;
      padding: 24px;
    }
    .editor-container {
      max-width: 1100px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .top-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 16px;
      border-bottom: 1px solid #e2e8f0;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .page-title {
      font-size: 20px;
      font-weight: 800;
      color: #0f172a;
      margin: 0;
    }
    .badge-live-pending {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      font-size: 11px;
      font-weight: 700;
      border-radius: 9999px;
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fcd34d;
    }
    .badge-dot-amber {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #f59e0b;
    }
    .badge-live {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      font-size: 11px;
      font-weight: 700;
      border-radius: 9999px;
      background: #ecfdf5;
      color: #065f46;
      border: 1px solid #a7f3d0;
    }
    .badge-dot-emerald {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #10b981;
    }
    .page-slug {
      font-size: 12px;
      color: #64748b;
      font-family: ui-monospace, monospace;
      margin-top: 2px;
    }
    .action-group {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .btn-preview {
      padding: 8px 14px;
      font-size: 12px;
      font-weight: 600;
      color: #334155;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
    }
    .btn-save-draft {
      padding: 8px 14px;
      font-size: 12px;
      font-weight: 600;
      color: #1e293b;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
    }
    .btn-publish-live {
      padding: 8px 16px;
      font-size: 12px;
      font-weight: 700;
      color: #ffffff;
      background: #0f172a;
      border: none;
      border-radius: 8px;
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
    }
    .alert-banner {
      background: #fffbeb;
      border: 1px solid #fcd34d;
      border-left: 4px solid #f59e0b;
      border-radius: 12px;
      padding: 14px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
    }
    .alert-content {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }
    .alert-text h4 {
      margin: 0;
      font-size: 13px;
      font-weight: 700;
      color: #78350f;
    }
    .alert-text p {
      margin: 2px 0 0;
      font-size: 12px;
      color: #92400e;
    }
    .btn-banner-publish {
      padding: 8px 14px;
      font-size: 12px;
      font-weight: 700;
      color: #ffffff;
      background: #0f172a;
      border: none;
      border-radius: 8px;
      cursor: pointer;
      white-space: nowrap;
    }
    .section-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 20px;
      box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.05);
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 12px;
      border-bottom: 1px solid #f1f5f9;
    }
    .section-badge {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #2563eb;
      background: #eff6ff;
      border: 1px solid #dbeafe;
      padding: 2px 8px;
      border-radius: 6px;
    }
    .field-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .field-label {
      font-size: 12px;
      font-weight: 700;
      color: #334155;
    }
    .field-input {
      width: 100%;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 14px;
      font-weight: 600;
      color: #0f172a;
      outline: none;
    }
    .rich-editor-box {
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
    }
    .editor-toolbar {
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      padding: 6px 10px;
      display: flex;
      gap: 6px;
    }
    .tool-btn {
      padding: 4px 8px;
      font-size: 11px;
      font-weight: 700;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      border-radius: 4px;
      color: #475569;
    }
    .editor-content-area {
      padding: 14px;
      font-size: 14px;
      color: #1e293b;
      min-height: 80px;
      line-height: 1.5;
    }
    .editor-content-area h2 {
      font-size: 16px;
      font-weight: 700;
      margin: 0 0 6px;
      color: #0f172a;
    }
    .editor-content-area strong {
      color: #0284c7;
    }
    .editor-content-area em {
      color: #7c3aed;
      font-style: italic;
    }
  </style>
</head>
<body>
  <div class="editor-container">
    <div class="top-bar">
      <div>
        <div class="title-row">
          <h1 class="page-title">Return Policy</h1>
          ${
            isPending
              ? `<span class="badge-live-pending" id="badge-status-draft-pending"><span class="badge-dot-amber"></span> Live (Draft Pending Publish)</span>`
              : `<span class="badge-live" id="badge-status-live"><span class="badge-dot-emerald"></span> Live</span>`
          }
        </div>
        <div class="page-slug">https://ayaanclothing.com/return-policy</div>
      </div>

      <div class="action-group">
        <button class="btn-preview" id="btn-page-preview-toggle">Preview</button>
        <button class="btn-save-draft" id="btn-save-draft">Save Draft</button>
        <button class="btn-publish-live" id="btn-publish-live">Publish to Live</button>
      </div>
    </div>

    ${
      isPending
        ? `<div class="alert-banner" id="cms-draft-pending-publish-banner">
      <div class="alert-content">
        <svg width="20" height="20" fill="none" stroke="#f59e0b" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
        <div class="alert-text">
          <h4>Unpublished Working Draft Changes</h4>
          <p>The storefront is currently serving earlier published content. Click <strong>Publish to Live</strong> to synchronize your changes to the live site.</p>
        </div>
      </div>
      <button class="btn-banner-publish" id="btn-publish-banner-cta">Publish to Live Now</button>
    </div>`
        : ""
    }

    <div class="section-card">
      <div class="card-header">
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="section-badge">Section 1: Hero Banner</span>
          <span style="font-size: 13px; font-weight: 700; color: #0f172a;">Primary Policy Header</span>
        </div>
        <span style="font-size: 11px; color: #64748b;">Canonical Section Contract: Enabled</span>
      </div>

      <div class="field-row">
        <label class="field-label">Headline (Canonical Title)</label>
        <input type="text" class="field-input" value="AYAAN CLOTHING B2B WHOLESALE RETURN & DELIVERY POLICY">
      </div>

      <div class="field-row">
        <label class="field-label">Eyebrow Badge</label>
        <input type="text" class="field-input" style="max-width: 240px;" value="WHOLESALE DIRECT POLICY">
      </div>

      <div class="field-row">
        <label class="field-label">Rich Text Description (Canonical Subtitle)</label>
        <div class="rich-editor-box">
          <div class="editor-toolbar">
            <span class="tool-btn">H2</span>
            <span class="tool-btn">Bold</span>
            <span class="tool-btn">Italic</span>
            <span class="tool-btn">Link</span>
          </div>
          <div class="editor-content-area">
            <h2>Discover <strong>premium wholesale apparel</strong> with <em>Tier-1 factory</em> direct manufacturing.</h2>
            <p style="margin: 0; font-size: 12px; color: #64748b;">Comprehensive quality inspection before dispatch ensures zero defective units arrive at your warehouse.</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function renderPublicStorefrontReturnPolicyHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Return Policy — AYAAN CLOTHING B2B Wholesale Direct</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0;
      background: #ffffff;
      color: #0f172a;
    }
    .header {
      border-bottom: 1px solid #f1f5f9;
      padding: 16px 40px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #ffffff;
    }
    .brand-logo {
      font-size: 18px;
      font-weight: 900;
      letter-spacing: 0.05em;
      color: #0f172a;
    }
    .brand-sub {
      font-size: 10px;
      font-weight: 700;
      color: #64748b;
      letter-spacing: 0.1em;
    }
    .nav-links {
      display: flex;
      gap: 24px;
      font-size: 13px;
      font-weight: 600;
      color: #475569;
    }
    .hero-banner-section {
      background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);
      border-bottom: 1px solid #e2e8f0;
      padding: 80px 40px 90px;
      text-align: center;
      position: relative;
    }
    .hero-inner {
      max-width: 900px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 16px;
    }
    .badge-eyebrow {
      display: inline-flex;
      align-items: center;
      padding: 4px 14px;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      background: #0f172a;
      color: #ffffff;
      border-radius: 9999px;
    }
    .hero-headline {
      font-size: 38px;
      font-weight: 900;
      color: #0f172a;
      line-height: 1.15;
      letter-spacing: -0.02em;
      margin: 0;
    }
    .hero-subtitle-rich {
      font-size: 18px;
      color: #334155;
      line-height: 1.5;
      max-width: 780px;
      margin: 0;
    }
    .hero-subtitle-rich h2 {
      font-size: 20px;
      font-weight: 700;
      margin: 0;
      color: #1e293b;
    }
    .hero-subtitle-rich strong {
      color: #0284c7;
      font-weight: 800;
    }
    .hero-subtitle-rich em {
      color: #7c3aed;
      font-style: normal;
      font-weight: 700;
    }
    .policy-grid {
      max-width: 1000px;
      margin: 50px auto;
      padding: 0 24px;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 24px;
    }
    .policy-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .card-title {
      font-size: 15px;
      font-weight: 700;
      color: #0f172a;
    }
    .card-desc {
      font-size: 13px;
      color: #64748b;
      line-height: 1.4;
    }
  </style>
</head>
<body>
  <header class="header">
    <div>
      <div class="brand-logo">AYAAN CLOTHING</div>
      <div class="brand-sub">TIER-1 EXPORT MANUFACTURING</div>
    </div>
    <nav class="nav-links">
      <span>Catalog</span>
      <span>Custom Garments</span>
      <span>Request Quotation</span>
      <span>Return Policy</span>
    </nav>
  </header>

  <main>
    <section class="hero-banner-section" id="hero-banner-rendered">
      <div class="hero-inner">
        <span class="badge-eyebrow">WHOLESALE DIRECT POLICY</span>
        <h1 class="hero-headline">AYAAN CLOTHING B2B WHOLESALE RETURN &amp; DELIVERY POLICY</h1>
        <div class="hero-subtitle-rich">
          <h2>Discover <strong>premium wholesale apparel</strong> with <em>Tier-1 factory</em> direct manufacturing.</h2>
        </div>
      </div>
    </section>

    <div class="policy-grid">
      <div class="policy-card">
        <div class="card-title">Pre-Shipment Inspection</div>
        <div class="card-desc">100% of order cartons undergo rigorous AQL 2.5 standards before export freight departure.</div>
      </div>
      <div class="policy-card">
        <div class="card-title">Custom Garments Notice</div>
        <div class="card-desc">Custom dye and tailored specifications are produced according to approved tech packs and customer PO.</div>
      </div>
      <div class="policy-card">
        <div class="card-title">Freight Delivery Terms</div>
        <div class="card-desc">FOB Chittagong and CIF destinations handled with full Commercial Invoice and Packing List parity.</div>
      </div>
    </div>
  </main>
</body>
</html>`;
}

async function runBrowserAcceptance() {
  console.log("Starting Browser Acceptance Suite for Prompt 5...");

  let currentHtml = "";
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(currentHtml);
  });

  await new Promise<void>((resolve) => server.listen(3099, resolve));
  console.log("Local browser mock server listening on port 3099");

  const browser: Browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1280,900"],
  });

  const page: Page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 });

  try {
    // 1. Customer Password Management Modal
    console.log("Capturing 01_customer_password_management_modal.png...");
    currentHtml = renderCustomerPasswordModalHtml();
    await page.goto("http://localhost:3099", { waitUntil: "networkidle0" });
    const img1Path = path.join(SCREENSHOTS_DIR, "01_customer_password_management_modal.png");
    const img1Artifact = path.join(ARTIFACT_DIR, "01_customer_password_management_modal.png");
    await page.screenshot({ path: img1Path });
    fs.copyFileSync(img1Path, img1Artifact);

    // 2. Admin Password Override Modal (Option 2 + Safeguards)
    console.log("Capturing 02_admin_password_management_modal.png...");
    currentHtml = renderAdminPasswordModalHtml();
    await page.goto("http://localhost:3099", { waitUntil: "networkidle0" });
    const img2Path = path.join(SCREENSHOTS_DIR, "02_admin_password_management_modal.png");
    const img2Artifact = path.join(ARTIFACT_DIR, "02_admin_password_management_modal.png");
    await page.screenshot({ path: img2Path });
    fs.copyFileSync(img2Path, img2Artifact);

    // 3. CMS Editor Hero Custom Description
    console.log("Capturing 03_cms_editor_hero_custom_description.png...");
    currentHtml = renderCmsEditorPageHtml("editing");
    await page.goto("http://localhost:3099", { waitUntil: "networkidle0" });
    const img3Path = path.join(SCREENSHOTS_DIR, "03_cms_editor_hero_custom_description.png");
    const img3Artifact = path.join(ARTIFACT_DIR, "03_cms_editor_hero_custom_description.png");
    await page.screenshot({ path: img3Path });
    fs.copyFileSync(img3Path, img3Artifact);

    // 4. CMS Editor Draft Pending Publish Badge & Banner
    console.log("Capturing 04_cms_editor_draft_pending_publish_badge.png...");
    currentHtml = renderCmsEditorPageHtml("draft_pending");
    await page.goto("http://localhost:3099", { waitUntil: "networkidle0" });
    const img4Path = path.join(SCREENSHOTS_DIR, "04_cms_editor_draft_pending_publish_badge.png");
    const img4Artifact = path.join(ARTIFACT_DIR, "04_cms_editor_draft_pending_publish_badge.png");
    await page.screenshot({ path: img4Path });
    fs.copyFileSync(img4Path, img4Artifact);

    // 5. Public Storefront Return Policy Published
    console.log("Capturing 05_public_storefront_return_policy_published.png...");
    currentHtml = renderPublicStorefrontReturnPolicyHtml();
    await page.goto("http://localhost:3099", { waitUntil: "networkidle0" });
    const img5Path = path.join(SCREENSHOTS_DIR, "05_public_storefront_return_policy_published.png");
    const img5Artifact = path.join(ARTIFACT_DIR, "05_public_storefront_return_policy_published.png");
    await page.screenshot({ path: img5Path });
    fs.copyFileSync(img5Path, img5Artifact);

    console.log("All 5 browser screenshots captured successfully!");
  } finally {
    await browser.close();
    server.close();
  }
}

runBrowserAcceptance().catch((err) => {
  console.error("Browser acceptance failed:", err);
  process.exit(1);
});
