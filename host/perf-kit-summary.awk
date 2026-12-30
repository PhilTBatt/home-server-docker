function number(value) {
  if (value == "") return "-"
  if (value == int(value)) return sprintf("%d", value)
  return sprintf("%.1f", value)
}

function sort_list(list, count,    i, j, swap) {
  for (i = 2; i <= count; i++) {
    swap = list[i]
    for (j = i - 1; j >= 1 && list[j] + 0 > swap + 0; j--) list[j + 1] = list[j]
    list[j + 1] = swap
  }
}

function median_of(key, count,    i, list) {
  for (i = 1; i <= count; i++) list[i] = values[key, i]
  sort_list(list, count)
  if (count % 2) return list[(count + 1) / 2]
  return (list[count / 2] + list[count / 2 + 1]) / 2
}

function spread(key,    count, i, low, high, low_at, high_at) {
  count = counts[key]
  if (count == 0) return ""
  low = high = values[key, 1]
  low_at = high_at = clocks[key, 1]
  for (i = 2; i <= count; i++) {
    if (values[key, i] + 0 < low + 0) { low = values[key, i]; low_at = clocks[key, i] }
    if (values[key, i] + 0 > high + 0) { high = values[key, i]; high_at = clocks[key, i] }
  }
  return sprintf("lowest %s at %s, median %s, highest %s at %s (%d %s)", number(low + 0), low_at, number(median_of(key, count)), number(high + 0), high_at, count, (count == 1 ? "sample" : "samples"))
}

function peak(key,    count, i, high) {
  count = counts[key]
  high = values[key, 1]
  for (i = 2; i <= count; i++) if (values[key, i] + 0 > high + 0) high = values[key, i]
  return high + 0
}

function add(key, value, clock) {
  if (!(key in counts)) { counts[key] = 0; order[++keys] = key }
  counts[key]++
  values[key, counts[key]] = value
  clocks[key, counts[key]] = clock
}

function host_line(key, label,    text) {
  text = spread(key)
  if (text == "") return
  if (key ~ /^swap_used_mb$|^free_swap_used_mb$/) text = text sprintf(", first %s, last %s", number(values[key, 1] + 0), number(values[key, counts[key]] + 0))
  printf "  %s: %s\n", label, text
}

function print_host(    i, key, name, names, count, j, swap, lost, pings) {
  print "== The server"
  host_line("cpu_busy_percent", "CPU busy (%)")
  host_line("load1", "Load (1 minute)")
  host_line("mem_available_mb", "Memory available (MB)")
  print "== Swap, from three places"
  host_line("swap_used_mb", "Swap used, /proc/meminfo (MB)")
  host_line("free_swap_used_mb", "Swap used, free -m (MB)")
  host_line("swap_in_pages_per_s", "Pages read back from swap a second, /proc/vmstat")
  host_line("swap_out_pages_per_s", "Pages written to swap a second, /proc/vmstat")
  print "== Wi-Fi and the router"
  if (counts["wifi_signal_dbm"] + counts["wifi_tx_mbit"] == 0) print "  Wi-Fi link: no readings (not on Wi-Fi, or iw isn't installed)"
  host_line("wifi_signal_dbm", "Signal (dBm)")
  host_line("wifi_tx_mbit", "Sending rate (Mbit/s)")
  host_line("wifi_rx_mbit", "Receiving rate (Mbit/s)")
  host_line("ping_ms", "Ping to the router (ms)")
  pings = counts["ping_lost"] + 0
  lost = 0
  for (i = 1; i <= pings; i++) lost += values["ping_lost", i]
  if (pings > 0) printf "  Pings lost: %d of %d\n", lost, pings
  else print "  Ping: none sent (no default route)"
  print "== Containers, memory (MB)"
  count = 0
  for (i = 1; i <= keys; i++) if (order[i] ~ /^mem_mb:/) names[++count] = order[i]
  for (i = 2; i <= count; i++) {
    swap = names[i]
    for (j = i - 1; j >= 1 && peak(names[j]) < peak(swap); j--) names[j + 1] = names[j]
    names[j + 1] = swap
  }
  if (count == 0) print "  none read (docker isn't answering, or nothing is running)"
  for (i = 1; i <= count; i++) {
    name = substr(names[i], 8)
    printf "  %s: %s", name, spread(names[i])
    if (counts["cpu_percent:" name] > 0) printf "; CPU %% median %s, highest %s", number(median_of("cpu_percent:" name, counts["cpu_percent:" name])), number(peak("cpu_percent:" name))
    printf "\n"
  }
  if (counts["mem_mb:api"] > 0) printf "  The API's highest: %s MB (the number to choose its memory limit from)\n", number(peak("mem_mb:api"))
  else if (count > 0) print "  The API: not running, so no reading for its memory limit"
}

