const express = require("express");
const cors = require("cors");
const axios = require("axios");
const tf = require("@tensorflow/tfjs-node");
const nsfw = require("nsfwjs");

const app = express();
const PORT = 8080;

app.use(cors());
app.use(express.json({ limit: "15mb" }));

let model;

// ✅ Load model ONCE
(async () => {
  console.log("⏳ Loading NSFW model...");
  model = await nsfw.load(); // default MobileNet
  console.log("✅ NSFW model loaded");
})();

// ✅ Utility: classify Tensor
async function classifyTensor(tensor) {
  const predictions = await model.classify(tensor);
  tensor.dispose();

  const score = predictions
    .filter(p => ["Porn", "Hentai", "Sexy"].includes(p.className))
    .reduce((s, p) => s + p.probability, 0);

  return {
    predictions,
    nsfwScore: score,
    isNSFW: score >= 0.6,
  };
}

// ✅ 1️⃣ Scan IMAGE URL
app.post("/scan-url", async (req, res) => {
  try {
    const { imageUrl } = req.body;
    if (!imageUrl) return res.status(400).json({ error: "Missing imageUrl" });

    const img = await axios.get(imageUrl, {
      responseType: "arraybuffer",
      timeout: 5000,
    });

    const tensor = tf.node.decodeImage(
      new Uint8Array(img.data),
      3
    );

    const result = await classifyTensor(tensor);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: "Image scan failed" });
  }
});

// ✅ 2️⃣ Scan MULTIPLE images (webpage)
app.post("/scan-images", async (req, res) => {
  try {
    const { images } = req.body;
    if (!Array.isArray(images)) {
      return res.status(400).json({ error: "Images must be an array" });
    }

    let unsafeCount = 0;

    for (const url of images.slice(0, 10)) { // limit for speed
      try {
        const img = await axios.get(url, {
          responseType: "arraybuffer",
          timeout: 3000,
        });

        const tensor = tf.node.decodeImage(
          new Uint8Array(img.data),
          3
        );

        const result = await classifyTensor(tensor);

        if (result.isNSFW) unsafeCount++;
        if (unsafeCount >= 2) break; // early stop

      } catch {}
    }

    res.json({
      isNSFWPage: unsafeCount >= 2,
      unsafeImages: unsafeCount,
    });

  } catch (e) {
    res.status(500).json({ error: "Batch scan failed" });
  }
});

// ✅ 3️⃣ Scan SCREENSHOT (BEST)
app.post("/scan-screenshot", async (req, res) => {
  try {
    const { base64 } = req.body;
    if (!base64) return res.status(400).json({ error: "Missing base64" });

    const buffer = Buffer.from(base64, "base64");

    const tensor = tf.node.decodeImage(buffer, 3);
    const result = await classifyTensor(tensor);

    res.json(result);
  } catch (e) {
    res.status(500).json({ error: "Screenshot scan failed" });
  }
});

// ✅ Health check
app.get("/", (_, res) => res.send("✅ NSFW Scanner running"));

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
