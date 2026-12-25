// Settlers of the World - host program for playing together on the same WiFi, for Windows.
//
// The same program as host.pl (which Macs and Linux use, because Windows has no Perl): it hands out the game files and passes
// the players' moves on. THE MESSAGES ARE DESCRIBED AT THE TOP OF host.pl - whatever is changed there has to be changed here
// too. Saved games have the same format, so they can be copied between the two.
//
// Nothing has to be installed: start_wifi_game.bat lets Windows PowerShell compile and run this file (Add-Type). That compiler
// knows C# 5 and .NET Framework 4, so no newer language features here. Please keep this file plain ASCII.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

public static class SettlersHost {
  const double GRACE = 6, LOBBY_GRACE = 20, SILENT = 90;               // seconds without a connection until a player counts as away
  const int MAX_PLAYERS = 4, KEEP = 10;
  static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
  static readonly string[] COLORS = { "red", "blue", "white", "purple" };
  static readonly Dictionary<string, string> TYPE = new Dictionary<string, string> {
    { "html", "text/html; charset=utf-8" }, { "js", "text/javascript; charset=utf-8" }, { "css", "text/css; charset=utf-8" }, { "json", "application/json" },
    { "png", "image/png" }, { "jpg", "image/jpeg" }, { "svg", "image/svg+xml" }, { "txt", "text/plain; charset=utf-8" }, { "woff2", "font/woff2" } };

  // ---------- JSON ----------
  class Obj : Dictionary<string, object> {
    public object Get(string k) { object v; return TryGetValue(k, out v) ? v : null; }
    public string Str(string k) { object v = Get(k); return v is string ? (string)v : v is double ? Json.Write(v) : ""; }
    public Obj Sub(string k) { return Get(k) as Obj; }
    public List<object> List(string k) { return Get(k) as List<object>; }
    public int Int(string k) { double? d = Num(Get(k), -1e9, 1e9); return d.HasValue ? (int)d.Value : 0; }
    public bool True(string k) { return Truthy(Get(k)); }
  }
  static bool Truthy(object v) { return v is bool ? (bool)v : v is double ? (double)v != 0 : v is string ? (string)v != "" && (string)v != "0" : v != null; }
  static double? Num(object v, double lo, double hi) {
    double d; if (v is double) d = (double)v;
    else if (!(v is string) || !Regex.IsMatch((string)v, @"^-?[0-9]+(\.[0-9]+)?\z") || !double.TryParse((string)v, NumberStyles.Float, CultureInfo.InvariantCulture, out d)) return null;
    return d >= lo && d <= hi ? d : (double?)null;
  }
  class Json {
    readonly string s; int p;
    Json(string t) { s = t; }
    // null if it is not JSON
    public static object Read(string t) { try { Json j = new Json(t); object v = j.Value(0); j.Space(); return j.p == t.Length ? v : null; } catch (FormatException) { return null; } }
    char Next() { if (p >= s.Length) throw new FormatException(); return s[p++]; }
    void Space() { while (p < s.Length && (s[p] == ' ' || s[p] == '\t' || s[p] == '\r' || s[p] == '\n')) p++; }
    object Word(string w, object v) { if (string.CompareOrdinal(s, p, w, 0, w.Length) != 0) throw new FormatException(); p += w.Length; return v; }
    object Value(int depth) {
      if (depth > 100) throw new FormatException();
      Space(); char c = p < s.Length ? s[p] : '\0';
      if (c == '{') {
        Obj o = new Obj(); p++; Space(); if (p < s.Length && s[p] == '}') { p++; return o; }
        for (; ; ) { Space(); string k = Text(); Space(); if (Next() != ':') throw new FormatException(); o[k] = Value(depth + 1); Space(); c = Next(); if (c == '}') return o; if (c != ',') throw new FormatException(); }
      }
      if (c == '[') {
        List<object> l = new List<object>(); p++; Space(); if (p < s.Length && s[p] == ']') { p++; return l; }
        for (; ; ) { l.Add(Value(depth + 1)); Space(); c = Next(); if (c == ']') return l; if (c != ',') throw new FormatException(); }
      }
      if (c == '"') return Text();
      if (c == 't') return Word("true", true);
      if (c == 'f') return Word("false", false);
      if (c == 'n') return Word("null", null);
      int a = p; while (p < s.Length && "+-.eE0123456789".IndexOf(s[p]) >= 0) p++;
      double d; if (a == p || !double.TryParse(s.Substring(a, p - a), NumberStyles.Float, CultureInfo.InvariantCulture, out d)) throw new FormatException();
      return d;
    }
    string Text() {
      if (Next() != '"') throw new FormatException();
      StringBuilder b = new StringBuilder();
      for (; ; ) {
        char c = Next(); if (c == '"') return b.ToString();
        if (c != '\\') { b.Append(c); continue; }
        c = Next(); int i = "bfnrt".IndexOf(c);
        if (i >= 0) b.Append("\b\f\n\r\t"[i]);
        else if (c == 'u') { int u; if (p + 4 > s.Length || !int.TryParse(s.Substring(p, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out u)) throw new FormatException(); b.Append((char)u); p += 4; }
        else b.Append(c);
      }
    }
    public static string Write(object v) { StringBuilder b = new StringBuilder(); Put(b, v); return b.ToString(); }
    static void Put(StringBuilder b, object v) {
      if (v == null) b.Append("null");
      else if (v is bool) b.Append((bool)v ? "true" : "false");
      else if (v is string) {
        b.Append('"');
        foreach (char c in (string)v) { if (c == '"' || c == '\\') b.Append('\\').Append(c); else if (c < ' ' || c == 0x2028 || c == 0x2029) b.Append("\\u").Append(((int)c).ToString("x4")); else b.Append(c); }
        b.Append('"');
      } else if (v is Raw) b.Append(((Raw)v).json ?? "null");
      else if (v is Obj) { int n = 0; b.Append('{'); foreach (KeyValuePair<string, object> k in (Obj)v) { if (n++ > 0) b.Append(','); Put(b, k.Key); b.Append(':'); Put(b, k.Value); } b.Append('}'); }
      else if (v is System.Collections.IEnumerable) { int n = 0; b.Append('['); foreach (object x in (System.Collections.IEnumerable)v) { if (n++ > 0) b.Append(','); Put(b, x); } b.Append(']'); }
      else { double d = Convert.ToDouble(v, CultureInfo.InvariantCulture); b.Append(d == Math.Floor(d) && Math.Abs(d) < 1e15 ? ((long)d).ToString(CultureInfo.InvariantCulture) : d.ToString("R", CultureInfo.InvariantCulture)); }
    }
  }
  class Raw { public string json; public Raw(string j) { json = j; } }         // JSON as it was received

