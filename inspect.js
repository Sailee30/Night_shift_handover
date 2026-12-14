
const fs = require("fs");
const { parse } = require("csv-parse");

async function inspectData() {
  const cells = new Map();

  // Read cell information
  const cellParser = fs.createReadStream("./data/cells.csv")
    .pipe(parse({ columns: true, trim: true }));

  for await (const row of cellParser) {
    cells.set(row.cell_id, row.vendor);
  }

  // Collect PRB values for each vendor
  const stats = {};

  const kpiParser = fs.createReadStream("./data/kpi_5min.csv")
    .pipe(parse({ columns: true, trim: true }));

  for await (const row of kpiParser) {
    const vendor = cells.get(row.cell_id);
    const prb = Number(row.prb_util);

    if (!vendor || !Number.isFinite(prb)) continue;

    if (!stats[vendor]) {
      stats[vendor] = {
        count: 0,
        min: Infinity,
        max: -Infinity,
        belowOrEqualOne: 0,
        aboveOne: 0
      };
    }

    const item = stats[vendor];

    item.count++;
    item.min = Math.min(item.min, prb);
    item.max = Math.max(item.max, prb);

    if (prb <= 1) {
      item.belowOrEqualOne++;
    } else {
      item.aboveOne++;
    }
  }

  console.log("\nPRB VALUES BY VENDOR:\n");
  console.table(stats);

  console.log("\nInspection completed.");
}

inspectData().catch(console.error);
