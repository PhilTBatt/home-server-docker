package home.hub.app

val samplePicture = Picture(
    top = Top("Next train", "08:09", "7 min late, was 08:02", Tone.LATE, clock = true, platform = "4", leave = "Leave by 07:55", more = "Then 08:17, 08:32", short = "7 min late", opens = Page.TRAIN),
    head = "Today",
    rows = listOf(Row("09:30", "Stand-up", false), Row("11:00", "Planning", false), Row("18:30", "Five-a-side", false)),
    tail = "Tomorrow: 08:15 Dentist",
    foot = "Updated 07:41",
    talk = true,
)
