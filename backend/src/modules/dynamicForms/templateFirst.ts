import type { PlaceholderManifest } from "./docxSecurity";

export type TemplateFirstReviewStatus = "NEEDS_REVIEW" | "REVIEWED";

export type TemplateFirstField = {
  key: string;
  label: string;
  type: "TEXT" | "ARRAY" | "BOOLEAN";
  required: boolean;
  read_only: boolean;
  sensitive: boolean;
  width?: "FULL";
  review_status: TemplateFirstReviewStatus;
  children?: TemplateFirstField[];
};

export type TemplateFirstDefinition = {
  version: 1;
  sections: Array<{
    id: "template_import";
    title: "Imported from DOCX Template";
    description: "Review every generated field before compiling this Form Schema.";
    columns: 2;
    fields: TemplateFirstField[];
  }>;
};

const isSystemKey = (key: string) => /^(?:system|creator|document)\./.test(key);

function labelFromKey(key: string) {
  const segments = key.replace(/\[\]/g, "").split(".");
  const leaf = segments[segments.length - 1] ?? key;
  return leaf
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ") || key;
}

function reviewField(key: string, type: TemplateFirstField["type"], children?: TemplateFirstField[], includeWidth = true): TemplateFirstField {
  return {
    key,
    label: labelFromKey(key),
    type,
    required: false,
    read_only: false,
    sensitive: false,
    ...(includeWidth ? { width: "FULL" as const } : {}),
    review_status: "NEEDS_REVIEW",
    ...(children?.length ? { children } : {}),
  };
}

/**
 * Builds an editable Form Schema source from a parsed DOCX manifest.
 * Scalar placeholders default to TEXT. Structural section markers are the
 * only inferred types: a section with relative children is ARRAY; otherwise
 * it is BOOLEAN. Every inferred field remains blocked by NEEDS_REVIEW.
 */
export function buildTemplateFirstDefinition(manifest: PlaceholderManifest): TemplateFirstDefinition {
  const relativeChildren = new Map<string, Set<string>>();
  for (const placeholder of manifest.placeholders) {
    if (placeholder.kind !== "SCALAR" || !placeholder.section_key || placeholder.key.includes(".")) continue;
    if (isSystemKey(placeholder.section_key)) continue;
    const children = relativeChildren.get(placeholder.section_key) ?? new Set<string>();
    children.add(placeholder.key);
    relativeChildren.set(placeholder.section_key, children);
  }

  const fields = new Map<string, TemplateFirstField>();
  for (const sectionKey of manifest.section_keys) {
    if (isSystemKey(sectionKey)) continue;
    const relative = [...(relativeChildren.get(sectionKey) ?? [])].sort();
    const children = relative.map((key) => reviewField(`${sectionKey}[].${key}`, "TEXT", undefined, false));
    fields.set(sectionKey, reviewField(sectionKey, children.length ? "ARRAY" : "BOOLEAN", children));
  }

  for (const placeholder of manifest.placeholders) {
    if (placeholder.kind !== "SCALAR" || isSystemKey(placeholder.key)) continue;
    if (placeholder.section_key && !placeholder.key.includes(".")) continue;
    if (!fields.has(placeholder.key)) fields.set(placeholder.key, reviewField(placeholder.key, "TEXT"));
  }

  return {
    version: 1,
    sections: [{
      id: "template_import",
      title: "Imported from DOCX Template",
      description: "Review every generated field before compiling this Form Schema.",
      columns: 2,
      fields: [...fields.values()].sort((left, right) => left.key.localeCompare(right.key)),
    }],
  };
}
