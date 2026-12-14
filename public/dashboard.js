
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

    // Display sleeping cells
    const sleepingTable = document.getElementById("sleepingTable");

    for (const item of data.sleepingCells) {
      const row = document.createElement("tr");

      const values = [
        item.cell_id,
        item.site_id,
        item.day1Traffic.toFixed(0),
        item.day2Traffic.toFixed(0),
        item.day2Available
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
    document.body.insertAdjacentHTML(
      "beforeend",
      `<p style="color:red;text-align:center">${error.message}</p>`
    );
  }
}

loadDashboard();
