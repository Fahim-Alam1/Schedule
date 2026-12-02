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

1. Take a photo of the new schedule. Give it to an AI along with the prompt in `AI_PROMPT.md`, and save the answer as a `.csv` file. The file name doesn't matter.
2. Open the website and tap **Preview a CSV file** at the bottom. Pick the file and check that the schedule looks right.
3. Tap **Publish for everyone** in the green box at the top. This button only appears on a device you've connected; see the next section.
4. Within about a minute, everyone who opens or refreshes the site sees the new week.

If you haven't connected a device, use this instead: on GitHub, open the repository, tap **Add file → Upload files**, choose the new file (named exactly `schedule.csv`), and tap **Commit changes**.

## Publishing from the website (one-time setup per phone)

The site can upload the CSV to GitHub for you. Coworkers never see this. It only works on a device where you've saved a token.

**1. Create a token** (a password that can only change this one repository):

1. On GitHub, go to **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token** (direct link: github.com/settings/personal-access-tokens/new).
2. Give it a name, for example `schedule-site`. Set an expiration, for example 1 year.
3. Under **Repository access**, choose **Only select repositories** and pick `schedule`.
4. Under **Permissions → Repository permissions**, set **Contents** to **Read and write**. Leave everything else alone.
5. Tap **Generate token** and copy it. It starts with `github_pat_`.

**2. Connect your phone:**

1. Open the site with `#admin` at the end, for example `https://YOUR-USERNAME.github.io/schedule/#admin`.
2. Scroll to **Admin: publish to GitHub**. The repository is usually filled in already; if not, type `YOUR-USERNAME/schedule`.
3. Paste the token and tap **Save & test**. You should see "Connected".

**Safety:**
- The token is stored only in that browser on that phone. It is never put into the repository.
- Anyone who has your unlocked phone could replace the schedule, but they couldn't do anything else to your GitHub account.
- To disconnect a phone, tap **Forget token**. To shut the token off everywhere, delete it on GitHub under the same Fine-grained tokens page.
- Every publish is saved as a commit, so you can always restore an earlier week from the repository's history.

## Running it on your computer

Opening `index.html` by double-clicking won't load the CSV, because browsers block that for local files. Serve the folder instead:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.
