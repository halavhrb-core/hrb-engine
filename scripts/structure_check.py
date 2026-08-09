from pathlib import Path


REQUIRED_PATHS = [
    "README.md",
    "requirements.txt",
    ".env.example",
    ".gitignore",
    ".dockerignore",
    "Dockerfile",
    "docker-compose.yml",
    "run.sh",
    "LOCAL_RUNBOOK.md",
    "API_ENDPOINTS.md",
    "API_EXAMPLES.md",
    "BACKEND_STRUCTURE.md",
    "CLEANUP_PLAN.md",
    "INTERNAL_MVP_FLOW.md",
    "SPRINT_1_CHECKLIST.md",
    "SPRINT_1_STATUS.md",
    "SPRINT_1_IMPLEMENTATION_SUMMARY.md",
    "SPRINT_1_FILE_INDEX.md",
    "TEST_PLAN.md",
    "app/__init__.py",
    "app/main.py",
    "app/config.py",
    "app/database.py",
    "app/models.py",
    "app/schemas.py",
    "app/crud.py",
    "app/routers.py",
    "app/auth.py",
    "app/security.py",
    "app/dependencies.py",
    "app/guards.py",
    "app/tenant_security.py",
    "app/audit.py",
    "app/rbac.py",
    "app/risk.py",
    "app/services.py",
    "app/constants.py",
    "app/exceptions.py",
    "app/health.py",
    "app/smoke.py",
    "app/storage.py",
    "app/document_reader.py",
    "app/intake.py",
    "app/document_workflow.py",
    "app/extraction.py",
    "app/extraction_workflow.py",
    "app/approval_workflow.py",
    "database/migrations/001_core_mvp_schema.sql",
    "scripts/__init__.py",
    "scripts/apply_migration.py",
    "scripts/seed_owner.py",
    "scripts/bootstrap_local.py",
    "scripts/import_check.py",
    "scripts/smoke_check.py",
    "scripts/structure_check.py",
]


KNOWN_WRONG_PATHS = [
    "__init__.py",
    "config.py",
    "app/app",
    "ملفي",
    "ملفي2",
    "أكثري",
    "قبى2",
]


def main() -> None:
    missing = []
    wrong_existing = []

    for path in REQUIRED_PATHS:
        if not Path(path).exists():
            missing.append(path)

    for path in KNOWN_WRONG_PATHS:
        if Path(path).exists():
            wrong_existing.append(path)

    print("HRB Sprint 1 structure check")

    if missing:
        print("Missing required paths:")
        for path in missing:
            print(f"- {path}")
    else:
        print("All required paths exist.")

    if wrong_existing:
        print("Wrong paths detected:")
        for path in wrong_existing:
            print(f"- {path}")
    else:
        print("No known wrong paths detected.")


if __name__ == "__main__":
    main()