  // ---------- connections ----------
  // One thread reads and one writes for each connection. The room is only touched while holding `room` (the lock).
  class Conn {
    public Socket s; public bool local; public string es; public volatile bool close; public byte[] inb = new byte[65536]; public int len;
    readonly Queue<byte[]> q = new Queue<byte[]>(); long waiting; bool done;
    public long Waiting { get { lock (q) return waiting; } }
    public void Send(byte[] b) { lock (q) { if (done) return; q.Enqueue(b); waiting += b.Length; if (waiting > 50000000) done = true; Monitor.Pulse(q); } }
    public void Send(string t) { Send(Utf8.GetBytes(t)); }
    public void End(bool now) { close = true; lock (q) { if (now) done = true; Monitor.Pulse(q); } }          // after what is still to be sent, or at once
    public void Writer() {
      try {
        for (; ; ) {
          byte[] b;
          lock (q) { while (q.Count == 0 && !done && !close) Monitor.Wait(q); if (done || q.Count == 0) break; b = q.Dequeue(); }
          for (int k = 0; k < b.Length; ) k += s.Send(b, k, b.Length - k, SocketFlags.None);
          lock (q) waiting -= b.Length;
        }
      } catch (SocketException) { } catch (ObjectDisposedException) { }
      lock (q) { done = true; q.Clear(); }
      try { s.Shutdown(SocketShutdown.Both); } catch (SocketException) { } catch (ObjectDisposedException) { }
      s.Close();
    }
    public void Reader() {
      try {
        for (; ; ) {
          if (len == inb.Length) Array.Resize(ref inb, inb.Length * 2);
          int k = s.Receive(inb, len, inb.Length - len, SocketFlags.None); if (k <= 0) break;
          len += k; if (es != null) len = 0; else Parse(this);
          if (close) len = 0;
        }
      } catch (SocketException) { } catch (ObjectDisposedException) { }
      lock (room) conns.Remove(this);
      End(true);
    }
  }
  static readonly object room = new object();
  static readonly List<Conn> conns = new List<Conn>();
  static readonly Stopwatch clock = Stopwatch.StartNew();
  static double Now { get { return clock.Elapsed.TotalSeconds; } }
  static string root, dir; static int port; static List<string> addr = new List<string>(); static volatile bool stop;

