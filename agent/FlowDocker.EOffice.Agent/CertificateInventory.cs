using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace FlowDocker.EOffice.Agent;

public static class CertificateRejectionCode
{
    public const string Expired = "CERTIFICATE_EXPIRED";
    public const string NotYetValid = "CERTIFICATE_NOT_YET_VALID";
    public const string PrivateKeyNotFound = "PRIVATE_KEY_NOT_FOUND";
    public const string KeyUsageInvalid = "KEY_USAGE_INVALID";
    public const string DevelopmentCertificateBlocked = "DEVELOPMENT_CERTIFICATE_BLOCKED";
    public const string ProviderUnavailable = "PROVIDER_UNAVAILABLE";
}

public sealed record CertificateFacts(
    DateTime NotBefore,
    DateTime NotAfter,
    bool HasPrivateKey,
    bool SupportsDigitalSignature,
    bool IsDevelopment,
    bool ProviderAvailable);

public static class CertificateClassifier
{
    public static IReadOnlyList<string> RejectionReasons(CertificateFacts facts, DateTime now, bool allowDevelopment)
    {
        var reasons = new List<string>();
        if (facts.NotAfter < now) reasons.Add(CertificateRejectionCode.Expired);
        if (facts.NotBefore > now) reasons.Add(CertificateRejectionCode.NotYetValid);
        if (!facts.HasPrivateKey) reasons.Add(CertificateRejectionCode.PrivateKeyNotFound);
        if (!facts.SupportsDigitalSignature) reasons.Add(CertificateRejectionCode.KeyUsageInvalid);
        if (facts.IsDevelopment && !allowDevelopment) reasons.Add(CertificateRejectionCode.DevelopmentCertificateBlocked);
        if (facts.HasPrivateKey && !facts.ProviderAvailable) reasons.Add(CertificateRejectionCode.ProviderUnavailable);
        return reasons;
    }
}

public sealed record RejectedCertificate(
    string Subject,
    string Issuer,
    string Validity,
    string Serial,
    string Thumbprint,
    IReadOnlyList<string> ReasonCodes)
{
    public string ReasonText => string.Join(" ", ReasonCodes.Select(CertificateRejectionMessage.For));
    public string IssuerName => DistinguishedNamePart(Issuer, "CN") ?? Issuer;
    public string ExpirySummary =>
        $"{StatusLabel} {Validity.Split('–', StringSplitOptions.TrimEntries).LastOrDefault()}".Trim();
    public string StatusLabel => ReasonCodes.FirstOrDefault() switch
    {
        CertificateRejectionCode.Expired => "Hết hạn",
        CertificateRejectionCode.NotYetValid => "Chưa hiệu lực",
        CertificateRejectionCode.PrivateKeyNotFound => "Thiếu khóa bí mật",
        CertificateRejectionCode.KeyUsageInvalid => "Sai mục đích sử dụng",
        CertificateRejectionCode.DevelopmentCertificateBlocked => "Chứng thư phát triển",
        CertificateRejectionCode.ProviderUnavailable => "Provider không khả dụng",
        _ => "Không hợp lệ"
    };
    public string ShortSerial => Compact(Serial);
    public string ShortThumbprint => Compact(Thumbprint);

    private static string? DistinguishedNamePart(string distinguishedName, string key) =>
        distinguishedName.Split(',')
            .Select(value => value.Trim())
            .FirstOrDefault(value => value.StartsWith($"{key}=", StringComparison.OrdinalIgnoreCase))?[(key.Length + 1)..];

    private static string Compact(string value) =>
        value.Length <= 12 ? value : $"{value[..4]}…{value[^5..]}";
}

public static class CertificateRejectionMessage
{
    public static string For(string code) => code switch
    {
        CertificateRejectionCode.Expired => "Chứng thư số đã hết hạn.",
        CertificateRejectionCode.NotYetValid => "Chứng thư số chưa có hiệu lực.",
        CertificateRejectionCode.PrivateKeyNotFound => "Chứng thư số không có khóa bí mật.",
        CertificateRejectionCode.KeyUsageInvalid => "Chứng thư số không hỗ trợ Digital Signature.",
        CertificateRejectionCode.DevelopmentCertificateBlocked => "Chứng thư phát triển/localhost không được phép.",
        CertificateRejectionCode.ProviderUnavailable => "Không thể truy cập nhà cung cấp khóa ký.",
        _ => "Chứng thư số không sử dụng được."
    };
}

public sealed record CertificateInventory(
    IReadOnlyList<SigningCertificate> Valid,
    IReadOnlyList<RejectedCertificate> Rejected,
    int EnumeratedCount);

public sealed class CertificateInventoryLoader
{
    private readonly object _gate = new();
    private readonly Func<CertificateInventory> _load;
    private Task<CertificateInventory>? _current;

