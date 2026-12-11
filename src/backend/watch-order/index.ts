// The watch-order feature as screens see it: suggesting series for a half-typed title (suggestSeries, the
// search box on every page), finding one and loading its line (findSeries, getLine), how a franchise becomes a line
// (crawl, classify), the orders it can be ridden in (release, story), each stop's train service, and where other lines
// branch off. Screens import this file only.
export {
  crawl, classify, storyOrder, byDate, service, junctions, ROLE, MAX_STOPS,
  type Role, type Stop, type Graph, type Level, type Service, type Junction,
} from './order.js';
export { suggestSeries, findSeries, getLine, type Suggestion, type Line, type LineStop, type Adult } from './line.js';