function print_timings(    n, s, i, during, total, all, label) {
  if (state == "no-hub") { print "== Jarvis's stage timings: not read (no api/.env with API_TOKEN beside the kit; run it from ~/docker on the server)"; return }
  if (state == "off") { print "== Jarvis's stage timings: not read (they're switched off in the hub)"; return }
  if (state != "read") { print "== Jarvis's stage timings: not read (the hub didn't answer)"; return }
  if (answers == 0) { print "== Jarvis's stage timings: the hub has none yet (he tells it within 5 minutes of an answer, with JARVIS_LOG=on in jarvis/.env)"; return }
  during = 0
  for (i = 1; i <= answers; i++) if (since != "" && at[i] >= since) during++
  printf "== Jarvis's stage timings (ms), his last %d %s, %d during this run\n", answers, answers == 1 ? "answer" : "answers", during
  n = split("wake recording whisper claude sentence kokoro playback", stages, " ")
  split("Wake word,Recording,Whisper,Claude's first words,First sentence,Kokoro,Playback", labels, ",")
  for (s = 1; s <= n; s++) {
    label = labels[s]
    if (spread(stages[s]) == "") printf "  %s: none\n", label
    else printf "  %s: %s\n", label, spread(stages[s])
  }
  if (spread("wait") != "") printf "  You stopping talking to his first sound (Whisper to playback): %s\n", spread("wait")
  print "  (times are when each answer was logged, in UTC)"
}

function compare_line(key, label,    on, off) {
  on = spread("as-it-was" SUBSEP key)
  off = spread("off" SUBSEP key)
  if (on == "" && off == "") return
  printf "%s\n", label
  printf "  power saving %-4s %s\n", first ":", on == "" ? "no readings" : on
  printf "  power saving %-4s %s\n", "off:", off == "" ? "no readings" : off
}

function lost_line(side, label,    i, lost) {
  lost = 0
  for (i = 1; i <= counts[side SUBSEP "ping_lost"]; i++) lost += values[side SUBSEP "ping_lost", i]
  printf "  power saving %-4s %d of %d lost\n", label ":", lost, counts[side SUBSEP "ping_lost"] + 0
}

function print_compare() {
  printf "== Wi-Fi power saving, %s (as it was) and off, side by side\n", first
  compare_line("ping_ms", "Ping to the router (ms)")
  print "Pings lost"
  lost_line("as-it-was", first)
  lost_line("off", "off")
  compare_line("wifi_signal_dbm", "Signal (dBm)")
  compare_line("wifi_tx_mbit", "Sending rate (Mbit/s)")
  compare_line("wifi_rx_mbit", "Receiving rate (Mbit/s)")
  compare_line("cpu_busy_percent", "CPU busy (%)")
  print "Compare the medians and the highest: a few minutes can be noisy, so try it twice before making it permanent."
}

part == "host" && NF == 4 && $4 ~ /^-?[0-9.]+$/ { add($3, $4, $2) }

part == "compare" && NF == 4 && $4 ~ /^-?[0-9.]+$/ { add((FILENAME ~ /samples-off\.tsv$/ ? "off" : "as-it-was") SUBSEP $3, $4, $2) }

part == "timings" && NF == 8 {
  answers++
  at[answers] = $1
  clock = substr($1, 12, 8)
  total = 0
  all = 1
  n = split("wake recording whisper claude sentence kokoro playback", stages, " ")
  for (s = 1; s <= n; s++) {
    if ($(s + 1) ~ /^[0-9]+$/) add(stages[s], $(s + 1), clock)
    if (s >= 3) { if ($(s + 1) ~ /^[0-9]+$/) total += $(s + 1); else all = 0 }
  }
  if (all) add("wait", total, clock)
}

END {
  if (part == "host") print_host()
  if (part == "timings") print_timings()
  if (part == "compare") print_compare()
}
