DGP1.eyJ2IjoxLCJyIjoiMjIzMDEyIiwibiI6IlNhaWxlZSBDaGF2YW4iLCJzIjoxNzk3MjI3MzU4ODg2LCJhIjp7ImExIjoiMjcyMDU5IiwiYTIiOiI2Nzk1Ni4wOCIsImEzIjoiMjAiLCJhNCI6IjQyLjAzIiwiYTYiOiI2Nzk2NC44MCIsImE3IjoiMTYiLCJhNSI6Ik1INTczMi0xLCBNSDY1MzktMywgTUg3ODI0LTEsIE1IMzY1NC0xLCBNSDM3MzUtMiwgTUgxODE1LTIifSwidCI6eyJhMSI6WzgxNDExMDQsODE0MTEwNF0sImEyIjpbODE1MTQxMiw4MTUxNDEyXSwiYTMiOls4MTYxNDMxLDgxNjE0MzFdLCJhNCI6WzgxNzI1NjcsODE3MjU2N10sImE2IjpbODE4NDIwMSw4MTg0MjAxXSwiYTciOls4MTg5MDY0LDgxODkwNjRdLCJhNSI6WzgxOTg2MTIsODE5ODYxMl19LCJjciI6MzkyNjYxOSwiZyI6ODIxOTUxN30.1y7wnkp

# Night Shift Handover

## Project Overview
A mobile network monitoring system that processes readings from 480 network cells over 48 hours. It identifies network incidents, calculates traffic, and detects suspected sleeping cells.

## Live Dashboard
**Live URL:** https://night-shift-handover-ruddy.vercel.app/

## Technologies Used
- JavaScript
- Node.js
- Express.js
- CSV Parse
- Worker Threads
- HTML
- CSS

## How to Run Locally
1. Clone the repository.
2. Install dependencies:
   `npm install`
3. Run the processing pipeline:
   `npm run process`
4. Start the dashboard:
   `npm start`
5. Open `http://localhost:5000` in your browser.

The dashboard reads the generated `results.json` file.

## Data Processing
- Processes readings in a streaming manner rather than loading the entire original CSV into memory.
- Removes duplicate readings by keeping the highest `ingest_seq`.
- Handles late-arriving readings from the late-data addendum.
- Calculates traffic using differences in cumulative download counters.
- Handles counter resets.
- Treats missing readings separately from unavailable readings.
- Converts CHARLIE PRB values from ratios to percentages.
- Uses worker threads to process data in parallel.

## Data Dictionary Finding
The data dictionary incorrectly describes BRAVO as sending PRB values between 0 and 1. The actual data shows that CHARLIE uses this range. CHARLIE values are multiplied by 100, while ALPHA and BRAVO values are already percentages.

## Incident Detection
- Identifies incidents using three consecutive unavailable intervals (`avail_sec = 0`).
- Classifies incidents as planned or unplanned using the maintenance windows.
- Does not treat missing readings as network downtime.

## Sleeping Cell Detection
- Compares Day 2 traffic with matching time slots from Day 1.
- Checks whether the cell was available during those intervals.
- Identifies cells with at least 24 consecutive normally busy intervals showing zero traffic despite availability.

**Detected sleeping-cell suspects:**
- MH5732-1
- MH6539-3
- MH7824-1
- MH3654-1
- MH3735-2
- MH1815-2

These are suspected faults and require further investigation.

## API
Every JSON API response includes the handover reference:

`NOC-2271`

Endpoint: `/api/results`

## Processing Performance
Final run results:

| Configuration | Processing Speed |
|---|---:|
| 1 worker | 323397 rows/sec |
| 4 workers | 620395 rows/sec |

## Change Request
The pipeline was updated to:
- Include readings from `kpi_late.csv`, applying the duplicate-resolution rule.
- Detect incidents using three consecutive unavailable intervals instead of two.

## What Was Cut
- Advanced statistical or machine-learning-based anomaly detection.
- Geographic mapping, as geographic coordinates were not provided.
- Analysis beyond the supplied 48-hour dataset.

## Limitations
Sleeping-cell detection uses one previous day as its baseline. The identified cells are suspects for further investigation, not confirmed faults. The detection method uses a 24-consecutive-interval threshold and may not identify every possible sleeping cell.