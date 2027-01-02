# Contributing extractors to Marian

Read [Supported Sites](README.md#supported-sites) and the [extractor guide](src/extractors/README.md) before adding a site. Check existing matchers for overlapping URLs. Marian uses the first matching extractor.

## Add a site

1. Give each new site its own file in `src/extractors/` and its own exported `Extractor` subclass. Keep the site's parsing there. Formats and regional storefronts of the same service can share that extractor. See [Apple Books](src/extractors/appleBooks.js) and [Google Play](src/extractors/googlePlay.js) for examples of separate extractors sharing helpers in `src/shared/`.
2. Add the required page and API URL patterns to `src/manifest.base.json`. Limit access to the hosts and paths the extractor needs.
3. Give the class a unique name and a stable, unique `_name` getter. Marian uses it for logs and persistent state. Keep DOM access inside extraction methods so the Node build can import the module.
4. Match book pages with anchored `_sitePatterns` or a custom `isSupported(url)`. Handle valid URLs with and without title slugs where applicable. Reject unrelated pages. Override `normalizeUrl(url)` when needed to preserve edition IDs, format, storefront and significant query parameters while dropping tracking parameters.
5. Implement `async getDetails()` for the active page. Set `needsReload = false` only when the current DOM is reliable after in-page navigation. If using shadow DOM helpers, clear their query cache before each extraction.
6. List the site under the appropriate category in [Supported Sites](README.md#supported-sites). Mention supported formats or alternate brands when useful. Publisher search links alone do not qualify as extractors.

## Preserve edition identity

- Follow the [metadata field names and types](src/extractors/README.md#details). Omit unavailable values. Use shared helpers such as `cleanText`, `getFormattedText`, `addContributor`, `addMapping` and `getCoverData`.
- Match embedded records to the selected edition. Check for conflicting ISBNs across print, ebook and audio formats. Validate identifiers before using them for Hardcover matching. Keep source IDs as strings in `Mappings` under the correct service.
- Capture the title, contributors and roles, publisher, publication date, language, formats and description when available. Include page counts for paginated editions and narrators and listening length for audio. Prefer a downloadable high-resolution cover with a fallback to the listing image.
- Keep lookups and imports in the existing Hardcover workflow. Extraction must never submit an import. Show edition links under **External links** and offer **Add to Hardcover** only after a confirmed miss. Use the existing OAuth flow for authenticated actions.
- When adding a storefront link, verify the URL identifies the selected edition and provide a local favicon in `src/icons/third-party/favicons/`. Check the favicon lookup in `src/popup/bookLinks.js`.

## Verify the change

- Add focused tests under `test/` for supported and rejected URLs, normalization, missing data and edition-specific metadata. Include conflicting or linked formats when applicable.
- Run `node --test` and `npm run build` from the repository root. Install dependencies with `npm install` if needed. Review the generated `src/extractors/index.js` for the new registration. Never edit it by hand.
- Check the Chrome and Firefox builds against representative pages or saved fixtures. Switch editions with the sidebar open and check that identifiers, cover, links and Hardcover matches follow the selection. Report which checks ran and any gaps.
