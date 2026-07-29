namespace FlowDocker.EOffice.Agent;

public static class AgentUiState
{
    public static bool ShouldAutoStartSigning(bool launchedFromSigningUri, int certificateCount, bool isSigning) =>
        launchedFromSigningUri && certificateCount == 1 && !isSigning;

    public static string? CertificateRefreshMessage(int previousCount, int currentCount, bool userInitiated)
    {
        if (currentCount == 0)
            return previousCount > 0
                ? "USB Token đã bị rút hoặc không còn chứng thư số hợp lệ."
                : "Không tìm thấy USB Token hoặc chứng thư số hợp lệ. Hãy cắm token, mở middleware nhà cung cấp rồi làm mới.";

        if (!userInitiated && previousCount > 0) return null;
        return currentCount == 1
            ? "Đã tự chọn chứng thư số hợp lệ."
            : "Chọn một chứng thư số hợp lệ để ký.";
    }
}
