
const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.static(path.join(__dirname, "public")));

app.get("/api/results", (req, res) => {
  const resultsPath = path.join(__dirname, "results.json");

  if (!fs.existsSync(resultsPath)) {
    return res.status(404).json({
      handover_ref: "NOC-2271",
      error: "Results file not found."
    });
  }

  const results = JSON.parse(
    fs.readFileSync(resultsPath, "utf8")
  );

  res.json({
    handover_ref: "NOC-2271",
    ...results
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
