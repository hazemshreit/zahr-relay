# zahr-relay

Stateless WebSocket room relay for the Zahr (زهر) Ludo game.

- Rooms are 6-digit codes; first client is the host, up to 3 joiners.
- The relay only forwards messages joiner <-> host. No game logic, no storage, no accounts.
- `GET /` returns 200 for platform health checks.
- Runs with `npm start`, listens on `PORT` (default 8090).

Deploy on Render: New Web Service from this repo, runtime Node, build `npm install`, start `npm start`, free instance type.
