namespace ZobAgent.Tests;

public class TokenCounterTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("zob-tokens-").FullName;
    DateTime now = new(2026, 11, 30, 12, 0, 0, DateTimeKind.Utc);

    public void Dispose()
    {
        try { Directory.Delete(dir, true); } catch (IOException) { }
    }

    string Put(string name, string text, bool append = false)
    {
        var f = Path.Combine(dir, "C--proj", name);
        Directory.CreateDirectory(Path.GetDirectoryName(f)!);
        if (append) File.AppendAllText(f, text); else File.WriteAllText(f, text);
        File.SetLastWriteTimeUtc(f, now);
        return f;
    }

    static string Line(string id, DateTime at, int input) =>
        $$"""{"type":"assistant","timestamp":"{{at:o}}","message":{"id":"{{id}}","usage":{"input_tokens":{{input}},"output_tokens":0""" + "}}}";

    void Later() => now = now.AddSeconds(61);

    [Fact]
    public void TokensSumWindowsAndSkipCacheReads()
    {
        foreach (var s in new[] { "session-a.jsonl", "session-b.jsonl" })
            Put(s, File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "samples", s)));
        Assert.Equal((66L, 666L), new TokenCounter(dir, () => now).Totals());
    }

    [Fact]
    public void TokensMessageIdCountedOnce()
    {
        Put("a.jsonl", Line("m1", now, 5) + "\n" + Line("m1", now, 5) + "\n");
        Put("b.jsonl", Line("m1", now, 5) + "\n");
        Assert.Equal((5L, 5L), new TokenCounter(dir, () => now).Totals());
    }

    [Fact]
    public void TokensReadOnlyAppendedBytes()
    {
        var first = Line("m1", now, 10) + "\n";
        var f = Put("a.jsonl", first);
        var c = new TokenCounter(dir, () => now);
        Assert.Equal((10L, 10L), c.Totals());

        var m3 = Line("m3", now, 40);
        Put("a.jsonl", Line("m2", now, 20) + "\n" + m3[..30], append: true);
        Assert.Equal((10L, 10L), c.Totals()); // cached for 60 s
        Later();
        Assert.Equal((30L, 30L), c.Totals()); // the partial line waits

        Put("a.jsonl", m3[30..] + "\n", append: true);
        Later();
        Assert.Equal((70L, 70L), c.Totals());

        // Bytes already read are not read again: rewriting the first line in place changes nothing.
        var text = File.ReadAllText(f);
        Put("a.jsonl", text.Replace("\"input_tokens\":10,", "\"input_tokens\":99,"));
        Later();
        Assert.Equal((70L, 70L), c.Totals());
    }

    [Fact]
    public void TokensLineAcrossReadChunks()
    {
        var big = Line("m1", now, 10).Replace("\"output_tokens\":0", "\"output_tokens\":0,\"pad\":\"" + new string('x', 1_500_000) + "\"");
        Put("a.jsonl", big + "\n" + Line("m2", now, 20) + "\n");
        Assert.Equal((30L, 30L), new TokenCounter(dir, () => now).Totals());
    }

    [Fact]
    public void TokensShrunkFileReread()
    {
        Put("a.jsonl", Line("m1", now, 10) + "\n" + Line("m2", now, 20) + "\n");
        var c = new TokenCounter(dir, () => now);
        Assert.Equal((30L, 30L), c.Totals());
        Put("a.jsonl", Line("m9", now, 7) + "\n");
        Later();
        Assert.Equal((7L, 7L), c.Totals());
    }

    [Fact]
    public void TokensMissingFolderOrNothingRecentIsNull()
    {
        Assert.Null(new TokenCounter(Path.Combine(dir, "nope"), () => now).Totals());
        Put("a.jsonl", Line("m1", now.AddDays(-8), 10) + "\n");
        Assert.Null(new TokenCounter(dir, () => now).Totals());
    }
}
