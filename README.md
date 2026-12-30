# Work Schedule

A simple website for checking the weekly work schedule. It works best on phones.

**Live site:** https://fahim-alam1.github.io/Schedule/

## Features

- Search by name, or pick someone from the ☰ menu
- Switch between this week and next week; tap a day to see who's working
- Tap ☆ on your card to pin yourself to the top

## Adding a new week

`schedule.csv` can hold more than one week. The site opens on the current week and shows next week once it's added.

1. Give a photo of the new schedule to an AI, along with the prompt in [AI_PROMPT.md](AI_PROMPT.md).
2. *(Optional)* Check the AI's file on the Preview page: https://fahim-alam1.github.io/Schedule/preview.html
3. On GitHub, open `schedule.csv` and tap ✏️ **Edit**.
4. Paste the new rows at the bottom, without the `Name,Date,Start,End` line, then tap **Commit changes**.

The site updates in about a minute. Weeks that ended more than a week ago are hidden automatically; you can delete their rows whenever you like.

To fix a week that's already posted, replace that week's rows instead of adding them again.

## CSV format

One row per shift:

```csv
Name,Date,Start,End
Employee A,2026-11-25,6:00 AM,2:00 PM
```

The store's day runs from 4 AM to 4 AM, the same as the paper schedule. A shift that starts after midnight, such as 12:00 AM – 4:00 AM, keeps the date of the column it's printed in, and the site treats it as that night. Between midnight and 4 AM the site still shows the previous day as today. The site always uses Sacramento time (Pacific), whatever time zone the phone is set to.
