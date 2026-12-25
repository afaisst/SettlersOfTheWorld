#!/usr/bin/perl
# Settlers of the World - host program for playing together on the same WiFi.
#
# A page in a browser cannot accept connections from other computers, so one computer runs this small program. It
#   1. hands out the game files, so the others only open an address in their browser (nothing to install), and
#   2. passes the players' moves on to each other, and saves the game after every move.
# Nothing goes to the internet. Only the game's own files are served (never .git, saved games, ...).
#
# Start it with start_wifi_game.command (double-click) or:  perl multiplayer/host.pl [port] [--no-browser]
# It needs only Perl with its standard modules, which is part of macOS and Linux. On Windows, start_wifi_game.bat runs host.cs
# instead, the same program in C#: whatever is changed here has to be changed there too.
#
# --- messages (one per line, parts separated by tabs), POST /mp/send?id=<token> ---
#   p ping . j {name, color} join (or change them in the lobby) . l leave . k <pid> remove a player (host)
#   u {json} world and rules chosen in the lobby (host)
#   go {card} {world} {state}  start a new game (host); without parts: continue the saved game that was picked
#   s <message no.> <current player> <done> {card} {event} {state}   a move: what happened and the whole game after it
#   end  back to the lobby (host, or anybody once the game has been won)
#   saved games, in the lobby: load <id> (host, no id: back to a new game) . x <id> delete (host) . a <seat> "that's me"
# --- server-sent events, GET /mp/events?id=<token> ---
#   room   who is here, what the host has chosen . start {rid, ctl, n, world, st} the whole game, when it starts or somebody comes back
#   s {ctl, n, ev, st} a move of another player . c {ctl, n} who is in control now . no (cannot join) . dup (open in another tab)
# Only one browser may move at a time: the one "in control" (ctl), normally that of the player whose turn it is. While that
# player is away it is the host, who may play the turn for them. Card, world, event and state are passed on as they are.
use strict;
use warnings;
use FindBin;
use IO::Select;
use IO::Socket::INET;
use JSON::PP;
use Socket qw(IPPROTO_TCP TCP_NODELAY);
use Time::HiRes qw(time);

$| = 1;
$SIG{PIPE} = 'IGNORE';
my $ROOT = "$FindBin::Bin/..";
my ($want) = grep { /^\d+$/ } @ARGV;
my $NO_BROWSER = grep { $_ eq '--no-browser' } @ARGV;
my $J = JSON::PP->new->utf8->canonical->allow_nonref;
my %TYPE = (html => 'text/html; charset=utf-8', js => 'text/javascript; charset=utf-8', css => 'text/css; charset=utf-8', json => 'application/json',
  png => 'image/png', jpg => 'image/jpeg', svg => 'image/svg+xml', txt => 'text/plain; charset=utf-8', woff2 => 'font/woff2');
my ($GRACE, $LOBBY_GRACE, $SILENT, $MAX_PLAYERS) = (6, 20, 90, 4);   # seconds without a connection until a player counts as away
my @COLORS = qw(red blue white purple);

# ---------- listen ----------
my ($listen, $PORT);
for my $p ($want ? ($want) : (8000 .. 8010)) {
  $listen = IO::Socket::INET->new(LocalAddr => '0.0.0.0', LocalPort => $p, Proto => 'tcp', Listen => 64, ReuseAddr => 1) or next;
  $PORT = $p; last;
}
die "Could not open a network port" . ($want ? " ($want)" : ' (8000-8010)') . ". Is another copy of this program running?\n" unless $listen;
$listen->blocking(0);

# this computer's addresses, WiFi / Ethernet first (a VPN's address is no use to the others)
sub addresses {
  my $txt = `ifconfig 2>/dev/null` || `ip -4 addr 2>/dev/null` || '';
  my ($if, @a) = ('');
  for (split /\n/, $txt) {
    $if = $1 if /^(?:\d+:\s*)?([a-z][\w.-]*):/i;
    next unless /\binet (?:addr:)?(\d+\.\d+\.\d+\.\d+)/;
    my $ip = $1; next if $ip =~ /^(127|169\.254)\./;
    push @a, [($if =~ /^(en|eth|wl)/ ? 0 : 1), scalar @a, $ip];
  }
  return map { $_->[2] } sort { $a->[0] <=> $b->[0] || $a->[1] <=> $b->[1] } @a;
}
my @ADDR = addresses();

