from __future__ import annotations

import html
import re
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCHEMA_PATH = ROOT / "backend" / "prisma" / "schema.prisma"
OUT_DIR = ROOT / "docs" / "architecture" / "database"
MD_PATH = OUT_DIR / "CURRENT_DATABASE_MODEL.md"
DRAWIO_PATH = OUT_DIR / "current-database-model.drawio"

SCALAR_TYPES = {
    "String", "Boolean", "Int", "BigInt", "Float", "Decimal", "DateTime",
    "Json", "Bytes", "Unsupported",
}

DOMAINS = {
    "identity": {
        "title": "Tenant, danh tính, tổ chức và RBAC",
        "color": "#E1D5E7",
        "stroke": "#9673A6",
        "models": [
            "tenants", "users", "departments", "positions",
            "department_support_managers", "roles", "permissions",
            "role_permissions", "user_roles", "license",
            "password_reset_tokens", "refresh_sessions",
        ],
    },
    "documents": {
        "title": "Hồ sơ, văn bản và phân loại",
        "color": "#DAE8FC",
        "stroke": "#6C8EBF",
        "models": [
            "documents", "document_types", "numbering_rules",
            "external_organizations", "document_tags", "document_permissions",
            "document_versions", "document_cc_emails", "document_attachments",
        ],
    },
    "workflow": {
        "title": "Workflow template và Runtime V2",
        "color": "#D5E8D4",
        "stroke": "#82B366",
        "models": [
            "workflows", "workflow_blocks", "workflow_steps",
            "workflow_step_assignments", "workflow_instances",
            "workflow_instance_blocks", "workflow_instance_steps",
            "workflow_instance_participants", "workflow_tasks",
            "document_approvals",
        ],
    },
    "signing": {
        "title": "Ký điện tử, trường ký và USB Token",
        "color": "#FCE5CD",
        "stroke": "#D79B00",
        "models": [
            "sign_requests", "sign_request_comments", "signers",
            "sign_request_fields", "sign_request_field_values",
            "usb_token_signing_sessions",
        ],
    },
    "operations": {
        "title": "Vận hành, audit, notification, webhook và outbox",
        "color": "#FFF2CC",
        "stroke": "#D6B656",
        "models": [
            "audit_logs", "webhooks", "webhook_logs", "notifications",
            "tenant_settings", "outbox_events",
        ],
    },
}


@dataclass
class Field:
    name: str
    prisma_type: str
    attrs: str
    relation_target: str | None = None
    relation_fields: list[str] = field(default_factory=list)
    relation_references: list[str] = field(default_factory=list)
    on_delete: str | None = None

    @property
    def base_type(self) -> str:
        return self.prisma_type.replace("?", "").replace("[]", "")

    @property
    def nullable(self) -> bool:
        return self.prisma_type.endswith("?")

    @property
    def is_list(self) -> bool:
        return self.prisma_type.endswith("[]")


@dataclass
class Model:
    name: str
    fields: list[Field] = field(default_factory=list)
    constraints: list[str] = field(default_factory=list)

    @property
    def scalar_fields(self) -> list[Field]:
        return [f for f in self.fields if f.relation_target is None]

    @property
    def relations(self) -> list[Field]:
        return [f for f in self.fields if f.relation_target is not None]


def extract_blocks(text: str, keyword: str) -> list[tuple[str, list[str]]]:
    lines = text.splitlines()
    blocks: list[tuple[str, list[str]]] = []
    i = 0
    pattern = re.compile(rf"^\s*{keyword}\s+(\w+)\s*\{{")
    while i < len(lines):
        match = pattern.match(lines[i])
        if not match:
            i += 1
            continue
        name = match.group(1)
        body: list[str] = []
        depth = lines[i].count("{") - lines[i].count("}")
        i += 1
        while i < len(lines) and depth > 0:
            depth += lines[i].count("{") - lines[i].count("}")
            if depth > 0:
                body.append(lines[i])
            i += 1
        blocks.append((name, body))
    return blocks


def parse_list_attr(attrs: str, key: str) -> list[str]:
    match = re.search(rf"{key}:\s*\[([^\]]*)\]", attrs)
    if not match:
        return []
    return [item.strip() for item in match.group(1).split(",") if item.strip()]


