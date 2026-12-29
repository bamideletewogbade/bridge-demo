import { RequestError, handBack, staffReply, takeOver } from "@/lib/conversation";
import { q } from "@/lib/db";
import { body, route, sessionId, visitorKey } from "@/lib/session";

export const maxDuration = 60;

// In this demo each visitor plays the receptionist for their own private session.
// A real hotel needs a staff login in front of this route.
export const POST = route(async (request) => {
  const data = await body(request);
  const session = await sessionId();
  const id = String(data.id ?? "");
  switch (data.action) {
    case "take_over":
      return takeOver(session, id);
    case "hand_back":
      return handBack(session, id, visitorKey(request));
    case "reply":
      return staffReply(session, id, String(data.text ?? ""));
    case "confirm_booking":
      await q("update bookings set status = 'confirmed' where ref = $1 and session_id = $2 and status = 'held'", [id, session]);
      return;
    case "close_ticket":
      await q("update tickets set status = 'done' where ref = $1 and session_id = $2", [id, session]);
      return;
    default:
      throw new RequestError("Unknown action");
  }
});