# ---------- the room ----------
my %R = (phase => 'lobby', rid => 0, n => 0, ctl => 0, cur => 0, done => 0, card => undef, world => undef, state => undef,
  setup => {}, pid => 0, players => [], file => '', load => undef);
my %C;      # fileno -> connection { s, in, out, es (token of an event stream), local, close }
my $sel_r = IO::Select->new($listen);

sub stream_of { my $id = shift; for (values %C) { return $_ if defined $_->{es} && $_->{es} eq $id && !$_->{close} } return undef }
sub player { my $id = shift; my ($p) = grep { $_->{id} eq $id } @{$R{players}}; return $p }
sub by_pid { my $pid = shift; my ($p) = grep { $_->{pid} == $pid } @{$R{players}}; return $p }
# the host: whoever sits at the computer that runs this program, otherwise the first player
sub host { my ($h) = grep { $_->{local} } @{$R{players}}; return $h || $R{players}[0] }
# who controls player number $i: the player - or, while they are away, the host (or the first one who is there)
sub control_for {
  my $p = $R{players}[shift] or return 0; my $h = host();
  return $p->{pid} if $p->{online};
  return $h->{pid} if $h && $h->{online};
  my ($o) = grep { $_->{online} } @{$R{players}};
  return $o ? $o->{pid} : $p->{pid};
}
sub event { my ($c, $type, $json) = @_; $c->{out} .= "event: $type\ndata: $json\n\n" if $c }
# to everybody who is in the game (except $not)
sub to_players { my ($not, $type, $json) = @_; for my $p (@{$R{players}}) { event(stream_of($p->{id}), $type, $json) unless $p->{left} || ($not && $p == $not) } }
sub room_for {
  my $id = shift; my $p = player($id); my $h = host();
  return $J->encode({ phase => $R{phase}, rid => $R{rid}, done => $R{done}, setup => $R{setup}, you => $p ? $p->{pid} : 0, host => $h ? $h->{pid} : 0,
    port => $PORT, addr => \@ADDR, saves_for($p, $h, $id), players => [map { my $q = $_; +{ map { $_ => $q->{$_} } grep { defined $q->{$_} } qw(pid name color online left seat) } } @{$R{players}}] });
}
sub room { for (values %C) { event($_, 'room', room_for($_->{es})) if defined $_->{es} } }
sub ctl_json { return qq({"ctl":$R{ctl},"n":$R{n}}) }
sub start_json { return qq({"rid":$R{rid},"ctl":$R{ctl},"n":$R{n},"world":$R{world},"st":$R{state}}) }

