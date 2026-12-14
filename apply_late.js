
const fs = require("fs");
const path = require("path");
const { parse } = require("csv-parse");

const WORKER_COUNT = 4;

function getWorkerNumber(cellId) {
  let total = 0;
  for (const char of cellId) total += char.charCodeAt(0);
  return total % WORKER_COUNT;
}

async function readCSV(file) {
  const rows = [];
  const parser = fs.createReadStream(file).pipe(
    parse({ columns: true, trim: true })
  );

  for await (const row of parser) rows.push(row);
  return rows;
}

async function main() {
  console.log("Loading cell information...");

  const cells = await readCSV("./data/cells.csv");
  const cellInfo = new Map(cells.map(cell => [cell.cell_id, cell]));

  // Load previously processed readings, not the original KPI CSV.
  const readings = new Map();

  console.log("Loading existing processed partitions...");

  for (let i = 0; i < WORKER_COUNT; i++) {
    const file = `./temp/part${i}.jsonl`;
    const content = fs.readFileSync(file, "utf8");

    for (const line of content.split(/\r?\n/)) {
      if (!line.trim()) continue;

      const row = JSON.parse(line);
      const time = Date.parse(row.ts);
      const key = `${row.cell_id}|${time}`;

      const existing = readings.get(key);

      if (
        !existing ||
        Number(row.ingest_seq) > Number(existing.ingest_seq)
      ) {
        readings.set(key, row);
      }
    }
  }

  console.log("Reading late CSV...");

  let lateRows = 0;
  let addedOrUpdated = 0;

  const parser = fs.createReadStream("./data/kpi_late.csv").pipe(
    parse({ columns: true, trim: true })
  );

  for await (const row of parser) {
    lateRows++;

    const time = Date.parse(row.ts);
    if (!Number.isFinite(time)) continue;

    const info = cellInfo.get(row.cell_id);
    if (!info) continue;

    const enriched = {
      ...row,
      _vendor: info.vendor,
      _site_id: info.site_id,
      _status: info.status,
      _decommissioned_at: info.decommissioned_at
    };

    const key = `${row.cell_id}|${time}`;
    const existing = readings.get(key);

    if (
      !existing ||
      Number(row.ingest_seq) > Number(existing.ingest_seq)
    ) {
      readings.set(key, enriched);
      addedOrUpdated++;
    }
  }

  // Rebuild the four partitions in cell/time order.
  const partitions = Array.from(
    { length: WORKER_COUNT },
    () => []
  );

  for (const row of readings.values()) {
    const worker = getWorkerNumber(row.cell_id);
    partitions[worker].push(row);
  }

  console.log("Writing updated partitions...");

  for (let i = 0; i < WORKER_COUNT; i++) {
    partitions[i].sort((a, b) =>
      a.cell_id.localeCompare(b.cell_id) ||
      Date.parse(a.ts) - Date.parse(b.ts)
    );

    const content = partitions[i]
      .map(row => JSON.stringify(row))
      .join("\n");

    fs.writeFileSync(
      `./temp/part${i}.jsonl`,
      content + (content ? "\n" : "")
    );
  }

  console.log("\n========== LATE DATA SUMMARY ==========");
  console.log("Late CSV rows:", lateRows);
  console.log("New or higher-sequence readings:", addedOrUpdated);
  console.log("Final unique readings:", readings.size);
  console.log("Updated four worker partitions.");
}

main().catch(error => {
  console.error("Late data processing failed:", error);
  process.exit(1);
});