def parse_constraint_fields(constraint: str) -> list[str]:
    match = re.search(r"@@(?:id|unique|index)\(\[([^\]]*)\]", constraint)
    if not match:
        return []
    return [item.strip() for item in match.group(1).split(",") if item.strip()]


def parse_schema() -> tuple[dict[str, list[str]], dict[str, Model]]:
    text = SCHEMA_PATH.read_text(encoding="utf-8")
    enums: dict[str, list[str]] = {}
    for name, body in extract_blocks(text, "enum"):
        enums[name] = [
            line.strip().split()[0]
            for line in body
            if line.strip() and not line.strip().startswith("//")
        ]

    raw_models = extract_blocks(text, "model")
    model_names = {name for name, _ in raw_models}
    models: dict[str, Model] = {}
    for name, body in raw_models:
        model = Model(name=name)
        for raw in body:
            line = raw.split("//", 1)[0].strip()
            if not line or line.startswith("//"):
                continue
            if line.startswith("@@"):
                model.constraints.append(line)
                continue
            match = re.match(r"^(\w+)\s+([^\s]+)(?:\s+(.*))?$", line)
            if not match:
                continue
            field_name, prisma_type, attrs = match.group(1), match.group(2), match.group(3) or ""
            base_type = prisma_type.replace("?", "").replace("[]", "")
            parsed = Field(field_name, prisma_type, attrs)
            if base_type in model_names:
                parsed.relation_target = base_type
                parsed.relation_fields = parse_list_attr(attrs, "fields")
                parsed.relation_references = parse_list_attr(attrs, "references")
                delete_match = re.search(r"onDelete:\s*(\w+)", attrs)
                parsed.on_delete = delete_match.group(1) if delete_match else None
            model.fields.append(parsed)
        models[name] = model
    return enums, models


def domain_for(model_name: str) -> str:
    for key, domain in DOMAINS.items():
        if model_name in domain["models"]:
            return key
    raise KeyError(f"No domain mapping for {model_name}")


def constraint_keys(model: Model) -> tuple[set[str], set[str]]:
    pk = {f.name for f in model.scalar_fields if "@id" in f.attrs}
    unique = {f.name for f in model.scalar_fields if "@unique" in f.attrs}
    for constraint in model.constraints:
        fields = parse_constraint_fields(constraint)
        if constraint.startswith("@@id"):
            pk.update(fields)
        elif constraint.startswith("@@unique"):
            unique.update(fields)
    return pk, unique


def relation_is_unique(model: Model, relation: Field) -> bool:
    if not relation.relation_fields:
        return False
    wanted = set(relation.relation_fields)
    if len(wanted) == 1:
        local = next((item for item in model.scalar_fields if item.name in wanted), None)
        if local and ("@id" in local.attrs or "@unique" in local.attrs):
            return True
    for constraint in model.constraints:
        if constraint.startswith(("@@id", "@@unique")) and set(parse_constraint_fields(constraint)) == wanted:
            return True
    return False


def md_escape(value: str) -> str:
    return value.replace("|", "\\|").replace("\n", " ")


def mermaid_type(field: Field) -> str:
    value = field.base_type.lower()
    return re.sub(r"[^a-z0-9_]", "_", value)


def relation_cardinality(model: Model, relation: Field) -> tuple[str, str]:
    if relation_is_unique(model, relation):
        child = "o|" if relation.nullable else "||"
    else:
        child = "}o"
    return child, "||"


