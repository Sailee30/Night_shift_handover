
const fs = require("fs");
const readline = require("readline");
const { workerData, parentPort } = require("worker_threads");

const START_TIME = Date.parse("2026-12-07T00:00:00Z");
const INTERVAL = 5 * 60 * 1000;
const DAY_TWO = Date.parse("2026-12-08T00:00:00Z");

async function processFiles() {
  const previous = new Map();
  const lastTime = new Map();
  const downRuns = new Map();

  const stats = new Map();
  const incidents = [];
  const timeline = {};

  let totalTraffic = 0;
  let prbTotal = 0;
  let prbCount = 0;
  let cleanReadings = 0;

  function finishDownRun(cellId) {
    const run = downRuns.get(cellId);

    if (run && run.count >= 3) {
      const cell = stats.get(cellId);

      incidents.push({
        cell_id: cellId,
        site_id: cell.site_id,
        start: run.start,
        end: run.end + INTERVAL,
        cell_ids: [cellId]
      });
    }

    downRuns.delete(cellId);
  }

  for (const file of workerData.files) {
    const input = fs.createReadStream(file);

    const lines = readline.createInterface({
      input,
      crlfDelay: Infinity
    });

    for await (const line of lines) {
      if (!line.trim()) continue;

      const row = JSON.parse(line);

      const cellId = row.cell_id;
      const time = Date.parse(row.ts);
      const vendor = row._vendor;

      cleanReadings++;

      if (!stats.has(cellId)) {
        stats.set(cellId, {
          cell_id: cellId,
          site_id: row._site_id,
          vendor,
          status: row._status,
          day1Traffic: 0,
          day2Traffic: 0,
          day2Available: 0
        });

        timeline[cellId] = "M".repeat(576).split("");
      }

      const cell = stats.get(cellId);

      // Calculate traffic from the running counter
      const counter = Number(row.dl_bytes_total);
      const oldCounter = previous.get(cellId);

      let traffic = 0;

      if (oldCounter !== undefined && Number.isFinite(counter)) {
        traffic = counter >= oldCounter
          ? counter - oldCounter
          : counter;
      }

      if (Number.isFinite(counter)) {
        previous.set(cellId, counter);
      }

      totalTraffic += traffic;

      if (time < DAY_TWO) {
        cell.day1Traffic += traffic;
      } else {
        cell.day2Traffic += traffic;

        if (Number(row.avail_sec) > 0) {
          cell.day2Available++;
        }
      }

      // Convert CHARLIE's PRB ratio to percentage
      const rawPRB = String(row.prb_util ?? "").trim();

      if (rawPRB !== "") {
        let prb = Number(rawPRB);

        if (vendor === "CHARLIE") {
          prb *= 100;
        }

        if (Number.isFinite(prb) && prb >= 0 && prb <= 100) {
          prbTotal += prb;
          prbCount++;
        }
      }

      // Create a 576-interval cell timeline
      const index = Math.round((time - START_TIME) / INTERVAL);

      if (index >= 0 && index < 576) {
        timeline[cellId][index] =
          Number(row.avail_sec) === 0 ? "D" : "A";
      }

      // Missing intervals break consecutive down runs
      const oldTime = lastTime.get(cellId);

      if (
        oldTime !== undefined &&
        time - oldTime !== INTERVAL
      ) {
        finishDownRun(cellId);
      }

      lastTime.set(cellId, time);

      // Decommissioned cells are not treated as faults
      const decommissionedAt = row._decommissioned_at
        ? Date.parse(row._decommissioned_at)
        : Infinity;

      if (time >= decommissionedAt) {
        finishDownRun(cellId);
        continue;
      }

      if (Number(row.avail_sec) === 0) {
        const run = downRuns.get(cellId);

        if (run) {
          run.count++;
          run.end = time;
        } else {
          downRuns.set(cellId, {
            count: 1,
            start: time,
            end: time
          });
        }
      } else {
        finishDownRun(cellId);
      }
    }
  }

  // Finish any remaining down runs
  for (const cellId of downRuns.keys()) {
    finishDownRun(cellId);
  }

  parentPort.postMessage({
    cleanReadings,
    totalTraffic,
    prbTotal,
    prbCount,
    cellStats: [...stats.values()],
    incidents,
    timeline
  });
}

processFiles().catch(error => {
  parentPort.postMessage({
    error: error.message
  });
});
