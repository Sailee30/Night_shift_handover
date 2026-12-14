
const express = require("express");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.static("public"));

app.get("/api/results", (req, res) => {
  if (!fs.existsSync("./results.json")) {
    return res.status(404).json({
      handover_ref: "NOC-2271",
      error: "Please run the data pipeline first."
    });
  }

  const results = JSON.parse(
    fs.readFileSync("./results.json", "utf8")
  );

  res.json({
    handover_ref: "NOC-2271",
    ...results
  });
});

app.listen(PORT, () => {
  console.log(`Dashboard running at http://localhost:${PORT}`);
});
