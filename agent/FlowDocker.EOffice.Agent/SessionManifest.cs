using System.Text.Json;
using System.Text.RegularExpressions;
using System.IO;

namespace FlowDocker.EOffice.Agent;
public sealed record SignatureMetadata(string? Reason, string? Location);
public sealed record SessionManifest(string SessionId, string DocumentName, string SourceSha256, long SourceSizeBytes, DateTimeOffset ExpiresAt, SignatureField Field, JsonElement Appearance)
{
  public SignatureMetadata Metadata { get; init; } = new(null, null);
}
public sealed record SignatureField(int FieldId, int PageNumber, double X, double Y, double Width, double Height, double PageWidth, double PageHeight, int PageRotation, string CoordinateSystem);
public static class ManifestParser {
  public static SessionManifest Parse(JsonElement data, string expectedSession, int maxPdfBytes) {
    string Text(string name) => data.GetProperty(name).GetString() ?? throw new InvalidDataException($"Manifest thiếu {name}.");
    if (Text("protocolVersion") != "1" || Text("sessionId") != expectedSession) throw new InvalidDataException("Manifest protocol/session không hợp lệ.");
    var hash = Text("sourceSha256").ToLowerInvariant(); var size = data.GetProperty("sourceSizeBytes").GetInt64();
    if (!Regex.IsMatch(hash, "^[a-f0-9]{64}$") || size is <= 0 or > 26214400 || size > maxPdfBytes) throw new InvalidDataException("Manifest source không hợp lệ.");
    var f = data.GetProperty("field");
    var field = new SignatureField(f.GetProperty("fieldId").GetInt32(), f.GetProperty("pageNumber").GetInt32(), f.GetProperty("x").GetDouble(), f.GetProperty("y").GetDouble(), f.GetProperty("width").GetDouble(), f.GetProperty("height").GetDouble(), f.GetProperty("pageWidth").GetDouble(), f.GetProperty("pageHeight").GetDouble(), f.GetProperty("pageRotation").GetInt32(), f.GetProperty("coordinateSystem").GetString() ?? "");
    if (field.PageNumber < 1 || field.Width <= 0 || field.Height <= 0 || field.PageWidth <= 0 || field.PageHeight <= 0 || field.X < 0 || field.Y < 0 || field.X + field.Width > 1 || field.Y + field.Height > 1 || !new[] { 0, 90, 180, 270 }.Contains(field.PageRotation) || field.CoordinateSystem != "normalized_top_left_v1") throw new InvalidDataException("Field ký trong manifest không hợp lệ.");
    var appearance = data.TryGetProperty("appearance", out var value) ? value.Clone() : default;
    var metadata = data.TryGetProperty("signatureMetadata", out var metadataValue) && metadataValue.ValueKind == JsonValueKind.Object
      ? new SignatureMetadata(MetadataText(metadataValue, "reason"), MetadataText(metadataValue, "location"))
      : new SignatureMetadata(null, null);
    return new SessionManifest(expectedSession, Text("documentName"), hash, size, data.GetProperty("expiresAt").GetDateTimeOffset(), field, appearance) { Metadata = metadata };
  }

  private static string? MetadataText(JsonElement metadata, string name) {
    if (!metadata.TryGetProperty(name, out var value) || value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined) return null;
    if (value.ValueKind != JsonValueKind.String) throw new InvalidDataException($"Signature metadata {name} không hợp lệ.");
    var text = value.GetString()?.Trim();
    if (string.IsNullOrEmpty(text)) return null;
    if (text.Length > 200 || text.Any(char.IsControl)) throw new InvalidDataException($"Signature metadata {name} không hợp lệ.");
    return text;
  }
}
public sealed record PdfVisualBox(int Page, float XFromLeft, float YFromTop, float Width, float Height, int PageRotation);
public static class CoordinateMapper {
  public static PdfVisualBox ToDss(SignatureField f) {
    if (f.CoordinateSystem != "normalized_top_left_v1") throw new InvalidDataException("Coordinate system không hỗ trợ.");
    return new PdfVisualBox(f.PageNumber, (float)(f.X * f.PageWidth), (float)(f.Y * f.PageHeight), (float)(f.Width * f.PageWidth), (float)(f.Height * f.PageHeight), f.PageRotation);
  }
}