sub set_player {
  my ($p, $d) = @_;
  my $n = defined $d->{name} && !ref $d->{name} ? $d->{name} : ''; $n =~ s/[^\p{L}\p{M}\p{N} .'\-]//g; $n = substr $n, 0, 18; $n =~ s/^\s+|\s+$//g;
  $p->{name} = length $n ? $n : 'P' . $p->{pid};
  my %taken = map { $_->{color} => 1 } grep { $_ != $p && $_->{color} } @{$R{players}};
  ($p->{color}) = grep { !$taken{$_} } ((grep { $_ eq ($d->{color} // '') } @COLORS), ($p->{color} ? $p->{color} : ()), @COLORS);
}
sub hand_over {     # the player whose turn it is went away or came back: the game goes on from the last move
  my $new = control_for($R{cur}); return if $new == $R{ctl};
  $R{ctl} = $new; to_players(undef, 'c', ctl_json());
}
sub to_lobby {
  save_game(); delete $_->{seat} for @{$R{players}}; list_saves();
  @R{qw(phase state world card n ctl cur done load file)} = ('lobby', undef, undef, undef, 0, 0, 0, 0, undef, '');
  $R{players} = [grep { $_->{online} } @{$R{players}}];
}

# ---------- saved games ----------
# A game is written to multiplayer/saved after every move, so it can go on another day, or after this program was closed.
# Each file has three lines: who plays and how the game stands (for the list) - the world - and the state as the browsers sent it.
my $DIR = "$FindBin::Bin/saved"; my $KEEP = 10; my @SAVES; my $warned = 0;
sub list_saves {
  @SAVES = ();
  for my $f (reverse sort glob(quotemeta($DIR) . '/*.save')) {
    my ($id) = $f =~ m{([\d-]+)\.save$} or next; my ($m) = read_save($id) or next;
    push @SAVES, { id => $id, date => $m->{date}, card => $m->{card} };
  }
  unlink "$DIR/$_->{id}.save" for splice @SAVES, $KEEP < @SAVES ? $KEEP : scalar @SAVES;
}
sub read_save {
  my $id = shift; open my $fh, '<:raw', "$DIR/$id.save" or return; my ($meta, $world, $raw) = <$fh>; close $fh; return unless defined $raw; chomp($world, $raw);
  my $m = eval { $J->decode($meta) };
  return unless ref $m eq 'HASH' && ref $m->{setup} eq 'HASH' && ref $m->{card} eq 'HASH' && ref $m->{players} eq 'ARRAY' && @{$m->{players}} && @{$m->{players}} <= $MAX_PLAYERS;
  return ($m, $world, $raw);
}
sub save_game {
  return unless $R{phase} eq 'play' && defined $R{state} && $R{file};
  my $file = "$DIR/$R{file}.save";
  if ($R{done}) { unlink $file; return }                            # played to the end: nothing to continue
  return if ($R{card}{turn} || 0) < 2;                              # nobody has finished a turn yet
  my $meta = $J->encode({ v => 1, date => int(time), setup => $R{setup}, cur => $R{cur}, card => $R{card},
    players => [map { +{ name => $_->{name}, color => $_->{color} } } @{$R{players}}] });
  mkdir $DIR unless -d $DIR;
  my $fh; my $ok = open($fh, '>:raw', "$file.new") && print({$fh} "$meta\n$R{world}\n$R{state}\n") && close($fh) && rename("$file.new", $file);
  if (!$ok && !$warned) { $warned = 1; print "  The game could not be saved in $DIR: $!\n" }
}
# the saved games, for the host - or for the computer this program runs on before anybody has joined there
sub saves_for {
  my ($p, $h, $id) = @_; return if $R{phase} ne 'lobby';
  my $c = stream_of($id); my $mine = $p ? $p == $h : $c && $c->{local} && !($h && $h->{local});
  return (($R{load} ? (load => $R{load}{card}) : ()), ($mine && @SAVES ? (saves => \@SAVES) : ()));
}
sub find_seats {     # whoever has the name of somebody in the saved game is that player
  my $l = $R{load} or return; my @n = map { lc($_->{name} // '') } @{$l->{meta}{players}};
  for my $p (@{$R{players}}) {
    next if defined $p->{seat};
    ($p->{seat}) = grep { my $i = $_; $n[$i] eq lc $p->{name} && !grep { defined $_->{seat} && $_->{seat} == $i } @{$R{players}} } 0 .. $#n;
    delete $p->{seat} unless defined $p->{seat};
  }
}
sub begin {     # $cur, card, world, state, file: the game starts (or goes on) for everybody
  @R{qw(cur card world state file phase n done load)} = (@_, 'play', 0, 0, undef); $R{rid}++; $_->{mid} = '' for @{$R{players}};
  $R{ctl} = control_for($R{cur}); room(); to_players(undef, 'start', start_json());
}
sub continue_game {
  my $l = $R{load}; my $m = $l->{meta}; my @seated;
  for my $i (0 .. $#{$m->{players}}) {      # everybody gets their old player back; who is not here counts as away
    my ($p) = grep { defined $_->{seat} && $_->{seat} == $i } @{$R{players}};
    $p ||= { id => '-', pid => ++$R{pid}, local => 0, online => 0, left => 1 };
    push @seated, $p;
  }
  $R{players} = \@seated; delete $_->{seat} for @seated;
  @{$seated[$_]}{qw(name color)} = @{$m->{players}[$_]}{qw(name color)} for 0 .. $#seated;
  $R{setup} = $m->{setup};
  begin($m->{cur} || 0, $m->{card}, $l->{world}, $l->{raw}, $l->{card}{id});
}
list_saves();
for my $sig (qw(INT TERM HUP)) { $SIG{$sig} = sub { save_game(); exit 0 } }

sub message {
  my ($id, $local, $line) = @_;
  my ($t, $arg) = split /\t/, $line, 2; $arg //= '';
  my $p = player($id); $p->{seen} = time if $p;
  my $h = host(); my $is_host = $p && $h && $p == $h;
  if ($t eq 'p') { return }
  if ($t eq 'j') {
    my $d = eval { $J->decode($arg) }; return unless ref $d eq 'HASH';
    if (!$p && $R{phase} eq 'play') {                    # a game is on: only somebody who was away can take their seat again
      my $n = lc($d->{name} // '');
      ($p) = grep { !$_->{online} && lc $_->{name} eq $n } @{$R{players}};
      if (!$p) { event(stream_of($id), 'no', '"playing"'); return }
      @$p{qw(id local mid)} = ($id, $local, '');
    } elsif (!$p) {
      if (@{$R{players}} >= $MAX_PLAYERS) { event(stream_of($id), 'no', '"full"'); return }
      $p = { id => $id, pid => ++$R{pid}, local => $local }; push @{$R{players}}, $p;
    }
    if ($R{phase} eq 'lobby') {
      set_player($p, $d);
      delete $p->{seat} if $R{load} && defined $p->{seat} && lc($R{load}{meta}{players}[$p->{seat}]{name} // '') ne lc $p->{name};
      find_seats();
    }
    @$p{qw(online left seen)} = (1, 0, time);
    if ($R{phase} eq 'play') { hand_over(); room(); event(stream_of($id), 'start', start_json()) } else { room() }
    return;
  }
  return unless $p;
  if ($t eq 'l') {
    if ($R{phase} eq 'lobby') { $R{players} = [grep { $_ != $p } @{$R{players}}] } else { @$p{qw(online left)} = (0, 1); hand_over() }
    return room();
  }
  if ($R{phase} eq 'lobby') {
    if ($t eq 'a') {                                      # "that's me": take a place in the saved game
      return unless $R{load} && $arg =~ /^[0-3]$/ && $R{load}{meta}{players}[$arg] && !grep { $_ != $p && defined $_->{seat} && $_->{seat} == $arg } @{$R{players}};
      $p->{seat} = $arg + 0; $p->{name} = $R{load}{meta}{players}[$arg]{name}; return room();
    }
    return unless $is_host;
    if ($t eq 'load') {
      $R{load} = undef; delete $_->{seat} for @{$R{players}};
      my ($card) = grep { $_->{id} eq $arg } @SAVES;
      if ($card && (my ($m, $world, $raw) = read_save($card->{id}))) { $R{load} = { card => $card, meta => $m, world => $world, raw => $raw }; find_seats() }
      return room();
    }
    if ($t eq 'x') { if (grep { $_->{id} eq $arg } @SAVES) { unlink "$DIR/$arg.save"; $R{load} = undef if $R{load} && $R{load}{card}{id} eq $arg; list_saves(); room() } return }
    if ($t eq 'u') { my $d = eval { $J->decode($arg) }; if (ref $d eq 'HASH' && length $arg < 2000) { $R{setup} = $d; room() } }
    elsif ($t eq 'k') { $R{players} = [grep { $_ == $p || $_->{pid} != ($arg =~ /^\d+$/ ? $arg : 0) } @{$R{players}}]; room() }
    elsif ($t eq 'go' && $R{load}) { continue_game() if defined $p->{seat} }
    elsif ($t eq 'go') {
      my ($card, $world, $state) = split /\t/, $arg, 3; $card = eval { $J->decode($card // '') };
      return unless defined $state && ref $card eq 'HASH' && ref $card->{players} eq 'ARRAY';
      # (somebody joined or left in the moment the host pressed the button: he has to press it again)
      my $same = @{$card->{players}} == @{$R{players}} && @{$R{players}} > 1 && !grep { ($card->{players}[$_]{color} // '') ne $R{players}[$_]{color} } 0 .. $#{$R{players}};
      return room() unless $same;
      my @d = localtime; begin(0, $card, $world, $state, sprintf '%04d%02d%02d-%02d%02d%02d', $d[5] + 1900, $d[4] + 1, @d[3, 2, 1, 0]);
    }
    return;
  }
  # ---- during a game ----
  if ($t eq 'end') { if ($is_host || $R{done}) { @$p{qw(online left)} = (1, 0); to_lobby(); room() } }
  elsif ($t eq 's') {
    my ($mid, $cur, $done, $card, $ev, $state) = split /\t/, $arg, 6;
    return unless defined $state && $cur =~ /^[0-3]$/ && $R{players}[$cur];
    return if ($p->{mid} // '') eq $mid;                            # sent twice, because our answer got lost
    if ($p->{pid} != $R{ctl}) { return event(stream_of($id), 'start', start_json()) }          # too late: back to how the game stands
    my $c = eval { $J->decode($card) }; return unless ref $c eq 'HASH';
    $p->{mid} = $mid; @R{qw(cur done card state)} = ($cur + 0, $done ? 1 : 0, $c, $state); $R{n}++;
    $R{ctl} = control_for($cur) unless $R{done};
    to_players($p, 's', qq({"ctl":$R{ctl},"n":$R{n},"ev":$ev,"st":$state})); event(stream_of($id), 'c', ctl_json());
    save_game(); room() if $R{done};
  }
}

# players come and go
my $ka = 0;
sub tick {
  my $now = time; my $changed = 0;
  for my $p (@{$R{players}}) {
    my $here = !$p->{left} && stream_of($p->{id}) && $now - $p->{seen} < $SILENT;
    if ($here) { delete $p->{gone}; if (!$p->{online}) { $p->{online} = 1; $changed = 1 } }
    else { $p->{gone} //= $now; if ($p->{online} && $now - $p->{gone} > $GRACE) { $p->{online} = 0; $changed = 1 } }
  }
  if ($R{phase} eq 'lobby') {
    my @keep = grep { !$_->{gone} || $now - $_->{gone} < $LOBBY_GRACE } @{$R{players}};
    if (@keep != @{$R{players}}) { $R{players} = \@keep; $changed = 1 }
  }
  room() if $changed;
  hand_over() if $R{phase} eq 'play' && !$R{done} && grep { $_->{online} } @{$R{players}};
  if ($now - $ka > 10) { $ka = $now; for (values %C) { $_->{out} .= ": still here\n\n" if defined $_->{es} } }
}

# ---------- http ----------
sub reply {
  my ($c, $code, $type, $body, @h) = @_;
  $c->{out} .= join("\r\n", "HTTP/1.1 $code", "Content-Type: $type", 'Content-Length: ' . length($body), 'Cache-Control: no-cache', 'X-Content-Type-Options: nosniff', @h, '', '') . $body;
}
sub request {
  my ($c, $method, $url, $head, $body) = @_;
  my ($path, $query) = split /\?/, $url, 2; $query //= '';
  $path =~ s/%([0-9a-f]{2})/chr hex $1/gie;
  my ($id) = $query =~ /(?:^|&)id=([A-Za-z0-9]{12,40})(?:&|$)/;
  if ($path eq '/mp/info') { return reply($c, '200 OK', $TYPE{json}, $J->encode({ settlers => 1, port => $PORT, addr => \@ADDR })) }
  if ($path eq '/mp/events' && $method eq 'GET' && $id) {
    my $old = stream_of($id); if ($old) { event($old, 'dup', '1'); $old->{close} = 1 }
    $c->{es} = $id; my $p = player($id); $p->{seen} = time if $p;
    $c->{out} .= "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: keep-alive\r\n\r\nretry: 1000\n\n";
    event($c, 'room', room_for($id)); event($c, 'start', start_json()) if $R{phase} eq 'play' && $p && !$p->{left};
    return;
  }
  if ($path eq '/mp/send' && $method eq 'POST' && $id && $head =~ /^X-Settlers:/mi) {      # (the header keeps other web sites out)
    for (split /\n/, $body) { s/\r//g; message($id, $c->{local}, $_) if length }
    return reply($c, '200 OK', 'text/plain', '');
  }
  return reply($c, '405 Method Not Allowed', 'text/plain', '') if $method ne 'GET' && $method ne 'HEAD';
  $path = '/index.html' if $path eq '/';
  my $ok = $path =~ m{^/(?:(?:index|help)\.html|(?:css|src|vendor|docs)/[\w./ -]+\.(\w+))$} && $path !~ m{/\.|//};
  my $file = $ROOT . $path;
  return reply($c, '404 Not Found', 'text/plain', "Not found\n") unless $ok && -f $file;
  my ($ext) = $path =~ /\.(\w+)$/; my @st = stat $file; my $tag = qq("$st[9]-$st[7]");
  if ($head =~ /^If-None-Match:\s*\Q$tag\E/mi) { $c->{out} .= "HTTP/1.1 304 Not Modified\r\nETag: $tag\r\nCache-Control: no-cache\r\n\r\n"; return }
  open my $fh, '<:raw', $file or return reply($c, '404 Not Found', 'text/plain', "Not found\n");
  my $data = do { local $/; <$fh> }; close $fh;
  reply($c, '200 OK', $TYPE{lc $ext} || 'application/octet-stream', $data // '', "ETag: $tag");
}
sub parse {
  my $c = shift;
  while (!defined $c->{es} && $c->{in} =~ /\r\n\r\n/) {
    my $end = $+[0]; my $head = substr $c->{in}, 0, $end;
    my ($len) = $head =~ /^Content-Length:\s*(\d+)/mi; $len ||= 0;
    if ($len > 2_000_000) { $c->{close} = 1; $c->{in} = ''; return }
    return if length $c->{in} < $end + $len;
    my $body = substr $c->{in}, $end, $len; $c->{in} = substr $c->{in}, $end + $len;
    my ($m, $u) = $head =~ /^([A-Z]+) (\S+) HTTP/; if (!$m) { $c->{close} = 1; return }
    request($c, $m, $u, $head, $body);
  }
  $c->{close} = 1 if length $c->{in} > 2_100_000 || ($c->{in} !~ /\r\n\r\n/ && length $c->{in} > 65536);
  $c->{in} = '' if defined $c->{es};
}
sub drop { my $c = shift; $sel_r->remove($c->{s}); delete $C{$c->{no}}; close $c->{s} }

my $url = "http://" . ($ADDR[0] // '127.0.0.1') . ":$PORT";
print "\n  Settlers of the World - play together on the same WiFi\n  ------------------------------------------------------\n";
print "  The others open this address in their browser:\n\n      $url\n\n";
print "      (if that does not work: " . join(', ', map { "http://$_:$PORT" } @ADDR[1 .. $#ADDR]) . ")\n\n" if @ADDR > 1;
print "  No network found - connect this computer to the WiFi first.\n\n" unless @ADDR;
print "  On this computer the game opens by itself (http://127.0.0.1:$PORT).\n  Keep this window open while you play. Ctrl-C or closing it ends the game for everybody.\n  The game is saved after every move, so you can continue it another time.\n\n";
if (!$NO_BROWSER) { my $o = $^O eq 'darwin' ? 'open' : 'xdg-open'; system("$o http://127.0.0.1:$PORT/ >/dev/null 2>&1 &") }

my $last_tick = 0;
while (1) {
  my $w = IO::Select->new(map { $_->{s} } grep { length $_->{out} } values %C);
  my ($rd, $wr) = IO::Select->select($sel_r, $w, undef, 0.5);
  for my $s (@{$rd || []}) {
    if ($s == $listen) {
      while (my $n = $listen->accept) {
        $n->blocking(0); setsockopt $n, IPPROTO_TCP, TCP_NODELAY, 1;
        my ($a, $b) = ($n->peerhost // '', $n->sockhost // '');
        $C{fileno $n} = { s => $n, no => fileno $n, in => '', out => '', local => ($a =~ /^127\./ || $a eq $b) ? 1 : 0 }; $sel_r->add($n);
        last if keys %C > 200;
      }
      next;
    }
    my $c = $C{fileno $s // -1} or next;
    my $k = sysread $s, my $buf, 65536;
    if ($k) { $c->{in} .= $buf; parse($c) }
    elsif (defined $k || !($!{EAGAIN} || $!{EWOULDBLOCK} || $!{EINTR})) { drop($c) }
  }
  # write what can be written now (also what the reads above just produced)
  for my $c (values %C) {
    if (length $c->{out}) {
      my $k = syswrite $c->{s}, $c->{out}, 262144;
      if ($k) { substr($c->{out}, 0, $k) = '' }
      elsif (!($!{EAGAIN} || $!{EWOULDBLOCK} || $!{EINTR})) { drop($c); next }
    }
    drop($c) if ($c->{close} && !length $c->{out}) || length $c->{out} > 50_000_000;
  }
  if (time - $last_tick > 0.5) { $last_tick = time; tick() }
}
