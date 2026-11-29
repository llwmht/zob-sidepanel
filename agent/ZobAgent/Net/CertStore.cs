using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace ZobAgent;

public static class CertStore
{
    static string FileIn(string dir) => Path.Combine(dir, "lan-cert.dpapi");

    // PFX (cert + key) protected with DPAPI CurrentUser; same cert on every run until Reset.
    public static X509Certificate2 LoadOrCreate(string dir)
    {
        var file = FileIn(dir);
        if (File.Exists(file))
        {
            try { return Load(ProtectedData.Unprotect(File.ReadAllBytes(file), null, DataProtectionScope.CurrentUser)); }
            catch (CryptographicException) { File.Move(file, file + ".bad", true); }
        }
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var req = new CertificateRequest("CN=zob-sidepanel-agent", key, HashAlgorithmName.SHA256);
        req.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension([new Oid("1.3.6.1.5.5.7.3.1")], false));
        using var self = req.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddYears(20));
        var pfx = self.Export(X509ContentType.Pfx);
        Directory.CreateDirectory(dir);
        File.WriteAllBytes(file, ProtectedData.Protect(pfx, null, DataProtectionScope.CurrentUser));
        return Load(pfx); // reload from PFX: SChannel cannot use the ephemeral key of a freshly created cert
    }

    static X509Certificate2 Load(byte[] pfx) =>
        X509CertificateLoader.LoadPkcs12(pfx, null, X509KeyStorageFlags.Exportable);

    public static void Reset(string dir) => File.Delete(FileIn(dir));
}
