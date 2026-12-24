# google

The Google sign-in's own folder (patch 108), mounted into the API container at `/google`. Git ignores everything in it except this file.

- `tokens.json`: written by the API when you sign in on the hub's Google page (`hub.home/google.html`), and again each time it renews a sign-in. It holds up to two Google accounts, each with its refresh token (a secret that lets the hub read that account's calendar, with Gmail added (patch 109) all its email's headers, with the email reader on (record 0335) all its email and sending as that account, and with YouTube added (patch 166) its whole YouTube account read-only, until you sign out or remove the hub's access in your Google account), the label you gave it, the permissions granted and when it was signed in and last renewed. The API writes it readable only by its own user (mode 600). Never copy it, print it or commit it, and Claude Code is told not to read this folder.
- `tokens.json.saving`: only there for a moment while the API writes `tokens.json`. A leftover one is a save that was cut off, and is safe to delete while the API is stopped.

The Google page's "Sign out" button removes one account and asks Google to revoke it. Deleting `tokens.json` while the API is stopped signs both out, but Google still holds the access until you remove it under "Third-party apps and services" in your Google account (myaccount.google.com/connections).
