# Wave 3C · M3.04 · DOCX binding and PDF preview

M3.04 is implemented on the existing Dynamic Forms foundation. DOCX uploads are inspected as bounded Office packages, reject malformed ZIPs, active content, unsafe relationships and invalid placeholders, then persist a verified SHA-256 source artifact. Draft template versions bind against a compiled Form Schema and remain immutable after publication.

Preview generation evaluates the pinned release and canonical data, verifies the stored DOCX hash, renders a watermarked PDF and returns it with `Cache-Control: no-store` and an explicit `X-Artifact-Purpose: PREVIEW` marker. Durable form-instance generation keeps deterministic preview and official keys separate. Official generation requires valid form data, stores a verified PDF hash and exposes `X-Artifact-Purpose: OFFICIAL`. A preview cannot be mistaken for an official artifact by filename, cache state or response metadata.

Acceptance coverage includes invalid DOCX rejection, placeholder and conversion safety, tenant-scoped template binding, deterministic purpose separation, watermarked preview behavior and artifact hash verification. Real LibreOffice conversion remains an environment-level test dependency and is not enabled by default.
