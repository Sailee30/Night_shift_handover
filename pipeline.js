
const fs = require("fs");
const path = require("path");
const { Worker } = require("worker_threads");
const { parse } = require("csv-parse");
const { performance } = require("perf_hooks");

const START_TIME = Date.parse("2026-12-07T00:00:00Z");
const INTERVAL = 5 * 60 * 1000;
const LATE_WINDOW = 2 * 60 * 60 * 1000;
const WORKER_COUNT = 4;

const TEMP_DIR = "./temp";
const WORKER_FILE = path.resolve("./workers/processor.js");

// Read the small reference CSV files
async function readCSV(file) {
  const rows = [];

  const parser = fs.createReadStream(file).pipe(
    parse({ columns: true, trim: true })
  );

  for await (const row of parser) {
    rows.push(row);
  }

  return rows;
}

// Divide cells between four files
function getWorkerNumber(cellId) {
  let total = 0;

  for (const char of cellId) {
    total += char.charCodeAt(0);
  }

  return total % WORKER_COUNT;
}

// Write data without overwhelming the file stream
async function writeLine(stream, data) {
  if (!stream.write(data + "\n")) {
    await new Promise(resolve => stream.once("drain", resolve));
  }
}

// Run the CSV cleaning stage
async function cleanCSV(cellInfo) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });

  const streams = [];

  for (let i = 0; i < WORKER_COUNT; i++) {
    streams.push(
      fs.createWriteStream(`${TEMP_DIR}/part${i}.jsonl`)
    );
  }

  const pending = new Map();
  let latestTime = 0;
  let cleanCount = 0;

  async function processInterval(time, readings) {
    for (const [cellId, row] of readings) {
      const info = cellInfo.get(cellId);

      if (!info) continue;

      const output = {
        ...row,
        _vendor: info.vendor,
        _site_id: info.site_id,
        _status: info.status,
        _decommissioned_at: info.decommissioned_at
      };

      const workerNumber = getWorkerNumber(cellId);

      await writeLine(
        streams[workerNumber],
        JSON.stringify(output)
      );

      cleanCount++;
    }
  }

  async function flushOldIntervals(watermark) {
    const times = [...pending.keys()]
      .filter(time => time < watermark)
      .sort((a, b) => a - b);

    for (const time of times) {
      await processInterval(time, pending.get(time));
      pending.delete(time);
    }
  }

  console.log("Reading and cleaning CSV...");

  const parser = fs.createReadStream("./data/kpi_5min.csv").pipe(
    parse({ columns: true, trim: true })
  );

  for await (const row of parser) {
    const time = Date.parse(row.ts);

    if (!Number.isFinite(time)) continue;

    const oldLatest = latestTime;
    latestTime = Math.max(latestTime, time);

    if (!pending.has(time)) {
      pending.set(time, new Map());
    }

    const readings = pending.get(time);
    const oldRow = readings.get(row.cell_id);

    if (
      !oldRow ||
      Number(row.ingest_seq) > Number(oldRow.ingest_seq)
    ) {
      readings.set(row.cell_id, row);
    }

    if (latestTime > oldLatest) {
      await flushOldIntervals(latestTime - LATE_WINDOW);
    }
  }

  await flushOldIntervals(Infinity);

  // Close temporary files
  await Promise.all(
    streams.map(stream => new Promise((resolve, reject) => {
      stream.end(resolve);
      stream.on("error", reject);
    }))
  );

  return cleanCount;
}

// Run a worker and collect its result

function runWorker(files) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_FILE, {
      workerData: { files }
    });

    worker.once("message", result => {
      if (result.error) {
        reject(new Error(result.error));
      } else {
        resolve(result);
      }
    });

    worker.once("error", reject);

    worker.once("exit", code => {
      if (code !== 0) {
        reject(new Error(`Worker stopped with code ${code}`));
      }
    });
  });
}

// Run all files with one or four workers
async function processWithWorkers(workerCount) {
  const files = Array.from(
    { length: WORKER_COUNT },
    (_, i) => path.resolve(`${TEMP_DIR}/part${i}.jsonl`)
  );

  const start = performance.now();

  let results;

  if (workerCount === 1) {
    results = [await runWorker(files)];
  } else {
    results = await Promise.all(
      files.map(file => runWorker([file]))
    );
  }

  const seconds = (performance.now() - start) / 1000;

  return { results, seconds };
}

// Merge overlapping incidents on the same site
function mergeIncidents(incidents) {
  incidents.sort((a, b) =>
    a.site_id.localeCompare(b.site_id) ||
    a.start - b.start
  );

  const merged = [];

  for (const item of incidents) {
    const last = merged[merged.length - 1];

    if (
      last &&
      last.site_id === item.site_id &&
      item.start < last.end
    ) {
      last.end = Math.max(last.end, item.end);
      last.cell_ids = [
        ...new Set([...last.cell_ids, ...item.cell_ids])
      ];
    } else {
      merged.push({
        ...item,
        cell_ids: [...item.cell_ids]
      });
    }
  }

  return merged;
}

