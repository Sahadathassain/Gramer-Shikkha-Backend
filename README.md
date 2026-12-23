# Gramer Shikkha API

Express 5, MongoDB (Mongoose 9) and Firebase Authentication. Needs Node 20.19 or newer.

```
npm ci
npm run dev:local     # whole API with a temporary database, sample data and test logins
npm test              # permissions, sync, files, community
```

`dev:local` needs no accounts or keys. To use a real database, copy `.env.example` to `.env` and run `npm run dev`.

| Command | Purpose |
|---|---|
| `npm start` | Production server |
| `npm run set-admin -- email [--remove]` or `-- --uid <uid>` | Grant or remove admin (Firebase custom claim) |
| `npm run migrate:report` | Read-only comparison of old and new accounts |
| `npm run db:indexes [-- --apply]` | Report, then create, missing indexes. Never drops any |

`src/modules` has one file per feature (routes, validation and logic together), `src/models` the collections, `src/http` login checks and errors, `src/lib` shared helpers.
