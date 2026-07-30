using System.Security.Cryptography;
using System.IO;

namespace FlowDocker.EOffice.Agent;

public static class AgentFailure
{
    public static string CodeFor(Exception error)
    {
        var message = error.Message.ToLowerInvariant();
        if (message.Contains("session_expired")) return "SESSION_EXPIRED";
        if (message.Contains("result_upload_failed") || message.Contains("upload kết quả")) return "RESULT_UPLOAD_FAILED";
        if (message.Contains("certificate_not_found")) return "CERTIFICATE_NOT_FOUND";
        if (message.Contains("certificate_expired")) return "CERTIFICATE_EXPIRED";
        if (message.Contains("private_key_not_found")) return "PRIVATE_KEY_NOT_FOUND";
        if (message.Contains("key_usage_invalid")) return "KEY_USAGE_INVALID";
        if (message.Contains("provider_unavailable")) return "PROVIDER_UNAVAILABLE";
        if (message.Contains("removed")) return "TOKEN_REMOVED";
        if (message.Contains("token_not_found") || message.Contains("smart card") || message.Contains("not present")) return "TOKEN_NOT_FOUND";
        if (message.Contains("cancel")) return "PIN_CANCELLED";
        if (message.Contains("pin") && (message.Contains("invalid") || message.Contains("wrong"))) return "PIN_INVALID";
        if (message.Contains("lock")) return "TOKEN_LOCKED";
        if (message.Contains("timeout") || message.Contains("timed out")) return "MIDDLEWARE_TIMEOUT";
        if (error is System.ComponentModel.Win32Exception) return "MIDDLEWARE_NOT_FOUND";
        if (error is CryptographicException) return "PRIVATE_KEY_OPERATION_FAILED";
        if (error is InvalidDataException) return "LOCAL_VALIDATION_FAILED";
        return "SIGNING_FAILED";
    }

    public static string UserMessage(string code) => code switch
    {
        "TOKEN_NOT_FOUND" => "USB Token đã bị rút hoặc không còn khả dụng.",
        "TOKEN_REMOVED" => "USB Token đã bị rút trong khi ký.",
        "PIN_CANCELLED" => "Đã hủy nhập PIN trong middleware USB Token.",
        "PIN_INVALID" => "PIN USB Token không đúng.",
        "TOKEN_LOCKED" => "USB Token đã bị khóa. Liên hệ nhà cung cấp chứng thư số.",
        "MIDDLEWARE_NOT_FOUND" => "Không tìm thấy hoặc không mở được middleware USB Token.",
        "MIDDLEWARE_TIMEOUT" => "Middleware USB Token không phản hồi.",
        "CERTIFICATE_NOT_FOUND" => "Không tìm thấy chứng thư số phù hợp trên USB Token.",
        "CERTIFICATE_EXPIRED" => "Chứng thư số đã hết hạn.",
        "PRIVATE_KEY_NOT_FOUND" => "Chứng thư số không có khóa bí mật để ký.",
        "KEY_USAGE_INVALID" => "Chứng thư số không hỗ trợ mục đích Digital Signature.",
        "PROVIDER_UNAVAILABLE" => "Không thể truy cập provider của USB Token.",
        "RESULT_UPLOAD_FAILED" => "PDF đã ký nhưng chưa gửi được về E-Office. Không ký lại cho đến khi kiểm tra trạng thái tài liệu.",
        "PRIVATE_KEY_OPERATION_FAILED" => "Không thể thực hiện thao tác ký bằng khóa bí mật trên USB Token.",
        "SESSION_EXPIRED" => "Phiên ký đã hết hạn. Hãy quay lại E-Office để tạo phiên mới.",
        "LOCAL_VALIDATION_FAILED" => "PDF ký số không vượt qua kiểm tra cục bộ.",
        _ => "Lỗi ký số. Kiểm tra USB Token, middleware và chứng thư số rồi thử lại."
    };
}
