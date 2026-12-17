Address: https://reelkeep.example/releases
Title: Releases | reelkeep
Published: none shown (newest entry 15 December 2026)

Releases

5.3.0 (15 December 2026)
- Changed: the migration from 4.x is rewritten to work in batches. It uses less memory on big libraries, and carries on from where it stopped if the container is stopped part-way.

5.2.1 (8 December 2026)
- Fixed: migrate --check listed hand-set PNG posters as missing. They were converted fine.

5.2.0 (17 November 2026)
- Changed: the migration now keeps watch history for series episodes. 5.0 and 5.1 kept it for films only.

5.1.0 (6 October 2026)
- New: migrate --check lists what the migration would convert and anything it can't, and writes nothing.
- New: backup --to <folder> copies library.db, posters and reelkeep.toml.

5.0.1 (2 September 2026)
- Fixed: some hand-set posters weren't carried over by the migration.

5.0.0 (19 August 2026)
- New library format. 5.x converts a 4.x library the first time it starts. This is one-way: 4.x can't open a converted library and there's no tool to convert back, so copy your data folder first.

4.8.1 (30 July 2026)
- Fixed: a security issue in the web login. This is the last 4.x release.
