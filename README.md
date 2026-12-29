# Work Time Left

Work Time Left is a browser extension that estimates when you can clock out to meet a daily or weekly paid-hours target.

## Features

- Daily and weekly clock-out projections from manual entries or your Paychex timecard.
- A weekly planner for clock-ins, unpaid breaks, and planned clock-outs or paid hours.
- Countdowns for remaining paid work or total time until clock-out.
- Editable targets and timecard overrides, with settings saved on your device.
- Hours:Minutes, decimal hours, and minutes, plus light and dark themes.

## Installation

1. Clone or download this repository. If you downloaded a ZIP, extract it.
2. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
3. Turn on **Developer mode**, select **Load unpacked**, and choose the folder containing `manifest.json`.
4. Open **Work Time Left** from the browser's Extensions menu. Pin it to the toolbar if you use it often.

## Quick start

### Enter your time manually

1. Open the extension and select the gear to open **Settings**. The defaults are **Manual**, **Day**, an **8:00** daily target, and **Hours:Minutes**. Change the target or units if needed, then use the back arrow. Settings save automatically.
2. Enter today's first **Clock-in** and total **Unpaid time**, including any lunch or breaks you still plan to take.
3. Read **Projected clock-out** and **Working time left**. To change the target for today, check the box next to **Paid target today**.

If you clock in at 8:00 AM and plan to work 8 paid hours with a 30-minute lunch, your projected clock-out is 4:30 PM.

### Use your Paychex timecard

1. Sign in to Paychex in your browser and open your timecard.
2. In the extension's **Settings**, set **Mode** to **Paychex** and allow site access if prompted.
3. Reload your Paychex timecard page, open the extension, and click **Refresh from Paychex**.
4. Check the clock-in, unpaid time, and projection. Use the checkbox beside a captured value to override it, such as when you want to include a break you haven't taken yet.

### Plan your week

Click **Daily** at the top of the calculator to switch to **Weekly**. In **Settings**, set your **Weekly target** and **Week starts**. Use today's column for your current shift and fill in future days where your schedule differs.

## User manual

### Settings reference

| Setting | Default | What it controls |
| --- | --- | --- |
| Mode | Manual | Enter time yourself or use Paychex records. |
| Calculate for | Day | Estimate today's clock-out or plan the full week. |
| Daily target | 8 hours | Set the daily paid-hours goal and the default for weekdays in the weekly planner. |
| Weekly target | 40 hours | Set the total paid-hours goal for the week. |
| Weekly paid-time entry | Clock-out time | Enter clock-out times or choose **Paid duration** to enter each day's paid hours directly. |
| Week starts | Sunday | Choose the first day of the seven-day planner. |
| Time units | Hours:Minutes | Display durations as `8:30`, `8.5` hours, or `510` minutes. Clock-in and clock-out stay in clock time. |
| Countdown | Working hours | Show remaining paid work. Choose **Elapsed time** to include breaks and overnight gaps until the projected clock-out. |
| Theme and Dark mode | Slate Blue, Dark mode off | Choose the popup's color palette and appearance. |

### Daily calculations

- The projected clock-out is your first clock-in plus your paid target and total unpaid time. Check saved clock-in and break values when you start a new day.
- In Paychex, the extension uses the earliest captured clock-in and estimates unpaid time from reported breaks or gaps between punches. Enter missing values directly or use an override to correct a captured value.
- The working countdown estimates paid time based on the total unpaid duration you entered. A break you haven't taken yet can affect that estimate.

### Weekly calculations

- The planner subtracts paid time before today from your weekly target and schedules the rest across the current week.
- In **Manual**, past days use their paid targets unless you enter a complete shift in **Clock-out time** mode. Adjust past days to match the hours you worked. In **Paychex**, past days normally use recorded regular and overtime hours.
- Future days with blank clock-in or unpaid fields use today's values. Weekdays default to your daily target and weekends default to zero.
- In **Clock-out time** mode, enter a future day's planned clock-out to set its paid hours from that day's shift and unpaid time. In **Paid duration** mode, enter paid hours directly. Set a day's paid duration to zero to skip it, or clear it to restore its default.
- Weekly entries save by date and mode. Daily entries and overrides have their own saved values.

Use the results as estimates. The calculator does not apply payroll rounding or overtime premiums. Overnight manual shifts are unsupported.

## Troubleshooting

| What you see | What to check |
| --- | --- |
| Paychex tab or timecard not found | Sign in at `paychex.centralservers.com`, open and reload the timecard, then click **Refresh from Paychex**. Check the extension's **Site access** if Chrome blocks the connection. |
| Paychex totals look old | Check **Last Updated** in the popup. Reload the timecard and refresh the extension. After updating the extension itself, reload it on the Extensions page first. |
| Clock-out unavailable | Enter today's clock-in or enable a clock-in override in Paychex mode. Check that the clock-in has already happened. In Week view, use today's column. |
| Target exceeds this week's planned hours | Check the week start, earlier paid hours, and planned shifts. Add paid hours to the remaining days or adjust the weekly target. |
| Paychex capture is paused | Open your timecard and click **Refresh from Paychex** to resume capture after clearing the cache. |

## Privacy and permissions

The extension stores your settings, work inputs, overrides, and latest captured timecard on your device. The cached timecard can still be used after closing the Paychex tab. Paychex access is read-only. The extension does not send your work data to an external service, request or store your Paychex password, or clock you in or out.

Open **Settings → Privacy** to manage saved data.

- **Clear cache** deletes saved work inputs and timecard records, keeps your settings, and pauses Paychex capture until you refresh.
- **Clear data** also resets all settings to their defaults, including returning to Manual mode.

| Browser permission | Why it is used |
| --- | --- |
| `activeTab` | Lets the extension access the current browser tab when you invoke it. |
| `scripting` | Lets the extension set up read-only timecard capture on the Paychex page. |
| `storage` | Saves settings, work inputs, and the latest timecard locally. |
| `https://paychex.centralservers.com/*` | Grants site access to the supported Paychex timecard domain. |
