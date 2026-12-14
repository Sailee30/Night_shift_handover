
async function loadDashboard() {
  try {
    const response = await fetch("/api/results");

    if (!response.ok) {
      throw new Error("Run the pipeline first.");
    }

    const data = await response.json();

    document.getElementById("readings").textContent =
      data.cleanReadings.toLocaleString();

    document.getElementById("traffic").textContent =
      data.totalTrafficGB.toFixed(2);

    document.getElementById("prb").textContent =
      data.meanPRB.toFixed(2);

    document.getElementById("incidents").textContent =
      data.unplannedIncidents;

    // Display incidents
    const incidentTable = document.getElementById("incidentTable");
    incidentTable.innerHTML = "";

    for (const item of data.incidents) {
      const row = document.createElement("tr");

      const values = [
        item.site_id,
        item.cell_ids.join(", "),
        new Date(item.start).toISOString(),
        new Date(item.end).toISOString(),
        item.durationMinutes.toFixed(0),
        item.planned ? "Planned" : "Unplanned"
      ];

      for (const value of values) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      }

      incidentTable.appendChild(row);
    }

    // Display sleeping-cell evidence
    const sleepingTable = document.getElementById("sleepingTable");
    sleepingTable.innerHTML = "";

    for (const item of data.sleepingCells) {
      const row = document.createElement("tr");

      const values = [
        item.cell_id,
        item.site_id,
        Number(item.day1Traffic || 0).toFixed(2),
        Number(item.day2Traffic || 0).toFixed(2),
        item.day2Available,
        item.normalBusyIntervals ?? "N/A",
        item.zeroTrafficBusyIntervals ?? "N/A",
        item.zeroTrafficPercent != null
          ? `${Number(item.zeroTrafficPercent).toFixed(1)}%`
          : "N/A"
      ];

      for (const value of values) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      }

      sleepingTable.appendChild(row);
    }

    // Draw cell activity heatmap
    const canvas = document.getElementById("heatmap");
    const context = canvas.getContext("2d");

    const cellIds = Object.keys(data.timeline).sort();

    canvas.width = 1152;
    canvas.height = cellIds.length * 2;

    cellIds.forEach((cellId, row) => {
      const activity = data.timeline[cellId];

      for (let i = 0; i < activity.length; i++) {
        if (activity[i] === "A") {
          context.fillStyle = "#16834b";
        } else if (activity[i] === "D") {
          context.fillStyle = "#dc4141";
        } else {
          context.fillStyle = "#cbd5e1";
        }

        context.fillRect(i * 2, row * 2, 2, 2);
      }
    });

    // Display worker performance
    document.getElementById("performance").textContent =
      `1 worker: ${data.performance.oneWorkerRowsPerSecond.toFixed(0)} rows/sec | ` +
      `4 workers: ${data.performance.fourWorkerRowsPerSecond.toFixed(0)} rows/sec`;

  } catch (error) {
    const message = document.createElement("p");
    message.style.color = "red";
    message.style.textAlign = "center";
    message.textContent = error.message;
    document.body.appendChild(message);
  }
}

loadDashboard();
