import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

describe("AYC Customer Login & Registration UI Simplification", () => {
  const loginFilePath = path.resolve(process.cwd(), "src/app/login/page.tsx");
  const signupFilePath = path.resolve(process.cwd(), "src/app/signup/page.tsx");
  const registerFilePath = path.resolve(process.cwd(), "src/app/register/page.tsx");
  const forgotPasswordFilePath = path.resolve(process.cwd(), "src/app/forgot-password/page.tsx");
  const storefrontShellPath = path.resolve(process.cwd(), "src/components/layout/StorefrontShell.tsx");
  const authModalPath = path.resolve(process.cwd(), "src/components/auth/AuthModal.tsx");

  it("Customer Login: contains minimal heading 'Login' and removes 'Welcome Back'", () => {
    const content = fs.readFileSync(loginFilePath, "utf8");
    assert.match(content, />\s*Login\s*<\/h1>/, "Login page must have simple 'Login' heading");
    assert.doesNotMatch(content, /Welcome Back/, "Login page must NOT have 'Welcome Back'");
    assert.doesNotMatch(content, /Sign in to access your orders/, "Login page must NOT have promotional description");
  });

  it("Customer Login: contains close button (X) with safe return navigation", () => {
    const content = fs.readFileSync(loginFilePath, "utf8");
    assert.match(content, /data-testid="customer-login-close-btn"/, "Login page must have close button");
    assert.match(content, /handleClose/, "Login page must call handleClose");
    assert.match(content, /Escape/, "Login page must support Escape key to close");
    assert.match(content, /backdrop-blur-\[6px\]/, "Login page must have 6px backdrop blur overlay");
  });

  it("Customer Login: contains Google sign-in, minimal 'Or' divider, inputs and orange button", () => {
    const content = fs.readFileSync(loginFilePath, "utf8");
    assert.match(content, /Continue with Google/, "Must contain 'Continue with Google' button");
    assert.match(content, />\s*Or\s*<\/span>/, "Must contain minimal divider with 'Or'");
    assert.match(content, /Email or phone number/, "Must contain 'Email or phone number' label");
    assert.match(content, /placeholder="Enter email or phone number"/, "Must have email/phone placeholder");
    assert.match(content, /Forgot Password\?/, "Must have Forgot Password link");
    assert.match(content, /bg-amber-600 hover:bg-amber-700/, "Must have prominent orange button");
    assert.match(content, /Don(?:'|&apos;)t have an account\?[\s\S]*?Create Account/, "Must have bottom link to create account");
  });

  it("Customer Create Account: contains heading and exact subtitle", () => {
    const content = fs.readFileSync(signupFilePath, "utf8");
    assert.match(content, />\s*Create Account\s*<\/h1>/, "Must have 'Create Account' heading");
    assert.match(
      content,
      /Join AYAAN CLOTHING to track orders, manage purchases, and enjoy fast checkout\./,
      "Must have exact customer onboarding subtitle"
    );
  });

  it("Customer Create Account: completely eliminates 'Admin Portal' and admin links", () => {
    const content = fs.readFileSync(signupFilePath, "utf8");
    // Strip comments to verify no active JSX/links
    const codeWithoutComments = content.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.doesNotMatch(codeWithoutComments, /Admin Portal/, "Customer signup must NOT contain Admin Portal link");
    assert.doesNotMatch(codeWithoutComments, /Admin Sign In/, "Customer signup must NOT contain Admin Sign In link");
    assert.doesNotMatch(codeWithoutComments, /href="\/ayc"/, "Customer signup must NOT link to /ayc");
  });

  it("Customer Create Account: contains close button (X), inputs, security message and orange button", () => {
    const content = fs.readFileSync(signupFilePath, "utf8");
    assert.match(content, /data-testid="customer-signup-close-btn"/, "Signup page must have close button");
    assert.match(content, /Full Name/, "Must contain Full Name field");
    assert.match(content, /Email Address/, "Must contain Email Address field");
    assert.match(content, /Secure encryption &amp; privacy guarantee|Secure encryption & privacy guarantee/, "Must contain security message");
    assert.match(content, /bg-amber-600 hover:bg-amber-700/, "Must have prominent orange button");
    assert.match(content, /Already have an account\?[\s\S]*?Sign In/, "Must have bottom link to sign in");
  });

  it("Customer Register: re-exports SignUpPage ensuring parity", () => {
    const content = fs.readFileSync(registerFilePath, "utf8");
    assert.match(content, /SignUpPage/, "Register page must re-export or wrap SignUpPage");
  });

  it("Customer Forgot Password: has close button and eliminates Admin Portal link", () => {
    const content = fs.readFileSync(forgotPasswordFilePath, "utf8");
    assert.match(content, /data-testid="customer-forgot-password-close-btn"/, "Forgot password must have close button");
    assert.match(content, /backdrop-blur-\[6px\]/, "Forgot password must have 6px backdrop blur overlay");
    const codeWithoutComments = content.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.doesNotMatch(codeWithoutComments, /Admin Portal/, "Forgot password must NOT contain Admin Portal link");
    assert.doesNotMatch(codeWithoutComments, /Admin Sign In/, "Forgot password must NOT contain Admin Sign In link");
  });

  it("StorefrontShell: enforces non-interactive header and blurred backdrop for auth pages", () => {
    const content = fs.readFileSync(storefrontShellPath, "utf8");
    assert.match(content, /isAuthPage/, "StorefrontShell must detect isAuthPage");
    assert.match(content, /pathname === "\/login"/, "Must check /login");
    assert.match(content, /pathname === "\/signup"/, "Must check /signup");
    assert.match(content, /pathname === "\/register"/, "Must check /register");
    assert.match(content, /pointer-events-none select-none blur-\[6px\] opacity-40/, "Header must have blur, opacity, pointer-events-none");
    assert.match(content, /inert=\{isAuthPage \? true : undefined\}/, "Header must be inert on auth pages");
    assert.match(content, /aria-hidden=\{isAuthPage \? true : undefined\}/, "Header must be aria-hidden on auth pages");
  });

  it("AuthModal: matches simplified design with 6px backdrop blur and no admin links", () => {
    const content = fs.readFileSync(authModalPath, "utf8");
    assert.match(content, /bg-black\/60 backdrop-blur-\[6px\]/, "AuthModal must have 6px backdrop blur");
    assert.match(content, /view === "signin" && "Login"/, "Must use 'Login' for signin view");
    assert.match(content, /view === "signup" && "Create Account"/, "Must use 'Create Account' for signup view");
    const codeWithoutComments = content.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.doesNotMatch(codeWithoutComments, /Admin Portal/, "AuthModal must NOT contain Admin Portal link");
  });
});
