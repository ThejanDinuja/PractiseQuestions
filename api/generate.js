import { generateStructuredJSON } from "../server/ai.js";

export const config = { maxDuration: 60 }; // see timeout note below

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  try {
    const result = await generateStructuredJSON(req.body);
    res.status(200).json(result);
  } catch (err) {
    console.error("Generate error:", err);
    res.status(503).json({ error: "AI is busy, please try again" });
  }
}