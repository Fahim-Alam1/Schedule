# Work Schedule

A simple website for checking the weekly work schedule. It works best on phones.

**Live site:** https://fahim-alam1.github.io/Schedule/

## Features

- Search by name
- See the whole week, or tap a day to see who's working
- Tap ☆ on your card to pin yourself to the top

## Updating the schedule

1. Give a photo of the new schedule to an AI, along with the prompt in [AI_PROMPT.md](AI_PROMPT.md).
2. Save the answer as `schedule.csv`.
3. *(Optional)* Check it on the Preview page: https://fahim-alam1.github.io/Schedule/preview.html
4. On GitHub, go to **Add file → Upload files**, upload `schedule.csv`, and tap **Commit changes**.

The site updates in about a minute.

## CSV format

One row per shift:

```csv
Name,Date,Start,End
Employee A,2026-11-25,6:00 AM,2:00 PM
```
