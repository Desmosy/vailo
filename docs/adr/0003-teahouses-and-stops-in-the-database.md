# Teahouses and Stops live in the database; the rest of a Route Pack stays a file

A Route Pack is split in two. Teahouses and Stops are rows in the database, edited by Staff in the Staff area. The rest — the trail line, the heights along it, the suggested days, warnings, permits and Variants — stays one file per Route, served by the `route-pack` function.

Teahouses change after every Staff phone call: open or closed this season, shower, charging, wifi, beds, and when that was last confirmed. Stay Requests point at one Teahouse, and a Trek Plan points at a Stop for each Night, so both need ids that last and rows the database can join to. Editing those facts in a file would mean a code change and a deploy for every phone call. The trail and the written content change rarely, are reviewed as a whole when a pack is Checked, and are easier to review as a file.

## Considered options

- **Everything in the file (as in the first draft).** Simple, but every Teahouse update needs a deploy, and Stay Requests would point at ids inside a file the database can't check.
- **Everything in the database.** One place for all of it, but the trail line and heights are large, rarely edited, and need a Staff editor we'd have to build for nothing.

## Consequences

- Each Teahouse and Stop keeps its OpenStreetMap id where it came from one, so a later OpenStreetMap update can be matched rather than duplicated.
- The `route-pack` function merges the file with the Teahouse and Stop rows when it serves a pack, and the device keeps the merged copy for offline use.
- A Teahouse removed from the file's map but still in the database (or the other way round) is a bug to watch for; the Staff editor shows Teahouses with no position on the trail.
