# Prompt for turning a schedule photo into `schedule.csv`

Copy everything inside the box below, paste it into any AI chat (Claude, ChatGPT, Gemini…), and attach the photo(s) of the schedule. If the schedule has more than one page, attach **all** the pages in the same message.

```
I'm attaching a photo of my store's weekly work schedule (it may be several pages). Convert it into a CSV file.

Output rules:
1. The first line must be exactly:  Name,Date,Start,End   (do NOT include employee IDs)
2. Write ONE ROW PER SHIFT. If a person has two shifts on the same day (two time pairs stacked in one day cell), write two rows for that day.
3. Date format: YYYY-MM-DD (for example 2026-11-25). Use the date printed at the top of that day's column.
4. Time format: h:mm AM/PM (for example 6:00 AM, 10:15 PM, 12:00 AM).
5. Overnight shifts (for example 10:00 PM to 4:00 AM) go on the day the shift STARTS. Do not split them.
6. Leave out days where a person has no shift. Do not include the "Week Total Hrs" column.
7. Keep names exactly as printed (for example "Employee A").
8. Combine all pages into one CSV. If the same person appears on two pages, keep all their shifts.

Before you answer, check your work using the "Week Total Hrs" column: for each person, add up the length of their shifts, and subtract 30 minutes for every shift that is 5 hours or longer. The result should equal that person's Week Total. If it doesn't, look at the photo again for that person (rows can look shifted where the paper is folded or tilted) and fix it. Tell me about any person whose total still doesn't match.

Reply with only the CSV inside one code block, then the list of any mismatches.
```

## Then

1. Copy the CSV the AI gives you into a file named **`schedule.csv`**. Many AI chats also offer a download button.
2. Optional: open the website, tap **Preview a CSV file** at the bottom, and pick your new file. This shows the new schedule on your device only, so you can check it first.
3. Upload it to GitHub so everyone sees it. The steps are in [README.md](README.md#updating-the-schedule-every-week).
