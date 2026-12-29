namespace ZobAgent;

public enum PairResult { Ok, Wrong, Closed }

public class PairingWindow(Func<DateTime> now, Func<int, byte[]> random)
{
    static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(2);
    const int MaxWrong = 5;

    readonly object gate = new();
    byte[]? nonce;
    string expected = "";
    DateTime deadline;
    int wrong;

    public byte[]? Nonce
    {
        get { lock (gate) return IsOpen() ? nonce : null; }
    }

    bool IsOpen() => nonce != null && now() < deadline;

    public string Open(byte[] certDer)
    {
        lock (gate)
        {
            nonce = random(16);
            expected = $"{PairingCode.Compute(certDer, nonce)}-{PairingCode.RandomGroup(random(5))}";
            deadline = now() + Lifetime;
            wrong = 0;
            return expected;
        }
    }

    public PairResult TryPair(string code)
    {
        lock (gate)
        {
            if (!IsOpen()) return PairResult.Closed;
            if (PairingCode.Matches(expected, code)) { CloseLocked(); return PairResult.Ok; }
            if (++wrong >= MaxWrong) CloseLocked();
            return PairResult.Wrong;
        }
    }

    public void Close() { lock (gate) CloseLocked(); }

    void CloseLocked() { nonce = null; expected = ""; }
}