    public CertificateInventoryLoader(Func<CertificateInventory> load)
    {
        _load = load;
    }

    public bool IsLoading
    {
        get
        {
            lock (_gate) return _current is { IsCompleted: false };
        }
    }

    public async Task<CertificateInventory> LoadAsync(
        TimeSpan timeout,
        CancellationToken cancellationToken = default)
    {
        Task<CertificateInventory> operation;
        lock (_gate)
        {
            operation = _current ??= Task.Run(_load, CancellationToken.None);
        }

        try
        {
            return await operation.WaitAsync(timeout, cancellationToken);
        }
        finally
        {
            if (operation.IsCompleted)
            {
                lock (_gate)
                {
                    if (ReferenceEquals(_current, operation)) _current = null;
                }
            }
        }
    }
}

public enum BackgroundCertificateDecision
{
    NoCertificate,
    AllInvalid,
    AutoStart,
    SelectCertificate
}

public static class BackgroundSigningPolicy
{
    public static BackgroundCertificateDecision Decide(int enumeratedCount, int validCount)
    {
        if (enumeratedCount == 0) return BackgroundCertificateDecision.NoCertificate;
        if (validCount == 0) return BackgroundCertificateDecision.AllInvalid;
        return validCount == 1
            ? BackgroundCertificateDecision.AutoStart
            : BackgroundCertificateDecision.SelectCertificate;
    }
}

public sealed class CertificateStore
{
    public CertificateInventory GetInventory()
    {
        using var store = new X509Store(StoreName.My, StoreLocation.CurrentUser);
        store.Open(OpenFlags.ReadOnly | OpenFlags.OpenExistingOnly);
        var allowDevelopment = string.Equals(
            Environment.GetEnvironmentVariable("EOFFICE_AGENT_ALLOW_DEVELOPMENT_CERTIFICATES"),
            "true",
            StringComparison.OrdinalIgnoreCase);
        var valid = new List<SigningCertificate>();
        var rejected = new List<RejectedCertificate>();
        foreach (var certificate in store.Certificates.Cast<X509Certificate2>())
        {
            var supportsDigitalSignature = certificate.Extensions
                .OfType<X509KeyUsageExtension>()
                .Any(extension => extension.KeyUsages.HasFlag(X509KeyUsageFlags.DigitalSignature));
            var isDevelopment = IsDevelopment(certificate);
            var described = Describe(certificate);
            var facts = new CertificateFacts(
                certificate.NotBefore,
                certificate.NotAfter,
                certificate.HasPrivateKey,
                supportsDigitalSignature,
                isDevelopment,
                described is not null);
            var reasons = CertificateClassifier.RejectionReasons(facts, DateTime.Now, allowDevelopment);
            if (reasons.Count == 0 && described is not null)
            {
                valid.Add(described);
                continue;
            }
            rejected.Add(new RejectedCertificate(
                certificate.GetNameInfo(X509NameType.SimpleName, false),
                certificate.Issuer,
                $"{certificate.NotBefore:dd/MM/yyyy} – {certificate.NotAfter:dd/MM/yyyy}",
                certificate.SerialNumber,
                certificate.Thumbprint ?? "—",
                reasons));
        }
        return new CertificateInventory(valid, rejected, store.Certificates.Count);
    }

    private static bool IsDevelopment(X509Certificate2 certificate)
    {
        var subject = certificate.GetNameInfo(X509NameType.SimpleName, false);
        return subject.Contains("localhost", StringComparison.OrdinalIgnoreCase) ||
               certificate.Issuer.Contains("localhost", StringComparison.OrdinalIgnoreCase);
    }

    private static SigningCertificate? Describe(X509Certificate2 certificate)
    {
        if (!certificate.HasPrivateKey) return null;
        try
        {
            string provider;
            string algorithm;
            using var rsa = certificate.GetRSAPrivateKey();
            if (rsa is RSACng rsaCng)
            {
                provider = "CNG: " + (rsaCng.Key.Provider?.Provider ?? "unknown");
                algorithm = $"RSA {rsa.KeySize}";
            }
            else if (rsa is RSACryptoServiceProvider rsaCsp)
            {
                provider = "CSP: " + (rsaCsp.CspKeyContainerInfo.ProviderName ?? "unknown");
                algorithm = $"RSA {rsa.KeySize}";
            }
            else
            {
                using var ecdsa = certificate.GetECDsaPrivateKey();
                if (ecdsa is not ECDsaCng ecdsaCng) return null;
                provider = "CNG: " + (ecdsaCng.Key.Provider?.Provider ?? "unknown");
                algorithm = $"ECDSA {ecdsa.KeySize}";
            }
            return new SigningCertificate(certificate, provider, algorithm);
        }
        catch (CryptographicException)
        {
            return null;
        }
    }
}
