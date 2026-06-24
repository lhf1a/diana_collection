const path = require("path");
const fs = require("fs/promises");
const express = require("express");

const app = express();
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "0.0.0.0";
const publicDir = __dirname;
const imageDir = path.join(__dirname, "src", "images");
const timelineDataPath = path.join(__dirname, "src", "data", "timeline.json");

app.disable("x-powered-by");

app.get("/api/timeline", async (req, res, next) => {
  try {
    const raw = await fs.readFile(timelineDataPath, "utf8");
    res.setHeader("Cache-Control", "no-cache");
    res.type("json").send(raw);
  } catch (error) {
    next(error);
  }
});

app.use(
  "/images",
  express.static(imageDir, {
    maxAge: "1h"
  })
);

app.use(
  express.static(publicDir, {
    extensions: ["html"],
    maxAge: "1h",
    setHeaders(res, filePath) {
      if (/\.(html|css|js|json)$/.test(filePath)) {
        res.setHeader("Cache-Control", "no-cache");
      }
    }
  })
);

app.get("*", (req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

app.listen(port, host, () => {
  console.log(`Diana Collection is running at http://${host}:${port}`);
});