  // ---------- the room ----------
  class Player { public string id, name, color, mid; public int pid; public bool local, online, left; public double seen; public double? gone; public int? seat; }
  class Saved { public Obj card, meta; public string world, raw; }
  static bool play, done, warned; static int rid, n, ctl, cur, lastPid; static string world, state, file = "";
  static Obj setup = new Obj(), card; static List<Player> players = new List<Player>(); static Saved load; static List<Obj> saves = new List<Obj>();

  static Conn StreamOf(string id) { return conns.Find(c => c.es != null && c.es == id && !c.close); }
  static Player Find(string id) { return players.Find(p => p.id == id); }
  // the host: whoever sits at the computer that runs this program, otherwise the first player
  static Player Host() { return players.Find(p => p.local) ?? players.FirstOrDefault(); }
  // who controls player number i: the player - or, while they are away, the host (or the first one who is there)
  static int ControlFor(int i) {
    if (i < 0 || i >= players.Count) return 0; Player p = players[i], h = Host();
    if (p.online) return p.pid; if (h != null && h.online) return h.pid;
    Player o = players.Find(q => q.online); return o != null ? o.pid : p.pid;
  }
  static void Event(Conn c, string type, string json) { if (c != null) c.Send("event: " + type + "\ndata: " + json + "\n\n"); }
  // to everybody who is in the game (except "not")
  static void ToPlayers(Player not, string type, string json) { foreach (Player p in players) if (!p.left && p != not) Event(StreamOf(p.id), type, json); }
  static Obj PlayerInfo(Player q) {
    Obj o = new Obj(); o["pid"] = q.pid; o["name"] = q.name; o["color"] = q.color; o["online"] = q.online ? 1 : 0; o["left"] = q.left ? 1 : 0; if (q.seat.HasValue) o["seat"] = q.seat.Value;
    return o;
  }
  static string RoomFor(string id) {
    Player p = Find(id), h = Host(); Obj o = new Obj();
    o["phase"] = play ? "play" : "lobby"; o["rid"] = rid; o["done"] = done ? 1 : 0; o["setup"] = setup; o["you"] = p != null ? p.pid : 0; o["host"] = h != null ? h.pid : 0;
    o["port"] = port; o["addr"] = addr; o["players"] = players.Select(q => PlayerInfo(q)).ToList();
    if (!play) {     // the saved games, for the host - or for the computer this program runs on before anybody has joined there
      Conn c = StreamOf(id); bool mine = p != null ? p == h : c != null && c.local && !(h != null && h.local);
      if (load != null) o["load"] = load.card; if (mine && saves.Count > 0) o["saves"] = saves;
    }
    return Json.Write(o);
  }
  static void Room() { foreach (Conn c in conns) if (c.es != null) Event(c, "room", RoomFor(c.es)); }
  static string CtlJson() { return "{\"ctl\":" + ctl + ",\"n\":" + n + "}"; }
  static string StartJson() { return "{\"rid\":" + rid + ",\"ctl\":" + ctl + ",\"n\":" + n + ",\"world\":" + world + ",\"st\":" + state + "}"; }

