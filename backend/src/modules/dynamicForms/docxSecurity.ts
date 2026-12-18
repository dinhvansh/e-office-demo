import yauzl from "yauzl";
import PizZip from "pizzip";
import { ApiError } from "../../core/errors/api-error";

const MAX_DOCX_BYTES = 10 * 1024 * 1024;
const MAX_ENTRIES = 5_000;
const MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
const MAX_COMPRESSION_RATIO = 100;
const MAX_XML_ENTRY_BYTES = 8 * 1024 * 1024;

type ZipEntry = yauzl.Entry;

function openZip(buffer: Buffer): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => yauzl.fromBuffer(buffer, { lazyEntries: true, decodeStrings: true, validateEntrySizes: true }, (error, zip) => error || !zip ? reject(error ?? new Error("Invalid ZIP")) : resolve(zip)));
}

function readEntry(zip: yauzl.ZipFile, entry: ZipEntry): Promise<Buffer> {
  return new Promise((resolve, reject) => zip.openReadStream(entry, (error, stream) => {
    if (error || !stream) return reject(error ?? new Error("Cannot read ZIP entry"));
    const chunks: Buffer[] = []; let size = 0;
    stream.on("data", (chunk: Buffer) => { size += chunk.length; if (size > MAX_XML_ENTRY_BYTES) stream.destroy(new Error("ZIP entry exceeds XML limit")); else chunks.push(chunk); });
    stream.on("error", reject); stream.on("end", () => resolve(Buffer.concat(chunks)));
  }));
}

function safeEntryName(name: string) {
  const normalized = name.replace(/\\/g, "/");
  if (!normalized || normalized.includes("\0") || normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized) || normalized.split("/").some((part) => part === "..")) {
    throw ApiError.badRequest("DOCX contains an unsafe ZIP path", "DOCX_ZIP_PATH_INVALID");
  }
  const lower = normalized.toLowerCase();
  if (lower.includes("vbaproject") || lower.startsWith("word/embeddings/") || lower.startsWith("word/activex/") || /\.(?:exe|dll|com|scr|js|vbs|ps1|bin)$/.test(lower)) {
    throw ApiError.badRequest("DOCX contains an embedded executable, macro or OLE object", "DOCX_ACTIVE_CONTENT_REJECTED");
  }
  return normalized;
}

