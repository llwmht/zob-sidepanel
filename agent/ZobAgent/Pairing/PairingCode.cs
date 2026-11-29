using System.Security.Cryptography;
using System.Text;

namespace ZobAgent;

public static class PairingCode
{
    const string Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    // RFC 4648 base32 of SHA-256(certDer || nonce), first 10 chars, shown XXXXX-XXXXX.
    public static string Compute(byte[] certDer, byte[] nonce)
    {
        var hash = SHA256.HashData([.. certDer, .. nonce]);
        var sb = new StringBuilder(11);
        for (var i = 0; i < 10; i++)
        {
            var bit = i * 5; // 5 bits per char, read across byte boundaries
            var v = (hash[bit / 8] << 8 | hash[bit / 8 + 1]) >> (11 - bit % 8) & 31;
            sb.Append(Alphabet[v]);
            if (i == 4) sb.Append('-');
        }
        return sb.ToString();
    }

    static string Normalize(string s) => s.Replace("-", "").Replace(" ", "").ToUpperInvariant();

    public static bool Matches(string expected, string typed) =>
        CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(Normalize(expected)), Encoding.ASCII.GetBytes(Normalize(typed)));
}
