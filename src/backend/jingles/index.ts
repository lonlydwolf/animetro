// The jingles feature as screens see it: the Opening jingles setting, a show's themes from AnimeThemes and the file to
// play, and Name that opening's shows and rules. Screens import this file only.
export { jinglesOn, setJingles, onJinglesChange } from './setting.js';
export { findThemes, JinglesOff } from './animethemes.js';
export { pickSource, withoutOgg, unplayable, lengthTrusted, songLine, type CanPlay, type Source, type Theme, type Themes } from './themes.js';
export { quizOrder, quizChoices, pickOpening, clipStart, clipEnd, verdict, CLIP, SURE_END, type QuizShow } from './quiz.js';
export { quizShows } from './pool.js';