  static void SetPlayer(Player p, Obj d) {
    string nm = Regex.Replace(d.Get("name") is string ? d.Str("name") : "", @"[^\p{L}\p{M}\p{N} .'\-]", ""); if (nm.Length > 18) nm = nm.Substring(0, 18); nm = nm.Trim();
    p.name = nm.Length > 0 ? nm : "P" + p.pid;
    List<string> wish = new List<string> { d.Str("color"), p.color }; wish.AddRange(COLORS);
    p.color = wish.First(c => COLORS.Contains(c) && !players.Any(q => q != p && q.color == c));
  }
  static bool Same(string a, string b) { return string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }
  static void HandOver() {     // the player whose turn it is went away or came back: the game goes on from the last move
    int c = ControlFor(cur); if (c == ctl) return;
    ctl = c; ToPlayers(null, "c", CtlJson());
  }
  static void ToLobby() {
    SaveGame(); ListSaves(); play = done = false; state = world = null; card = null; load = null; file = ""; n = ctl = cur = 0;
    players.RemoveAll(p => !p.online); foreach (Player p in players) p.seat = null;
  }

  // ---------- saved games (see host.pl) ----------
  static void ListSaves() {
    saves = new List<Obj>(); if (!Directory.Exists(dir)) return;
    List<string> f = Directory.GetFiles(dir, "*.save").Where(x => Regex.IsMatch(Path.GetFileName(x), @"^[0-9-]+\.save\z")).ToList(); f.Sort(string.CompareOrdinal); f.Reverse();
    foreach (string path in f) {
      string id = Path.GetFileNameWithoutExtension(path); Saved s = ReadSave(id); if (s == null) continue;
      if (saves.Count >= KEEP) { try { File.Delete(path); } catch (IOException) { } catch (UnauthorizedAccessException) { } continue; }
      Obj o = new Obj(); o["id"] = id; o["date"] = s.meta.Get("date"); o["card"] = s.meta.Get("card"); saves.Add(o);
    }
  }
  static Saved ReadSave(string id) {
    try {
      string[] l = File.ReadAllText(Path.Combine(dir, id + ".save"), Utf8).Split('\n'); if (l.Length < 3) return null;
      Obj m = Json.Read(l[0]) as Obj; if (m == null || m.Sub("setup") == null || m.Sub("card") == null || m.List("players") == null) return null;
      int k = m.List("players").Count; return k > 0 && k <= MAX_PLAYERS && m.List("players").All(q => q is Obj) ? new Saved { meta = m, world = l[1].TrimEnd('\r'), raw = l[2].TrimEnd('\r') } : null;
    } catch (IOException) { return null; } catch (UnauthorizedAccessException) { return null; }
  }
  static void SaveGame() {
    if (!play || state == null || file == "") return;
    string f = Path.Combine(dir, file + ".save");
    try {
      if (done) { if (File.Exists(f)) File.Delete(f); return; }          // played to the end: nothing to continue
      if (card.Int("turn") < 2) return;                                  // nobody has finished a turn yet
      Obj m = new Obj(); m["v"] = 1; m["date"] = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds; m["setup"] = setup; m["cur"] = cur; m["card"] = card;
      m["players"] = players.Select(q => { Obj o = new Obj(); o["name"] = q.name; o["color"] = q.color; return o; }).ToList();
      Directory.CreateDirectory(dir); File.WriteAllText(f + ".new", Json.Write(m) + "\n" + world + "\n" + state + "\n", Utf8);
      if (File.Exists(f)) File.Replace(f + ".new", f, null); else File.Move(f + ".new", f);
    } catch (Exception e) {
      if (!(e is IOException || e is UnauthorizedAccessException)) throw;
      if (!warned) { warned = true; Console.WriteLine("  The game could not be saved in " + dir + ": " + e.Message); }
    }
  }
  static void FindSeats() {     // whoever has the name of somebody in the saved game is that player
    if (load == null) return; List<Obj> l = load.meta.List("players").Cast<Obj>().ToList();
    foreach (Player p in players) {
      if (p.seat.HasValue) continue;
      for (int i = 0; i < l.Count; i++) if (Same(l[i].Str("name"), p.name) && !players.Any(q => q.seat == i)) { p.seat = i; break; }
    }
  }
  static void Begin(int c, Obj cd, string w, string st, string f) {     // the game starts (or goes on) for everybody
    cur = c; card = cd; world = w; state = st; file = f; play = true; n = 0; done = false; load = null; rid++; foreach (Player p in players) p.mid = "";
    ctl = ControlFor(cur); Room(); ToPlayers(null, "start", StartJson());
  }
  static void ContinueGame() {
    Saved l = load; Obj m = l.meta; List<Player> seated = new List<Player>(); int i = 0;
    foreach (Obj d in m.List("players").Cast<Obj>()) {      // everybody gets their old player back; who is not here counts as away
      Player p = players.Find(q => q.seat == i) ?? new Player { id = "-", pid = ++lastPid, left = true };
      p.name = d.Str("name"); p.color = d.Str("color"); seated.Add(p); i++;
    }
    players = seated; foreach (Player p in players) p.seat = null; setup = m.Sub("setup");
    Begin(Math.Max(0, Math.Min(seated.Count - 1, m.Int("cur"))), m.Sub("card"), l.world, l.raw, l.card.Str("id"));
  }

