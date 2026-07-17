# AGENTS.md

Pokeimpostor - "El juego del impostor pero ahora con pokémon"

## Project state

Backend implemented (rooms, roles, rematch). Frontend is a bare Vite+React skeleton (no components/views yet). Game design and planned architecture are documented in `CONTEXT.md` (gitignored — local dev notes, do not commit).

## Architecture

Two independent packages (no shared workspace, no monorepo tool):

- **backend/** - Express 5 + Socket.IO server, ESM, entry `server.js`
- **frontend/** - React 19 + Vite 8 SPA, JSX (not TypeScript), entry `src/index.jsx`

Both have their own `package.json` and `package-lock.json`. Dependencies are not shared.

## Commands

Run from within the respective package directory.

**Backend:**
```
cd backend && npm run dev      # node --watch server.js
cd backend && npm start        # node server.js
```

**Frontend:**
```
cd frontend && npm run dev      # vite dev server
cd frontend && npm run build    # vite build
cd frontend && npm run lint     # oxlint
```

No tests. No typecheck. No shared lint or format command.

## Conventions

- JavaScript with ESM (`import`/`export`) everywhere. No TypeScript.
- Frontend linter is **oxlint** (not ESLint). Config: `frontend/.oxlintrc.json` (react + oxc plugins).
- Backend uses Express 5, not 4. API differs (path-based routing, no `app.del()`).
- CORS and Socket.IO on backend. Frontend uses `socket.io-client`.
- Game state is in-memory only (no database). PokeAPI called from backend to hide clue logic from frontend.

## Backend game flow

- `pokeApiService.js` exports `getRandomPokemon()` → `{ id, name, sprite, clues }` (clues = types, height, weight, color, generation).
- `server.js` manages rooms (in-memory Map), Socket.IO events, role assignment, and rematch.
- Minimum 3 players to start. Host must start the game. If host disconnects, room closes.
- Impostor receives `clues` only, never the name. Normals receive `name` only.
- Game is mostly offline (players talk in real life). App only distributes roles/clues and handles rematch.
- Rematch: when all players press "rematch", server generates new Pokémon and roles.
