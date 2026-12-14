
const data = require("./results.json");

const candidates = data.cellStats.map(cell => {
  let currentRun = 0;
  let longestRun = 0;
  let zeroSlots = 0;

  for (let i = 0; i < 288; i++) {
    const normallyBusy = cell.day1SlotTraffic?.[i] > 0;
    const available = cell.day2SlotAvailable?.[i];
    const noTraffic = cell.day2SlotTraffic?.[i] === 0;

    if (normallyBusy && available && noTraffic) {
      currentRun++;
      zeroSlots++;
      longestRun = Math.max(longestRun, currentRun);
    } else {
      currentRun = 0;
    }
  }

  return {
    cell: cell.cell_id,
    site: cell.site_id,
    longestZeroRun: longestRun,
    zeroTrafficSlots: zeroSlots,
    day2Available: cell.day2Available,
    day1GB: (cell.day1Traffic / 1e9).toFixed(2),
    day2GB: (cell.day2Traffic / 1e9).toFixed(2)
  };
})
.filter(c => c.longestZeroRun > 0)
.sort((a, b) => b.longestZeroRun - a.longestZeroRun);

console.log("LONGEST CONTINUOUS ZERO-TRAFFIC PERIODS:");
console.table(candidates.slice(0, 30));
