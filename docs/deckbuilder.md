# The deckbuilder's database

The hub keeps the runs of my deckbuilder game, a card table I can tweak from the phone, and how each card and element does (record 0162). The game posts each run at its end with its own token. Everything here is off until `DECKBUILDER=on`.

## Settings (`api/.env`)
- `DECKBUILDER`: `off` unless set, or `on`. It isn't a switch chore.
- `DECKBUILDER_TOKEN`: the game's own token, needed with `DECKBUILDER=on`: 32 to 200 printable characters, different from `API_TOKEN`, `WALL_TOKEN` and, with `LOCATION=on`, `LOCATION_TOKEN` (`openssl rand -hex 24` makes one). It opens two routes only, and only over https: `POST /deckbuilder/runs` and `GET /deckbuilder/cards`. It's a secret: never print it.
- `JARVIS_DECKBUILDER` in `jarvis/.env`: `off` unless set, or `on` (needs `JARVIS_HUB_TOOLS=on`), so Jarvis can answer "How are the Earth cards doing?". He only reads.

## Files (`api/data/deckbuilder/`, mounted at `/data/deckbuilder`)
- `runs.jsonl`: one run a line, as the game sent it plus `receivedAt`. The newest 1,000 are kept (the file is trimmed once it's 50 over). Lines that aren't runs are left out and counted (`skipped`); if the file can't be read at all, new runs are refused (409) until it's fixed or moved.
- `cards.json`: the card table, mine to write; copy `api/src/modules/deckbuilder/cards.example.json` to start. It's read every time, so an edit counts straight away. If it's bad, the phone says why (by card number, never repeating what's in it), and nothing writes over it.

## The run format
A JSON object with exactly these fields (`act` may be left out); anything else, at any level, is refused with a 400 that names the field:

| Field | What |
|---|---|
| `id` | The game's own id for the run: 1 to 64 letters, digits, `_` or `-`. The same id again is kept once (200), so a retry is safe. |
| `seed` | The run's seed as text (a `ulong` would overflow JSON numbers): 1 to 64 letters, digits, `_` or `-`. |
| `version` | The game's version: 1 to 32 letters, digits, `.`, `+` or `-`. |
| `startedAt`, `endedAt` | UTC times like `2026-01-31T20:15:00Z` (up to 7 decimal places). A run is at most 7 days long and not in the future. |
| `cards` | Every card picked, in order, by id (1 to 40 letters, digits, `_` or `-`), at most 200. |
| `choices` | At most 300, each `{ floor, kind, picked, offered? }`: `floor` 0 to 999, `kind` like `card`, `rest`, `shop` or `path` (lower-case letters and `-`), `picked` an id or `null`, `offered` up to 10 ids. |
| `floor` | How far the run got: 0 to 999. |
| `act` | Optional: 0 to 99. |
| `won` | `true` or `false`. |
| `endedBy` | What ended it, like `Stone Golem` or `won`: 1 to 60 letters, digits, spaces and `' . , -`. |

A body is at most 32 KB.

## The card table
`{ "cards": [ ... ] }`, up to 500 cards, each `id`, `name` (1 to 40 letters, digits, spaces and `' . , -`), `element` and `type` (letters and single spaces, up to 20, like `Earth` and `Attack`), `cost` (0 to 10) and `numbers` (up to 8, each a name like `damage` and a whole number from 0 to 999). The hub adds `changedAt` and `changedBy` (`phone` or `claude`) when a card is changed. `changedBy` is what the request said, not proof of who changed it: anything with the hub's token can say either.

A change (`POST /deckbuilder/cards/<id>`, the hub's token only) takes `{ "by": "phone" or "claude" }` with any of `name`, `cost` and `numbers`, and only numbers the card already has. A new card, element or number goes in the file.

## Win rates (`GET /deckbuilder`, optional `?element=Earth`)
- `runs`: every run kept, how many won and the rate (0 to 1).
- `elements`: each element with its number of cards and the runs that had at least one of its cards, won and rate. Cards the table doesn't have are `Unknown`.
- `cards`: every card in the table, and at most 20 cards it doesn't have (most picked first, `unknownMore` counts the rest), each with the table's details, `runs` (runs it was in, once per run), `copies`, `won`, `rate`, and `sinceChange` (the same for runs started after its last change).
- `few` is true under 5 runs: too few to say much. A rate is what happened in runs that had the card, not proof the card caused it.
- `recent`: the 10 newest runs; `GET /deckbuilder/runs/<id>` gives one in full, choices and all.
- `table`: `ok`, `none` or `bad`, with why.

## Wiring the game in (C#)
The game reads the token from an environment variable, so it's never in the game's code or repo. On the PC, in PowerShell (it lasts for new windows; paste the token from the server's `api/.env` by hand):

```powershell
[Environment]::SetEnvironmentVariable("HUB_DECKBUILDER_TOKEN", "paste-the-token-here", "User")
```

The PC must trust Caddy's root certificate (as for `https://hub.home`), since the game's token is refused over plain http.

```csharp
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;

public sealed record HubChoice(
    [property: JsonPropertyName("floor")] int Floor,
    [property: JsonPropertyName("kind")] string Kind,
    [property: JsonPropertyName("picked")] string? Picked,
    List<string>? Offered = null)
{
    [JsonPropertyName("offered")]
    public List<string> Offered { get; init; } = Offered ?? new();
}

public sealed record HubRun(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("seed")] string Seed,
    [property: JsonPropertyName("version")] string Version,
    [property: JsonPropertyName("startedAt")] string StartedAt,
    [property: JsonPropertyName("endedAt")] string EndedAt,
    [property: JsonPropertyName("cards")] List<string> Cards,
    [property: JsonPropertyName("choices")] List<HubChoice> Choices,
    [property: JsonPropertyName("floor")] int Floor,
    [property: JsonPropertyName("act")] int Act,
    [property: JsonPropertyName("won")] bool Won,
    [property: JsonPropertyName("endedBy")] string EndedBy);

public static class HubRuns
{
    private static readonly HttpClient Client = new() { BaseAddress = new Uri("https://api.home"), Timeout = TimeSpan.FromSeconds(10) };

    public static string Utc(DateTime at) => at.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);

    public static async Task<bool> SendAsync(HubRun run)
    {
        var token = Environment.GetEnvironmentVariable("HUB_DECKBUILDER_TOKEN");
        if (string.IsNullOrEmpty(token)) return false;
        using var request = new HttpRequestMessage(HttpMethod.Post, "/deckbuilder/runs") { Content = JsonContent.Create(run) };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        try
        {
            using var response = await Client.SendAsync(request);
            return response.IsSuccessStatusCode;
        }
        catch (HttpRequestException)
        {
            return false;
        }
    }
}

public static class Example
{
    public static Task<bool> SendMadeUpRun() => HubRuns.SendAsync(new HubRun(
        Id: Guid.NewGuid().ToString("N"),
        Seed: 123456789UL.ToString(CultureInfo.InvariantCulture),
        Version: "0.4.2",
        StartedAt: HubRuns.Utc(DateTime.UtcNow.AddMinutes(-40)),
        EndedAt: HubRuns.Utc(DateTime.UtcNow),
        Cards: new() { "stone-fist", "ember", "stone-fist" },
        Choices: new() { new(1, "card", "stone-fist", new() { "stone-fist", "ember", "moss-wall" }), new(2, "rest", null) },
        Floor: 12,
        Act: 2,
        Won: false,
        EndedBy: "Stone Golem"));
}
```

A 201 means kept, a 200 means that id was already there, a 400 says which field is wrong, a 401 is a wrong token, a 403 is plain http, and a 404 means `DECKBUILDER` is off. `SendAsync` never throws on a network problem, so a hub that's down doesn't crash the game; keep the run and try again later if you want none lost. To use numbers tweaked on the phone, `GET /deckbuilder/cards` with the same header gives `{ table, cards }`.