def render_mermaid(domain_key: str, models: dict[str, Model]) -> str:
    names = set(DOMAINS[domain_key]["models"])
    lines = ["```mermaid", "erDiagram"]
    for name in DOMAINS[domain_key]["models"]:
        model = models[name]
        pk, unique = constraint_keys(model)
        fk_fields = {item for rel in model.relations for item in rel.relation_fields}
        lines.append(f"  {name} {{")
        for item in model.scalar_fields:
            keys = []
            if item.name in pk:
                keys.append("PK")
            if item.name in fk_fields:
                keys.append("FK")
            if item.name in unique and item.name not in pk:
                keys.append("UK")
            suffix = f" {','.join(keys)}" if keys else ""
            lines.append(f"    {mermaid_type(item)} {item.name}{suffix}")
        lines.append("  }")
    seen: set[tuple[str, str, str]] = set()
    for source in names:
        for relation in models[source].relations:
            target = relation.relation_target
            if target not in names or not relation.relation_fields:
                continue
            marker = (source, target, relation.name)
            if marker in seen:
                continue
            seen.add(marker)
            left, right = relation_cardinality(models[source], relation)
            label = ",".join(relation.relation_fields)
            lines.append(f'  {source} {left}--{right} {target} : "{label}"')
    lines.append("```")
    return "\n".join(lines)


