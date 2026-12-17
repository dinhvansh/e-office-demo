const PizZip = require("pizzip");
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");

function templateDocx(template) {
  const zip = new PizZip();
  zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const body = [];
  function paragraph(text, size = 22, color = "26344E", emphasis = false) {
    const safe = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    body.push('<w:p><w:pPr><w:spacing w:after="150" w:line="300" w:lineRule="auto"/></w:pPr><w:r><w:rPr>' +
      '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>' + (emphasis ? "<w:b/>" : "") +
      '<w:color w:val="' + color + '"/><w:sz w:val="' + size + '"/></w:rPr><w:t>' + safe + '</w:t></w:r></w:p>');
  }
  paragraph("E-OFFICE    /    MINH HỌA", 19, "137C82", true);
  paragraph(template.name, 36, "183354", true);
  for (const section of template.form.sections) {
    for (const field of section.fields) {
      if (field.type === "ARRAY") {
        paragraph(field.label, 24, "137C82", true);
        paragraph("{{#" + field.key + "}}");
        paragraph(field.children.map(child => child.label + "  {{" + child.key.split("[].")[1] + "}}").join("    ·    "));
        paragraph("{{/" + field.key + "}}");
      } else {
        const total = field.key.endsWith(".total");
        paragraph(field.label + "    {{" + field.key + "}}", total ? 26 : 22, total ? "137C82" : "26344E", total);
      }
    }
  }
  zip.file("word/document.xml", '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    body.join("") + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1240" w:right="1240" w:bottom="1240" w:left="1240"/></w:sectPr></w:body></w:document>');
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}

module.exports = { templateDocx };
if (require.main === module) {
  const directory = process.argv[2];
  if (!directory) throw new Error("Provide an existing output directory");
  for (const code of ["payment_request", "travel_expense", "purchase_request"]) {
    const template = require("./" + code + ".json");
    writeFileSync(join(directory, code + ".docx"), templateDocx(template), { flag: "wx" });
  }
}
