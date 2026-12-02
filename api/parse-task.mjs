// Vercel Function (Node.js runtime): POST /api/parse-task  {"text": "..."}
// Needs ANTHROPIC_API_KEY set in the project's environment variables.
import { handleParseTask } from "../server/parse-task.mjs";

export async function POST(request) {
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  return handleParseTask(request, { ip });
}
