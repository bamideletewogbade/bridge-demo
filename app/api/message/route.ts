import { handleGuestMessage } from "@/lib/conversation";
import { body, route, sessionId, visitorKey } from "@/lib/session";

export const maxDuration = 60;

export const POST = route(async (request) => {
  const data = await body(request);
  await handleGuestMessage(await sessionId(), String(data.conversationId ?? ""), String(data.text ?? ""), visitorKey(request));
});
