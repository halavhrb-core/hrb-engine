export const projectFileViews = ["contract", "boq", "progress", "quality"] as const;
export type ProjectFileView = typeof projectFileViews[number];
export const projectFileTitles = {
  contract: "عقود المشاريع",
  boq: "جداول الكميات",
  progress: "مستخلصات المشاريع",
  quality: "تقارير الجودة والسلامة",
} as const;
export const projectFilesPerPage = 25;

export function canViewProjectFiles(modules: readonly string[], grants: readonly string[]) {
  return modules.includes("construction") && modules.includes("documents")
    && (grants.includes("*") || (grants.includes("projects") && grants.includes("documents")));
}

export function projectFileMetadata(row: Record<string, unknown>) {
  const { id, project_id, project_name, doc_type, title, created_at, has_pointer, has_hash } = row;
  if (typeof id !== "string" || !/^[1-9]\d*$/.test(id)
    || typeof project_id !== "number" || !Number.isSafeInteger(project_id) || project_id < 1
    || typeof project_name !== "string" || !project_name.trim()
    || typeof doc_type !== "string" || !doc_type.trim()
    || (title !== null && typeof title !== "string")
    || typeof has_pointer !== "boolean" || typeof has_hash !== "boolean"
    || (!(created_at instanceof Date) && typeof created_at !== "string")) {
    throw new Error("INVALID_PROJECT_FILE");
  }
  const time = new Date(created_at);
  if (!Number.isFinite(time.getTime())) throw new Error("INVALID_PROJECT_FILE_DATE");
  return {
    id, projectId: project_id, projectName: project_name, type: doc_type, title,
    indexedAt: time.toISOString(), hasPointer: has_pointer, hasHash: has_hash,
  };
}