  // ---------- messages ----------
  static void Message(string id, bool local, string line) {
    int tab = line.IndexOf('\t'); string t = tab < 0 ? line : line.Substring(0, tab), arg = tab < 0 ? "" : line.Substring(tab + 1);
    Player p = Find(id), h = Host(); if (p != null) p.seen = Now;
    bool isHost = p != null && p == h;
    if (t == "p") return;
    if (t == "j") {
      Obj d = Json.Read(arg) as Obj; if (d == null) return;
      if (p == null && play) {                              // a game is on: only somebody who was away can take their seat again
        p = players.Find(q => !q.online && Same(q.name, d.Str("name")));
        if (p == null) { Event(StreamOf(id), "no", "\"playing\""); return; }
        p.id = id; p.local = local; p.mid = "";
      } else if (p == null) {
        if (players.Count >= MAX_PLAYERS) { Event(StreamOf(id), "no", "\"full\""); return; }
        p = new Player { id = id, pid = ++lastPid, local = local }; players.Add(p);
      }
      if (!play) {
        SetPlayer(p, d);
        if (load != null && p.seat.HasValue && !Same(((Obj)load.meta.List("players")[p.seat.Value]).Str("name"), p.name)) p.seat = null;
        FindSeats();
      }
      p.online = true; p.left = false; p.seen = Now;
      if (play) { HandOver(); Room(); Event(StreamOf(id), "start", StartJson()); } else Room();
      return;
    }
    if (p == null) return;
    if (t == "l") {
      if (!play) players.Remove(p); else { p.online = false; p.left = true; HandOver(); }
      Room(); return;
    }
    if (!play) {
      if (t == "a") {                                       // "that's me": take a place in the saved game
        if (load == null || !Regex.IsMatch(arg, @"^[0-3]\z")) return; int i = arg[0] - '0'; List<object> l = load.meta.List("players");
        if (i >= l.Count || players.Any(q => q != p && q.seat == i)) return;
        p.seat = i; p.name = ((Obj)l[i]).Str("name"); Room(); return;
      }
      if (!isHost) return;
      if (t == "load") {
        load = null; foreach (Player q in players) q.seat = null;
        Obj c = saves.Find(v => v.Str("id") == arg); Saved s = c != null ? ReadSave(arg) : null;
        if (s != null) { s.card = c; load = s; FindSeats(); }
        Room();
      } else if (t == "x") {
        if (!saves.Any(v => v.Str("id") == arg)) return;
        try { File.Delete(Path.Combine(dir, arg + ".save")); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        if (load != null && load.card.Str("id") == arg) load = null; ListSaves(); Room();
      } else if (t == "u") { Obj d = Json.Read(arg) as Obj; if (d != null && arg.Length < 2000) { setup = d; Room(); } }
      else if (t == "k") { players.RemoveAll(q => q != p && q.pid.ToString() == arg); Room(); }
      else if (t == "go" && load != null) { if (p.seat.HasValue) ContinueGame(); }
      else if (t == "go") {
        string[] a = arg.Split(new[] { '\t' }, 3); Obj c = Json.Read(a[0]) as Obj; List<object> l = c != null ? c.List("players") : null; if (a.Length < 3 || l == null) return;
        // (somebody joined or left in the moment the host pressed the button: he has to press it again)
        bool same = l.Count == players.Count && players.Count > 1; for (int i = 0; same && i < l.Count; i++) same = l[i] is Obj && ((Obj)l[i]).Str("color") == players[i].color;
        if (!same) { Room(); return; }
        Begin(0, c, a[1], a[2], DateTime.Now.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture));
      }
      return;
    }
    // ---- during a game ----
    if (t == "end") { if (isHost || done) { p.online = true; p.left = false; ToLobby(); Room(); } }
    else if (t == "s") {
      string[] a = arg.Split(new[] { '\t' }, 6); int c = a.Length == 6 && a[1].Length == 1 ? a[1][0] - '0' : -1; if (c < 0 || c >= players.Count) return;
      if (p.mid == a[0]) return;                            // sent twice, because our answer got lost
      if (p.pid != ctl) { Event(StreamOf(id), "start", StartJson()); return; }         // too late: back to how the game stands
      Obj cd = Json.Read(a[3]) as Obj; if (cd == null) return;
      p.mid = a[0]; cur = c; done = Truthy(a[2]); card = cd; state = a[5]; n++;
      if (!done) ctl = ControlFor(cur);
      ToPlayers(p, "s", "{\"ctl\":" + ctl + ",\"n\":" + n + ",\"ev\":" + a[4] + ",\"st\":" + state + "}"); Event(StreamOf(id), "c", CtlJson());
      SaveGame(); if (done) Room();
    }
  }