function decodeXmlText(value: string) {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

export type PlaceholderManifest = {
  syntax: "double-curly-v1";
  placeholders: Array<{ marker: string; key: string; kind: "SCALAR" | "OPEN" | "CLOSE"; section_key?: string }>;
  scalar_keys: string[];
  section_keys: string[];
  source_parts: string[];
};

export type TemplateFieldCatalogEntry = { key: string; type: string };

function isPlaceholderManifest(value: unknown): value is PlaceholderManifest {
  const manifest = value as PlaceholderManifest;
  if (manifest?.syntax !== "double-curly-v1" || !Array.isArray(manifest.placeholders) || manifest.placeholders.length > 1_000 ||
      !Array.isArray(manifest.section_keys) || !Array.isArray(manifest.scalar_keys)) return false;
  const sections = new Set<string>();
  const scalars = new Set<string>();
  const stack: string[] = [];
  for (const item of manifest.placeholders) {
    if (typeof item?.key !== "string" || !item.key || typeof item.marker !== "string") return false;
    if (item.kind === "OPEN") {
      sections.add(item.key);
      stack.push(item.key);
    } else if (item.kind === "CLOSE") {
      if (stack.pop() !== item.key) return false;
    } else if (item.kind === "SCALAR") {
      if (stack[stack.length - 1] !== item.section_key) return false;
      scalars.add(item.key);
    } else return false;
  }
  const matches = (keys: string[], seen: Set<string>) =>
    keys.length === seen.size && keys.every(key => seen.delete(key));
  return !stack.length && matches(manifest.section_keys, sections) && matches(manifest.scalar_keys, scalars);
}

export function validatePinnedDocx(template: {
  placeholder_manifest_json: unknown; binding_config_json: unknown; generation_config_json: unknown;
}, compiledSchema: unknown) {
  const manifest = template.placeholder_manifest_json;
  // Legacy template metadata predates placeholder inspection and defaults to {}.
  if (manifest && typeof manifest === "object" && !Array.isArray(manifest) && !Object.keys(manifest).length) return;
  if (!isPlaceholderManifest(manifest)) {
    throw ApiError.badRequest("Template placeholder manifest is invalid", "DOCX_BINDING_INVALID");
  }
  if (!template.binding_config_json || !template.generation_config_json) {
    throw ApiError.badRequest("The pinned DOCX Template is not ready", "FORM_TEMPLATE_NOT_BOUND");
  }
  const catalog = (compiledSchema as { field_catalog?: TemplateFieldCatalogEntry[] })?.field_catalog;
  validatePlaceholderBindings(manifest, Array.isArray(catalog) ? catalog : []);
}

export function validatePlaceholderBindings(manifest: PlaceholderManifest, fieldCatalog: TemplateFieldCatalogEntry[]) {
  const fields = new Map(fieldCatalog.map((field) => [field.key, field.type]));
  const isSystemField = (key: string) => /^(?:system|creator|document)\./.test(key);
  const unknownScalars = manifest.placeholders.filter((item) => item.kind === "SCALAR").flatMap((item) => {
    if (isSystemField(item.key)) return [];
    // Row values are resolved by the merge engine only within their own loop.
    const relative = item.section_key && fields.get(item.section_key) === "ARRAY" && !item.key.includes(".");
    const rowKey = `${item.section_key}[].${item.key}`;
    // Docxtemplater falls back to the parent scope if the row has no such key.
    const key = relative && fields.has(rowKey) ? rowKey : item.key;
    return fields.has(key) && fields.get(key) !== "ARRAY" ? [] : [key];
  });
  const invalidSections = manifest.section_keys.filter((key) => !fields.has(key) || !["ARRAY", "BOOLEAN"].includes(fields.get(key)!));
  if (unknownScalars.length || invalidSections.length) {
    throw ApiError.badRequest("DOCX placeholders do not match the compiled Form Schema", "DOCX_BINDING_INVALID", {
      unknown_scalars: unknownScalars,
      invalid_sections: invalidSections,
    });
  }
  return { scalar_keys: manifest.scalar_keys, section_keys: manifest.section_keys };
}

export function parsePlaceholderManifest(buffer: Buffer): PlaceholderManifest {
  let zip: PizZip;
  try { zip = new PizZip(buffer); } catch { throw ApiError.badRequest("DOCX ZIP cannot be parsed", "DOCX_ZIP_INVALID"); }
  const partNames = Object.keys(zip.files).filter((name) => /^word\/(?:document|header\d+|footer\d+)\.xml$/i.test(name)).sort();
  if (!partNames.includes("word/document.xml")) throw ApiError.badRequest("DOCX is missing word/document.xml", "DOCX_DOCUMENT_XML_REQUIRED");
  const placeholders: PlaceholderManifest["placeholders"] = [];
  for (const name of partNames) {
    const xml = zip.file(name)?.asText() ?? "";
    // Word splits a single anchor into styled runs. Sections may span paragraphs
    // within a part, but they cannot cross from body to header or footer.
    const stack: string[] = [];
    for (const paragraph of xml.split(/<\/w:p\s*>/)) {
      const text = [...paragraph.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((match) => decodeXmlText(match[1])).join("");
      const remaining = text.replace(/\{\{[^{}]+\}\}/g, "");
      if (remaining.includes("{{") || remaining.includes("}}")) {
        throw ApiError.badRequest("DOCX contains a malformed placeholder", "DOCX_PLACEHOLDER_MALFORMED");
      }
      for (const match of text.matchAll(/\{\{([^{}]+)\}\}/g)) {
        if (placeholders.length >= 1_000) throw ApiError.badRequest("DOCX has too many placeholders", "DOCX_PLACEHOLDER_LIMIT");
        placeholders.push(parseMarker(match, stack));
      }
    }
    if (stack.length) throw ApiError.badRequest(`Unclosed DOCX section: ${stack[stack.length - 1]}`, "DOCX_SECTION_UNBALANCED");
  }
  function parseMarker(match: RegExpMatchArray, stack: string[]) {
    const marker = match[0]; const raw = match[1].trim();
    if (!raw || raw.length > 160) throw ApiError.badRequest("DOCX placeholder is empty or too long", "DOCX_PLACEHOLDER_INVALID");
    const kind = raw.startsWith("#") ? "OPEN" : raw.startsWith("/") ? "CLOSE" : "SCALAR";
    const key = kind === "SCALAR" ? raw : raw.slice(1).trim();
    if (!/^(?:system|creator|document|[a-z][a-z0-9_]*)(?:\.[a-z][a-z0-9_]*)*$/.test(key)) throw ApiError.badRequest(`Invalid DOCX placeholder: ${marker}`, "DOCX_PLACEHOLDER_INVALID");
    const section_key = kind === "SCALAR" ? stack[stack.length - 1] : undefined;
    if (kind === "OPEN") stack.push(key);
    if (kind === "CLOSE" && stack.pop() !== key) throw ApiError.badRequest(`Unbalanced DOCX section: ${marker}`, "DOCX_SECTION_UNBALANCED");
    return { marker, key, kind, ...(section_key ? { section_key } : {}) } as const;
  }
  return {
    syntax: "double-curly-v1",
    placeholders,
    scalar_keys: [...new Set(placeholders.filter((item) => item.kind === "SCALAR").map((item) => item.key))].sort(),
    section_keys: [...new Set(placeholders.filter((item) => item.kind !== "SCALAR").map((item) => item.key))].sort(),
    source_parts: partNames,
  };
}

export async function inspectOfficePackage(buffer: Buffer, kind: "docx" | "xlsx") {
  if (buffer.length === 0 || buffer.length > MAX_DOCX_BYTES) throw ApiError.badRequest("DOCX size is outside the allowed range", "DOCX_SIZE_INVALID");
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) throw ApiError.badRequest("File is not a DOCX ZIP", "DOCX_MAGIC_INVALID");
  const zip = await openZip(buffer).catch(() => { throw ApiError.badRequest("DOCX ZIP is invalid", "DOCX_ZIP_INVALID"); });
  let mainPart = false;
  let count = 0; let total = 0; let hasContentTypes = false; const relationshipEntries: Array<{ entry: ZipEntry; name: string }> = [];
  try {
    await new Promise<void>((resolve, reject) => {
      zip.on("entry", (entry) => {
        try {
          count += 1; if (count > MAX_ENTRIES) throw ApiError.badRequest("DOCX has too many ZIP entries", "DOCX_ZIP_ENTRY_LIMIT");
          const name = safeEntryName(entry.fileName); if (entry.generalPurposeBitFlag & 0x1) throw ApiError.badRequest("Encrypted DOCX entries are not supported", "DOCX_ENCRYPTED_REJECTED");
          total += entry.uncompressedSize; if (total > MAX_UNCOMPRESSED_BYTES) throw ApiError.badRequest("DOCX expands beyond the allowed size", "DOCX_ZIP_BOMB_REJECTED");
          if (entry.compressedSize > 0 && entry.uncompressedSize / entry.compressedSize > MAX_COMPRESSION_RATIO) throw ApiError.badRequest("DOCX compression ratio is unsafe", "DOCX_ZIP_BOMB_REJECTED");
          if (name === (kind === "docx" ? "word/document.xml" : "xl/workbook.xml")) mainPart = true;
          if (/^xl\/(embeddings|activex|externallinks)\//i.test(name)) throw ApiError.badRequest("Active workbook content", "UPLOAD_INVALID");
          if (name === "[Content_Types].xml") hasContentTypes = true;
          if (name.endsWith(".rels")) relationshipEntries.push({ entry, name });
          zip.readEntry();
        } catch (error) { reject(error); }
      });
      zip.on("end", resolve); zip.on("error", (error) => reject(ApiError.badRequest(error.message, "DOCX_ZIP_INVALID"))); zip.readEntry();
    });
    if (!mainPart) throw ApiError.badRequest("Missing Office document part", "DOCX_DOCUMENT_XML_REQUIRED");
    if (!hasContentTypes) throw ApiError.badRequest("DOCX content types are missing", "DOCX_CONTENT_TYPES_REQUIRED");
  } finally { zip.close(); }

  // Re-open because yauzl streams are sequential and the first pass is closed.
  const relationshipZip = await openZip(buffer);
  try {
    await new Promise<void>((resolve, reject) => {
      relationshipZip.on("entry", async (entry) => {
        try {
          const name = safeEntryName(entry.fileName);
          if (name.endsWith(".rels")) {
            const xml = (await readEntry(relationshipZip, entry)).toString("utf8");
            if (/TargetMode\s*=\s*["']External["']/i.test(xml) || /Target\s*=\s*["'](?:https?|file|ftp):/i.test(xml)) throw ApiError.badRequest("DOCX contains an external relationship", "DOCX_EXTERNAL_RELATIONSHIP_REJECTED");
          }
          relationshipZip.readEntry();
        } catch (error) { reject(error); }
      });
      relationshipZip.on("end", resolve); relationshipZip.on("error", (error) => reject(ApiError.badRequest(error.message, "DOCX_ZIP_INVALID"))); relationshipZip.readEntry();
    });
  } finally { relationshipZip.close(); }
  return { entryCount: count, totalUncompressedBytes: total };
}

export async function inspectDocx(buffer: Buffer) {
  return { ...await inspectOfficePackage(buffer, "docx"), placeholderManifest: parsePlaceholderManifest(buffer) };
}
