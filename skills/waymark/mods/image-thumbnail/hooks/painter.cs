using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Text;
// The image pasted in the prompt, held here while it waits to be sent (docs/adr/0116): its colours for the blocks, and the image itself (Sixel) over them in the terminal.
public static class Painter {
  [StructLayout(LayoutKind.Sequential)] struct Info { public short SX, SY, CX, CY; public ushort A; public short L, T, R, B, MX, MY; }
  [DllImport("kernel32")] static extern bool FreeConsole();
  [DllImport("kernel32", SetLastError = true)] static extern bool AttachConsole(int pid);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateFileW(string n, uint a, uint s, IntPtr p, uint c, uint f, IntPtr t);
  [DllImport("kernel32")] static extern bool GetConsoleScreenBufferInfo(IntPtr h, out Info i);
  [DllImport("kernel32")] static extern bool GetConsoleMode(IntPtr h, out uint m);
  [DllImport("kernel32")] static extern bool SetConsoleMode(IntPtr h, uint m);
  [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool ReadConsoleOutputCharacterW(IntPtr h, [Out] char[] b, uint n, int at, out uint read);
  [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool WriteConsoleW(IntPtr h, string s, int n, out int w, IntPtr r);
  public static string Sixel(Image img, int w, int h) {
    var px = new int[w * h];
    using (var b = new Bitmap(w, h, PixelFormat.Format32bppRgb)) {
      using (var g = Graphics.FromImage(b)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality; g.DrawImage(img, 0, 0, w, h); }
      var d = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb); Marshal.Copy(d.Scan0, px, 0, px.Length); b.UnlockBits(d);
    }
    // the 255 commonest colours, and for the rest the nearest of them
    var count = new int[32768]; var key = new int[px.Length];
    for (int i = 0; i < px.Length; i++) { int c = px[i]; key[i] = ((c >> 19) & 31) << 10 | ((c >> 11) & 31) << 5 | ((c >> 3) & 31); count[key[i]]++; }
    var keys = new List<int>(); for (int k = 0; k < count.Length; k++) if (count[k] > 0) keys.Add(k);
    keys.Sort((a, b) => count[b] - count[a]); int n = Math.Min(255, keys.Count); var map = new int[32768];
    for (int j = 0; j < keys.Count; j++) { int k = keys[j]; if (j < n) { map[k] = j; continue; } int best = 0, far = int.MaxValue; for (int q = 0; q < n; q++) { int p = keys[q], dr = (p >> 10) - (k >> 10), dg = ((p >> 5) & 31) - ((k >> 5) & 31), db = (p & 31) - (k & 31), f = 2 * dr * dr + 4 * dg * dg + db * db; if (f < far) { far = f; best = q; } } map[k] = best; }
    var o = new StringBuilder("\x1bP0;1q\"1;1;" + w + ";" + h);
    for (int j = 0; j < n; j++) { int k = keys[j]; o.Append('#').Append(j).Append(";2;").Append((k >> 10) * 100 / 31).Append(';').Append(((k >> 5) & 31) * 100 / 31).Append(';').Append((k & 31) * 100 / 31); }
    for (int y = 0; y < h; y += 6) {
      var rows = new Dictionary<int, byte[]>();
      for (int dy = 0; dy < 6 && y + dy < h; dy++) for (int x = 0; x < w; x++) { int c = map[key[(y + dy) * w + x]]; byte[] r; if (!rows.TryGetValue(c, out r)) rows[c] = r = new byte[w]; r[x] |= (byte)(1 << dy); }
      foreach (var e in rows) { o.Append('#').Append(e.Key); for (int x = 0; x < w;) { int z = x; while (z < w && e.Value[z] == e.Value[x]) z++; char ch = (char)(63 + e.Value[x]); if (z - x > 3) o.Append('!').Append(z - x).Append(ch); else o.Append(ch, z - x); x = z; } o.Append('$'); }
      o.Append('-');
    }
    return o.Append("\x1b\\").ToString();
  }
  // The size on screen is the mod's: its line under the image starts with the label and has a corner under the last column.
  // The cells under the image are left blank: a block there again means the terminal was written over (a new size, a moved row, a menu that closed), and the image is drawn once more.
  // Claude Code writes over every cell it had when the row goes, and that takes the image away.
  public static string Watch(Image img, string label, int checks) {
    FreeConsole(); if (!AttachConsole(-1)) return "no console";
    IntPtr h = CreateFileW("CONOUT$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); uint mode; GetConsoleMode(h, out mode); SetConsoleMode(h, mode | 4 | 1);
    string last = "", held = "", sixel = ""; int drawn = 0;
    for (int n = 0; checks == 0 || n < checks; n++) {
      Info i; if (!GetConsoleScreenBufferInfo(h, out i)) return "gone " + drawn;
      int x = -1, end = -1, y = i.B;
      for (; y >= i.T; y--) { string t = Line(h, 0, y, i.SX); x = t.IndexOf(label, StringComparison.Ordinal); if (x >= 0) { end = t.IndexOf('\u2518', x); break; } }
      int cols = end - x + 1, rows = Rows(img, cols), top = y - i.T - rows;
      if (x >= 0 && end > x && top >= 0) {
        string now = x + "," + (y - i.T) + "," + cols + "," + i.SX + "," + (i.B - i.T); bool clean = now == held;
        for (int r = 0; clean && r < rows; r++) clean = Line(h, x, y - rows + r, cols).Trim().Length == 0;
        if (!clean && (now == last || drawn == 0)) { // still for one look: nothing is drawn in the middle of a resize
          if (sixel == "" || !held.Contains("," + cols + ",")) sixel = Sixel(img, cols * 10, rows * 20); // a cell is 10 × 20 for a Sixel image in Windows Terminal, whatever the size of the letters
          string blank = new string(' ', cols); var s = new StringBuilder("\x1b" + "7"); for (int r = 0; r < rows; r++) s.Append("\x1b[").Append(top + r + 1).Append(';').Append(x + 1).Append('H').Append(blank);
          s.Append("\x1b[").Append(top + 1).Append(';').Append(x + 1).Append('H').Append(sixel).Append("\x1b" + "8");
          int w; if (!WriteConsoleW(h, s.ToString(), s.Length, out w, IntPtr.Zero)) return "write " + drawn;
          drawn++; held = now; Console.Out.WriteLine("drawn " + cols + "x" + rows); Console.Out.Flush();
        }
        last = now;
      }
      System.Threading.Thread.Sleep(100);
    }
    return "ok " + drawn;
  }
  // The system writes no end to what it reads: only the characters it says it read are the screen's.
  static string Line(IntPtr h, int x, int y, int n) { var b = new char[n]; uint got; return ReadConsoleOutputCharacterW(h, b, (uint)n, y << 16 | x, out got) ? new string(b, 0, (int)Math.Min(got, (uint)n)) : ""; }
  public static int Rows(Image img, int cols) { return Math.Max(1, (int)Math.Floor(cols * (double)img.Height / img.Width / 2 + 0.5)); }
  // The colours of the image in a small grid, for the blocks the mod draws at any size.
  public static string Grid(Image img) {
    double k = Math.Min(1.0, Math.Min(220.0 / img.Width, 112.0 / img.Height)); int w = Math.Max(1, (int)(img.Width * k)), h = Math.Max(1, (int)(img.Height * k));
    var all = new byte[w * 3 * h];
    using (var b = new Bitmap(w, h, PixelFormat.Format24bppRgb)) {
      using (var g = Graphics.FromImage(b)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBilinear; g.DrawImage(img, 0, 0, w, h); }
      var d = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb); for (int y = 0; y < h; y++) Marshal.Copy(new IntPtr(d.Scan0.ToInt64() + y * d.Stride), all, y * w * 3, w * 3); b.UnlockBits(d);
    }
    return "{\"width\":" + img.Width + ",\"height\":" + img.Height + ",\"w\":" + w + ",\"h\":" + h + ",\"bgr\":\"" + Convert.ToBase64String(all) + "\"}";
  }
}
