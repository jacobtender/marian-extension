import { Extractor } from './AbstractExtractor.js';
import { getFormattedText, delay, normalizeReadingFormat } from '../shared/utils.js';
import { overdriveFormats } from '../shared/overdriveFormats.js';

class overdriveScraper extends Extractor {
  get _name() { return "Overdrive Extractor"; }
  _sitePatterns = [
    /^https:\/\/(?:www\.)?overdrive\.com\/media\/(\d+)(?:[/?#]|$)/,
  ];
  needsReload = false;

  /** list of URLs that don't have IDs */
  notSupported = new Set();
  _handleStateUpdate(state) {
    if (state.notSupported) state.notSupported.forEach(this.notSupported.add, this.notSupported);
  }

  isSupported(url) {
    if (this.notSupported.has(url)) return false;
    return super.isSupported(url);
  }

  async getDetails() {
    const id = document.querySelector(".cover img")?.dataset?.id;
    if (id == undefined) {
      // add it so next time it won't be tried 
      this.notSupported.add(window.location.href);
      await this._saveState({ notSupported: Array.from(this.notSupported) });
      throw new Error(`Overdrive ID not found for URL: ${window.location.href}`);
    }
    return getDetailsFromOverdriveId(id);
  }
}

class libbyScraper extends Extractor {
  get _name() { return "Libby Extractor"; }
  _sitePatterns = [
    /https:\/\/share\.libbyapp\.com\/title\/(\d+)/,
    /https:\/\/libbyapp\.com\/.+\/(\d+)/,
  ];
  needsReload = false;

  async getDetails() {
    // await for data to load so we can rip it
    await delay(300);
    // normal libby app
    let id = document.querySelector(".view-train-car:not([aria-hidden='true']) .cover-box img")?.dataset?.coverId;

    // share page
    if (id == undefined) {
      const shareScript = document.querySelector("script");
      if (shareScript != undefined) {
        const idMatch = shareScript.textContent.match(/'\/availability\/'\+library\+'(\d+)'\+location\.search/);
        if (idMatch != undefined) {
          id = idMatch[1];
        }
      }
    }

    if (id == undefined) throw new Error(`Overdrive ID not found for URL: ${window.location.href}`);
    return getDetailsFromOverdriveId(id);
  }
}

class teachingbooksScraper extends Extractor {
  get _name() { return "TeachingBooks Extractor"; }
  _sitePatterns = [
    /https:\/\/school\.teachingbooks\.net\/.+?tid=(\d+)/,
  ];
  needsReload = false;

  /** list of URLs that don't have IDs */
  notSupported = new Set();
  _handleStateUpdate(state) {
    if (state.notSupported) state.notSupported.forEach(this.notSupported.add, this.notSupported);
  }

  isSupported(url) {
    if (this.notSupported.has(url)) return false;
    return super.isSupported(url);
  }

  async getDetails() {
    const idMatch = document.querySelector("a.book")?.href?.match(/overdrive.com\/media\/(\d+)\//);
    if (idMatch == undefined || idMatch.length < 2) {
      // add it so next time it won't be tried 
      this.notSupported.add(window.location.href);
      await this._saveState({ notSupported: Array.from(this.notSupported) });
      throw new Error(`Overdrive ID not found for URL: ${window.location.href}`);
    }
    return getDetailsFromOverdriveId(idMatch[1]);
  }
}

class listeningBooksScraper extends Extractor {
  get _name() { return "Listening Books Extractor"; }
  _sitePatterns = [
    /https:\/\/listening-books\.overdrive\.com\/.*?media\/(\d+)/
  ];
  needsReload = false;

  async getDetails() {
    let id = document.location.href.match(this._sitePatterns[0])[1];

    if (id == undefined) throw new Error(`Overdrive ID not found for URL: ${window.location.href}`);
    return getDetailsFromOverdriveId(id);
  }
}

const apiUrl = "https://thunder.api.overdrive.com/v2/media/bulk";

async function getDetailsFromOverdriveId(id) {
  // retrieve data
  const url = new URL(apiUrl);
  url.searchParams.set('titleIds', id);
  url.searchParams.set('x-client-id', "marian"); // dewey

  const req = await fetch(url);
  if (!req.ok) {
    throw new Error(`Failed to retrieve data from Overdrive API: (${req.status}) ${req.statusText}`); // failed to retrieve data
  }
  let data = await req.json();
  if (data.length < 1) {
    throw new Error("No data returned from Overdrive API");
  }
  data = data[0];

  // logMarian("book data", data);

  const details = {};

  // TODO: make sure JSON conforms to expectations

  // Get relevant details
  // source id
  details["Mappings"] = { "Overdrive": [data.id] };

  // cover
  const cover = Object.values(data.covers)
    .reduce((cover, { width, height, href }) => cover.res > (width * height) ? cover : { res: width * height, href }); // get cover with highest resolution
  details["img"] = cover.href;
  details["imgScore"] = cover.res; // save on calling getImageScore because we already have the resolution

  // contributors
  const contributors = Object.values(data.creators.reduce((acc, { id, name, role }) => {
    if (!acc[id]) {
      acc[id] = { name, roles: [] };
    }
    acc[id].roles.push(role);
    return acc;
  }, {}));
  if (contributors.length) details["Contributors"] = contributors;

  // description
  let description = data.fullDescription || data.description;
  description = description.replace(/<br\/?>/g, "<br/><br/>") // double space paragraphs
  const descriptionEl = document.createElement('div');
  descriptionEl.innerHTML = description;
  details["Description"] = getFormattedText(descriptionEl);

  // title
  let title = data.title;
  if (data.subtitle) {
    title = title + ": " + data.subtitle
  }
  details["Title"] = title;

  // format
  details["Edition Format"] = data.type?.name; // eBook most of the time
  details["Edition Information"] = data.edition;

  details["Reading Format"] = normalizeReadingFormat(details["Edition Format"]);

  // publisher
  details["Publisher"] = data.publisher?.name;
  details["Publisher Account"] = data.publisherAccount?.name; // ??

  details["Imprint"] = data.imprint?.name;

  // date
  details["Publication date"] = data.publishDate ?? data.estimatedReleaseDate;

  // language
  if (data.languages.length > 1) {
    details["Languages"] = data.languages.map(language => language.name).join(", ");
  }
  details["Language"] = data.languages[0].name;


  // series
  if (data.detailedSeries) {
    details["Series"] = data.detailedSeries.seriesName;
    details["Series Place"] = data.detailedSeries.readingOrder;
  }

  const formats = overdriveFormats(data);
  if (formats.length > 1) details.formatOptions = formats;
  else if (formats.length === 1) Object.assign(details, formats[0]);

  // cleanup undefined or null keys
  Object.entries(details).forEach(([key, value]) => {
    if (value == undefined) {
      delete details[key];
    }
  });

  // logMarian("book details", details);

  return details;
}

export { overdriveScraper, libbyScraper, teachingbooksScraper, listeningBooksScraper };
