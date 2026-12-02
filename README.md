# Work Schedule website

A static website for viewing the weekly work schedule, built mainly for phones. It needs no server and runs on GitHub Pages for free.

- **Search** by name.
- **Day buttons**: "Week" shows everyone's whole week. Tapping a day shows who works that day, sorted by start time. Today is marked with a green dot and opens by default.
- **☆ This is me**: tap the star on your card in the Week view. Your card moves to the top and is highlighted in green on every day. This is saved on that phone only.
- **On now**: on today's view, people whose shift is in progress get a green tag. After midnight, people still working an overnight shift from the night before appear at the top under "Still on from last night".
- Weekly hours take off a 30-minute break for every shift of 5 hours or more. This matches the "Week Total Hrs" on the paper schedule.

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The website. |
| `schedule.csv` | **The schedule.** Replace this file every week. |
| `AI_PROMPT.md` | Prompt to give an AI together with the photo, so it outputs a correct `schedule.csv`. |

## CSV format

One row per shift. A person with two shifts in a day gets two rows. An overnight shift goes on the day it starts.

```csv
Name,Date,Start,End
Bryan S,2026-11-27,2:00 PM,10:00 PM
Ebony T,2026-11-25,4:00 AM,6:00 AM
Ebony T,2026-11-25,8:00 PM,3:00 AM
```

Employee IDs are deliberately left out, because the site is public.

The site also accepts these variations: `06:00AM`, `6am`, `18:00`, dates like `11/25/2026`, and header names in any letter case.

## Putting it on GitHub Pages (one time)

1. Create a free account at github.com, then create a **new repository** (for example `schedule`).
2. On the repository page, tap **Add file → Upload files**, then upload `index.html`, `style.css`, `app.js` and `schedule.csv`. Tap **Commit changes**.
3. Go to **Settings → Pages**. Under "Build and deployment", set **Source: Deploy from a branch**, **Branch: main**, folder **/ (root)**, and tap **Save**.
4. After about a minute the site is live at `https://YOUR-USERNAME.github.io/schedule/`. Share that link with coworkers. They can "Add to Home Screen" from Safari or Chrome so it works like an app.

> **Privacy note:** On a free GitHub account the repository and the website are **public**. Anyone who finds the link can see names and shift times. The page asks search engines not to list it, but that is not real protection. The paper schedule says "Confidential… Not for outside dissemination," so check with your manager before posting it. Employee IDs are already left out on purpose. Keep it that way.

## Updating the schedule every week

1. Take a photo of the new schedule. Give it to an AI along with the prompt in `AI_PROMPT.md`, and save the answer as `schedule.csv`.
2. *(Optional check)* Open the website, tap **Preview a CSV file** at the bottom, and pick the file. This shows it only on your device.
3. On GitHub, open the repository, tap **Add file → Upload files**, choose the new `schedule.csv`, and tap **Commit changes**. It replaces the old one.
4. Within about a minute, everyone who opens or refreshes the site sees the new week.

## Running it on your computer

Opening `index.html` by double-clicking won't load the CSV, because browsers block that for local files. Serve the folder instead:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.
