using System.Security.Cryptography;
using ZobAgent;

namespace ZobAgent.Tests;

public class PairingTests
{
    static readonly byte[] Cert = "cert"u8.ToArray();

    static PairingWindow Window(Func<DateTime> now) => new(now, n => RandomNumberGenerator.GetBytes(n));

    static string TempFile() => Path.Combine(Path.GetTempPath(), "zob-test-" + Guid.NewGuid().ToString("N"), "devices.json");

    [Fact]
    public void CodeMatchesSharedVector() =>
        Assert.Equal("JEVVE-GNDPL", PairingCode.Compute(Cert, "nonce"u8.ToArray()));

    [Fact]
    public void MatchesIgnoresCaseDashAndSpaces()
    {
        Assert.True(PairingCode.Matches("JEVVE-GNDPL", "jevve gndpl"));
        Assert.True(PairingCode.Matches("JEVVE-GNDPL", "JEVVEGNDPL"));
        Assert.False(PairingCode.Matches("JEVVE-GNDPL", "JEVVE-GNDPM"));
    }

    [Fact]
    public void CodeIsTheCertificatePartThenARandomGroup()
    {
        var w = Window(() => DateTime.UtcNow);
        var code = w.Open(Cert);
        Assert.Matches("^[A-Z2-7]{5}-[A-Z2-7]{5}-[A-Z2-7]{5}$", code);
        Assert.StartsWith(PairingCode.Compute(Cert, w.Nonce!) + "-", code);
        Assert.Equal("AB7A7", PairingCode.RandomGroup([0, 1, 31, 32, 255]));
        // Same certificate and nonce: only the last group differs.
        byte fill = 0;
        var fixedNonce = new PairingWindow(() => DateTime.UtcNow, n => n == 16 ? new byte[16] : Enumerable.Repeat(fill++, n).ToArray());
        var (a, b) = (fixedNonce.Open(Cert), fixedNonce.Open(Cert));
        Assert.Equal(a[..12], b[..12]);
        Assert.EndsWith("-AAAAA", a);
        Assert.EndsWith("-BBBBB", b);
    }

    [Fact]
    public void WindowExpiresAfterTwoMinutes()
    {
        var t = DateTime.UtcNow;
        var w = Window(() => t);
        var code = w.Open(Cert);
        Assert.NotNull(w.Nonce);
        t = t.AddMinutes(2).AddSeconds(1);
        Assert.Null(w.Nonce);
        Assert.Equal(PairResult.Closed, w.TryPair(code));
    }

    [Fact]
    public void FiveWrongCodesClose()
    {
        var w = Window(() => DateTime.UtcNow);
        var code = w.Open(Cert);
        for (var i = 0; i < 5; i++) Assert.Equal(PairResult.Wrong, w.TryPair("AAAAA-AAAAA"));
        Assert.Null(w.Nonce);
        Assert.Equal(PairResult.Closed, w.TryPair(code));
    }

    [Fact]
    public void RightCodeClosesWindow()
    {
        var w = Window(() => DateTime.UtcNow);
        var code = w.Open(Cert);
        Assert.Equal(PairResult.Ok, w.TryPair(code));
        Assert.Equal(PairResult.Closed, w.TryPair(code));
    }

    [Fact]
    public void TokenStoredOnlyHashed()
    {
        var path = TempFile();
        var store = new DeviceStore(path);
        var token = store.Add("Tablet");
        Assert.DoesNotContain(token, File.ReadAllText(path));
        Assert.Equal("Tablet", store.NameFor(token));
        Assert.Equal("Tablet", Assert.Single(store.List()).Name);
        Assert.Equal(16, store.List()[0].Id.Length);
    }

    [Fact]
    public void RevokedTokenRefused()
    {
        var store = new DeviceStore(TempFile());
        var token = store.Add("Tablet");
        store.Revoke(store.List()[0].Id);
        Assert.Null(store.NameFor(token));
        var t2 = store.Add("Other");
        store.Clear();
        Assert.Null(store.NameFor(t2));
        Assert.Empty(store.List());
    }

    [Fact]
    public void UnknownBearerIsNull()
    {
        var store = new DeviceStore(TempFile());
        store.Add("Tablet");
        Assert.Null(store.NameFor("nope"));
        Assert.Null(store.NameFor(null));
        Assert.Null(store.NameFor(""));
    }

    [Fact]
    public void CorruptStoreKeptAside()
    {
        var path = TempFile();
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, "not json{");
        var store = new DeviceStore(path);
        var token = store.Add("Tablet");
        Assert.Equal("not json{", File.ReadAllText(path + ".bad"));
        Assert.Equal("Tablet", store.NameFor(token));
    }
}
