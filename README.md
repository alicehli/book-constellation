# Book Constellation

Alice's books as a galaxy: each book is a star, and lines join books that share themes. Live at [aliceinstories.com](https://aliceinstories.com).

The live site is read-only and shows the committed `public/alice-library.json`. Running the app locally opens edit mode, where books can be added and connections computed.

## Running it

```bash
npm ci
npm run dev    # http://localhost:3000
npm test
```

Edit mode needs a `.env.local`:

- `ANTHROPIC_API_KEY`: finds the connections between books when you sync
- `NEXT_PUBLIC_ANALYSIS_MODE=claude` (optional): uses Claude for connections after other imports too, instead of the local text comparison
- `NEXT_PUBLIC_GOOGLE_BOOKS_API_KEY`: looks up covers, subjects and descriptions

`NEXT_PUBLIC_READ_ONLY=true` turns on the read-only mode the live site uses.

## Updating the books

The book list comes from Goodreads by way of [alicehli.com](https://www.alicehli.com), which publishes it as `data/library.json`.

1. Export your library from Goodreads (My Books → Import and export).
2. In `personal-website`, run `build-books.mjs` on the export, then commit and push.
3. Here, run `npm run dev`, open http://localhost:3000 and press **Sync from alicehli.com**. `New books only` keeps the current connections and adds some for newly read books; `Rebuild all` replaces every connection.
4. Open the graph and press **Export JSON**.
5. Move the download to `public/alice-library.json`, commit and push.
