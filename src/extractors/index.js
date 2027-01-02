// Auto-generated file. Do not edit manually.
import { Extractor } from "./AbstractExtractor";

import { abeBooksScraper } from "./abebooks";
import { amazonScraper } from "./amazon";
import { anilistScraper } from "./anilist";
import { animePlanetScraper } from "./animeplanet";
import { appleBooksScraper } from "./appleBooks";
import { archiveOfOurOwnScraper } from "./ao3";
import { audibleScraper } from "./audible";
import { barnesAndNobleScraper } from "./barnesnoble";
import { blackstoneLibaryScraper } from "./blackstoneLibary";
import { booksAMillionScraper } from "./booksamillion";
import { bookshopScraper } from "./bookshopOrg";
import { booktopiaScraper } from "./booktopia";
import { dnbdeScraper } from "./dnbde";
import { fanFictionNetScraper } from "./fanfictionnet";
import { goodreadsScraper } from "./goodreads";
import { googleBooksScraper } from "./googlebooks";
import { googlePlayScraper } from "./googlePlay";
import { hachetteScraper } from "./hachette";
import { harperCollinsScraper } from "./harperCollins";
import { indieBookstoreScraper } from "./indiebookstore";
import { indigoScraper } from "./indigo";
import { internetArchiveScraper } from "./internetArchive";
import { inventaireScraper } from "./inventaire";
import { isbnSearchScraper } from "./isbnsearch";
import { isbndbScraper } from "./isbndb";
import { isbndeScraper } from "./isbnde";
import { isfdbScraper } from "./isfdb";
import { kakaobooksScraper } from "./kakaobooks";
import { kitsuScraper } from "./kitsu";
import { koboScraper } from "./kobo";
import { libbyScraper, listeningBooksScraper, overdriveScraper, teachingbooksScraper } from "./overdrive";
import { libraryThingScraper } from "./librarything";
import { librofmScraper } from "./librofm";
import { macmillanScraper } from "./macmillan";
import { mangaDexScraper } from "./mangadex";
import { mangaUpdatesScraper } from "./mangaupdates";
import { myAnimeListScraper } from "./myanimelist";
import { novelUpdatesScraper } from "./novelupdates";
import { openlibraryScraper } from "./openlibrary";
import { penguinRandomHouseScraper } from "./penguinrandomhouse";
import { penguinUKScraper } from "./penguinUK";
import { romanceIoScraper } from "./romanceio";
import { royalRoadScraper } from "./royalroad";
import { scribbleHubScraper } from "./scribblehub";
import { simonSchusterScraper } from "./simonSchuster";
import { smashwordsScraper } from "./smashwords";
import { spacebattlesScraper } from "./spacebattles";
import { storygraphScraper } from "./storygraph";
import { storytelScraper } from "./storytel";
import { torPublishingScraper } from "./torpub";
import { vizScraper } from "./viz";
import { wattpadScraper } from "./wattpad";
import { worldCatScraper } from "./worldcat";

/** @type{Extractor[]} */
const extractors = [
  new abeBooksScraper(),
  new amazonScraper(),
  new anilistScraper(),
  new animePlanetScraper(),
  new appleBooksScraper(),
  new archiveOfOurOwnScraper(),
  new audibleScraper(),
  new barnesAndNobleScraper(),
  new blackstoneLibaryScraper(),
  new booksAMillionScraper(),
  new bookshopScraper(),
  new booktopiaScraper(),
  new dnbdeScraper(),
  new fanFictionNetScraper(),
  new goodreadsScraper(),
  new googleBooksScraper(),
  new googlePlayScraper(),
  new hachetteScraper(),
  new harperCollinsScraper(),
  new indieBookstoreScraper(),
  new indigoScraper(),
  new internetArchiveScraper(),
  new inventaireScraper(),
  new isbnSearchScraper(),
  new isbndbScraper(),
  new isbndeScraper(),
  new isfdbScraper(),
  new kakaobooksScraper(),
  new kitsuScraper(),
  new koboScraper(),
  new libbyScraper(),
  new libraryThingScraper(),
  new librofmScraper(),
  new listeningBooksScraper(),
  new macmillanScraper(),
  new mangaDexScraper(),
  new mangaUpdatesScraper(),
  new myAnimeListScraper(),
  new novelUpdatesScraper(),
  new openlibraryScraper(),
  new overdriveScraper(),
  new penguinRandomHouseScraper(),
  new penguinUKScraper(),
  new romanceIoScraper(),
  new royalRoadScraper(),
  new scribbleHubScraper(),
  new simonSchusterScraper(),
  new smashwordsScraper(),
  new spacebattlesScraper(),
  new storygraphScraper(),
  new storytelScraper(),
  new teachingbooksScraper(),
  new torPublishingScraper(),
  new vizScraper(),
  new wattpadScraper(),
  new worldCatScraper(),
];

/** @param {string} url */
function getExtractor(url) {
  return extractors.find((ex) => ex.isSupported(url));
}

/** @param {string} url */
function isAllowedUrl(url) {
  return getExtractor(url) != undefined;
}

/** @param {string} url */
function normalizeUrl(url) {
  const extractor = getExtractor(url);
  if (extractor) return extractor.normalizeUrl(url);
  return Extractor.prototype.normalizeUrl.call(null, url);
}

export { extractors, getExtractor, isAllowedUrl, normalizeUrl };