  // players come and go
  static double alive;
  static void Tick() {
    double now = Now; bool changed = false;
    foreach (Player p in players) {
      if (!p.left && StreamOf(p.id) != null && now - p.seen < SILENT) { p.gone = null; if (!p.online) { p.online = true; changed = true; } }
      else { if (!p.gone.HasValue) p.gone = now; if (p.online && now - p.gone.Value > GRACE) { p.online = false; changed = true; } }
    }
    if (!play && players.RemoveAll(p => p.gone.HasValue && now - p.gone.Value >= LOBBY_GRACE) > 0) changed = true;
    if (changed) Room();
    if (play && !done && players.Any(p => p.online)) HandOver();
    if (now - alive > 10) { alive = now; foreach (Conn c in conns) if (c.es != null) c.Send(": still here\n\n"); }
  }

  // ---------- http ----------
  static void Reply(Conn c, string code, string type, byte[] body, string extra) {
    c.Send("HTTP/1.1 " + code + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.Length + "\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\n" + extra + "\r\n"); if (body.Length > 0) c.Send(body);
  }
  static void Reply(Conn c, string code, string type, string body) { Reply(c, code, type, Utf8.GetBytes(body), ""); }
  static int HeadEnd(Conn c) { for (int i = 3; i < c.len; i++) if (c.inb[i] == 10 && c.inb[i - 1] == 13 && c.inb[i - 2] == 10 && c.inb[i - 3] == 13) return i + 1; return -1; }
  static void Parse(Conn c) {
    int end;
    while (c.es == null && (end = HeadEnd(c)) > 0) {
      string head = Encoding.ASCII.GetString(c.inb, 0, end); Match l = Regex.Match(head, @"^Content-Length:\s*([0-9]{1,9})\s*$", RegexOptions.Multiline | RegexOptions.IgnoreCase);
      int size = l.Success ? int.Parse(l.Groups[1].Value) : 0; if (size > 2000000) { c.End(false); return; }
      if (c.len < end + size) return;
      string body = Utf8.GetString(c.inb, end, size); c.len -= end + size; Buffer.BlockCopy(c.inb, end + size, c.inb, 0, c.len);
      Match m = Regex.Match(head, @"^([A-Z]+) (\S+) HTTP"); if (!m.Success) { c.End(false); return; }
      Request(c, m.Groups[1].Value, m.Groups[2].Value, head, body);
    }
    if (c.es == null && (c.len > 2100000 || (c.len > 65536 && HeadEnd(c) < 0))) c.End(false);
  }
  static void Request(Conn c, string method, string url, string head, string body) {
    int k = url.IndexOf('?'); string path = Regex.Replace(k < 0 ? url : url.Substring(0, k), "%([0-9a-fA-F]{2})", x => ((char)Convert.ToInt32(x.Groups[1].Value, 16)).ToString()), query = k < 0 ? "" : url.Substring(k + 1);
    Match q = Regex.Match(query, @"(?:^|&)id=([A-Za-z0-9]{12,40})(?:&|\z)"); string id = q.Success ? q.Groups[1].Value : null;
    if (path == "/mp/info") { Obj o = new Obj(); o["settlers"] = 1; o["port"] = port; o["addr"] = addr; Reply(c, "200 OK", TYPE["json"], Json.Write(o)); return; }
    if (path == "/mp/events" && method == "GET" && id != null) {
      lock (room) {
        Conn old = StreamOf(id); if (old != null) { Event(old, "dup", "1"); old.End(false); }
        c.es = id; Player p = Find(id); if (p != null) p.seen = Now;
        c.Send("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: keep-alive\r\n\r\nretry: 1000\n\n");
        Event(c, "room", RoomFor(id)); if (play && p != null && !p.left) Event(c, "start", StartJson());
      }
      return;
    }
    if (path == "/mp/send" && method == "POST" && id != null && Regex.IsMatch(head, "^X-Settlers:", RegexOptions.Multiline | RegexOptions.IgnoreCase)) {      // (the header keeps other web sites out)
      lock (room) foreach (string l in body.Replace("\r", "").Split('\n')) if (l != "") Message(id, c.local, l);
      Reply(c, "200 OK", "text/plain", ""); return;
    }
    if (method != "GET" && method != "HEAD") { Reply(c, "405 Method Not Allowed", "text/plain", ""); return; }
    if (path == "/") path = "/index.html";
    Match e = Regex.Match(path, @"^/(?:(?:index|help)\.html|(?:css|src|vendor|docs)/[A-Za-z0-9_./ -]+\.([A-Za-z0-9_]+))\z");
    FileInfo f = e.Success && !Regex.IsMatch(path, @"/\.|//") ? new FileInfo(Path.Combine(root, path.Substring(1).Replace('/', Path.DirectorySeparatorChar))) : null;
    byte[] data = null; string tag = null;
    try {
      if (f != null && f.Exists) {
        tag = "\"" + f.LastWriteTimeUtc.Ticks + "-" + f.Length + "\"";
        if (Regex.IsMatch(head, @"^If-None-Match:\s*" + Regex.Escape(tag), RegexOptions.Multiline | RegexOptions.IgnoreCase)) { c.Send("HTTP/1.1 304 Not Modified\r\nETag: " + tag + "\r\nCache-Control: no-cache\r\n\r\n"); return; }
        using (FileStream s = new FileStream(f.FullName, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)) { data = new byte[s.Length]; for (int a = 0, r; a < data.Length && (r = s.Read(data, a, data.Length - a)) > 0; ) a += r; }
      }
    } catch (IOException) { data = null; } catch (UnauthorizedAccessException) { data = null; }
    if (data == null) { Reply(c, "404 Not Found", "text/plain", "Not found\n"); return; }
    string type; if (!TYPE.TryGetValue(path.Substring(path.LastIndexOf('.') + 1).ToLowerInvariant(), out type)) type = "application/octet-stream";
    Reply(c, "200 OK", type, data, "ETag: " + tag + "\r\n");
  }