def render_markdown(enums: dict[str, list[str]], models: dict[str, Model]) -> str:
    migration_count = len([p for p in (SCHEMA_PATH.parent / "migrations").iterdir() if p.is_dir()])
    lines = [
        "# Mô hình cơ sở dữ liệu hiện tại",
        "",
        f"> Snapshot ngày {date.today().isoformat()} từ `backend/prisma/schema.prisma`: "
        f"**{len(models)} bảng**, **{len(enums)} enum**, **{migration_count} migration**.",
        "",
        "PostgreSQL `public` có thể hiển thị 44 bảng vật lý: 43 bảng nghiệp vụ dưới đây và "
        "bảng metadata `_prisma_migrations` do Prisma quản lý.",
        "",
        "Đây là mô hình **as-is** của ứng dụng, không phải thiết kế đích. Nguồn sự thật là "
        "Prisma schema cộng với chuỗi migration đã áp dụng. File ERD chỉnh sửa được: "
        "[`current-database-model.drawio`](current-database-model.drawio).",
        "",
        "## Quy ước",
        "",
        "- `?` là nullable; `[]` là quan hệ nhiều bản ghi.",
        "- `PK`, `FK`, `UK` lần lượt là khóa chính, khóa ngoại và khóa duy nhất.",
        "- `@relation(fields: [...], references: [...])` mô tả phía giữ khóa ngoại.",
        "- Các cột `String status/type/mode` là miền mở nếu schema không có enum hoặc CHECK constraint tương ứng.",
        "- Quan hệ chỉ có ở Prisma nhưng không có `fields/references` là phía inverse, không giữ FK.",
        "",
        "## Toàn cảnh",
        "",
        "| Domain | Số bảng | Bảng |",
        "| --- | ---: | --- |",
    ]
    for domain in DOMAINS.values():
        model_list = ", ".join(f"`{name}`" for name in domain["models"])
        lines.append(f'| {domain["title"]} | {len(domain["models"])} | {model_list} |')

    lines += [
        "",
        "## Các enum",
        "",
        "| Enum | Giá trị |",
        "| --- | --- |",
    ]
    for enum_name, values in enums.items():
        lines.append(f"| `{enum_name}` | {', '.join(f'`{v}`' for v in values)} |")

    lines += [
        "",
        "## Những điểm kiến trúc cần đọc đúng",
        "",
        "- PostgreSQL là nguồn dữ liệu bền vững. Redis không thay thế workflow/document/signing state.",
        "- Runtime V2 được điều phối bởi `workflow_instances` → `workflow_instance_blocks` → "
        "`workflow_instance_steps` → `workflow_tasks`; participant là snapshot actor của lần chạy.",
        "- `workflow_instances.status`, `current_step_id` và `workflows.approval_mode` vẫn tồn tại để tương thích "
        "luồng cũ; với Runtime V2, `runtime_status` và snapshot block/step/task mới là trạng thái điều phối.",
        "- `workflow_instances.tenant_id` và `outbox_events.tenant_id` hiện còn nullable. Đây là trạng thái "
        "schema hiện tại, không phải khuyến nghị cho dữ liệu Runtime V2 mới.",
        "- Nhiều bảng con của signing/document không có `tenant_id` trực tiếp và đi theo tenant qua parent "
        "(`signers`, field/value, version, attachment, approval, audit). Mọi truy vấn phải tenant-scope parent trước.",
        "- `users.email` đang unique toàn hệ thống, trong khi đa số mã nghiệp vụ dùng unique theo tenant.",
        "- `license` chưa nối FK tới `tenants`; `refresh_sessions.tenant_id` và `outbox_events.tenant_id` cũng "
        "không có Prisma relation tới tenant ở schema hiện tại.",
        "- Các self-FK của `documents` (`root_document_id`, `supersedes_document_id`) và một số FK legacy "
        "chỉ dựa trên ID; service phải giữ invariant không đi chéo tenant.",
        "",
    ]

    for domain_key, domain in DOMAINS.items():
        lines += [
            f'## {domain["title"]}',
            "",
            render_mermaid(domain_key, models),
            "",
        ]
        for model_name in domain["models"]:
            model = models[model_name]
            pk, unique = constraint_keys(model)
            fk_fields = {item for rel in model.relations for item in rel.relation_fields}
            lines += [
                f"### `{model_name}`",
                "",
                "| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |",
                "| --- | --- | :---: | --- | --- |",
            ]
            for item in model.scalar_fields:
                keys = []
                if item.name in pk:
                    keys.append("PK")
                if item.name in fk_fields:
                    keys.append("FK")
                if item.name in unique and item.name not in pk:
                    keys.append("UK")
                attrs = item.attrs or "—"
                lines.append(
                    f"| `{item.name}` | `{item.prisma_type}` | {'Có' if item.nullable else 'Không'} | "
                    f"{', '.join(keys) or '—'} | `{md_escape(attrs)}` |"
                )
            lines += ["", "**Quan hệ**", ""]
            if model.relations:
                lines += [
                    "| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |",
                    "| --- | --- | --- | --- |",
                ]
                for relation in model.relations:
                    if relation.relation_fields:
                        pair = ", ".join(
                            f"`{left}` → `{right}`"
                            for left, right in zip(relation.relation_fields, relation.relation_references)
                        )
                    else:
                        pair = "Phía inverse / collection"
                    delete_rule = f"`{relation.on_delete}`" if relation.on_delete else "—"
                    lines.append(f"| `{relation.name}` | `{relation.prisma_type}` | {pair} | {delete_rule} |")
            else:
                lines.append("Không có Prisma relation.")
            lines += ["", "**Ràng buộc và index cấp bảng**", ""]
            if model.constraints:
                lines.extend(f"- `{md_escape(value)}`" for value in model.constraints)
            else:
                lines.append("- Không khai báo `@@id`, `@@unique` hoặc `@@index` riêng.")
            lines.append("")

    lines += [
        "## Chuỗi dữ liệu nghiệp vụ chính",
        "",
        "1. Văn bản: `tenants` → `documents` → `document_versions`/attachment/tag/permission.",
        "2. Workflow template: `workflows` → `workflow_blocks` → `workflow_steps` → `workflow_step_assignments`.",
        "3. Runtime V2: `workflow_instances` → blocks → steps → participants → tasks.",
        "4. Ký: task → `sign_requests`/`signers`/fields; USB dùng `usb_token_signing_sessions`, kết quả nhập thành `document_versions`.",
        "5. Side effect: transaction ghi `outbox_events`; worker mới gửi notification/webhook hoặc finalize artifact.",
        "",
        "## Cách cập nhật snapshot",
        "",
        "```powershell",
        "python scripts/generate-current-database-model.py",
        "```",
        "",
        "Sau khi schema thay đổi, chạy lại generator và validate file `.drawio` trước khi merge.",
    ]
    return "\n".join(lines) + "\n"


def xml_text(value: str) -> str:
    return html.escape(value, quote=True).replace("\n", "&#xa;")


def mx_cell(cell_id: str, value: str, style: str, x: int, y: int, w: int, h: int, parent: str = "1") -> str:
    return (
        f'<mxCell id="{cell_id}" value="{xml_text(value)}" style="{style}" vertex="1" parent="{parent}">'
        f'<mxGeometry x="{x}" y="{y}" width="{w}" height="{h}" as="geometry"/>'
        f'</mxCell>'
    )


