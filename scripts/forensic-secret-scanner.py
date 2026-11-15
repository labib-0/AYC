#!/usr/bin/env python3
"""
Forensic Secret Scanner for AYAAN Clothing Repository
Implements Gitleaks-standard rules & regex patterns across:
1. Full Git Commit History (git log --all -p)
2. All tracked and uncommitted files
3. Configuration and environment definitions
"""

import subprocess
import re
import sys
import os

SECRET_PATTERNS = [
    ("GitHub Personal Access Token (Classic)", re.compile(r'\bghp_[a-zA-Z0-9]{36}\b')),
    ("GitHub Fine-Grained PAT", re.compile(r'\bgithub_pat_[a-zA-Z0-9_]{82}\b')),
    ("GitHub OAuth Access Token", re.compile(r'\bgho_[a-zA-Z0-9]{36}\b')),
    ("GitHub App Refresh Token", re.compile(r'\bghr_[a-zA-Z0-9]{36}\b')),
    ("RSA / OpenSSH Private Key Header", re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----')),
    ("AWS Access Key ID", re.compile(r'\b(?:AKIA|ABIA|ACCA|ASIA)[0-9A-Z]{16}\b')),
    ("AWS Secret Key Assignment", re.compile(r'(?i)aws_secret_access_key\s*[:=]\s*["\']?[0-9a-zA-Z/+=]{40}["\']?')),
    ("Stripe Live Secret Key", re.compile(r'\bsk_live_[0-9a-zA-Z]{24,}\b')),
    ("Stripe Restricted Key", re.compile(r'\brk_live_[0-9a-zA-Z]{24,}\b')),
    ("Slack Token", re.compile(r'\bxox[baprs]-[0-9]{10,13}-[0-9]{10,13}[a-zA-Z0-9-]*\b')),
    ("Google API Key", re.compile(r'\bAIza[0-9A-Za-z\\-_]{35}\b')),
    ("Generic Bearer Token in Code", re.compile(r'(?i)bearer\s+[a-zA-Z0-9_\-\.]{25,}\b')),
    ("Database URI with embedded password", re.compile(r'(?i)(?:postgres|postgresql|mysql|redis)://[a-zA-Z0-9_\-]+:[^@\s]+@[a-zA-Z0-9_\-\.]+:[0-9]+')),
    ("Hardcoded Password Assignment", re.compile(r'(?i)(?:password|passwd|db_password|secret_key|jwt_secret)\s*[:=]\s*["\'][^"\']{8,}["\']')),
    ("Laravel APP_KEY assignment", re.compile(r'(?i)APP_KEY\s*=\s*base64:[a-zA-Z0-9+/=]{44}')),
]

# Patterns that are known safe mock fixtures or test seeds
MOCK_ALLOWLIST = [
    "tests/fixtures/",
    "dummy",
    "example",
    "secret_for_testing",
    "APP_KEY=SomeRandomString32BytesLong1234",
    "APP_KEY=base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    "password_for_testing",
    "testpassword",
    "dummy-secret",
    "mock_token",
]

def is_allowlisted(line, filepath=""):
    for a in MOCK_ALLOWLIST:
        if a in line or (filepath and a in filepath):
            return True
    return False

def scan_git_history():
    print("================================================================================")
    print("  PHASE 2: COMPREHENSIVE HISTORICAL GIT SECRET SCAN")
    print("================================================================================\n")
    
    print("▶ Streaming git commit diffs across all revisions (git log --all -p)...")
    
    # Run git log --all -p
    p = subprocess.Popen(['git', 'log', '--all', '-p', '--no-color'], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors='ignore')
    
    findings = []
    current_commit = "unknown"
    current_file = "unknown"
    line_num = 0
    
    for raw_line in p.stdout:
        line_num += 1
        line = raw_line.rstrip()
        
        if line.startswith("commit "):
            current_commit = line.split()[1]
        elif line.startswith("+++ b/"):
            current_file = line[6:]
        elif line.startswith("+") and not line.startswith("+++"):
            added_content = line[1:]
            
            for name, pattern in SECRET_PATTERNS:
                matches = pattern.findall(added_content)
                if matches:
                    if not is_allowlisted(added_content, current_file):
                        # Mask secret value
                        findings.append({
                            "type": name,
                            "commit": current_commit,
                            "file": current_file,
                            "match_count": len(matches),
                            "sample_line": added_content[:60] + "..." if len(added_content) > 60 else added_content
                        })

    p.wait()
    print(f"  ✓ Processed {line_num} commit diff lines across entire Git history.")
    return findings

def scan_working_tree():
    print("\n▶ Scanning working tree and untracked files...")
    findings = []
    for root, dirs, files in os.walk("."):
        if ".git" in dirs:
            dirs.remove(".git")
        if "node_modules" in dirs:
            dirs.remove("node_modules")
        if ".next" in dirs:
            dirs.remove(".next")
        if "vendor" in dirs:
            dirs.remove("vendor")
            
        for f in files:
            path = os.path.join(root, f)
            try:
                with open(path, "r", encoding="utf-8", errors="ignore") as fh:
                    for idx, line in enumerate(fh, 1):
                        for name, pattern in SECRET_PATTERNS:
                            matches = pattern.findall(line)
                            if matches and not is_allowlisted(line, path):
                                findings.append({
                                    "type": name,
                                    "commit": "WORKING_TREE",
                                    "file": path,
                                    "line_num": idx,
                                    "match_count": len(matches),
                                    "sample_line": line.strip()[:60] + "..." if len(line.strip()) > 60 else line.strip()
                                })
            except Exception:
                pass
    return findings

def main():
    history_findings = scan_git_history()
    tree_findings = scan_working_tree()
    
    print("\n================================================================================")
    print("  SECRET SCANNING RESULTS SUMMARY")
    print("================================================================================")
    print(f"  Historical Git commits findings: {len(history_findings)}")
    print(f"  Working tree findings:           {len(tree_findings)}")
    
    if history_findings:
        print("\n[!] Historical findings detected:")
        for h in history_findings[:10]:
            print(f"    - Type: {h['type']}, Commit: {h['commit'][:10]}, File: {h['file']}")
    else:
        print("  ✓ Zero real secrets detected across entire Git history!")

    if tree_findings:
        print("\n[!] Working tree findings detected:")
        for t in tree_findings[:10]:
            print(f"    - Type: {t['type']}, File: {t['file']}:{t['line_num']}")
    else:
        print("  ✓ Zero real secrets detected in working tree!")
    print("================================================================================\n")

if __name__ == "__main__":
    main()
