using System.Security.Cryptography;
using System.IO;

namespace FlowDocker.EOffice.Agent;

public static class AgentFailure
{
    public static string CodeFor(Exception error)
    {
        var message = error.Message.ToLowerInvariant();
        if (message.Contains("session_expired")) return "SESSION_EXPIRED";
        if (message.Contains("token_not_found") || message.Contains("removed") || message.Contains("smart card") || message.Contains("not present")) return "TOKEN_NOT_FOUND";
        if (message.Contains("cancel")) return "PIN_CANCELLED";
        if (message.Contains("pin") && (message.Contains("invalid") || message.Contains("wrong"))) return "PIN_INVALID";
        if (message.Contains("lock")) return "TOKEN_LOCKED";
        if (error is System.ComponentModel.Win32Exception) return "MIDDLEWARE_NOT_FOUND";
        if (error is CryptographicException) return "SIGNING_FAILED";
        if (error is InvalidDataException) return "LOCAL_VALIDATION_FAILED";
        return "SIGNING_FAILED";
    }

    public static string UserMessage(string code) => code switch
    {
        "TOKEN_NOT_FOUND" => "USB Token đã bị rút hoặc không còn khả dụng.",
        "PIN_CANCELLED" => "Đã hủy nhập PIN trong middleware USB Token.",
        "PIN_INVALID" => "PIN USB Token không đúng.",
        "TOKEN_LOCKED" => "USB Token đã bị khóa. Liên hệ nhà cung cấp chứng thư số.",
        "MIDDLEWARE_NOT_FOUND" => "Không tìm thấy hoặc không mở được middleware USB Token.",
        "SESSION_EXPIRED" => "Phiên ký đã hết hạn. Hãy quay lại E-Office để tạo phiên mới.",
        "LOCAL_VALIDATION_FAILED" => "PDF ký số không vượt qua kiểm tra cục bộ.",
        _ => "Lỗi ký số. Kiểm tra USB Token, middleware và chứng thư số rồi thử lại."
    };
}