def page_xml(name: str, cells: list[str], width: int, height: int, page_id: str) -> str:
    return (
        f'<diagram id="{page_id}" name="{xml_text(name)}">'
        f'<mxGraphModel dx="1422" dy="794" grid="1" gridSize="10" guides="1" tooltips="1" '
        f'connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="{width}" pageHeight="{height}" '
        f'math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>'
        + "".join(cells)
        + "</root></mxGraphModel></diagram>"
    )


def overview_page(models: dict[str, Model]) -> str:
    cells: list[str] = []
    title_style = "text;html=1;fontSize=24;fontStyle=1;align=left;verticalAlign=middle;strokeColor=none;fillColor=none;"
    cells.append(mx_cell("ov-title", "E-Office — mô hình DB hiện tại (43 bảng / 8 enum)", title_style, 40, 20, 1050, 40))
    positions = [(40, 90), (600, 90), (1160, 90), (320, 610), (880, 610)]
    domain_ids: dict[str, str] = {}
    for index, ((key, domain), (x, y)) in enumerate(zip(DOMAINS.items(), positions), start=1):
        domain_id = f"ov-domain-{index}"
        domain_ids[key] = domain_id
        names = "\n".join(f"• {item}" for item in domain["models"])
        value = f'{domain["title"]}\n\n{names}'
        height = 100 + 24 * len(domain["models"])
        style = (
            "rounded=1;whiteSpace=wrap;html=1;align=left;verticalAlign=top;spacing=14;"
            f'fillColor={domain["color"]};strokeColor={domain["stroke"]};fontSize=14;fontStyle=1;'
        )
        cells.append(mx_cell(domain_id, value, style, x, y, 500, height))
    overview_edges = [
        ("identity", "documents", "actor / tenant"),
        ("identity", "workflow", "assignment / participant"),
        ("documents", "workflow", "document run"),
        ("documents", "signing", "artifact / request"),
        ("workflow", "signing", "active task"),
        ("workflow", "operations", "audit / outbox"),
        ("signing", "operations", "delivery / audit"),
    ]
    for index, (source, target, label) in enumerate(overview_edges, start=1):
        cells.append(
            f'<mxCell id="ov-edge-{index}" value="{xml_text(label)}" '
            'style="edgeStyle=orthogonalEdgeStyle;rounded=1;html=1;endArrow=block;endFill=1;strokeWidth=2;" '
            f'edge="1" parent="1" source="{domain_ids[source]}" target="{domain_ids[target]}">'
            '<mxGeometry relative="1" as="geometry"/></mxCell>'
        )
    note = "Mỗi trang sau là ERD chi tiết theo domain. Đường chéo domain được liệt kê đầy đủ trong tài liệu Markdown."
    cells.append(mx_cell("ov-note", note, "rounded=1;whiteSpace=wrap;html=1;fillColor=#F5F5F5;strokeColor=#666666;fontSize=13;", 40, 1050, 1620, 55))
    return page_xml("01 - Tổng quan domain", cells, 1700, 1150, "overview")


