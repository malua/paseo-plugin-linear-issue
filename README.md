# Linear issue for Paseo

A [Paseo](https://paseo.sh) plugin that shows the Linear issue a workspace's title names (like
`EC-2485`) as a pill above every chat, and opens it in a tab the way Linear shows it: description
with images, links and comments. See [OVERVIEW.md](OVERVIEW.md) for what it does and what it stores.

## Develop

```bash
npm install --ignore-scripts
npm run check                      # typecheck + unit tests
paseo plugin install "$PWD" --id linear-issue
paseo plugin reload linear-issue   # after each change
paseo plugin logs linear-issue
```

Layout: `index.client.tsx` + `client/` run in the Paseo app, `index.server.ts` + `server/` in the
daemon (the API key and every Linear call stay there), `shared/` holds the RPC contracts and pure
helpers, `tests/` the unit tests.
