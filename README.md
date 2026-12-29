# Bridge demo: hotel support agent

A support agent for a hotel, built on the [Bridge API](https://bridge.wekoya.tech). Guests chat on WhatsApp or the hotel website. The assistant answers questions, checks rooms, holds bookings and logs room requests. A receptionist can take over any chat and hand it back.

Palmview Hotel is invented, and the WhatsApp phone is a simulation. The AI, tools, database and handover are real once a Bridge key is set.

## Try it

1. Ask for a room for two on Friday, pick one and give a name. The booking appears on the desk.
2. Say the AC in room 204 isn't working. A request appears.
3. Ask to speak to someone. The assistant stops and the chat is flagged.
4. Take over, reply as reception, then hand back.
5. Open the small line under any assistant reply to see the tools, model, time and estimated cost.

## Run it

Needs Node 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without a key, the app uses scripted replies and says so on screen.

For real AI, put your Bridge key in `.env.local`, then restart:

```
WEKOYA_API_KEY=your-key
```

Run the tests with `npm test`. They use a fake Bridge server, so they cost nothing.

## Deploy to Vercel

1. Push this folder to GitHub and import it in Vercel.
2. Create a Neon Postgres database and set `DATABASE_URL`.
3. Set `WEKOYA_API_KEY`. Do not prefix it with `NEXT_PUBLIC_`.
4. Deploy. Tables are created on the first request.

## How it works

| File | Job |
|---|---|
| `lib/conversation.ts` | One entry point for every channel, plus takeover, hand back and limits |
| `lib/agent.ts` | The prompt and the loop that runs the model and its tools |
| `lib/tools.ts` | Five tools, each checked by the server before it touches the database |
| `lib/bridge.ts` | The Bridge client, fallback model and cost estimate |
| `lib/hotel.ts` | Hotel facts, rooms and prices |

## Choices

- **Prices and availability come from tools.** The server works out totals and refuses full rooms or bad dates, whatever the model asks for.
- **People win.** If a receptionist takes over while the assistant is thinking, its reply is dropped.
- **Failure goes to a person.** If Bridge is down, slow or out of credit, the chat goes to reception.
- **Models.** `gpt-6-luna` is the default: low price, tool support, and Bridge's own default. `claude-haiku-5-5` is the backup, at a similar price from a different provider.
- **Spending limits.** Each visitor and the whole demo have a daily cap. Change them in the environment settings.

## Before a real hotel uses it

- Connect the WhatsApp Cloud API. A webhook would find the guest's chat and call `handleGuestMessage`.
- Add a staff login. In this demo, every visitor plays both sides of a private session.
- Connect the hotel's booking system in place of the sample rooms.
- Test Pidgin replies with native speakers, then add Yoruba, Igbo and Hausa.
