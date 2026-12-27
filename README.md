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
- `GOOGLE_BOOKS_API_KEY`: looks up covers, subjects and descriptions
- `CLAUDE_MODEL` (optional): the Claude model that finds connections, `claude-sonnet-4-6` by default

`NEXT_PUBLIC_READ_ONLY=true` turns on the read-only mode the live site uses. `SITE_URL` (optional) is the address used in link previews and the sitemap, `https://aliceinstories.com` by default; set it to `http://localhost:3000` to check previews locally.

## Book pages

Every read book has a page at `/book/<slug>`, which opens the galaxy on that book, and its own link preview card. The pages, cards and `sitemap.xml` are built from `public/alice-library.json`, so they update when that file is pushed. The build downloads each cover from Google Books; a card whose cover fails to load shows a star instead.

Slugs come from the title without its subtitle. If two books share one, the book read first keeps it and the other adds its author's last name.

## Updating the books

The book list comes from Goodreads by way of [alicehli.com](https://www.alicehli.com), which publishes it as `data/library.json`.

1. Export your library from Goodreads (My Books → Import and export).
2. In `personal-website`, run `build-books.mjs` on the export, then commit and push.
3. Here, run `npm run dev`, open http://localhost:3000 and press **Sync from alicehli.com**. `New books only` keeps the current connections and adds some for newly read books and read books that have none; `Rebuild all` replaces every connection.
4. Open the graph and press **Export JSON**.
5. Move the download to `public/alice-library.json`, commit and push.