  // ---------- start ----------
  // this computer's addresses, the one with a way out (WiFi / Ethernet) first: those of a VPN or a virtual machine are no use to the others
  static List<string> Addresses() {
    List<KeyValuePair<int, string>> l = new List<KeyValuePair<int, string>>();
    try {
      foreach (NetworkInterface i in NetworkInterface.GetAllNetworkInterfaces()) {
        if (i.OperationalStatus == OperationalStatus.Down || i.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
        IPInterfaceProperties p = i.GetIPProperties(); int rank = 0;
        if (!p.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any))) rank += 2;
        if (i.NetworkInterfaceType != NetworkInterfaceType.Wireless80211 && i.NetworkInterfaceType != NetworkInterfaceType.Ethernet && i.NetworkInterfaceType != NetworkInterfaceType.GigabitEthernet) rank += 1;
        foreach (UnicastIPAddressInformation u in p.UnicastAddresses) {
          string a = u.Address.ToString(); if (u.Address.AddressFamily == AddressFamily.InterNetwork && !a.StartsWith("127.") && !a.StartsWith("169.254.")) l.Add(new KeyValuePair<int, string>(rank, a));
        }
      }
    } catch (NetworkInformationException) { }
    return l.OrderBy(x => x.Key).Select(x => x.Value).ToList();
  }
  static TcpListener Listen(int p) {
    // (Windows would let us listen beside a program that uses only 127.0.0.1. ExclusiveAddressUse would prevent that, but it also
    // keeps the port blocked for a while after this program was closed, and the others would find a new address.)
    try { if (IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(e => e.Port == p)) return null; } catch (NetworkInformationException) { }
    try { TcpListener l = new TcpListener(IPAddress.Any, p); l.Start(64); return l; } catch (SocketException) { return null; }
  }
  static void Accept(object o) {
    TcpListener l = (TcpListener)o;
    for (; ; ) {
      Socket s; try { s = l.AcceptSocket(); } catch (SocketException) { if (stop) return; Thread.Sleep(50); continue; } catch (ObjectDisposedException) { return; }
      try {
        s.NoDelay = true; IPAddress a = ((IPEndPoint)s.RemoteEndPoint).Address; Conn c = new Conn { s = s, local = IPAddress.IsLoopback(a) || a.Equals(((IPEndPoint)s.LocalEndPoint).Address) };
        lock (room) { if (conns.Count >= 200) { s.Close(); continue; } conns.Add(c); }
        new Thread(c.Writer) { IsBackground = true }.Start(); new Thread(c.Reader) { IsBackground = true }.Start();
      } catch (SocketException) { s.Close(); } catch (ObjectDisposedException) { }
    }
  }
  delegate bool CtrlHandler(int sig);
  static CtrlHandler closing;
  [DllImport("kernel32.dll")] static extern bool SetConsoleCtrlHandler(CtrlHandler h, bool add);
  [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);

