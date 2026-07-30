using FlowDocker.EOffice.Agent;

namespace FlowDocker.EOffice.Agent.Tests;

public class AgentCompactUiTests
{
    private static string SourceFile(string relativePath)
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null)
        {
            var candidate = Path.Combine(directory.FullName, relativePath);
            if (File.Exists(candidate)) return File.ReadAllText(candidate);
            directory = directory.Parent;
        }
        throw new FileNotFoundException($"Không tìm thấy {relativePath} từ test output.");
    }

    [Fact]
    public void MainWindowUsesCompactResponsiveLayoutWithoutLegacyFieldsets()
    {
        var xaml = SourceFile(Path.Combine("agent", "FlowDocker.EOffice.Agent", "MainWindow.xaml"));

        Assert.Contains("Width=\"700\"", xaml);
        Assert.Contains("Height=\"600\"", xaml);
        Assert.DoesNotContain("<GroupBox", xaml);
        Assert.Contains("CertificateScrollViewer", xaml);
        Assert.Contains("VerticalScrollBarVisibility=\"Auto\"", xaml);
        Assert.Contains("CertificateItem", xaml);
        Assert.Contains("RejectedSection", xaml);
        Assert.Contains("SigningProgressPanel", xaml);
        Assert.Contains("CompletionPanel", xaml);
        Assert.Contains("Làm mới USB Token", xaml);
        Assert.Contains("PIN do Viettel-CA xử lý", xaml);
        Assert.DoesNotContain("<PasswordBox", xaml);
    }

    [Fact]
    public void CertificateRowsKeepTechnicalValuesInsideExpandableDetails()
    {
        var xaml = SourceFile(Path.Combine("agent", "FlowDocker.EOffice.Agent", "MainWindow.xaml"));

        Assert.Contains("<Expander", xaml);
        Assert.Contains("DisplayName", xaml);
        Assert.Contains("IssuerName", xaml);
        Assert.Contains("ExpiryDate", xaml);
        Assert.Contains("ShortSerial", xaml);
        Assert.Contains("ShortThumbprint", xaml);
        Assert.Contains("CopyCertificateValue_Click", xaml);
        Assert.DoesNotContain("<Run Text=\"{Binding IssuerName}\"", xaml);
        Assert.Contains("<Run Text=\"{Binding IssuerName, Mode=OneWay}\"", xaml);
        Assert.Contains("<Run Text=\"{Binding ExpirySummary, Mode=OneWay}\"", xaml);
    }

    [Fact]
    public async Task SlowMiddlewareTimesOutWithoutStartingOverlappingInventoryReads()
    {
        var release = new TaskCompletionSource();
        var calls = 0;
        var loader = new CertificateInventoryLoader(() =>
        {
            Interlocked.Increment(ref calls);
            release.Task.GetAwaiter().GetResult();
            return new CertificateInventory([], [], 0);
        });

        await Assert.ThrowsAsync<TimeoutException>(() =>
            loader.LoadAsync(TimeSpan.FromMilliseconds(25)));
        await Assert.ThrowsAsync<TimeoutException>(() =>
            loader.LoadAsync(TimeSpan.FromMilliseconds(25)));

        Assert.True(loader.IsLoading);
        Assert.Equal(1, calls);

        release.SetResult();
        var result = await loader.LoadAsync(TimeSpan.FromSeconds(1));
        Assert.Equal(0, result.EnumeratedCount);
        Assert.False(loader.IsLoading);
    }

    [Theory]
    [InlineData(CertificateRejectionCode.Expired, "Hết hạn")]
    [InlineData(CertificateRejectionCode.NotYetValid, "Chưa hiệu lực")]
    [InlineData(CertificateRejectionCode.PrivateKeyNotFound, "Thiếu khóa bí mật")]
    [InlineData(CertificateRejectionCode.KeyUsageInvalid, "Sai mục đích sử dụng")]
    [InlineData(CertificateRejectionCode.ProviderUnavailable, "Provider không khả dụng")]
    public void RejectedCertificateUsesConciseStatusLabels(string code, string expected)
    {
        var certificate = new RejectedCertificate(
            "Chủ thể",
            "CN=Viettel-CA SHA2, O=Viettel Group",
            "01/01/2024 – 01/01/2026",
            "1234567890ABCDEF",
            "ABCDEF1234567890",
            [code]);

        Assert.Equal(expected, certificate.StatusLabel);
        Assert.Equal("Viettel-CA SHA2", certificate.IssuerName);
        Assert.Contains("01/01/2026", certificate.ExpirySummary);
        Assert.Contains('…', certificate.ShortSerial);
        Assert.Contains('…', certificate.ShortThumbprint);
    }
}
