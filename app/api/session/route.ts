import { body, route, startSession } from "@/lib/session";

export const POST = route(async (request) => startSession((await body(request)).reset === true));