// Main function
async function runPipeline() {
  const cells = await readCSV("./data/cells.csv");
  const maintenance = await readCSV("./data/maintenance.csv");

  const cellInfo = new Map();

  for (const cell of cells) {
    cellInfo.set(cell.cell_id, cell);
  }

  // Step 1: Clean and divide the data
  // Step 2: Measure one worker
  console.log("\nTesting one worker...");
  const oneWorker = await processWithWorkers(1);

  // Step 3: Measure four workers
  console.log("Testing four workers...");
  const fourWorkers = await processWithWorkers(4);

  const workerResults = fourWorkers.results;
  const cleanReadings = workerResults.reduce(
  (total, result) => total + result.cleanReadings,
  0
);

  let totalTraffic = 0;
  let prbTotal = 0;
  let prbCount = 0;

  const cellStats = [];
  const allIncidents = [];
  const timeline = {};

  for (const result of workerResults) {
    totalTraffic += result.totalTraffic;
    prbTotal += result.prbTotal;
    prbCount += result.prbCount;

    cellStats.push(...result.cellStats);
    allIncidents.push(...result.incidents);

    Object.assign(timeline, result.timeline);
  }
  
  // Include cells that have no readings too
for (const cell of cells) {
  if (!timeline[cell.cell_id]) {
    timeline[cell.cell_id] = "M".repeat(576);
  }
}

  // Merge incidents across cells belonging to the same site
  const merged = mergeIncidents(allIncidents);

  // Convert approved maintenance windows from IST to UTC
  const windows = maintenance.map(item => ({
    site_id: item.site_id,
    start: new Date(
      item.start_ist.replace(" ", "T") + ":00+05:30"
    ).getTime(),
    end: new Date(
      item.end_ist.replace(" ", "T") + ":00+05:30"
    ).getTime()
  }));

  // Classify planned and unplanned incidents
  const incidents = merged.map(item => {
    const planned = windows.some(window =>
      window.site_id === item.site_id &&
      item.start >= window.start &&
      item.end <= window.end
    );

    return {
      ...item,
      planned,
      durationMinutes: (item.end - item.start) / 60000
    };
  });

  const unplanned = incidents.filter(item => !item.planned);

  
  // Compare Day 2 traffic with normally busy Day 1 time slots
  
const sleepingCells = cellStats
  .filter(cell => cell.status === "active")
  .map(cell => {
    let normalBusyIntervals = 0;
    let availableBusyIntervals = 0;
    let zeroTrafficBusyIntervals = 0;
    let currentRun = 0;
    let longestZeroRun = 0;

    for (let i = 0; i < 288; i++) {
      if (cell.day1SlotTraffic[i] > 0) {
        normalBusyIntervals++;

        if (cell.day2SlotAvailable[i]) {
          availableBusyIntervals++;

          if (cell.day2SlotTraffic[i] === 0) {
            zeroTrafficBusyIntervals++;
            currentRun++;
            longestZeroRun = Math.max(longestZeroRun, currentRun);
          } else {
            currentRun = 0;
          }
        } else {
          currentRun = 0;
        }
      } else {
        currentRun = 0;
      }
    }

    return {
      ...cell,
      normalBusyIntervals,
      availableBusyIntervals,
      zeroTrafficBusyIntervals,
      longestZeroRun,
      zeroTrafficPercent: availableBusyIntervals
        ? zeroTrafficBusyIntervals / availableBusyIntervals * 100
        : 0
    };
  })
  .filter(cell => cell.longestZeroRun >= 24);

  const results = {
    cleanReadings,
    totalTrafficGB: totalTraffic / 1000000000,
    meanPRB: prbCount ? prbTotal / prbCount : 0,
    unplannedIncidents: unplanned.length,
    incidents,
    sleepingCells,
    timeline,
    cellStats,
    performance: {
      oneWorkerSeconds: oneWorker.seconds,
      fourWorkerSeconds: fourWorkers.seconds,
      oneWorkerRowsPerSecond:
        cleanReadings / oneWorker.seconds,
      fourWorkerRowsPerSecond:
        cleanReadings / fourWorkers.seconds
    }
  };

  fs.writeFileSync(
    "./results.json",
    JSON.stringify(results, null, 2)
  );

  console.log("\n========== RESULTS ==========");
  console.log("Clean readings:", cleanReadings);
  console.log("Total traffic GB:", results.totalTrafficGB.toFixed(2));
  console.log("Mean PRB:", results.meanPRB.toFixed(2));
  console.log("Unplanned incidents:", results.unplannedIncidents);
  console.log("Sleeping cells:", sleepingCells.map(c => c.cell_id));

  console.log("\n========== PERFORMANCE ==========");
  console.log("One worker:", oneWorker.seconds.toFixed(2), "seconds");
  console.log("Four workers:", fourWorkers.seconds.toFixed(2), "seconds");
  console.log(
    "One worker rows/sec:",
    Math.round(results.performance.oneWorkerRowsPerSecond)
  );
  console.log(
    "Four workers rows/sec:",
    Math.round(results.performance.fourWorkerRowsPerSecond)
  );

  console.log("\nResults saved in results.json");
}

runPipeline().catch(error => {
  console.error("Pipeline error:", error);
});