def detailed_page(domain_key: str, models: dict[str, Model], page_number: int) -> str:
    domain = DOMAINS[domain_key]
    names = domain["models"]
    cells: list[str] = []
    cells.append(mx_cell(
        f"{domain_key}-title", domain["title"],
        "text;html=1;fontSize=24;fontStyle=1;align=left;strokeColor=none;fillColor=none;",
        40, 20, 1150, 45,
    ))
    legend = "PK khóa chính · FK khóa ngoại · UK unique · ? nullable · nét đứt: nullable FK"
    cells.append(mx_cell(
        f"{domain_key}-legend", legend,
        f'rounded=1;whiteSpace=wrap;html=1;fillColor={domain["color"]};strokeColor={domain["stroke"]};fontSize=12;',
        40, 70, 1120, 38,
    ))
    columns = 3
    x_positions = [40, 470, 900]
    heights = [140, 140, 140]
    ids: dict[str, str] = {}
    for index, name in enumerate(names, start=1):
        model = models[name]
        pk, unique = constraint_keys(model)
        fk_fields = {item for rel in model.relations for item in rel.relation_fields}
        rows = []
        for item in model.scalar_fields:
            flags = []
            if item.name in pk:
                flags.append("PK")
            if item.name in fk_fields:
                flags.append("FK")
            if item.name in unique and item.name not in pk:
                flags.append("UK")
            flag_text = f"[{','.join(flags)}] " if flags else ""
            null_text = "?" if item.nullable else ""
            rows.append(f"{flag_text}{item.name}: {item.base_type}{null_text}")
        value = f"{name}\n" + "\n".join(rows)
        card_height = 42 + max(1, len(rows)) * 18
        column = min(range(columns), key=lambda idx: heights[idx])
        x, y = x_positions[column], heights[column]
        cell_id = f"{domain_key}-table-{index}"
        ids[name] = cell_id
        style = (
            "rounded=0;whiteSpace=wrap;html=1;align=left;verticalAlign=top;spacingTop=10;spacingLeft=10;"
            f'fillColor={domain["color"]};strokeColor={domain["stroke"]};fontFamily=Courier New;fontSize=11;'
        )
        cells.append(mx_cell(cell_id, value, style, x, y, 390, card_height))
        heights[column] += card_height + 70

    edge_index = 1
    for source in names:
        for relation in models[source].relations:
            target = relation.relation_target
            if target not in ids or not relation.relation_fields:
                continue
            optional = relation.nullable
            style = (
                "edgeStyle=orthogonalEdgeStyle;rounded=1;html=1;jettySize=auto;orthogonalLoop=1;"
                "startArrow=ERmany;startFill=0;endArrow=ERone;endFill=0;"
                f"strokeColor={domain['stroke']};fontSize=10;"
                + ("dashed=1;" if optional else "")
            )
            label = ",".join(relation.relation_fields)
            cells.append(
                f'<mxCell id="{domain_key}-edge-{edge_index}" value="{xml_text(label)}" style="{style}" '
                f'edge="1" parent="1" source="{ids[source]}" target="{ids[target]}">'
                '<mxGeometry relative="1" as="geometry"/></mxCell>'
            )
            edge_index += 1

    cross_relations = []
    local_names = set(names)
    for source in names:
        for relation in models[source].relations:
            if relation.relation_target not in local_names and relation.relation_fields:
                fields = ",".join(relation.relation_fields)
                cross_relations.append(f"{source}.{fields} → {relation.relation_target}")
    note_y = max(heights) + 10
    note_value = "FK chéo domain (chi tiết đầy đủ trong Markdown):\n" + " · ".join(cross_relations or ["Không có"])
    cells.append(mx_cell(
        f"{domain_key}-cross", note_value,
        "rounded=1;whiteSpace=wrap;html=1;align=left;verticalAlign=top;spacing=10;fillColor=#F5F5F5;strokeColor=#666666;fontSize=11;",
        40, note_y, 1250, max(60, 38 + 16 * ((len(note_value) // 150) + 1)),
    ))
    page_height = note_y + 180
    return page_xml(f"0{page_number} - {domain['title']}", cells, 1340, page_height, f"page-{domain_key}")


def render_drawio(models: dict[str, Model]) -> str:
    pages = [overview_page(models)]
    for number, domain_key in enumerate(DOMAINS, start=2):
        pages.append(detailed_page(domain_key, models, number))
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<mxfile host="Electron" modified="2026-08-20T00:00:00.000Z" agent="Codex" version="24.7.17" '
        'type="device" compressed="false">'
        + "".join(pages)
        + "</mxfile>\n"
    )


def main() -> None:
    enums, models = parse_schema()
    mapped = {name for domain in DOMAINS.values() for name in domain["models"]}
    if mapped != set(models):
        raise RuntimeError(f"Domain mapping mismatch. Missing={set(models) - mapped}, extra={mapped - set(models)}")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    MD_PATH.write_text(render_markdown(enums, models), encoding="utf-8")
    DRAWIO_PATH.write_text(render_drawio(models), encoding="utf-8")
    print(f"Generated {MD_PATH.relative_to(ROOT)}")
    print(f"Generated {DRAWIO_PATH.relative_to(ROOT)}")
    print(f"Models={len(models)}, enums={len(enums)}")


if __name__ == "__main__":
    main()
