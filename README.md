<img src="src/icons/icon-full.png" alt="Marian the Librarian icon" width="160" />

## Marian the Librarian
[![Latest Release](https://img.shields.io/github/v/release/jacobtender/marian-extension?color=16a34a&label=Latest%20Release)](https://github.com/jacobtender/marian-extension/releases/latest)
[![Install in Chrome](https://img.shields.io/badge/Chrome%20Web%20Store-Install-blue?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/marian-the-librarian/gpnkkkbefalodcjhgafioibknoingann)
[![Install in Firefox](https://img.shields.io/badge/Firefox%20Add--ons-Install-orange?logo=firefox&logoColor=white)](https://addons.mozilla.org/firefox/addon/marian-the-librarian/)
[![Contributors](https://img.shields.io/github/contributors/jacobtender/marian-extension?color=8b5cf6&logo=github)](https://github.com/jacobtender/marian-extension/graphs/contributors)

Marian the Librarian helps [Hardcover.app](https://hardcover.app/join?referrer_id=8753) contributors and other online book data enthusiasts view and capture book metadata from popular retail and catalog sites. With a single click, the sidebar pulls down titles, contributors, identifiers, descriptions, cover art, and more so you can manage clean data without endlessly scrolling, copying, and pasting.

On a supported book page, press **Control+Shift+M** on macOS or **Alt+Shift+M** on Windows and Linux to open the sidebar. Press it again to close Marian. To change the shortcut, find **Toggle the Marian sidebar** in your browser’s extension shortcuts settings (`brave://extensions/shortcuts` in Brave).

### Check an edition on Hardcover

When you check out a book, Marian checks its ISBN on Hardcover. Matches appear as **View edition on Hardcover** under **External links**. For ASIN lookups and imports, open **Settings → Sign in with Hardcover**. Marian requests catalog read and append access. OAuth credentials stay in this browser’s extension storage and refresh automatically. Choose **Disconnect** to clear them and revoke the connection.

After a confirmed miss, choose **Add to Hardcover** to import the selected edition. If prompted to sign in, Marian checks the edition again after authorization. Click **Add to Hardcover** again to submit. Marian prefers an ISBN when available and also supports Amazon ASINs, regional Audible ASINs, Goodreads IDs, Open Library edition IDs, and Google Books IDs. Marian checks queued imports automatically. Newly created editions open in a new tab and remain available under **External links**.

### Compare Goodreads editions

Open Marian on a Goodreads work’s [editions page](https://www.goodreads.com/work/editions/3060926-pride-and-prejudice). Marian sets `per_page=100&expanded=true` and lists each book ID with its format, language, and rating count, highest first. A dash means the count was unavailable. Click any ID to copy it.

Keep the sidebar open and visit an existing Hardcover edition’s edit page in the same window. IDs listed under **External Mappings** for Goodreads appear in **bold yellow** at the top. Expand **Unmapped editions** to see the rest. The highlights update when you switch editions or change saved mappings. Marian only reads the mappings.

### Supported Sites
Book pages on these sites are currently supported by Marian. To request support for another site, [create an issue](https://github.com/jacobtender/marian-extension/issues/new?template=site-support-request.md) or submit a pull request.

<details open>
<summary>List of supported sites</summary>

#### Retailers

- AbeBooks (ZVAB, IberLibro)
- Amazon
- Apple Books (ebooks and audiobooks)
- Audible
- Barnes & Noble
- Blackstone Library
- Books-A-Million
- Bookshop.org
- Booktopia
- Google Play Books (ebooks and audiobooks)
- IndieBookstores.ca
- Indigo
- Libro.fm
- Rakuten Kobo
- Smashwords
- Storytel

#### Online Trackers & Social

- AniList
- Anime-Planet
- Goodreads
- Kitsu
- LibraryThing
- MangaDex
- MangaUpdates
- MyAnimeList
- Novel Updates
- Romance.io
- The StoryGraph

#### Libraries & Borrowing

- German National Library
- Libby
- Listening Books
- OverDrive
- WorldCat

#### Reference & Metadata

- ISBN Search
- ISBN.de
- ISBNdb
- The Internet Speculative Fiction Database (ISFDB)
- TeachingBooks
- inventaire

#### Publishers

- Hachette Book Group
- HarperCollins
- Kakao Books
- Macmillan US
- Penguin Random House
- Penguin UK
- Simon & Schuster
- Tor Publishing Group
- VIZ Media

#### Digital Archives & Search Engines

- Classic Google Books
- Google Books
- Internet Archive (book details and reader pages)
- Open Library

#### Self Publishing

- Archive of Our Own (AO3)
- FanFiction.net
- Royal Road
- Scribble Hub
- SpaceBattles
- Wattpad

</details>

## Creating an extractor

Give each new site its own extractor file in [src/extractors](./src/extractors/) and add the required URL patterns to [manifest.base.json](./src/manifest.base.json). List the site under [Supported Sites](#supported-sites).

See the [extractor guide](./src/extractors/README.md) for the class template and metadata fields, and [AGENTS.md](./AGENTS.md) for the contribution checklist.

## Building from Source

This project supports building browser extension packages for both **Chrome (Manifest V3)** and **Firefox (Manifest V2)**.

### Prerequisites

* [Node.js](https://nodejs.org/) (LTS recommended)
* npm (comes with Node.js)

To verify installation:

```bash
node -v
npm -v
```

---

### Install Dependencies

From the root directory:

```bash
npm install
```

*Note: If there are no dependencies listed in `package.json`, this step is optional.*

---

### Hardcover OAuth for development

Marian uses a public SPA client with authorization code and PKCE. The client ID is in `src/popup/hardcoverAuth.js`. For a separate development app, register it under [Hardcover Developer Apps](https://hardcover.app/account/developer-apps) with `read:catalog` and `write:catalog:append`, and replace the public client ID before building. Never bundle a client secret.

After loading the extension, run `chrome.identity.getRedirectURL()` in the extension sidebar’s developer console and register the returned URL in the developer app. Keep the trailing slash. Each browser generates its own callback, and an unpacked Chrome installation can have a different ID from the store version.

### Build the Extension

To build the extension for both browsers:

```bash
npm install
npm run build
```

This script:

* Regenerates `src/extractors/index.js` from the exported extractor classes
* Builds the extension from `src/` into `distro/`
* Applies the correct manifest version for each browser:

  * Chrome → `distro/chrome/manifest.json` (uses `manifest.base.json` and `manifest.chrome.json`)
  * Firefox → `distro/firefox/manifest.json` (uses `manifest.base.json` and `manifest.firefox.json`)

---

### Load the Extension

#### Option 1: From Source

> ⚠️ Extensions loaded this way are not auto-updated. You will need to repeat the steps for future versions.
>
> ⚠️ **Disclaimer:** Unpacked Chrome extensions loaded via "Developer Mode" will remain active across browser restarts, but Chrome may display a warning banner each time. These extensions are intended for development and testing purposes only.  
>
> In Firefox, temporary add-ons loaded through `about:debugging` will be deactivated when the browser is closed. To persist an extension in Firefox, it must be signed and installed as a `.xpi` file which is not yet available.
>

**Chrome**:

1. Navigate to `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select the `distro/chrome/` folder

**Firefox**:

1. Navigate to `about:debugging`
2. Click **This Firefox**
3. Click **Load Temporary Add-on**
4. Select the `distro/firefox/manifest.json` file

---

#### Option 2: From Prebuilt ZIP (Recommended for Testing)

You can also download prebuilt versions from the [latest GitHub Release](https://github.com/jacobtender/marian-extension/releases/latest). Look for files named:

* `<repo>-chrome.<version>.zip`
* `<repo>-firefox.<version>.zip`

**Steps**:

1. Download and extract the `.zip` file for your browser.
2. Follow the same steps as **Option 1**, but select the extracted folder instead of `distro/`.

#### Option 3: From GitHub Actions (Latest Development Builds)

To test the absolute latest changes before they are released:

1. Go to the [Actions tab](https://github.com/jacobtender/marian-extension/actions) in the repository.
2. Click on the latest workflow run (usually named "Build and Release").
3. Scroll down to the **Artifacts** section.
4. Download the artifact starting with `marian-extension-chrome.(VERSION)` or `marian-extension-firefox.(VERSION)`.
5. To use either: 
 - Extract the zip file to a folder and follow **Option 1**, selecting the extracted folder.
 - Use directly
   - **On Chrome:** Enable Developer mode and drag the zip file onto the window (if you just enabled it refresh first)
   - **On Firefox:** Go to Debugging Add-ons ([about:debugging#/runtime/this-firefox](about:debugging#/runtime/this-firefox)) and click Load Temporary Add-on and select the zip file

### Updating the groups json file

In the event where a new group is registered, the [groups.json](./src/shared/groups.json) file can be updating by running

```bash
npm run update-groups
```

### Adding a publisher search

Add a record to [publishers.json](src/shared/publishers.json) and place its favicon in [the favicon directory](src/icons/third-party/favicons). Use an empty `imprints` array if the publisher has no alternate names. Marian matches the whole publisher name after normalizing case, punctuation and spacing.

```json
{
  "name": "Example Press",
  "imprints": ["Example Audio"],
  "searchUrl": "https://example.org/search?q={title}&author={author}",
  "favicon": "example.org.png"
}
```

Use `{title}`, `{author}` (first credited author), or `{isbn}` (validated ISBN-13 without hyphens) in the URL path or query. Marian encodes the values and hides the link if any required value is missing. Run `node --test` to check for duplicate names, unsupported placeholders and missing icons, then run `npm run build`.