  // args: [port] [--no-browser]
  public static int Run(string args) {
    root = Directory.GetCurrentDirectory(); dir = Path.Combine(Path.Combine(root, "multiplayer"), "saved");
    string[] a = (args ?? "").Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries); int want = 0; foreach (string x in a) { int v; if (int.TryParse(x, out v)) want = v; }
    if (!File.Exists(Path.Combine(root, "index.html"))) { Console.WriteLine("\n  The game files are missing. Unpack the whole ZIP file first."); return 1; }
    TcpListener l = null; for (port = want > 0 ? want : 8000; port <= (want > 0 ? want : 8010); port++) if ((l = Listen(port)) != null) break;
    if (l == null) { Console.WriteLine("\n  Could not open a network port (" + (want > 0 ? want.ToString() : "8000-8010") + "). Is another copy of this program running?"); return 1; }
    addr = Addresses(); ListSaves();
    Console.CancelKeyPress += (o, e) => { e.Cancel = true; stop = true; };
    if (Path.DirectorySeparatorChar == '\\') {
      closing = sig => { if (sig >= 2) lock (room) SaveGame(); return false; }; SetConsoleCtrlHandler(closing, true);     // the window is closed, or Windows shuts down
      SetThreadExecutionState(0x80000001);                                                                                // keeps the computer awake meanwhile
    }
    new Thread(Accept) { IsBackground = true }.Start(l);
    Console.WriteLine("\n  Settlers of the World - play together on the same WiFi\n  ------------------------------------------------------");
    if (addr.Count > 0) Console.WriteLine("  The others open this address in their browser:\n\n      http://" + addr[0] + ":" + port + "\n");
    else Console.WriteLine("  No network found - connect this computer to the WiFi first.\n");
    if (addr.Count > 1) Console.WriteLine("      (if that does not work: " + string.Join(", ", addr.Skip(1).Select(x => "http://" + x + ":" + port).ToArray()) + ")\n");
    if (Path.DirectorySeparatorChar == '\\') Console.WriteLine("  If Windows asks about the firewall, click \"Allow access\" - otherwise the others cannot connect.\n");
    Console.WriteLine("  On this computer the game opens by itself (http://127.0.0.1:" + port + ").\n  Keep this window open while you play. Ctrl-C or closing it ends the game for everybody.\n  The game is saved after every move, so you can continue it another time.\n");
    if (!a.Contains("--no-browser")) try { Process.Start(new ProcessStartInfo("http://127.0.0.1:" + port + "/") { UseShellExecute = true }); } catch (Exception) { }
    while (!stop) { Thread.Sleep(500); lock (room) Tick(); }
    lock (room) SaveGame(); l.Stop();
    return 0;
  }
}
