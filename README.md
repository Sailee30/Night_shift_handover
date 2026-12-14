


# Night Shift Handover

## Project Overview
A mobile network monitoring system that processes network readings, detects incidents and identifies suspected sleeping cells.

## Technologies Used
- JavaScript
- Node.js
- Express.js
- CSV Parse
- Worker Threads
- HTML and CSS
- Chart.js

## How to Run

1. Install dependencies:
   npm install

2. Process the CSV files:
   npm run process

3. Start the dashboard:
   npm start

4. Open http://localhost:5000

## Data Processing
- CSV streaming
- Duplicate removal using highest ingest_seq
- Two-hour late-row handling
- Traffic calculation using running counters
- PRB conversion based on vendor

## Data Dictionary Finding
The dictionary incorrectly describes BRAVO as sending PRB values between 0 and 1. The dataset shows CHARLIE sends values in that range.

## Detection
- Consecutive down intervals
- Planned and unplanned incidents
- Sleeping-cell suspects with traffic and availability evidence

## Performance
1 worker: ADD ACTUAL RESULT
4 workers: ADD ACTUAL RESULT

## What Was Cut
Mention any unfinished features honestly.

## Limitations
Mention any known limitations of the sleeping-cell detection method.
