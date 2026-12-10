import { formatPlayerName } from '../utils/formatPlayerName.js';

const STORAGE_KEY = 'tribune-demo-v1';
const POSTS_PER_MATCH_PACK = 3;
const DAILY_PACK_COMPETITIONS = ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1'];
const EUROPE_PACK_COMPETITIONS = ['uefa.champions', 'uefa.europa', 'uefa.europa.conf'];
const COLLECTION_EDITIONS = [
  { id: 'mvp', label: 'Homme du match' },
  { id: 'uefa.champions', label: 'Ligue des champions' },
  { id: 'uefa.europa', label: 'Ligue Europa' },
  { id: 'uefa.europa.conf', label: 'Ligue Conférence' },
  { id: 'eng.1', label: 'Premier League' },
  { id: 'esp.1', label: 'La Liga' },
  { id: 'ger.1', label: 'Bundesliga' },
  { id: 'fra.1', label: 'Ligue 1' },
  { id: 'ita.1', label: 'Serie A' }
];
const EUROPE_PACK_COST = 150;
const BONUS_PACK_COST = 50;
const LOCAL_COMPETITION_LOGOS = {
  'uefa.champions': new URL('../../cards/logos/competitions/ChampionsLeague-logo.png', import.meta.url).href,
  'uefa.europa': new URL('../../cards/logos/competitions/EuropaLeague-logo.png', import.meta.url).href,
  'uefa.europa.conf': new URL('../../cards/logos/competitions/ConferenceLeague.svg', import.meta.url).href,
  'esp.1': new URL('../../cards/logos/competitions/LaLiga-logo.png', import.meta.url).href,
  'ita.1': new URL('../../cards/logos/competitions/SerieA-logo.png', import.meta.url).href,
  'ger.1': new URL('../../cards/logos/competitions/Bundesliga-logo.webp', import.meta.url).href,
  'fra.1': new URL('../../cards/logos/competitions/Ligue1_logo.png', import.meta.url).href
};
const REMOTE_COMPETITION_LOGO_FALLBACKS = {
  'eng.1': 'https://a.espncdn.com/i/leaguelogos/soccer/500/23.png'
};

function competitionEditionLabel(competitionId) {
  if (competitionId === 'uefa.champions') return 'LDC';
  if (competitionId === 'uefa.europa') return 'LIGUE EUROPA';
  if (competitionId === 'uefa.europa.conf') return 'LIGUE CONFÉRENCE';
  return 'CHAMPIONNAT';
}

const EMPTY_STATE = {
  points: 0,
  packs: 0,
  dailyPacks: 0,
  dailyPackDate: '',
  europePacks: 0,
  bonusPacks: 0,
  matchPostProgress: {},
  matchPackAwards: {},
  matchPacks: [],
  matchRatings: {},
  ratingVoterId: '',
  postsSincePack: 0,
  cards: [],
  notifications: [],
  posts: [],
  postReplies: {},
  likes: [],
  followedMatches: [],
  followedMatchDetails: {},
  packMatchId: '',
  profileName: 'Alex Martin',
  profileBio: "L'OM dans le cœur, le football partout. Toujours partant pour parler du beau jeu. ⚽"
};

const matches = [];
const playerPool = [];
const demoPosts = [];
const playerCatalog = new Map();
let currentCompetitionLogos = {};
const teamCache = new Map();
const rosterCache = new Map();
const matchCatalog = new Map();
const matchDetailsCache = new Map();
const matchDetailsStatusCache = new Map();
const matchAwardRequests = new Set();
const expandedPostReplies = new Set();
const composerDateCache = new Map();
const competitionStandingsCache = new Map();
let collectionTeams = [];
const collectionRosterRequests = new Set();
const collectionTeamRequests = new Set();
const collectionTeamsLoaded = new Set();

let state = loadState();
let activePage = 'feed';
let activeMatchId = '';
let composeMatchId = '';
let composerDateRequestId = 0;
let activeMatchPanel = 'discussion';
let matchFeedFilter = 'recent';
let followedMatchIndex = 0;
let activeLeague = 'all';
let activeCompetitionView = 'calendar';
let feedTab = 'for-you';
let showMostLiked = false;
let activeCardFilter = 'all';
let activeClubFilter = 'all';
let activeCardEdition = 'all';
let activeCardSort = 'rarity';
let revealedCards = [];
let revealCount = 0;
let currentPackType = 'daily';
let currentMatchPackId = '';
let selectedRoster = [];
let selectedMatchMentions = [];
let activeMentionRange = null;
let activeDate = window.TribuneSports.localDateString();
let currentPackMatch = null;
let currentPackAward = null;
let rosterRequestId = 0;
let teamsRequestId = 0;
let playerDetailsRequestId = 0;
let matchesRequestId = 0;
let competitionStandingsRequestId = 0;
let competitionTeamsRequestId = 0;
let collectionTeamsRequestId = 0;
let toastTimer;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (stored && typeof stored === 'object') {
      const savedState = { ...EMPTY_STATE, ...stored };
      savedState.postReplies = stored.postReplies && typeof stored.postReplies === 'object' && !Array.isArray(stored.postReplies)
        ? { ...stored.postReplies }
        : {};
      savedState.matchPostProgress = stored.matchPostProgress && typeof stored.matchPostProgress === 'object' && !Array.isArray(stored.matchPostProgress)
        ? { ...stored.matchPostProgress }
        : {};
      savedState.matchRatings = stored.matchRatings && typeof stored.matchRatings === 'object' ? stored.matchRatings : {};
      savedState.ratingVoterId = typeof stored.ratingVoterId === 'string' && stored.ratingVoterId ? stored.ratingVoterId : createRatingVoterId();
      savedState.cards = (Array.isArray(stored.cards) ? stored.cards : []).map((card) => card.rarity === 'fan'
        ? { ...card, rarity: 'common', editionLabel: card.editionLabel || competitionEditionLabel(card.competitionId) }
        : card);
      if (!Array.isArray(stored.matchPacks)) savedState.matchPacks = [];
      const postCounts = (Array.isArray(stored.posts) ? stored.posts : []).reduce((counts, post) => {
        if (!post.matchId || !String(post.text || '').trim()) return counts;
        counts[post.matchId] = (counts[post.matchId] || 0) + 1;
        return counts;
      }, {});
      Object.entries(postCounts).forEach(([matchId, count]) => {
        const progress = savedState.matchPostProgress[matchId] ||= { count: 0 };
        progress.count = Math.max(Number(progress.count) || 0, count);
      });
      if (!stored.matchPackAwards) savedState.matchPackAwards = {};
      savedState.bonusPacks = Math.max(0, Math.floor(Number(stored.bonusPacks) || 0));
      if (!stored.matchPackAwards) savedState.matchPackAwards = {};
      savedState.notifications = Array.isArray(stored.notifications) ? stored.notifications : [];
      if (!Number.isFinite(stored.dailyPacks)) {
        savedState.dailyPacks = Math.max(0, Math.floor(Number(stored.packs) || 0));
        savedState.dailyPackDate = savedState.dailyPacks ? window.TribuneSports.localDateString() : '';
      }
      savedState.packs = 0;
      return savedState;
    }
  } catch (error) {
    console.info('Session locale indisponible, utilisation de la démo en mémoire.');
  }
  return { ...EMPTY_STATE, ratingVoterId: createRatingVoterId(), cards: [], posts: [], likes: [], followedMatches: [] };
}

function createRatingVoterId() {
  return globalThis.crypto?.randomUUID?.() || `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    showToast('La sauvegarde locale est indisponible dans ce navigateur.');
  }
}

function grantDailyPackIfDue() {
  const today = window.TribuneSports.localDateString();
  if (state.dailyPackDate === today) return;
  state.dailyPacks += 1;
  state.dailyPackDate = today;
  saveState();
}

function renderDailyPackAvailability() {
  grantDailyPackIfDue();
  const count = $('#daily-pack-count');
  const button = $('#open-daily-pack');
  if (!count || !button) return;
  if (state.dailyPacks > 0) {
    count.textContent = `${state.dailyPacks} disponible${state.dailyPacks > 1 ? 's' : ''}`;
    button.disabled = false;
    button.querySelector('span:first-child').textContent = 'Ouvrir le pack du jour';
    return;
  }
  const now = new Date();
  const reset = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const secondsLeft = Math.max(0, Math.floor((reset.getTime() - now.getTime()) / 1000));
  const hours = String(Math.floor(secondsLeft / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, '0');
  const seconds = String(secondsLeft % 60).padStart(2, '0');
  count.textContent = `Disponible dans ${hours}:${minutes}:${seconds}`;
  button.disabled = true;
  button.querySelector('span:first-child').textContent = 'Pack du jour épuisé';
}

function matchSnapshot(match) {
  const [parsedHomeScore, parsedAwayScore] = splitMatchScore(match.score);
  return {
    id: match.id,
    eventId: match.eventId,
    competitionId: match.competitionId,
    competitionLabel: match.competitionLabel,
    competition: match.competition,
    short: match.short,
    date: match.date,
    home: match.home,
    away: match.away,
    homeTeam: match.homeTeam,
    awayTeam: match.awayTeam,
    homeScore: match.homeScore ?? match.homeTeam?.score ?? parsedHomeScore,
    awayScore: match.awayScore ?? match.awayTeam?.score ?? parsedAwayScore,
    homeLogo: match.homeLogo || match.homeTeam?.logo || '',
    awayLogo: match.awayLogo || match.awayTeam?.logo || '',
    venue: match.venue || match.stadium || '',
    score: match.score,
    status: match.status
  };
}

function unlockFinishedMatchPacks(match) {
  const progress = state.matchPostProgress[match.id];
  if (!progress || match.status !== 'finished' || !hasMatchAward(match)) return 0;
  const earnedPacks = Math.floor(progress.count / POSTS_PER_MATCH_PACK);
  let awardedPacks = state.matchPackAwards[match.id] || 0;
  let unlocked = 0;
  while (awardedPacks < earnedPacks) {
    awardedPacks += 1;
    const pack = { id: `${match.id}:${awardedPacks}`, matchId: match.id, match: matchSnapshot(match) };
    state.matchPacks.push(pack);
    unlocked += 1;
  }
  state.matchPackAwards[match.id] = awardedPacks;
  const award = matchDetailsCache.get(match.id)?.playerOfMatch || matchDetailsCache.get(match.id)?.award;
  const awardMessage = award?.kind === 'estimated'
    ? `MVP estimé : ${award.name}`
    : `Homme du match : ${award?.name || 'désigné'}`;
  state.matchPacks.filter((pack) => pack.matchId === match.id).forEach((pack) => {
    queueNotification({
      id: `match-pack-ready:${pack.id}`,
      type: 'match-pack-ready',
      packId: pack.id,
      matchId: match.id,
      title: `Pack prêt · ${match.home} – ${match.away}`,
      message: awardMessage
    });
  });
  return unlocked;
}

function queueNotification(notification) {
  state.notifications ||= [];
  if (state.notifications.some((item) => item.id === notification.id)) return;
  state.notifications.unshift({ ...notification, createdAt: Date.now(), read: false });
}

function hasMatchAward(match) {
  if (!match || match.status !== 'finished' || matchDetailsStatusCache.get(match.id) !== match.status) return false;
  const details = matchDetailsCache.get(match.id);
  return Boolean(details?.playerOfMatch || details?.award);
}

function refreshMatchPackAvailability(match) {
  if (!state.matchPostProgress[match.id]) return;
  const notificationCount = state.notifications.length;
  const unlocked = unlockFinishedMatchPacks(match);
  if (unlocked || state.notifications.length > notificationCount) saveState();
  renderPackAvailability();
  if (activePage === 'match' && activeMatchId === match.id) renderMatchPackProgress(match);
}

function loadPendingMatchPackAwards() {
  Object.entries(state.matchPostProgress).forEach(([matchId, progress]) => {
    const earnedPacks = Math.floor(progress.count / POSTS_PER_MATCH_PACK);
    const hasPendingPack = (state.matchPackAwards[matchId] || 0) < earnedPacks;
    const hasUnopenedPack = state.matchPacks.some((pack) => pack.matchId === matchId);
    if (!earnedPacks || (!hasPendingPack && !hasUnopenedPack)) return;
    const match = getMatch(matchId) || progress.match;
    if (match?.status === 'finished') loadMatchAward(matchId);
  });
}

function unlockCompletedMatchPacks() {
  const knownMatches = [...matches, ...matchCatalog.values(), ...Array.from(composerDateCache.values()).flat()];
  const uniqueMatches = new Map(knownMatches.map((match) => [match.id, match]));
  Object.entries(state.matchPostProgress).forEach(([matchId, progress]) => {
    const match = uniqueMatches.get(matchId) || progress.match;
    if (match) uniqueMatches.set(matchId, match);
  });
  const notificationCount = state.notifications.length;
  const unlocked = [...uniqueMatches.values()].reduce((total, match) => total + unlockFinishedMatchPacks(match), 0);
  if (unlocked || state.notifications.length > notificationCount) saveState();
  return unlocked;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function getMatch(id) {
  return matches.find((match) => match.id === id) || matchCatalog.get(id) || state.followedMatchDetails?.[id];
}

function splitMatchScore(score) {
  const parts = String(score || '— : —').split(/\s*(?:–|:)\s*/);
  return parts.length > 1 ? parts : [parts[0], '—'];
}

function redCardIndicatorMarkup(count, teamName) {
  const redCardCount = Math.max(0, Math.floor(Number(count) || 0));
  if (!redCardCount) return '';
  const label = `${redCardCount} carton${redCardCount === 1 ? '' : 's'} rouge${redCardCount === 1 ? '' : 's'} pour ${teamName}`;
  return `<span class="score-red-card-indicator" role="img" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${'<i aria-hidden="true"></i>'.repeat(redCardCount)}</span>`;
}

function matchScoreMarkup(match, separator = '–') {
  const [homeScore, awayScore] = splitMatchScore(match.score);
  return `<span class="match-score-values"><span>${escapeHtml(homeScore)}</span>${redCardIndicatorMarkup(match.homeRedCards, match.home)}<i class="score-separator">${separator}</i><span>${escapeHtml(awayScore)}</span>${redCardIndicatorMarkup(match.awayRedCards, match.away)}</span>`;
}

function getUserInitials(name = state.profileName) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'AM';
}

function registerPlayer(player) {
  if (player?.id) playerCatalog.set(String(player.id), player);
}

function teamLogoMarkup(team, sizeClass = '', options = {}) {
  const name = team?.name || '?';
  const label = team?.abbreviation || name;
  const initial = options.initials
    ? team?.abbreviation
      ? String(team.abbreviation).slice(0, 2)
      : name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part.slice(0, 1)).join('').toUpperCase()
    : String(label).slice(0, 1);
  const badgeToneClass = options.badgeTone === 'dark' ? ' badge-tone-dark' : '';
  const image = team?.logo ? `<img src="${escapeHtml(team.logo)}" alt="" loading="lazy" onerror="this.hidden=true">` : '';
  return `<span class="team-logo ${sizeClass}${badgeToneClass}"><span class="team-logo-fallback">${escapeHtml(initial)}</span>${image}</span>`;
}

function allPosts() {
  return [...state.posts, ...demoPosts];
}

function getMatchMentionPlayers() {
  const details = matchDetailsCache.get(composeMatchId);
  if (!details) return [];
  return details.rosters.flatMap((group) => group.players.map((player) => {
    const withClub = { ...player, club: group.team.name, clubLogo: group.team.logo };
    registerPlayer(withClub);
    return withClub;
  }));
}

function hideMentionSuggestions() {
  $('#mention-suggestions').classList.add('hidden');
  $('#mention-suggestions').innerHTML = '';
  activeMentionRange = null;
}

function renderMentionSuggestions() {
  const textarea = $('#post-text');
  const suggestions = $('#mention-suggestions');
  const beforeCaret = textarea.value.slice(0, textarea.selectionStart);
  const queryMatch = beforeCaret.match(/(^|\s)@([^\s@]*)$/u);
  if ($('#compose-modal').classList.contains('hidden') || !queryMatch) {
    hideMentionSuggestions();
    return;
  }
  if (!composeMatchId) {
    suggestions.innerHTML = '<div class="mention-empty">Choisis un match pour voir ses joueurs.</div>';
    suggestions.classList.remove('hidden');
    return;
  }
  const query = queryMatch[2].toLocaleLowerCase('fr');
  const rangeStart = beforeCaret.length - queryMatch[0].length + queryMatch[1].length;
  activeMentionRange = { start: rangeStart, end: textarea.selectionStart };
  const players = getMatchMentionPlayers().filter((player) => `${player.name} ${player.club}`.toLocaleLowerCase('fr').includes(query)).slice(0, 7);
  suggestions.innerHTML = players.length ? players.map((player) => `<button type="button" class="mention-suggestion" role="option" data-mention-player="${escapeHtml(player.id)}"><span class="mention-shirt">${escapeHtml(player.jersey || '—')}</span><span class="mention-player-copy"><strong>${escapeHtml(player.name)}</strong><small>${escapeHtml(player.club)} · ${escapeHtml(player.position)}</small></span><span class="mention-at">@</span></button>`).join('') : `<div class="mention-empty">${matchDetailsCache.has(composeMatchId) ? 'Aucun joueur ne correspond.' : 'Chargement de la feuille de match…'}</div>`;
  suggestions.classList.remove('hidden');
}

function insertMatchPlayerMention(playerId) {
  const player = getMatchMentionPlayers().find((item) => String(item.id) === String(playerId));
  const textarea = $('#post-text');
  if (!player || !activeMentionRange) return;
  const handle = `@${player.name.trim().replace(/\s+/g, '_')}`;
  textarea.setRangeText(`${handle} `, activeMentionRange.start, activeMentionRange.end, 'end');
  selectedMatchMentions = selectedMatchMentions.filter((mention) => String(mention.id) !== String(player.id));
  selectedMatchMentions.push({ id: player.id, name: player.name, handle, club: player.club });
  hideMentionSuggestions();
  textarea.focus();
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function isFollowedPost(post) {
  return post.isMine || ['@ninafoot', '@thomasb'].includes(post.handle);
}

function cardDetails(card) {
  const player = card.player || playerPool.find((item) => String(item.id) === String(card.playerId)) || { id: card.playerId, name: 'Joueur', club: 'Effectif', position: 'Joueur', jersey: '', country: '', clubLogo: '' };
  registerPlayer(player);
  return player;
}

function classicCardPlayerName(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  return parts.join(' ') || 'Joueur';
}

function isMvpRecord(record) {
  const awardDescription = [record.awardSource, record.source, record.title].filter(Boolean).join(' ');
  return Boolean(record.isMvp || record.rarity === 'legendary' || record.matchShort === 'MVP'
    || ['community', 'estimated', 'mvp'].includes(record.kind)
    || /homme du match|estimation tribune/i.test(awardDescription));
}

function collectionCardCompetitionId(card) {
  const competitionId = String(card.competitionId || card.player?.competitionId || '').toLowerCase();
  if (competitionId) return competitionId;
  const matchShort = String(card.matchShort || '').toUpperCase();
  return ({ UCL: 'uefa.champions', UEL: 'uefa.europa', UECL: 'uefa.europa.conf', PL: 'eng.1', LL: 'esp.1', BL: 'ger.1', L1: 'fra.1', SA: 'ita.1' })[matchShort] || '';
}

function collectionCardRarityOrder(card) {
  if (isMvpRecord(card)) return 0;
  const index = COLLECTION_EDITIONS.findIndex((edition) => edition.id === collectionCardCompetitionId(card));
  return index < 1 ? COLLECTION_EDITIONS.length : index;
}

function compareCollectionCards(first, second) {
  const firstPlayer = cardDetails(first);
  const secondPlayer = cardDetails(second);
  const firstRank = collectionCardRarityOrder(first);
  const secondRank = collectionCardRarityOrder(second);
  const compareText = (firstValue, secondValue) => String(firstValue || '').localeCompare(String(secondValue || ''), 'fr', { sensitivity: 'base' });
  if (activeCardSort === 'club') {
    return compareText(firstPlayer.club, secondPlayer.club)
      || firstRank - secondRank
      || compareText(firstPlayer.name, secondPlayer.name);
  }
  if (activeCardSort === 'league') {
    return firstRank - secondRank
      || compareText(first.competitionName || firstPlayer.competitionName, second.competitionName || secondPlayer.competitionName)
      || compareText(firstPlayer.club, secondPlayer.club)
      || compareText(firstPlayer.name, secondPlayer.name);
  }
  return firstRank - secondRank
    || compareText(firstPlayer.club, secondPlayer.club)
    || compareText(firstPlayer.name, secondPlayer.name);
}

function localizedPosition(position = '') {
  const normalized = String(position).trim().toLocaleLowerCase('fr');
  const translations = {
    g: 'Gardien',
    goalkeeper: 'Gardien',
    keeper: 'Gardien',
    d: 'Défenseur',
    defender: 'Défenseur',
    defence: 'Défenseur',
    defense: 'Défenseur',
    m: 'Milieu',
    midfielder: 'Milieu',
    midfield: 'Milieu',
    f: 'Attaquant',
    forward: 'Attaquant',
    striker: 'Attaquant',
    winger: 'Ailier'
  };
  return translations[normalized] || position || 'Joueur';
}

function getPlayerCardMatch(card) {
  const suppliedMatch = card.match || card.matchData;
  if (suppliedMatch && typeof suppliedMatch === 'object') return suppliedMatch;
  const eventMatchId = card.eventId && card.competitionId ? `${card.competitionId}-${card.eventId}` : '';
  const matchedById = getMatch(card.matchId || eventMatchId);
  if (matchedById) return matchedById;
  const [homeLabel, awayLabel] = String(card.matchLabel || '').split(/\s+[–—-]\s+/);
  if (!homeLabel || !awayLabel) return null;
  const competitionId = String(card.competitionId || '');
  const candidates = [...matches, ...matchCatalog.values(), ...Object.values(state.followedMatchDetails || {})];
  return candidates.find((match) => {
    if (!match || (competitionId && match.competitionId && String(match.competitionId) !== competitionId)) return false;
    const sameOrder = normalizeTeamName(match.home) === normalizeTeamName(homeLabel)
      && normalizeTeamName(match.away) === normalizeTeamName(awayLabel);
    const reverseOrder = normalizeTeamName(match.home) === normalizeTeamName(awayLabel)
      && normalizeTeamName(match.away) === normalizeTeamName(homeLabel);
    return sameOrder || reverseOrder;
  }) || null;
}

function matchPlayerCardMarkup(card, player, index, options) {
  const match = getPlayerCardMatch(card);
  const homeTeam = card.homeTeam || match?.homeTeam || {};
  const awayTeam = card.awayTeam || match?.awayTeam || {};
  const matchTeams = String(card.matchLabel || '').split(/\s+[–—-]\s+/);
  const homeName = String(card.home || match?.home || homeTeam.name || homeTeam.displayName || matchTeams[0] || 'DOMICILE');
  const awayName = String(card.away || match?.away || awayTeam.name || awayTeam.displayName || matchTeams[1] || 'EXTÉRIEUR');
  const parsedScores = String(match?.score || '').split(/\s*(?:–|—|:|-)\s*/);
  const homeScore = String(card.homeScore ?? match?.homeScore ?? homeTeam.score ?? parsedScores[0] ?? '—').trim() || '—';
  const awayScore = String(card.awayScore ?? match?.awayScore ?? awayTeam.score ?? parsedScores[1] ?? '—').trim() || '—';
  const numericHomeScore = /^\d+$/.test(homeScore) ? Number(homeScore) : null;
  const numericAwayScore = /^\d+$/.test(awayScore) ? Number(awayScore) : null;
  const homeScoreClass = numericHomeScore !== null && numericAwayScore !== null && numericHomeScore < numericAwayScore ? ' is-outline' : '';
  const awayScoreClass = numericHomeScore !== null && numericAwayScore !== null && numericAwayScore < numericHomeScore ? ' is-outline' : '';
  const homeLogo = card.homeLogo || homeTeam.logo || match?.homeLogo || '';
  const awayLogo = card.awayLogo || awayTeam.logo || match?.awayLogo || '';
  const dateValue = card.date || match?.date || '';
  const dateLabel = dateValue && window.TribuneSports?.formatDate
    ? window.TribuneSports.formatDate(String(dateValue).slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })
    : card.matchDate || '—';
  const competitionValue = card.competition;
  const competitionLabel = String(typeof competitionValue === 'string' ? competitionValue : competitionValue?.name || card.competitionName || match?.competitionLabel || match?.competition || 'COMPÉTITION');
  const stadium = String(card.stadium || match?.venue || match?.stadium || '');
  const playerNumber = String(player.number ?? player.jersey ?? card.number ?? '—').replace(/^#/, '');
  const playerPosition = localizedPosition(player.position || card.position || '');
  const playerClub = String(player.club || card.club || '—');
  const competitionLogo = card.competitionLogo || options.competitionLogo || '';
  const competitionShort = card.competitionShort || options.competitionShort || competitionLabel.slice(0, 3).toUpperCase();
  const homeAbbreviation = card.homeCode || homeTeam.abbreviation || '';
  const awayAbbreviation = card.awayCode || awayTeam.abbreviation || '';
  const scoreDigits = (score) => Math.max(1, score.replace(/\D/g, '').length);
  const nameLength = (name) => Math.max(1, name.length);
  const articleLabel = `${homeName} ${homeScore} · ${awayScore} ${awayName} · ${player.name}`;

  return `<div class="card-wrap"><article class="player-card card rarity-legendary player-card--match player-card--man-of-the-match ${options.competitionClass} ${options.lockedClass}" ${options.leagueAttribute} data-home-score-digits="${scoreDigits(homeScore)}" data-away-score-digits="${scoreDigits(awayScore)}" ${options.interactionAttributes} style="--home-name-length:${nameLength(homeName)};--away-name-length:${nameLength(awayName)};--match-player-length:${nameLength(String(player.name || ''))};animation-delay:${index * 55}ms" aria-label="${escapeHtml(articleLabel)}">
    <div class="match-card-layout">
      <div class="match-card-background" aria-hidden="true"></div>
      <div class="match-card-context"><span>${escapeHtml(competitionLabel)} · ${escapeHtml(dateLabel)}</span>${stadium ? `<small>${escapeHtml(stadium)}</small>` : ''}</div>
      <div class="match-card-home-badge">${teamLogoMarkup({ name: homeName, abbreviation: homeAbbreviation, logo: homeLogo }, 'match-team-badge', { initials: true })}</div>
      <span class="match-card-home-name">${escapeHtml(homeName)}</span>
      <div class="match-card-home-score-clip"><span class="match-card-score match-card-home-score${homeScoreClass}">${escapeHtml(homeScore)}</span></div>
      <div class="match-card-away-score-clip"><span class="match-card-score match-card-away-score${awayScoreClass}">${escapeHtml(awayScore)}</span></div>
      <div class="match-card-away-badge">${teamLogoMarkup({ name: awayName, abbreviation: awayAbbreviation, logo: awayLogo }, 'match-team-badge', { initials: true })}</div>
      <span class="match-card-away-name">${escapeHtml(awayName)}</span>
      <div class="match-card-footer">
        <div class="match-card-player-copy"><span>HOMME DU MATCH</span><strong>${escapeHtml(player.name || 'Joueur')}</strong><small>#${escapeHtml(playerNumber)} · ${escapeHtml(playerPosition)} · ${escapeHtml(playerClub)}</small></div>
        ${teamLogoMarkup({ name: competitionLabel, abbreviation: competitionShort, logo: competitionLogo }, 'match-competition-badge', { initials: true })}
      </div>
    </div>
  </article></div>`;
}

function playerCardMarkup(card, index = 0) {
  const player = cardDetails(card);
  const isMvp = isMvpRecord(card);
  const rarityClass = { common: 'rarity-common', legendary: 'rarity-legendary', special: 'rarity-special', rare: 'rarity-rare' }[isMvp ? 'legendary' : card.rarity] || '';
  const competitionId = String(card.competitionId || '').toLowerCase();
  const matchShort = String(card.matchShort || '').toUpperCase();
  const matchLabel = String(card.matchLabel || '');
  const competition = window.TribuneSports.competitions.find((item) => item.id === competitionId);
  const competitionName = card.competitionName || competition?.name || '';
  const competitionShort = competition?.short || matchShort;
  const competitionLogo = LOCAL_COMPETITION_LOGOS[competitionId] || currentCompetitionLogos[competitionId] || card.competitionLogo || REMOTE_COMPETITION_LOGO_FALLBACKS[competitionId] || '';
  const competitionMaskStyle = competitionLogo
    ? `style="--league-mask:url(&quot;${escapeHtml(competitionLogo)}&quot;)"`
    : '';
  const isChampionsLeague = competitionId === 'uefa.champions'
    || matchShort === 'UCL'
    || /ligue des champions|champions league/i.test(matchLabel);
  const isConferenceLeague = competitionId === 'uefa.europa.conf' || matchShort === 'UECL' || /conférence|conference league/i.test(competitionName);
  const isEuropaLeague = !isConferenceLeague && (competitionId === 'uefa.europa' || matchShort === 'UEL' || /ligue europa|europa league/i.test(competitionName));
  const competitionClass = isChampionsLeague
    ? 'player-card--champions-league'
    : isConferenceLeague
      ? 'player-card--conference-league'
      : isEuropaLeague
        ? 'player-card--europa-league'
        : 'player-card--league';
  const leagueTheme = {
    'eng.1': 'premier-league',
    'esp.1': 'la-liga',
    'ita.1': 'serie-a',
    'ger.1': 'bundesliga',
    'fra.1': 'ligue-1',
    'uefa.champions': 'champions-league',
    'uefa.europa': 'europa-league',
    'uefa.europa.conf': 'conference-league'
  }[competitionId] || (isChampionsLeague ? 'champions-league' : isConferenceLeague ? 'conference-league' : isEuropaLeague ? 'europa-league' : '');
  const awardClass = isMvp ? 'player-card--man-of-the-match' : '';
  const lockedClass = card.isLocked ? 'is-locked' : '';
  const interactionAttributes = card.isLocked || card.isPreview
    ? 'aria-disabled="true"'
    : `data-player-details="${escapeHtml(player.id || card.playerId || '')}" role="button" tabindex="0"`;
  const rarityLabel = isMvp ? 'HOMME DU MATCH' : card.rarity === 'special' ? 'SPÉCIALE' : card.rarity === 'rare' ? 'RARE' : card.editionLabel || { common: 'CHAMPIONNAT', legendary: 'HOMME DU MATCH', special: 'SPÉCIALE', rare: 'RARE', fan: 'CHAMPIONNAT' }[card.rarity] || 'CHAMPIONNAT';
  const matchTeams = matchLabel.split(/\s+[–—]\s+/);
  const opponent = card.opponent || matchTeams.find((team) => normalizeTeamName(team) !== normalizeTeamName(player.club)) || '';
  const cardSecondaryLabel = isMvp
    ? [opponent ? `vs ${opponent}` : card.matchLabel, competitionName].filter(Boolean).join(' · ') || card.awardSource || 'MVP'
    : card.awardSource || card.matchLabel || 'Effectif';
  const cardTooltip = [card.matchLabel, card.matchDate, card.awardSource].filter(Boolean).join(' · ');
  const jersey = player.jersey ? `#${player.jersey}` : '—';
  const classicCardNumber = String(player.jersey || '—').replace(/^#/, '');
  const cardDigitCount = Math.min(3, Math.max(1, classicCardNumber.length));
  const classicCardMeta = [localizedPosition(player.position), player.country, player.club].filter(Boolean).join(' · ');
  const classicCardEdition = competitionName || card.editionLabel || 'CHAMPIONNAT';
  const classicCompetitionFallback = competition?.short || competitionName.slice(0, 1) || 'L';
  const leagueAttribute = leagueTheme ? `data-league="${leagueTheme}"` : '';
  const classicPlayerName = classicCardPlayerName(player.name);
  const competitionLogoClass = {
    'eng.1': 'classic-card-league-logo--premier-league',
    'esp.1': 'classic-card-league-logo--la-liga',
    'fra.1': 'classic-card-league-logo--ligue-1',
    'ita.1': 'classic-card-league-logo--serie-a'
  }[competitionId] || '';
  const playerTeam = collectionTeams.find((team) => player.teamId
    && String(team.id) === String(player.teamId)
    && (!player.competitionId || team.competitionId === String(player.competitionId)))
    || collectionTeams.find((team) => normalizeTeamName(team.name) === normalizeTeamName(player.club));
  const rawClubColor = card.clubColor || player.clubColor || player.teamColor || playerTeam?.color || playerTeam?.primaryColor || '';
  const clubNumberColor = typeof rawClubColor === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(rawClubColor.trim())
    ? rawClubColor.trim()
    : '';
  const clubNumberColorStyle = clubNumberColor ? `--club-number-color:${clubNumberColor};` : '';
  const clubLogo = player.clubLogo || card.clubLogo || playerTeam?.logo || '';
  if (isMvp) {
    return matchPlayerCardMarkup(card, player, index, {
      competitionLogo,
      competitionName,
      competitionShort,
      competitionClass,
      lockedClass,
      leagueAttribute,
      interactionAttributes
    });
  }
  return `<div class="card-wrap"><article class="player-card card ${rarityClass} ${competitionClass} ${awardClass} ${lockedClass}" ${leagueAttribute} data-digits="${cardDigitCount}" ${interactionAttributes} title="${escapeHtml(player.name)}" style="${clubNumberColorStyle}animation-delay:${index * 55}ms" aria-label="${card.isLocked ? `Carte ${rarityLabel} de ${escapeHtml(player.name)} · à obtenir` : card.isPreview ? `Aperçu ${rarityLabel} · ${escapeHtml(player.name)}` : `Voir les cartes de ${escapeHtml(player.name)} · ${rarityLabel}`} ">
    <div class="player-card-art">
      <div class="card-art-top"><div><span class="player-rating">${escapeHtml(jersey)}</span><span class="player-position">${escapeHtml(localizedPosition(player.position))}${player.country ? ` · ${escapeHtml(player.country)}` : ''}</span></div><div class="card-edition-head"><span class="player-card-competition" title="${escapeHtml(competitionName)}">${escapeHtml(competitionName || 'Championnat')}</span><span class="card-rarity">${rarityLabel}</span></div></div>
      <span class="player-silhouette" aria-hidden="true"></span>
      <div class="player-card-bottom"><div><div class="player-card-name">${escapeHtml(classicPlayerName)}</div><div class="player-card-club">${escapeHtml(player.club)}</div></div>${teamLogoMarkup({ name: player.club, abbreviation: player.club.slice(0, 1), logo: player.clubLogo }, 'team-logo-card')}</div>
      <div class="classic-card-data"><span class="classic-card-logo classic-card-league-logo ${competitionLogoClass}" ${competitionMaskStyle}><span class="classic-card-logo-fallback">${escapeHtml(classicCompetitionFallback)}</span>${competitionLogo ? `<img src="${escapeHtml(competitionLogo)}" alt="" loading="lazy" onerror="this.hidden=true">` : ''}</span>${teamLogoMarkup({ name: player.club || '?', abbreviation: playerTeam?.abbreviation, logo: clubLogo }, 'classic-card-logo classic-card-club-logo', { initials: true, badgeTone: card.badgeTone || player.badgeTone })}<span class="classic-card-number">${escapeHtml(classicCardNumber)}</span><div class="classic-card-identity"><strong data-full-name="${escapeHtml(classicPlayerName)}">${escapeHtml(classicPlayerName)}</strong><span>${escapeHtml(classicCardMeta)}</span></div><span class="classic-card-footer">${escapeHtml(classicCardEdition)}</span></div>
    </div>
    <div class="player-card-info"><span>${isMvp ? 'MVP' : escapeHtml(card.matchShort || 'MATCH')} <strong>${escapeHtml(card.matchDate || '—')}</strong></span><span title="${escapeHtml(cardTooltip)}">${escapeHtml(cardSecondaryLabel)}</span></div>
  </article></div>`;
}

function renderMatchOptions() {
  const select = $('#post-match');
  if (!select) return;
  const currentValue = select.value;
  select.innerHTML = '<option value="">Associer à un match</option>' + matches.map((match) => {
    const status = match.status === 'live' ? ` · EN DIRECT ${match.time}` : ` · ${match.time}`;
    return `<option value="${match.id}">${escapeHtml(match.home)} – ${escapeHtml(match.away)} · ${escapeHtml(match.short)}${status}</option>`;
  }).join('');
  if (matches.some((match) => match.id === currentValue)) select.value = currentValue;
}

function renderCompetitionLogos() {
  $$('.league-link').forEach((button) => {
    const key = button.dataset.league;
    const competition = window.TribuneSports.competitions.find((item) => key === 'Europe' ? item.id === 'uefa.champions' : item.key === key);
    const logo = competition && currentCompetitionLogos[competition.id];
    const icon = $('.league-mark', button);
    if (!icon) return;
    const fallback = competition?.short || 'FC';
    icon.innerHTML = logo ? `<span class="league-fallback">${escapeHtml(fallback)}</span><img src="${escapeHtml(logo)}" alt="" loading="lazy" onerror="this.hidden=true">` : `<span class="league-fallback">${escapeHtml(fallback)}</span>`;
  });
}

function getFollowedTodayMatches() {
  const today = window.TribuneSports.localDateString();
  return matches.filter((match) => match.date.slice(0, 10) === today && state.followedMatches.includes(match.id));
}

function postMarkup(post) {
  const match = getMatch(post.matchId);
  const isLiked = state.likes.includes(post.id);
  const likeCount = post.likes + (isLiked ? 1 : 0);
  const savedReplies = state.postReplies?.[post.id];
  const replyItems = Array.isArray(savedReplies) ? savedReplies : Array.isArray(post.replyItems) ? post.replyItems : [];
  const replyCount = Math.max(Number(post.replies) || 0, replyItems.length);
  const unavailableReplyCount = Math.max(0, replyCount - replyItems.length);
  const repliesExpanded = expandedPostReplies.has(post.id);
  const author = post.isMine ? state.profileName : post.author;
  const handle = post.isMine ? '@alexmartin' : post.handle;
  const initials = post.isMine ? getUserInitials() : post.initials;
  const avatarClass = post.isMine ? 'avatar-you' : post.avatarClass;
  const matchStatus = match?.status === 'live' ? 'EN DIRECT' : match?.status === 'finished' ? 'TERMINÉ' : match?.time;
  const replyMarkup = replyItems.map((reply) => {
    const replyAuthor = reply.isMine ? state.profileName : reply.author || 'Supporter';
    const replyHandle = reply.isMine ? '@alexmartin' : reply.handle || '';
    const replyInitials = reply.isMine ? getUserInitials() : reply.initials || getUserInitials(replyAuthor);
    const replyAvatar = reply.isMine ? 'avatar-you' : reply.avatarClass || 'avatar-fan';
    return `<article class="post-reply"><span class="avatar post-reply-avatar ${escapeHtml(replyAvatar)}">${escapeHtml(replyInitials)}</span><div class="post-reply-body"><div class="post-reply-author"><strong>${escapeHtml(replyAuthor)}</strong>${replyHandle ? `<span>${escapeHtml(replyHandle)}</span>` : ''}<span>·</span><span>${escapeHtml(reply.time || '')}</span></div><p>${escapeHtml(reply.text || '')}</p></div></article>`;
  }).join('');
  const oldRepliesMarkup = unavailableReplyCount
    ? `<p class="post-replies-legacy">${unavailableReplyCount} réponse${unavailableReplyCount === 1 ? '' : 's'} précédente${unavailableReplyCount === 1 ? '' : 's'} non disponible${unavailableReplyCount === 1 ? '' : 's'}.</p>`
    : '';
  const emptyRepliesMarkup = !replyCount ? '<p class="post-replies-empty">Pas encore de réponse.</p>' : '';
  return `<article class="post-card" data-post-card="${escapeHtml(post.id)}">
    <div class="post-top"><span class="avatar ${avatarClass}">${escapeHtml(initials)}</span><div class="post-author"><strong>${escapeHtml(author)}</strong><span>${escapeHtml(handle)}</span><span>·</span><span>${escapeHtml(post.time)}</span></div><span class="post-time">···</span></div>
    ${match ? `<button class="post-match-tag" type="button" data-open-match="${escapeHtml(match.id)}" aria-label="Ouvrir le match ${escapeHtml(match.home)} – ${escapeHtml(match.away)}"><span class="tag-live ${match.status === 'live' ? 'is-live' : ''}">${escapeHtml(matchStatus || match.short)}</span><strong class="post-match-tag-teams">${escapeHtml(match.home)} – ${escapeHtml(match.away)}</strong><span class="post-match-tag-competition">${escapeHtml(match.competitionLabel || match.competition)}</span></button>` : ''}
    <p class="post-copy">${postTextMarkup(post)}</p>
    <div class="post-actions"><button class="post-action ${isLiked ? 'is-liked' : ''}" data-action="like" data-post-id="${escapeHtml(post.id)}" aria-label="${isLiked ? 'Retirer le j’aime' : 'J’aime cette publication'}"><span>${isLiked ? '♥' : '♡'}</span>${likeCount}</button><button class="post-action" data-action="reply" data-post-id="${escapeHtml(post.id)}" aria-label="${repliesExpanded ? 'Masquer' : 'Afficher'} ${replyCount} réponse${replyCount === 1 ? '' : 's'}" aria-expanded="${repliesExpanded}"><span>↩</span>${replyCount}</button><button class="post-action" data-action="share" data-post-id="${escapeHtml(post.id)}" aria-label="Partager"><span>↗</span>Partager</button></div>
    ${repliesExpanded ? `<section class="post-replies">${replyMarkup}${oldRepliesMarkup}${emptyRepliesMarkup}<form class="reply-form" data-reply-post="${escapeHtml(post.id)}"><span class="avatar post-reply-avatar avatar-you">${escapeHtml(getUserInitials())}</span><input maxlength="160" placeholder="Écrire une réponse…" aria-label="Votre réponse"><button type="submit">Répondre</button></form></section>` : ''}
  </article>`;
}

function postTextMarkup(post) {
  let text = escapeHtml(post.text);
  (post.mentions || []).forEach((mention) => {
    if (!mention.handle || !mention.id) return;
    text = text.replaceAll(escapeHtml(mention.handle), `<button type="button" class="post-mention" data-player-details="${escapeHtml(mention.id)}">${escapeHtml(mention.handle)}</button>`);
  });
  return text;
}

function renderPosts() {
  const query = ($('#global-search')?.value || '').trim().toLocaleLowerCase('fr');
  let posts = allPosts();
  if (activePage === 'feed') {
    const followedIds = new Set(getFollowedTodayMatches().map((match) => match.id));
    posts = posts.filter((post) => followedIds.has(post.matchId));
  }
  if (feedTab === 'following') posts = posts.filter(isFollowedPost);
  if (query && activePage === 'feed') posts = posts.filter((post) => `${post.author} ${post.handle} ${post.text} ${getMatch(post.matchId)?.home || ''} ${getMatch(post.matchId)?.away || ''}`.toLocaleLowerCase('fr').includes(query));
  if (showMostLiked) posts = posts.sort((a, b) => b.likes - a.likes);
  else posts = posts.sort((a, b) => (a.isMine ? -1 : 1) - (b.isMine ? -1 : 1));
  $('#post-list').innerHTML = posts.map(postMarkup).join('');
  $('.feed-post-count').textContent = posts.length ? `· ${posts.length}` : '';
  $('#feed-empty').classList.toggle('hidden', posts.length > 0);

  const ownPosts = state.posts;
  $('#profile-post-list').innerHTML = ownPosts.length ? ownPosts.map(postMarkup).join('') : '<div class="empty-state"><strong>Le premier mot est à toi.</strong><span>Choisis un match dans le fil et lance la discussion.</span></div>';
  $('#profile-posts').textContent = ownPosts.length;
}

function renderMatchPosts() {
  const match = getMatch(activeMatchId);
  if (!match) return;
  let posts = allPosts().map((post, index) => ({ post, index })).filter(({ post }) => post.matchId === match.id);
  const matchPostCount = posts.length;
  if (matchFeedFilter === 'following') posts = posts.filter(({ post }) => isFollowedPost(post));
  if (matchFeedFilter === 'popular') posts.sort((first, second) => second.post.likes - first.post.likes || first.index - second.index);
  else posts.sort((first, second) => (second.post.createdAt || 0) - (first.post.createdAt || 0) || first.index - second.index);
  $('#match-post-list').innerHTML = posts.map(({ post }) => postMarkup(post)).join('');
  $('#match-feed-empty').classList.toggle('hidden', posts.length > 0);
  $('#match-feed-summary').textContent = `${matchPostCount} publication${matchPostCount === 1 ? '' : 's'} associée${matchPostCount === 1 ? '' : 's'} à ${match.home} – ${match.away}`;
  $$('[data-match-feed-filter]').forEach((button) => {
    const active = button.dataset.matchFeedFilter === matchFeedFilter;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });
}

function renderMatchTimeline(details) {
  const match = getMatch(activeMatchId);
  $('#match-timeline-state').textContent = match?.status === 'live' ? `EN DIRECT · ${match.time}` : match?.status === 'finished' ? 'RÉSULTAT FINAL' : `COUP D’ENVOI · ${match?.time || ''}`;
  const events = details.events.filter((event) => /goal|card|substitution/i.test(event.type));
  $('#match-timeline-count').textContent = events.length ? `${events.length} TEMPS FORTS` : 'AUCUN ÉVÉNEMENT';
  if (!events.length) {
    $('#match-events-list').innerHTML = `<div class="match-panel-empty">${match?.status === 'finished' ? 'Aucun but, carton ou changement enregistré.' : 'Aucun but ni carton pour le moment.'}</div>`;
    return;
  }
  const labelFor = (type) => /red card/i.test(type) ? 'Carton rouge' : /yellow card/i.test(type) ? 'Carton jaune' : /substitution/i.test(type) ? 'Remplacement' : /penalty/i.test(type) ? 'But sur penalty' : /own goal/i.test(type) ? 'But contre son camp' : 'But';
  const classFor = (type) => /red card/i.test(type) ? 'is-red-card' : /yellow card/i.test(type) ? 'is-yellow-card' : /substitution/i.test(type) ? 'is-substitution' : 'is-goal';
  const eventIcon = (type) => /red card/i.test(type) ? '<span class="match-event-card-icon is-red" aria-label="Carton rouge"></span>' : /yellow card/i.test(type) ? '<span class="match-event-card-icon is-yellow" aria-label="Carton jaune"></span>' : /substitution/i.test(type) ? '<span class="match-event-swap" aria-label="Entrée et sortie"><i>↗</i><i>↙</i></span>' : '<span class="match-event-goal-icon" aria-label="But"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V4h16v16M4 20h16M8 4v16m8-16v16M4 9h16M4 14h16"/><circle cx="12" cy="13" r="1.7"/></svg></span>';
  $('#match-events-list').innerHTML = `<div class="match-timeline-teams"><span>${teamLogoMarkup(match.homeTeam, 'team-logo-timeline')}<b>${escapeHtml(match.home)}</b></span><span class="match-timeline-axis-label">MIN</span><span>${teamLogoMarkup(match.awayTeam, 'team-logo-timeline')}<b>${escapeHtml(match.away)}</b></span></div><ol class="match-events-timeline">${events.map((event) => {
    const players = event.players.map((player) => player.name).filter(Boolean);
    const mainPlayer = /substitution/i.test(event.type) && players.length > 1 ? `${players[0]} entre · ${players[1]} sort` : players.join(', ') || event.text;
    const content = `<div class="match-event-card">${eventIcon(event.type)}<div class="match-event-copy"><strong>${escapeHtml(labelFor(event.type))}</strong><span>${escapeHtml(mainPlayer)}</span></div></div>`;
    const homeEvent = event.side === 'home' ? content : '';
    const awayEvent = event.side === 'away' ? content : '';
    const neutralEvent = event.side ? '' : `<div class="match-event-card is-neutral">${eventIcon(event.type)}<div class="match-event-copy"><strong>${escapeHtml(labelFor(event.type))}</strong><span>${escapeHtml(mainPlayer)}</span></div></div>`;
    return `<li class="match-event ${classFor(event.type)} is-${event.side || 'neutral'}"><div class="match-event-side is-home">${homeEvent}</div><div class="match-event-axis"><time>${escapeHtml(event.clock || '—')}</time><span class="match-event-axis-mark" aria-hidden="true"></span></div><div class="match-event-side is-away">${awayEvent}</div>${neutralEvent}</li>`;
  }).join('')}</ol>`;
}

function americanOddsToDecimal(value) {
  const odds = Number(value);
  if (!Number.isFinite(odds) || odds === 0) return null;
  return odds > 0 ? 1 + odds / 100 : 1 + 100 / Math.abs(odds);
}

function renderMatchStats(details) {
  const teams = details.teamStatistics || [];
  const keys = [
    ['possessionPct', 'Possession'],
    ['totalShots', 'Tirs'],
    ['shotsOnTarget', 'Tirs cadrés'],
    ['wonCorners', 'Corners'],
    ['foulsCommitted', 'Fautes'],
    ['yellowCards', 'Cartons jaunes'],
    ['redCards', 'Cartons rouges'],
    ['saves', 'Arrêts']
  ];
  const statValue = (team, name) => team?.statistics?.find((stat) => stat.name === name)?.value || '0';
  const statsMarkup = teams.length >= 2 ? keys.map(([name, label]) => {
    const home = statValue(teams[0], name);
    const away = statValue(teams[1], name);
    const homeNumber = Number.parseFloat(home) || 0;
    const awayNumber = Number.parseFloat(away) || 0;
    const total = homeNumber + awayNumber || 1;
    return `<div class="match-stat-row"><div class="match-stat-values"><strong>${escapeHtml(home)}</strong><span>${label}</span><strong>${escapeHtml(away)}</strong></div><div class="match-stat-bar"><i style="width:${homeNumber / total * 100}%"></i><b style="width:${awayNumber / total * 100}%"></b></div></div>`;
  }).join('') : '<p class="match-panel-empty">Les statistiques de cette rencontre ne sont pas disponibles.</p>';
  const markets = [
    ['Victoire domicile', 'home'],
    ['Nul', 'draw'],
    ['Victoire extérieur', 'away']
  ].map(([label, key]) => {
    const values = (details.odds || []).map((odds) => americanOddsToDecimal(odds[key])).filter(Boolean);
    const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    return { label, average, providerCount: values.length };
  });
  const marketMarkup = markets.some((market) => market.average)
    ? `<div class="match-odds-block"><div class="match-panel-title"><span class="section-overline">COTES MOYENNES</span><small>${(details.odds || []).length} source${details.odds?.length === 1 ? '' : 's'} ESPN · format décimal</small></div><div class="match-odds-grid">${markets.map((market) => `<div><span>${market.label}</span><strong>${market.average ? market.average.toFixed(2) : '—'}</strong></div>`).join('')}</div></div>`
    : '<div class="match-odds-block"><div class="match-panel-title"><span class="section-overline">COTES</span></div><p class="match-panel-empty">Aucune cote disponible pour ce match.</p></div>';
  $('#match-statistics').innerHTML = `<div class="match-stats-teams"><span>${teamLogoMarkup(teams[0]?.team, 'team-logo-stats')}${escapeHtml(teams[0]?.team?.name || 'Domicile')}</span><span>${teamLogoMarkup(teams[1]?.team, 'team-logo-stats')}${escapeHtml(teams[1]?.team?.name || 'Extérieur')}</span></div><div class="match-stats-grid">${statsMarkup}</div>${marketMarkup}`;
}

function renderMatchStandings(details) {
  const match = getMatch(activeMatchId);
  const standings = details.standings || [];
  if (!standings.length) {
    $('#match-standings').innerHTML = '<div class="match-panel-empty">Classement indisponible pour cette compétition.</div>';
    return;
  }
  const trackedTeams = new Set([match.homeTeam.id, match.awayTeam.id].map(String));
  $('#match-standings').innerHTML = `<div class="match-panel-title"><span class="section-overline">${escapeHtml(match.competitionLabel || match.competition)} · CLASSEMENT</span><small>Table actuelle fournie par ESPN</small></div><div class="standing-table-head"><span>#</span><span>CLUB</span><span>MJ</span><span>DB</span><span>PTS</span></div>${standings.map((row) => `<div class="standing-table-row ${trackedTeams.has(String(row.team.id)) ? 'is-match-team' : ''}"><span>${row.rank || '—'}</span><span>${teamLogoMarkup(row.team, 'team-logo-table')}<b>${escapeHtml(row.team.name)}</b></span><span>${escapeHtml(row.played)}</span><span>${escapeHtml(row.goalDifference)}</span><strong>${escapeHtml(row.points)}</strong></div>`).join('')}`;
}

function renderMatchPanels(details) {
  renderMatchTimeline(details);
  $('#match-page-lineup').innerHTML = renderLineup(getMatch(activeMatchId), details);
  renderMatchStats(details);
  renderMatchStandings(details);
}

function renderMatchPage() {
  const match = getMatch(activeMatchId);
  if (!match) return;
  const container = $('#match-detail-hero');
  const status = match.status === 'live' ? `<span class="match-hero-status is-live"><i></i> EN DIRECT · ${escapeHtml(match.time)}</span>` : match.status === 'finished' ? '<span class="match-hero-status">TERMINÉ</span>' : `<span class="match-hero-status">À VENIR · ${escapeHtml(match.time)}</span>`;
  const date = window.TribuneSports.formatDate(match.date.slice(0, 10), { weekday: 'long', day: 'numeric', month: 'long' });
  const followed = state.followedMatches.includes(match.id);
  container.innerHTML = `<div class="match-hero-top"><span>${escapeHtml(match.competitionLabel || match.competition)} <i>·</i> ${escapeHtml(date)}</span>${status}</div><div class="match-hero-scoreline"><div class="match-hero-team">${teamLogoMarkup(match.homeTeam, 'team-logo-match')}<strong>${escapeHtml(match.home)}</strong><small>${escapeHtml(match.homeCode || '')}</small></div><div class="match-hero-score"><strong>${matchScoreMarkup(match, ':')}</strong><span>${match.status === 'finished' ? 'SCORE FINAL' : escapeHtml(match.time)}</span></div><div class="match-hero-team is-away">${teamLogoMarkup(match.awayTeam, 'team-logo-match')}<strong>${escapeHtml(match.away)}</strong><small>${escapeHtml(match.awayCode || '')}</small></div></div><div class="match-hero-bottom"><span>${escapeHtml(match.venue || 'Calendrier ESPN')} · ${escapeHtml(match.competitionLabel || match.competition)}</span><div><button class="match-follow-button ${followed ? 'is-followed' : ''}" data-follow-match="${escapeHtml(match.id)}">${followed ? 'Suivi ✓' : 'Suivre le match +'}</button><button class="match-compose-button" data-compose-match="${escapeHtml(match.id)}">Publier sur ce match <span>↗</span></button></div></div>`;
  container.insertAdjacentHTML('beforeend', '<section class="match-events-inline" aria-labelledby="match-timeline-heading"><button class="match-timeline-toggle" id="match-timeline-toggle" type="button" aria-expanded="false"><span class="match-timeline-toggle-title" id="match-timeline-heading">TEMPS FORTS</span><span class="match-timeline-toggle-count" id="match-timeline-count">Chargement…</span><span class="match-timeline-toggle-arrow">⌄</span></button><div class="match-events-content hidden" id="match-events-content"><div class="match-inline-timeline-heading"><span class="section-overline">CHRONOLOGIE</span><span id="match-timeline-state"></span></div><div id="match-events-list" class="match-events-list"></div></div></section>');
  renderMatchAward(match);
  renderMatchRating(match);
  renderMatchPackProgress(match);
  const details = matchDetailsCache.get(match.id);
  if (details) renderMatchPanels(details);
  else renderMatchPanelsLoading();
  renderMatchPanelTabs();
  renderMatchPosts();
}

function getMatchMinute(match) {
  const clock = String(match?.time || '').match(/(\d{1,3})(?:\s*['′]?\s*\+\s*(\d{1,2}))?/);
  return clock ? Number(clock[1]) + Number(clock[2] || 0) : 0;
}

function canRateMatch(match) {
  return match?.status === 'finished' || (match?.status === 'live' && getMatchMinute(match) >= 60);
}

function getMatchRatingSummary(matchId) {
  const ratings = state.matchRatings?.[matchId] || {};
  const values = Object.values(ratings).map(Number).filter((rating) => Number.isInteger(rating) && rating >= 1 && rating <= 10);
  const userRating = Number(ratings[state.ratingVoterId]);
  return {
    average: values.length ? values.reduce((total, rating) => total + rating, 0) / values.length : null,
    count: values.length,
    userRating: Number.isInteger(userRating) && userRating >= 1 && userRating <= 10 ? userRating : null
  };
}

function renderMatchRating(match) {
  const panel = $('#match-rating-panel');
  if (!panel) return;
  const eligible = canRateMatch(match);
  panel.classList.toggle('hidden', !eligible);
  if (!eligible) return;
  const summary = getMatchRatingSummary(match.id);
  $('#match-rating-average').textContent = summary.average === null ? '—' : summary.average.toFixed(1);
  $('#match-rating-count').textContent = summary.count ? `${summary.count} vote${summary.count === 1 ? '' : 's'} · sur cet appareil` : 'Aucun vote';
  $('#match-rating-message').textContent = summary.userRating
    ? `Votre note : ${summary.userRating}/10. Vous pouvez la modifier.`
    : 'Choisissez une note de 1 à 10. Votre vote est enregistré sur cet appareil.';
  $('#match-rating-choice').innerHTML = Array.from({ length: 10 }, (_, index) => {
    const rating = index + 1;
    const selected = rating === summary.userRating;
    return `<button type="button" class="match-rating-option ${selected ? 'is-selected' : ''}" role="radio" aria-checked="${selected}" aria-label="Noter ${rating} sur 10" data-match-rating-value="${rating}">${rating}</button>`;
  }).join('');
}

function renderMatchPackProgress(match) {
  const progress = state.matchPostProgress[match.id];
  const postCount = Math.min(POSTS_PER_MATCH_PACK, Math.max(0, progress?.count || 0));
  const readyNotification = state.notifications.find((notification) => notification.type === 'match-pack-ready' && notification.matchId === match.id);
  const pack = state.matchPacks.find((entry) => entry.matchId === match.id);
  const isReady = Boolean(pack || readyNotification);
  const openedPackCount = state.notifications.filter((notification) => notification.type === 'match-pack-opened' && notification.matchId === match.id).length;
  const isOpened = !isReady && openedPackCount > 0;
  const progressBar = $('#match-pack-progress-bar');
  const progressTrack = $('#match-pack-progress-track');
  const openButton = $('#open-match-pack');
  $('#match-pack-progress-count').textContent = `${postCount} / ${POSTS_PER_MATCH_PACK}`;
  progressBar.style.width = `${postCount / POSTS_PER_MATCH_PACK * 100}%`;
  progressTrack.setAttribute('aria-valuenow', String(postCount));
  $('#match-pack-progress-status').textContent = isOpened
    ? 'Pack ouvert'
    : isReady
      ? 'Pack prêt à ouvrir'
    : postCount < POSTS_PER_MATCH_PACK
      ? `Encore ${POSTS_PER_MATCH_PACK - postCount} publication${POSTS_PER_MATCH_PACK - postCount === 1 ? '' : 's'} valide${POSTS_PER_MATCH_PACK - postCount === 1 ? '' : 's'} pour débloquer le pack`
      : match.status === 'finished'
        ? '3/3 · En attente de la désignation du MVP'
        : '3/3 · En attente de la fin du match';
  openButton.classList.toggle('hidden', !isReady && !isOpened);
  openButton.classList.toggle('is-opened', isOpened);
  openButton.disabled = isOpened;
  openButton.innerHTML = isOpened
    ? '<span>Pack ouvert</span><span aria-hidden="true">✓</span>'
    : '<span>Ouvrir le pack</span><span aria-hidden="true">→</span>';
  openButton.setAttribute('aria-label', isOpened ? `Pack ouvert pour ${match.home} – ${match.away}` : `Ouvrir le pack ${match.home} – ${match.away}`);
}

function renderMatchPanelTabs() {
  $$('[data-match-panel-tab]').forEach((button) => {
    const active = button.dataset.matchPanelTab === activeMatchPanel;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });
  ['discussion', 'lineups', 'stats', 'standings'].forEach((name) => {
    const panel = $(`#match-panel-${name}`);
    if (panel) panel.classList.toggle('hidden', name !== activeMatchPanel);
  });
}

function renderMatchPanelsLoading() {
  $('#match-events-list').innerHTML = '<div class="match-panel-empty">Chargement du suivi du match…</div>';
  $('#match-page-lineup').innerHTML = '<div class="match-panel-empty">Chargement des compositions…</div>';
  $('#match-statistics').innerHTML = '<div class="match-panel-empty">Chargement des statistiques…</div>';
  $('#match-standings').innerHTML = '<div class="match-panel-empty">Chargement du classement…</div>';
}

function renderMatchAward(match, message = '') {
  const panel = $('#match-award-panel');
  if (!panel) return;
  panel.classList.remove('hidden');
  panel.classList.remove('is-community', 'is-estimated');
  if (match.status !== 'finished') {
    panel.classList.add('hidden');
    return;
  }
  const details = matchDetailsCache.get(match.id);
  if (message) {
    panel.innerHTML = `<span class="match-award-kicker">JOUEUR DU MATCH</span><strong>${escapeHtml(message)}</strong><span class="match-award-source">Source ESPN indisponible</span>`;
    return;
  }
  if (!details) {
    panel.innerHTML = '<span class="match-award-kicker">JOUEUR DU MATCH</span><strong>Analyse des performances…</strong><span class="match-award-source">Statistiques du match · ESPN</span>';
    return;
  }
  const award = details.playerOfMatch;
  if (!award) {
    panel.innerHTML = '<span class="match-award-kicker">JOUEUR DU MATCH</span><strong>Non déterminé</strong><span class="match-award-source">Statistiques insuffisantes pour une estimation fiable</span>';
    return;
  }
  const rosterPlayer = details.rosters.flatMap((team) => team.players.map((player) => ({ ...player, club: team.team.name, clubLogo: team.team.logo }))).find((player) => String(player.id) === String(award.athleteId));
  const player = rosterPlayer || award;
  panel.classList.add(award.kind === 'community' ? 'is-community' : 'is-estimated');
  registerPlayer(player);
  const title = award.kind === 'community' ? 'HOMME DU MATCH · COMMUNAUTÉ' : 'MEILLEUR JOUEUR · ESTIMATION TRIBUNE';
  panel.innerHTML = `<span class="match-award-kicker">${title}</span><button class="match-award-player" type="button" data-player-details="${escapeHtml(award.athleteId)}" aria-label="Voir la carte MVP de ${escapeHtml(award.name)}">${teamLogoMarkup({ name: player.club || award.club || '', abbreviation: (player.club || award.club || '?').slice(0, 1), logo: player.clubLogo || award.clubLogo }, 'team-logo-award')}<span><strong>${escapeHtml(award.name)}</strong><small>${escapeHtml(player.club || award.club || '')}</small></span><span class="match-award-arrow">VOIR LA CARTE ↗</span></button><span class="match-award-source">${escapeHtml(award.source)}${award.performanceScore ? ` · Indice ${Math.round(award.performanceScore)}` : ''}</span>`;
}

async function loadMatchAward(matchId) {
  const match = getMatch(matchId) || state.matchPostProgress[matchId]?.match;
  if (!match) return;
  const renderActiveMatchPage = activePage === 'match' && activeMatchId === matchId;
  let cached = matchDetailsCache.get(matchId);
  if (cached && matchDetailsStatusCache.get(matchId) !== match.status) {
    matchDetailsCache.delete(matchId);
    matchDetailsStatusCache.delete(matchId);
    cached = null;
  }
  if (cached) {
    cached.rosters.flatMap((team) => team.players.map((player) => ({ ...player, club: team.team.name, clubLogo: team.team.logo }))).forEach(registerPlayer);
    if (renderActiveMatchPage) {
      renderMatchAward(match);
      renderMatchPanels(cached);
    }
    if (composeMatchId === matchId) renderMentionSuggestions();
    refreshMatchPackAvailability(match);
    return;
  }
  if (matchAwardRequests.has(matchId)) return;
  matchAwardRequests.add(matchId);
  if (renderActiveMatchPage) {
    renderMatchAward(match);
    renderMatchPanelsLoading();
  }
  try {
    const details = await window.TribuneSports.fetchMatchDetails(match.competitionId, match.eventId);
    matchDetailsCache.set(matchId, details);
    matchDetailsStatusCache.set(matchId, match.status);
    details.rosters.flatMap((team) => team.players.map((player) => ({ ...player, club: team.team.name, clubLogo: team.team.logo }))).forEach(registerPlayer);
    if (renderActiveMatchPage) {
      renderMatchAward(match);
      renderMatchPanels(details);
    }
    if (composeMatchId === matchId) renderMentionSuggestions();
    refreshMatchPackAvailability(match);
  } catch (error) {
    if (renderActiveMatchPage) {
      renderMatchAward(match, 'Indisponible');
      $('#match-events-list').innerHTML = '<div class="match-panel-empty">Le suivi du match est indisponible pour le moment.</div>';
      $('#match-page-lineup').innerHTML = '<div class="match-panel-empty">Compositions indisponibles pour le moment.</div>';
      $('#match-statistics').innerHTML = '<div class="match-panel-empty">Statistiques indisponibles pour le moment.</div>';
      $('#match-standings').innerHTML = '<div class="match-panel-empty">Classement indisponible pour le moment.</div>';
    }
    if (composeMatchId === matchId && !$('#mention-suggestions').classList.contains('hidden')) $('#mention-suggestions').innerHTML = '<div class="mention-empty">Feuille de match indisponible.</div>';
  } finally {
    matchAwardRequests.delete(matchId);
  }
}

function renderMatches() {
  const query = ($('#global-search')?.value || '').trim().toLocaleLowerCase('fr');
  let visibleMatches = activeLeague === 'all' ? matches : matches.filter((match) => activeLeague === 'Europe' ? match.competition === 'Europe' : match.competition === activeLeague);
  if (query) visibleMatches = visibleMatches.filter((match) => `${match.home} ${match.away} ${match.competition} ${match.competitionLabel || ''}`.toLocaleLowerCase('fr').includes(query));
  const competitionGroups = new Map();
  visibleMatches.forEach((match) => {
    const key = match.competition || match.competitionLabel || 'Autres matchs';
    if (!competitionGroups.has(key)) competitionGroups.set(key, { label: match.competitionLabel || match.competition || key, matches: [] });
    competitionGroups.get(key).matches.push(match);
  });
  $('#all-matches').innerHTML = [...competitionGroups.values()].map((group) => `
    <section class="match-competition-group">
      <header class="match-competition-heading"><h3>${escapeHtml(group.label)}</h3><div class="match-competition-summary"><span>${group.matches.length} ${group.matches.length === 1 ? 'match' : 'matchs'}</span>${group.matches.some((match) => match.status === 'live') ? '<span class="match-competition-live">EN DIRECT</span>' : ''}</div></header>
      <div class="match-competition-fixtures">${group.matches.map((match) => {
        const statusClass = match.status === 'live' ? 'row-live' : '';
        const statusText = match.status === 'live' ? `EN DIRECT · ${match.time}` : match.status === 'finished' ? 'TERMINÉ' : match.time;
        const followed = state.followedMatches.includes(match.id);
        const followLabel = followed ? 'Ne plus suivre' : 'Suivre';
        const followText = followed ? 'Suivi' : 'Suivre';
        return `<article class="match-row ${statusClass ? 'is-live' : ''}" data-match-id="${escapeHtml(match.id)}" data-match-open="${escapeHtml(match.id)}" aria-label="Ouvrir ${escapeHtml(match.home)} – ${escapeHtml(match.away)}">
          <div class="match-row-team">${teamLogoMarkup(match.homeTeam, 'team-logo-row')}<span>${escapeHtml(match.home)}</span></div>
          <div class="match-row-score"><strong>${matchScoreMarkup(match)}</strong><small class="${statusClass}">${statusText}</small></div>
          <div class="match-row-team away"><span>${escapeHtml(match.away)}</span>${teamLogoMarkup(match.awayTeam, 'team-logo-row')}</div>
          <button class="match-row-follow ${followed ? 'is-followed' : ''}" type="button" data-follow-match="${escapeHtml(match.id)}" aria-label="${followLabel} le match ${escapeHtml(match.home)} – ${escapeHtml(match.away)}" aria-pressed="${followed}" title="${followLabel} le match">${followText}</button>
        </article>`;
      }).join('')}</div>
    </section>
  `).join('');
  $('#matches-empty').classList.toggle('hidden', visibleMatches.length > 0);
  const count = $('[data-competition-count="all"]');
  if (count) count.textContent = matches.length;
  const matchNavCount = $('.primary-nav [data-page="matches"] .nav-count');
  if (matchNavCount) matchNavCount.textContent = matches.length;
}

function getActiveCompetition() {
  return window.TribuneSports.competitions.find((competition) => competition.group === 'league' && competition.key === activeLeague) || null;
}

function renderCompetitionViews() {
  const competition = getActiveCompetition();
  $('#competition-view-tabs').classList.toggle('hidden', !competition);
  const visibleView = competition ? activeCompetitionView : 'calendar';
  const panels = {
    calendar: '#competition-calendar-panel',
    standings: '#competition-standings-panel',
    clubs: '#competition-clubs-panel'
  };
  Object.entries(panels).forEach(([view, selector]) => $(selector).classList.toggle('hidden', view !== visibleView));
  $$('[data-competition-view]').forEach((button) => {
    const selected = Boolean(competition && button.dataset.competitionView === visibleView);
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-selected', String(selected));
  });
  if (competition) {
    $('#competition-standings-title').textContent = `${competition.name} · classement`;
    $('#competition-clubs-title').textContent = `${competition.name} · clubs`;
  }
}

function renderCompetitionStandings(standings) {
  if (!standings.length) {
    $('#competition-standings-list').innerHTML = '<div class="match-panel-empty">Classement indisponible pour cette compétition.</div>';
    return;
  }
  $('#competition-standings-list').innerHTML = `<div class="competition-table"><div class="competition-table-head"><span>#</span><span>CLUB</span><span>MJ</span><span>V</span><span>N</span><span>D</span><span>+/-</span><span>PTS</span></div>${standings.map((row) => `<div class="competition-table-row"><span>${row.rank || '—'}</span><span>${teamLogoMarkup(row.team, 'team-logo-table')}<b>${escapeHtml(row.team.name)}</b></span><span>${escapeHtml(row.played)}</span><span>${escapeHtml(row.wins)}</span><span>${escapeHtml(row.draws)}</span><span>${escapeHtml(row.losses)}</span><span>${escapeHtml(row.goalDifference)}</span><strong>${escapeHtml(row.points)}</strong></div>`).join('')}</div>`;
}

async function loadCompetitionStandings() {
  const competition = getActiveCompetition();
  if (!competition) return;
  const requestId = ++competitionStandingsRequestId;
  const container = $('#competition-standings-list');
  container.innerHTML = '<div class="match-panel-empty">Chargement du classement…</div>';
  try {
    let standings = competitionStandingsCache.get(competition.id);
    if (!standings) {
      standings = await window.TribuneSports.fetchCompetitionStandings(competition.id);
      competitionStandingsCache.set(competition.id, standings);
    }
    if (requestId !== competitionStandingsRequestId || activeLeague !== competition.key || activeCompetitionView !== 'standings') return;
    renderCompetitionStandings(standings);
  } catch (error) {
    if (requestId !== competitionStandingsRequestId) return;
    container.innerHTML = '<div class="match-panel-empty">Le classement est momentanément indisponible.</div>';
  }
}

async function loadCompetitionClubs() {
  const competition = getActiveCompetition();
  if (!competition) return;
  const requestId = ++competitionTeamsRequestId;
  const container = $('#competition-clubs-list');
  container.innerHTML = '<div class="match-panel-empty">Chargement des clubs…</div>';
  try {
    let teams = teamCache.get(competition.id);
    if (!teams) {
      teams = await window.TribuneSports.fetchTeams(competition.id);
      teamCache.set(competition.id, teams);
    }
    if (requestId !== competitionTeamsRequestId || activeLeague !== competition.key || activeCompetitionView !== 'clubs') return;
    container.innerHTML = teams.length ? teams.map((team) => `<button class="competition-club" type="button" data-open-roster data-competition-id="${escapeHtml(competition.id)}" data-team-id="${escapeHtml(team.id)}">${teamLogoMarkup(team, 'competition-club-logo')}<span><strong>${escapeHtml(team.name)}</strong><small>Voir l’effectif <span aria-hidden="true">→</span></small></span></button>`).join('') : '<div class="match-panel-empty">Aucun club disponible pour cette compétition.</div>';
  } catch (error) {
    if (requestId !== competitionTeamsRequestId) return;
    container.innerHTML = '<div class="match-panel-empty">Les clubs sont momentanément indisponibles.</div>';
  }
}

function renderLineup(match, details) {
  if (!details.hasLineup) return '<p class="lineup-status">La composition de cette rencontre n’est pas encore publiée.</p>';
  const teams = details.rosters.map((group) => {
    const starters = group.players.filter((player) => player.starter);
    const substitutes = group.players.filter((player) => !player.starter);
    const playerMarkup = (player) => {
      const distinction = details.playerOfMatch || details.award;
      const isAwarded = distinction && (String(player.id) === String(distinction.athleteId) || player.name === distinction.name);
      const distinctionLabel = distinction?.kind === 'estimated' ? 'MEILLEUR JOUEUR ESTIMÉ' : 'HOMME DU MATCH';
      return `<li><span class="lineup-shirt">${escapeHtml(player.jersey || '—')}</span><span class="lineup-player-name">${escapeHtml(player.name)}</span><span class="lineup-position">${escapeHtml(player.position)}</span>${player.goals ? '<span class="lineup-event" title="Buteur">⚽</span>' : ''}${isAwarded ? `<span class="lineup-award" title="${escapeHtml(distinction.source)}">${distinctionLabel}</span>` : ''}</li>`;
    };
    return `<section class="lineup-team"><header>${teamLogoMarkup(group.team, 'team-logo-summary')}<strong>${escapeHtml(group.team.name)}</strong><span>${escapeHtml(group.formation || '')}</span></header><div class="lineup-lists"><div><h4>TITULAIRES <span>${starters.length}</span></h4><ol>${starters.map(playerMarkup).join('')}</ol></div><div><h4>REMPLAÇANTS <span>${substitutes.length}</span></h4><ol>${substitutes.map(playerMarkup).join('')}</ol></div></div></section>`;
  }).join('');
  const goals = details.events.filter((event) => event.type === 'Goal');
  const goalLine = goals.length ? `<p class="lineup-goals">${goals.map((goal) => `${escapeHtml(goal.clock)} · ${escapeHtml(goal.players.map((player) => player.name).join(', ') || goal.text)}`).join('　 /　 ')}</p>` : '';
  return `${goalLine}<div class="lineup-columns">${teams}</div><p class="lineup-source">Compositions et événements · ESPN</p>`;
}

async function toggleLineup(matchId) {
  const match = getMatch(matchId);
  const isMatchPage = activePage === 'match' && activeMatchId === matchId;
  const panel = isMatchPage ? $('#match-page-lineup') : $$('[data-lineup-panel]').find((element) => element.dataset.lineupPanel === matchId);
  const button = isMatchPage ? $('#match-lineup-toggle') : $$('[data-lineup-toggle]').find((element) => element.dataset.lineupToggle === matchId);
  if (!match || !panel || !button) return;
  if (!panel.classList.contains('hidden')) {
    panel.classList.add('hidden');
    button.innerHTML = 'Voir les compos <span>⌄</span>';
    button.setAttribute('aria-expanded', 'false');
    return;
  }
  panel.classList.remove('hidden');
  button.innerHTML = 'Masquer les compos <span>⌃</span>';
  button.setAttribute('aria-expanded', 'true');
  let details = matchDetailsCache.get(matchId);
  if (details && matchDetailsStatusCache.get(matchId) !== match.status) {
    matchDetailsCache.delete(matchId);
    matchDetailsStatusCache.delete(matchId);
    details = null;
  }
  if (!details) {
    panel.innerHTML = '<p class="lineup-status">Chargement des compositions…</p>';
    try {
      details = await window.TribuneSports.fetchMatchDetails(match.competitionId, match.eventId);
      matchDetailsCache.set(matchId, details);
      matchDetailsStatusCache.set(matchId, match.status);
    } catch (error) {
      panel.innerHTML = `<p class="lineup-status">Compositions indisponibles : ${escapeHtml(error.message)}</p>`;
      return;
    }
  }
  renderMatchAward(match);
  panel.innerHTML = renderLineup(match, details);
  refreshMatchPackAvailability(match);
}

function renderTonight() {
  const upcoming = getFollowedTodayMatches().slice(0, 4);
  if (!upcoming.length) {
    $('#tonight-matches').innerHTML = '<div class="followed-empty-mini"><strong>Aucun match suivi pour aujourd’hui.</strong><button type="button" data-open-todays-matches>Voir les matchs du jour <span>→</span></button></div>';
    return;
  }
  $('#tonight-matches').innerHTML = upcoming.map((match) => {
    const status = match.status === 'live' ? `<span class="tonight-status" style="color:#e15e44">${matchScoreMarkup(match)}</span>` : `<span class="tonight-status">${match.time}</span>`;
    return `<button class="tonight-match" data-open-match="${escapeHtml(match.id)}"><span class="tonight-time">${escapeHtml(match.short)}</span><span class="tonight-teams"><span class="tonight-team">${teamLogoMarkup(match.homeTeam, 'team-logo-mini')}${escapeHtml(match.home)}</span><span class="tonight-team">${teamLogoMarkup(match.awayTeam, 'team-logo-mini')}${escapeHtml(match.away)}</span></span>${status}</button>`;
  }).join('');
}

function renderFinishedMatchResults() {
  const container = $('#finished-match-results');
  const finishedMatches = matches.filter((match) => match.status === 'finished').slice(0, 4);
  if (!finishedMatches.length) {
    container.innerHTML = '<p class="finished-results-empty">Aucun résultat terminé aujourd’hui.</p>';
    return;
  }
  container.innerHTML = finishedMatches.map((match) => {
    const details = matchDetailsCache.get(match.id);
    const award = details?.playerOfMatch || details?.award;
    const awardKind = award?.kind === 'community' ? 'HOMME DU MATCH ÉLU' : award?.kind === 'estimated' ? 'MEILLEUR JOUEUR ESTIMÉ' : 'HOMME DU MATCH';
    const rating = getMatchRatingSummary(match.id);
    const hasRating = rating.average !== null;
    const ratingCaption = hasRating ? `${rating.count} vote${rating.count === 1 ? '' : 's'} · sur cet appareil` : 'Pas encore de vote';
    const awardName = award?.name || (details ? 'Donnée indisponible' : 'Chargement…');
    return `<button class="finished-match-card" type="button" data-open-match="${escapeHtml(match.id)}" aria-label="Ouvrir ${escapeHtml(match.home)} – ${escapeHtml(match.away)}">
      <span class="finished-match-top"><span>${escapeHtml(match.competitionLabel || match.competition)}</span><span>TERMINÉ</span></span>
      <span class="finished-match-teams"><span class="finished-match-team">${teamLogoMarkup(match.homeTeam, 'finished-team-logo')}<span>${escapeHtml(match.home)}</span></span><strong>${escapeHtml(match.homeTeam.score || '0')}</strong><span class="finished-match-team">${teamLogoMarkup(match.awayTeam, 'finished-team-logo')}<span>${escapeHtml(match.away)}</span></span><strong>${escapeHtml(match.awayTeam.score || '0')}</strong></span>
      <span class="finished-match-award"><span class="finished-match-award-mark">MVP</span><span class="finished-match-award-copy"><small>${award ? awardKind : 'DISTINCTION'}</small><strong class="finished-match-award-name">${escapeHtml(awardName)}</strong></span></span>
      <span class="finished-match-rating"><span>NOTE COMMUNAUTAIRE</span><strong>${hasRating ? rating.average.toFixed(1) : '—'}<small>/10</small></strong><small>${ratingCaption}</small></span>
    </button>`;
  }).join('');
  finishedMatches.forEach((match) => {
    if (matchDetailsCache.has(match.id) || matchAwardRequests.has(match.id)) return;
    loadMatchAward(match.id).then(() => {
      const card = [...container.querySelectorAll('.finished-match-card')].find((item) => item.dataset.openMatch === match.id);
      if (matchDetailsCache.has(match.id)) renderFinishedMatchResults();
      else if (card) $('.finished-match-award-name', card).textContent = 'Donnée indisponible';
    });
  });
}

function scoreTickerItemMarkup(match) {
  const status = match.status === 'live' ? `EN DIRECT · ${match.time}` : match.status === 'finished' ? 'TERMINÉ' : 'À VENIR';
  const value = match.status === 'scheduled' ? escapeHtml(match.time) : matchScoreMarkup(match);
  const valueClass = match.status === 'scheduled' ? 'is-kickoff' : '';
  const competition = match.competitionLogo ? `<img src="${escapeHtml(match.competitionLogo)}" alt="" loading="lazy">` : '';
  const label = match.competitionLabel || match.competition;
  const cardsDescription = [
    match.homeRedCards && `${match.homeRedCards} carton${match.homeRedCards === 1 ? '' : 's'} rouge${match.homeRedCards === 1 ? '' : 's'} pour ${match.home}`,
    match.awayRedCards && `${match.awayRedCards} carton${match.awayRedCards === 1 ? '' : 's'} rouge${match.awayRedCards === 1 ? '' : 's'} pour ${match.away}`
  ].filter(Boolean).join(', ');
  const accessibleScore = match.status === 'scheduled' ? `coup d’envoi à ${match.time}` : `${match.score}${cardsDescription ? `, ${cardsDescription}` : ''}`;
  return `<button class="score-item" data-match-id="${escapeHtml(match.id)}" aria-label="${escapeHtml(match.home)} – ${escapeHtml(match.away)}, ${escapeHtml(label)}, ${escapeHtml(accessibleScore)}"><span class="score-competition">${competition}<span>${escapeHtml(label)}</span></span><span class="score-team">${teamLogoMarkup(match.homeTeam, 'team-logo-ticker')}<b>${escapeHtml(match.homeCode || match.home.slice(0, 3).toUpperCase())}</b></span><strong class="score-value ${valueClass}">${value}</strong><span class="score-team"><b>${escapeHtml(match.awayCode || match.away.slice(0, 3).toUpperCase())}</b>${teamLogoMarkup(match.awayTeam, 'team-logo-ticker')}</span><span class="score-time">${escapeHtml(status)}</span><span class="score-ticker-chevron">↗</span></button>`;
}

function renderScoreStrip() {
  const feedMatches = activePage === 'feed' ? getFollowedTodayMatches() : matches;
  const liveMatches = feedMatches.filter((match) => match.status === 'live');
  const featuredMatches = activePage === 'feed' ? feedMatches : liveMatches.length ? liveMatches : feedMatches.slice(0, 4);
  const today = window.TribuneSports.localDateString();
  $('#strip-label').textContent = activePage === 'feed' ? 'MATCHS SUIVIS' : liveMatches.length ? 'EN DIRECT' : activeDate < today ? 'RÉSULTATS' : activeDate === today ? "AUJOURD'HUI" : 'À VENIR';
  if (!featuredMatches.length) {
    $('#scoreboard-strip').innerHTML = '<button class="score-empty" type="button" data-open-todays-matches>Aucun match suivi aujourd’hui · Voir les matchs du jour <span>→</span></button>';
    return;
  }
  const items = featuredMatches.map(scoreTickerItemMarkup).join('');
  const duplicate = featuredMatches.length > 1 ? `<div class="score-ticker-sequence" aria-hidden="true" inert>${items}</div>` : '';
  const duration = Math.max(28, featuredMatches.length * 14);
  $('#scoreboard-strip').innerHTML = `<div class="score-ticker-viewport"><div class="score-ticker-track ${featuredMatches.length > 1 ? 'is-moving' : ''}" style="--ticker-duration:${duration}s"><div class="score-ticker-sequence">${items}</div>${duplicate}</div></div>`;
}

function renderFeaturedMatch() {
  const followedMatches = activePage === 'feed' ? getFollowedTodayMatches() : [];
  const availableMatches = activePage === 'feed' ? followedMatches : matches;
  const selectedIndex = followedMatches.length ? followedMatchIndex % followedMatches.length : 0;
  const match = activePage === 'feed'
    ? followedMatches[selectedIndex]
    : availableMatches.find((item) => item.status === 'live') || availableMatches.find((item) => item.status === 'scheduled') || availableMatches[0];
  const container = $('#featured-match');
  if (!match) {
    container.removeAttribute('data-match-id');
    container.innerHTML = '<div class="featured-photo"></div><div class="followed-empty"><span class="section-overline">LE FOOT SE VIT ENSEMBLE</span><h2>Aucun match suivi aujourd’hui</h2><p>Tu ne suis aucune rencontre du jour pour le moment.</p><button type="button" data-open-todays-matches>Voir les matchs du jour <span>→</span></button></div>';
    return;
  }
  container.dataset.matchId = match.id;
  const live = match.status === 'live';
  const followed = state.followedMatches.includes(match.id);
  container.innerHTML = `<div class="featured-photo"></div><div class="featured-top"><span class="live-tag ${live ? '' : 'not-live'}">${live ? '<span class="live-pulse"></span>EN DIRECT' : match.status === 'finished' ? 'TERMINÉ' : 'À VENIR'}</span><span class="featured-comp">${escapeHtml(match.competitionLabel || match.competition)} <span>·</span> ${escapeHtml(match.time)}</span><button class="bookmark-button ${followed ? 'is-following' : ''}" aria-label="Suivre le match" title="Suivre le match">${followed ? '✓' : '＋'}</button></div><div class="featured-content"><div class="featured-teams"><div class="featured-team">${teamLogoMarkup(match.homeTeam, 'team-logo-featured')}<span>${escapeHtml(match.home)}</span></div><div class="featured-score"><strong>${matchScoreMarkup(match, ':')}</strong><small>${live ? escapeHtml(match.time) : match.status === 'finished' ? 'SCORE FINAL' : escapeHtml(match.time)}</small></div><div class="featured-team team-right"><span>${escapeHtml(match.away)}</span>${teamLogoMarkup(match.awayTeam, 'team-logo-featured')}</div></div><div class="featured-bottom"><span>${escapeHtml(match.venue || match.competitionLabel || match.competition)}</span><button class="featured-discuss" data-open-match="${escapeHtml(match.id)}">Rejoindre la discussion <span>↗</span></button></div></div>`;
  if (followedMatches.length > 1) {
    const navigation = document.createElement('div');
    navigation.className = 'featured-match-navigation';
    navigation.setAttribute('aria-label', 'Naviguer parmi les matchs suivis');
    navigation.innerHTML = `<button type="button" data-followed-match-step="-1" aria-label="Match suivi précédent">‹</button><span>${selectedIndex + 1} / ${followedMatches.length}</span><button type="button" data-followed-match-step="1" aria-label="Match suivi suivant">›</button>`;
    $('.featured-bottom', container).append(navigation);
  }
}

function seedMatchPosts() {
  const selected = matches.filter((match) => match.status === 'live').concat(matches.filter((match) => match.status !== 'live')).slice(0, 3);
  const examples = [
    'Le rythme est déjà haut, chaque récupération peut faire basculer la rencontre.',
    'Le milieu prend de plus en plus de place. Curieux de voir quel coach ajuste en premier.',
    "Cette affiche tient ses promesses. Vous voyez qui prendre l'avantage ?"
  ];
  const exampleReplies = [
    [
      { author: 'Thomas B.', handle: '@thomasb', initials: 'TB', avatarClass: 'avatar-fan', text: 'Le pressing haut fait vraiment la différence.', time: 'il y a 2 min' },
      { author: 'Samir K.', handle: '@samirballon', initials: 'SK', avatarClass: 'avatar-fan', text: 'Oui, mais ils laissent de l’espace derrière.', time: 'il y a 1 min' },
      { author: 'Nina Morel', handle: '@ninafoot', initials: 'NM', avatarClass: 'avatar-fan', text: 'Le prochain changement va compter.', time: 'à l’instant' }
    ],
    [
      { author: 'Nina Morel', handle: '@ninafoot', initials: 'NM', avatarClass: 'avatar-fan', text: 'Le côté droit est beaucoup plus actif.', time: 'il y a 3 min' },
      { author: 'Samir K.', handle: '@samirballon', initials: 'SK', avatarClass: 'avatar-fan', text: 'Je tenterais un changement au milieu.', time: 'il y a 1 min' }
    ],
    [
      { author: 'Thomas B.', handle: '@thomasb', initials: 'TB', avatarClass: 'avatar-fan', text: 'Difficile de choisir, ça peut tourner vite.', time: 'il y a 4 min' }
    ]
  ];
  demoPosts.splice(0, demoPosts.length, ...selected.map((match, index) => ({
    id: `match-talk-${match.eventId}`,
    author: ['Nina Morel', 'Thomas B.', 'Samir K.'][index],
    handle: ['@ninafoot', '@thomasb', '@samirballon'][index],
    initials: ['NM', 'TB', 'SK'][index],
    avatarClass: index === 1 ? 'avatar-you' : 'avatar-fan',
    matchId: match.id,
    text: examples[index],
    likes: [12, 8, 5][index],
    replies: [3, 2, 1][index],
    replyItems: exampleReplies[index],
    time: 'à l’instant'
  })));
}

function renderFeedDateStamp(date) {
  const eyebrow = $('#page-eyebrow');
  const parts = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).formatToParts(new Date(`${date}T12:00:00`));
  const value = (type) => parts.find((part) => part.type === type)?.value.replace(/\.$/, '') || '';
  const today = date === window.TribuneSports.localDateString();
  eyebrow.classList.add('is-date-stamp');
  eyebrow.innerHTML = `<span class="date-stamp-day">${escapeHtml(value('day'))}</span><span class="date-stamp-copy"><b>${escapeHtml(value('weekday').toLocaleUpperCase('fr-FR'))}</b><span>${escapeHtml(`${value('month').toLocaleUpperCase('fr-FR')} ${value('year')}`)}${today ? '<i>AUJOURD’HUI</i>' : ''}</span></span>`;
}

function updateDateLabels(date) {
  const today = window.TribuneSports.localDateString();
  $('#match-date').value = date;
  $('#match-date-title').textContent = date === today ? "AUJOURD'HUI" : date < today ? 'RÉSULTATS PASSÉS' : 'MATCHS À VENIR';
  $('#match-date-label').textContent = window.TribuneSports.formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' }).toLocaleUpperCase('fr-FR');
  if (activePage === 'feed') renderFeedDateStamp(date);
}

async function loadMatchesForDate(date = window.TribuneSports.localDateString()) {
  const requestId = ++matchesRequestId;
  activeDate = date;
  updateDateLabels(date);
  $('#api-status').textContent = 'Chargement des calendriers et résultats…';
  $('#refresh-scores').disabled = true;
  try {
    const result = await window.TribuneSports.fetchMatches(date);
    if (requestId !== matchesRequestId) return;
    currentCompetitionLogos = result.competitionLogos || {};
    composerDateCache.set(date, result.matches);
    matches.splice(0, matches.length, ...result.matches);
    matches.forEach((match) => matchCatalog.set(match.id, match));
    unlockCompletedMatchPacks();
    seedMatchPosts();
    renderCompetitionLogos();
    renderMatchOptions();
    renderPackAvailability();
    renderAll();
    loadPendingMatchPackAwards();
    const activeMatch = activePage === 'match' ? getMatch(activeMatchId) : null;
    if (activeMatch?.status === 'live') {
      matchDetailsCache.delete(activeMatch.id);
      loadMatchAward(activeMatch.id);
    }
    const partial = result.failedCompetitions.length ? ` Indisponible : ${result.failedCompetitions.join(', ')}.` : '';
    $('#api-status').textContent = `${matches.length} rencontre${matches.length === 1 ? '' : 's'} trouvée${matches.length === 1 ? '' : 's'} · données ESPN.${partial}`;
  } catch (error) {
    if (requestId !== matchesRequestId) return;
    matches.splice(0, matches.length);
    renderMatchOptions();
    renderAll();
    $('#api-status').textContent = `${error.message} Vérifie ta connexion puis actualise.`;
  } finally {
    if (requestId === matchesRequestId) $('#refresh-scores').disabled = false;
  }
}

async function loadTeamsForCompetition(competitionId, preferredTeamId = '') {
  if (!competitionId) return;
  const requestId = ++teamsRequestId;
  const select = $('#players-team');
  const status = $('#players-status');
  select.disabled = true;
  select.innerHTML = '<option>Chargement des clubs…</option>';
  status.textContent = 'Récupération des équipes…';
  try {
    let teams = teamCache.get(competitionId);
    if (!teams) {
      teams = await window.TribuneSports.fetchTeams(competitionId);
      if (requestId !== teamsRequestId) return;
      teamCache.set(competitionId, teams);
    }
    if (requestId !== teamsRequestId) return;
    select.innerHTML = '<option value="">Choisir un club</option>' + teams.map((team) => `<option value="${escapeHtml(team.id)}">${escapeHtml(team.name)}</option>`).join('');
    select.disabled = false;
    status.textContent = `${teams.length} clubs disponibles dans cette compétition.`;
    if (teams.length) {
      const selectedTeam = teams.find((team) => String(team.id) === String(preferredTeamId)) || teams[0];
      select.value = selectedTeam.id;
      await loadRoster(competitionId, selectedTeam);
    } else {
      selectedRoster = [];
      renderPlayers();
    }
  } catch (error) {
    if (requestId !== teamsRequestId) return;
    select.innerHTML = '<option value="">Clubs indisponibles</option>';
    status.textContent = error.message;
  }
}

async function loadRoster(competitionId, selectedTeam) {
  const teamSelect = $('#players-team');
  const teamId = selectedTeam?.id || teamSelect.value;
  const team = selectedTeam || teamCache.get(competitionId)?.find((item) => item.id === teamId);
  if (!team) return;
  const requestId = ++rosterRequestId;
  const cacheKey = `${competitionId}:${team.id}`;
  $('#players-status').textContent = `Chargement de l’effectif de ${team.name}…`;
  $('#roster-summary').innerHTML = '';
  try {
    let roster = rosterCache.get(cacheKey);
    if (!roster) {
      roster = await window.TribuneSports.fetchRoster(competitionId, team);
      rosterCache.set(cacheKey, roster);
    }
    if (requestId !== rosterRequestId) return;
    selectedRoster = roster;
    roster.forEach(registerPlayer);
    $('#roster-summary').innerHTML = `${teamLogoMarkup(team, 'team-logo-summary')}<span><strong>${escapeHtml(team.name)}</strong><small>${roster.length} joueurs · effectif ESPN</small></span>`;
    $('#players-status').textContent = `Effectif récupéré · ${window.TribuneSports.competitions.find((item) => item.id === competitionId)?.name || 'Compétition'}.`;
    renderPlayers();
  } catch (error) {
    if (requestId !== rosterRequestId) return;
    selectedRoster = [];
    $('#players-status').textContent = error.message;
    renderPlayers();
  }
}

function renderPlayers() {
  const query = ($('#global-search')?.value || '').trim().toLocaleLowerCase('fr');
  const players = selectedRoster.filter((player) => !query || `${player.name} ${player.position} ${player.club}`.toLocaleLowerCase('fr').includes(query));
  players.forEach(registerPlayer);
  $('#players-grid').innerHTML = players.map((player) => `<article class="squad-player" data-player-details="${escapeHtml(player.id)}" role="button" tabindex="0" aria-label="Voir les cartes de ${escapeHtml(player.name)}"><span class="squad-player-logo">${teamLogoMarkup({ name: player.club, abbreviation: player.club.slice(0, 1), logo: player.clubLogo })}</span><div class="squad-player-copy"><strong>${escapeHtml(player.name)}</strong><span>${escapeHtml(player.position)}${player.country ? ` · ${escapeHtml(player.country)}` : ''}</span></div><span class="squad-jersey">${player.jersey ? `#${escapeHtml(player.jersey)}` : '—'}</span><span class="squad-card-hint">Cartes ↗</span></article>`).join('');
  $('#players-empty').classList.toggle('hidden', players.length > 0);
}

function normalizeTeamName(name) {
  return String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').replace(/[^a-z0-9]/g, '');
}

// La liste des clubs et l’effectif LDC sont chargés une fois puis réutilisés depuis les caches.
async function hasChampionsLeagueVersion(player) {
  const playerId = String(player.id);
  if (String(player.competitionId || '') === 'uefa.champions'
    || state.cards.some((card) => String(card.playerId) === playerId && String(card.competitionId || '') === 'uefa.champions')) return true;

  let teams = teamCache.get('uefa.champions');
  if (!teams) {
    teams = await window.TribuneSports.fetchTeams('uefa.champions');
    teamCache.set('uefa.champions', teams);
  }
  const clubName = normalizeTeamName(player.club);
  const team = teams.find((item) => String(item.id) === String(player.teamId)
    || (clubName && normalizeTeamName(item.name) === clubName));
  if (!team) return false;

  const cacheKey = `uefa.champions:${team.id}`;
  let roster = rosterCache.get(cacheKey);
  if (!roster) {
    roster = await window.TribuneSports.fetchRoster('uefa.champions', team);
    rosterCache.set(cacheKey, roster);
  }
  return roster.some((member) => String(member.id) === playerId);
}

async function openPlayerDetails(playerId) {
  const player = playerCatalog.get(String(playerId)) || state.cards.map(cardDetails).find((item) => String(item.id) === String(playerId));
  if (!player) return;
  const requestId = ++playerDetailsRequestId;
  const playerIdValue = String(player.id);
  const detailContent = $('#player-detail-content');
  const cachedAwards = [...matchDetailsCache.entries()]
    .map(([matchId, details]) => details.playerOfMatch ? { ...details.playerOfMatch, matchId } : null)
    .filter((award) => award && String(award.athleteId) === String(player.id));
  const ownedAwards = state.cards.filter((card) => String(card.playerId) === String(player.id) && card.rarity !== 'common' && card.matchLabel).map((card) => {
    const isMvp = isMvpRecord(card);
    return {
      athleteId: player.id,
      name: player.name,
      title: isMvp ? 'MVP' : 'Performance du match',
      source: card.awardSource || 'Carte obtenue dans un pack',
      kind: isMvp ? 'mvp' : 'performance',
      isMvp,
      rarity: isMvp ? 'legendary' : card.rarity,
      matchLabel: card.matchLabel,
      matchDate: card.matchDate,
      matchId: card.matchId,
      match: card.match,
      opponent: card.opponent,
      competitionId: card.competitionId,
      competitionName: card.competitionName
    };
  });
  const awards = [...new Map([...window.TribuneSports.getPlayerAwards(player.id), ...cachedAwards, ...ownedAwards].map((award) => {
    const awardType = isMvpRecord(award) ? 'mvp' : award.rarity || award.kind || 'performance';
    return [`${award.athleteId}:${award.matchLabel}:${awardType}`, award];
  })).values()];
  const specialCards = awards.map((award) => {
    const isMvp = isMvpRecord(award);
    const isOwned = state.cards.some((card) => String(card.playerId) === String(player.id)
      && String(card.matchLabel || '') === String(award.matchLabel || '')
      && isMvpRecord(card) === isMvp);
    return {
      player,
      isLocked: !isOwned,
      rarity: isMvp ? 'legendary' : award.rarity || 'special',
      isMvp,
      matchLabel: award.matchLabel,
      matchDate: award.date ? window.TribuneSports.formatDate(award.date, { day: 'numeric', month: 'short', year: 'numeric' }) : award.matchDate || '—',
      matchShort: isMvp ? 'MVP' : 'MATCH',
      matchId: award.matchId,
      match: award.match || (award.matchId ? getMatch(award.matchId) : undefined),
      opponent: award.opponent,
      competitionId: award.competitionId,
      competitionName: award.competitionName,
      awardSource: award.source
    };
  });

  const renderVersions = (hasChampionsLeague, status = '') => {
    if (requestId !== playerDetailsRequestId) return;
    const primaryCompetitionId = String(player.competitionId || '');
    const primaryCompetition = window.TribuneSports.competitions.find((competition) => competition.id === primaryCompetitionId);
    const baseEditionCard = {
      player,
      isLocked: !state.cards.some((card) => String(card.playerId) === playerIdValue
        && String(card.competitionId || '') === primaryCompetitionId
        && card.rarity === 'common'),
      competitionId: primaryCompetitionId,
      competitionName: primaryCompetition?.name,
      rarity: 'common',
      editionLabel: competitionEditionLabel(primaryCompetitionId),
      matchLabel: primaryCompetition?.name || 'Carte de base',
      matchDate: '—',
      matchShort: primaryCompetition?.short || 'BASE'
    };
    const championsLeagueCard = {
      player,
      isLocked: !state.cards.some((card) => String(card.playerId) === playerIdValue && String(card.competitionId || '') === 'uefa.champions' && card.rarity === 'common'),
      rarity: 'common',
      editionLabel: 'LDC',
      competitionId: 'uefa.champions',
      matchLabel: 'Ligue des champions',
      matchDate: '—',
      matchShort: 'UCL'
    };
    const ownedBaseEditions = [...new Map(state.cards
      .filter((card) => String(card.playerId) === playerIdValue && card.competitionId && card.rarity === 'common')
      .map((card) => [String(card.competitionId), { ...card, player, isLocked: false }])).values()];
    const ownsPrimaryEdition = ownedBaseEditions.some((card) => String(card.competitionId) === primaryCompetitionId);
    const ownsChampionsLeagueEdition = ownedBaseEditions.some((card) => String(card.competitionId) === 'uefa.champions');
    const cards = [
      ...(ownsPrimaryEdition ? [] : [baseEditionCard]),
      ...ownedBaseEditions,
      ...(hasChampionsLeague && primaryCompetitionId !== 'uefa.champions' && !ownsChampionsLeagueEdition ? [championsLeagueCard] : []),
      ...specialCards
    ];
    const portrait = player.photo ? `<img src="${escapeHtml(player.photo)}" alt="Portrait de ${escapeHtml(player.name)}" onerror="this.hidden=true">` : `<span>${escapeHtml(player.jersey || player.name.slice(0, 1))}</span>`;
    detailContent.dataset.playerId = playerIdValue;
    detailContent.innerHTML = `
      <header class="player-detail-head">
        <div class="player-detail-portrait">${portrait}</div>
        <div class="player-detail-bio">
          <span class="section-overline">${escapeHtml(player.position || 'JOUEUR')}</span>
          <h2 id="player-detail-title">${escapeHtml(player.name)}</h2>
          <p>${teamLogoMarkup({ name: player.club, abbreviation: player.club?.slice(0, 1), logo: player.clubLogo }, 'team-logo-detail')}<span>${escapeHtml(player.club || 'Club inconnu')}${player.jersey ? ` · #${escapeHtml(player.jersey)}` : ''}${player.country ? ` · ${escapeHtml(player.country)}` : ''}</span></p>
        </div>
      </header>
      <div class="player-variants-heading">
        <div><span class="section-overline">CARTES DISPONIBLES</span><h3>${cards.length} édition${cards.length > 1 ? 's' : ''}</h3></div>
        <span class="player-variant-total">${specialCards.length ? `${specialCards.length} spéciale${specialCards.length > 1 ? 's' : ''}` : 'Carte de base'}</span>
      </div>
      <div class="player-variants-grid">${cards.map(playerCardMarkup).join('')}</div>
      ${status ? `<p class="player-detail-note">${escapeHtml(status)}</p>` : ''}`;
  };

  const alreadyHasChampionsLeague = String(player.competitionId || '') === 'uefa.champions'
    || state.cards.some((card) => String(card.playerId) === playerIdValue && String(card.competitionId || '') === 'uefa.champions');
  renderVersions(alreadyHasChampionsLeague, alreadyHasChampionsLeague ? '' : 'Vérification de la version Ligue des champions…');
  $('#player-modal').classList.remove('hidden');
  $('#close-player').focus();

  if (alreadyHasChampionsLeague) return;
  try {
    const hasChampionsLeague = await hasChampionsLeagueVersion(player);
    if (requestId === playerDetailsRequestId && detailContent.dataset.playerId === playerIdValue) renderVersions(hasChampionsLeague);
  } catch (error) {
    if (requestId === playerDetailsRequestId && detailContent.dataset.playerId === playerIdValue) {
      renderVersions(false, 'La version Ligue des champions est indisponible pour le moment.');
    }
  }
}

async function loadDailyPackPlayerPool() {
  await loadCompetitionPackPlayerPool(DAILY_PACK_COMPETITIONS, 'Pack quotidien');
}

async function loadEuropePackPlayerPool() {
  await loadCompetitionPackPlayerPool(EUROPE_PACK_COMPETITIONS, 'Pack Europe');
}

async function loadCompetitionPackPlayerPool(competitionIds, awardSource) {
  const competitions = window.TribuneSports.competitions.filter((competition) => competitionIds.includes(competition.id));
  const teamResults = await Promise.allSettled(competitions.map(async (competition) => {
    let teams = teamCache.get(competition.id);
    if (!teams) {
      teams = await window.TribuneSports.fetchTeams(competition.id);
      teamCache.set(competition.id, teams);
    }
    return teams.map((team) => ({ ...team, competitionName: competition.name, short: competition.short }));
  }));
  const teams = teamResults.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
  const teamsByCompetition = new Map();
  teams.forEach((team) => {
    if (!teamsByCompetition.has(team.competitionId)) teamsByCompetition.set(team.competitionId, []);
    teamsByCompetition.get(team.competitionId).push(team);
  });
  const selectedTeams = [...teamsByCompetition.values()].map((competitionTeams) => competitionTeams[Math.floor(Math.random() * competitionTeams.length)]);
  const remainingTeams = teams.filter((team) => !selectedTeams.includes(team)).sort(() => Math.random() - 0.5);
  selectedTeams.push(...remainingTeams.slice(0, Math.max(0, 8 - selectedTeams.length)));
  const rosterResults = await Promise.allSettled(selectedTeams.map(async (team) => {
    const cacheKey = `${team.competitionId}:${team.id}`;
    let roster = rosterCache.get(cacheKey);
    if (!roster) {
      roster = await window.TribuneSports.fetchRoster(team.competitionId, team);
      rosterCache.set(cacheKey, roster);
    }
    return roster.map((player) => ({ ...player, competitionName: team.competitionName, short: team.short }));
  }));
  const players = rosterResults.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
  const uniquePlayers = [...new Map(players.map((player) => [`${player.competitionId}:${player.id}`, player])).values()];
  if (uniquePlayers.length < 5) throw new Error('Les effectifs ne sont pas disponibles pour créer le pack du jour. Réessaie plus tard.');
  const competitionPlayers = uniquePlayers.map((player) => ({
    ...player,
    rarity: 'common',
    editionLabel: competitionEditionLabel(player.competitionId),
    isMvp: false,
    matchLabel: player.competitionName,
    matchDate: '—',
    matchShort: player.short,
    awardSource
  }));
  playerPool.splice(0, playerPool.length, ...competitionPlayers);
  playerPool.forEach(registerPlayer);
}

async function loadPackPlayerPool() {
  const pack = state.matchPacks.find((entry) => entry.id === currentMatchPackId);
  const match = pack && (getMatch(pack.matchId) || pack.match);
  if (!match || !pack) throw new Error('Ce pack spécial n’est plus disponible.');
  currentPackMatch = match;
  let details = matchDetailsCache.get(match.id);
  if (!details) {
    details = await window.TribuneSports.fetchMatchDetails(match.competitionId, match.eventId);
    matchDetailsCache.set(match.id, details);
    matchDetailsStatusCache.set(match.id, match.status);
  }
  currentPackAward = details.playerOfMatch || details.award;
  let teams = details.rosters || [];
  if (!teams.some((team) => team.players.length)) {
    teams = await Promise.all([match.homeTeam, match.awayTeam].map(async (team, index) => {
      const roster = await window.TribuneSports.fetchRoster(match.competitionId, team);
      return {
        homeAway: index === 0 ? 'home' : 'away',
        formation: '',
        team,
        players: roster.map((player) => ({ ...player, starter: false, goals: 0, assists: 0, cleanSheet: false }))
      };
    }));
  }
  const players = teams.flatMap((group) => group.players.map((player) => {
    const awarded = currentPackAward && (String(player.id) === String(currentPackAward.athleteId) || player.name === currentPackAward.name);
    const opponent = teams.find((otherGroup) => otherGroup !== group)?.team.name || '';
    const scoringEvents = details.events.filter((event) => ['Goal', 'Penalty Goal'].includes(event.type) && event.players.some((participant) => String(participant.id) === String(player.id) || participant.name === player.name));
    const goals = Math.max(player.goals || 0, scoringEvents.length);
    const assists = player.assists || 0;
    const rarity = awarded ? currentPackAward.rarity || (currentPackAward.kind === 'estimated' ? 'special' : 'legendary') : goals >= 2 || (goals > 0 && assists > 0) ? 'special' : goals > 0 || assists > 0 || player.cleanSheet ? 'rare' : 'common';
    return {
      ...player,
      club: group.team.name,
      clubLogo: group.team.logo,
      matchId: match.id,
      match: matchSnapshot(match),
      rarity,
      editionLabel: rarity === 'common' ? competitionEditionLabel(match.competitionId) : '',
      isMvp: Boolean(awarded),
      matchLabel: `${match.home} – ${match.away}`,
      matchDate: window.TribuneSports.formatDate(match.date.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' }),
      matchShort: awarded ? 'MVP' : match.short,
      opponent: awarded ? currentPackAward.opponent || opponent : '',
      competitionId: match.competitionId,
      competitionName: match.competitionLabel || match.competition,
      awardSource: awarded ? currentPackAward.source : ''
    };
  }));
  playerPool.splice(0, playerPool.length, ...players);
  playerPool.forEach(registerPlayer);
  if (playerPool.length < 5) throw new Error('Les effectifs de cette rencontre ne sont pas disponibles.');
}

async function loadCollectionClubs(competitionId) {
  if (!competitionId || collectionTeamsLoaded.has(competitionId) || collectionTeamRequests.has(competitionId)) return;
  const competition = window.TribuneSports.competitions.find((item) => item.id === competitionId);
  if (!competition) return;
  collectionTeamRequests.add(competitionId);
  try {
    let teams = teamCache.get(competitionId);
    if (!teams) {
      teams = await window.TribuneSports.fetchTeams(competitionId);
      teamCache.set(competitionId, teams);
    }
    collectionTeams = [
      ...collectionTeams.filter((team) => team.competitionId !== competitionId),
      ...teams.map((team) => ({ ...team, competitionName: competition.name, short: competition.short }))
    ];
  } catch (error) {
    collectionTeams = collectionTeams.filter((team) => team.competitionId !== competitionId);
  } finally {
    collectionTeamsLoaded.add(competitionId);
    collectionTeamRequests.delete(competitionId);
    renderCards();
  }
}

async function loadCollectionClubRoster(teamKey) {
  const [competitionId, teamId] = teamKey.split(':');
  const team = collectionTeams.find((item) => item.competitionId === competitionId && String(item.id) === teamId);
  if (!team) return;
  const cacheKey = `${competitionId}:${team.id}`;
  if (collectionRosterRequests.has(cacheKey)) return;
  collectionRosterRequests.add(cacheKey);
  try {
    let roster = rosterCache.get(cacheKey);
    if (!roster) {
      roster = await window.TribuneSports.fetchRoster(competitionId, team);
      rosterCache.set(cacheKey, roster);
    }
    roster.forEach(registerPlayer);
    renderCards();
  } catch (error) {
    $('#collection-status').textContent = 'Effectif indisponible pour le moment.';
  } finally {
    collectionRosterRequests.delete(cacheKey);
  }
}

let classicCardNameResizeObserver;
const classicCardNameFontsReady = document.fonts.load('400 10.5px Anton').then(() => document.fonts.ready);

function applyClassicCardNames() {
  $$('#cards-grid .player-card:not(.player-card--match) .classic-card-identity strong').forEach((nameNode) => {
    const card = nameNode.closest('.player-card');
    const cardWidth = card.getBoundingClientRect().width;
    if (!cardWidth) return;
    const availableWidth = parseFloat(getComputedStyle(nameNode).width);
    const formattedName = formatPlayerName(nameNode.dataset.fullName, availableWidth, cardWidth * 0.105);
    nameNode.textContent = formattedName.text;
    nameNode.style.transform = formattedName.scaleX < 1 ? `scaleX(${formattedName.scaleX})` : 'none';
    nameNode.dataset.nameRule = formattedName.rule;
    nameNode.style.visibility = 'visible';
  });
}

function observeClassicCardNames() {
  const cards = $$('#cards-grid .player-card:not(.player-card--match)');
  cards.forEach((card) => {
    const nameNode = card.querySelector('.classic-card-identity strong');
    if (nameNode) nameNode.style.visibility = 'hidden';
  });
  if (!classicCardNameResizeObserver && 'ResizeObserver' in window) {
    classicCardNameResizeObserver = new ResizeObserver(() => classicCardNameFontsReady.then(applyClassicCardNames));
  }
  cards.forEach((card) => classicCardNameResizeObserver?.observe(card));
  classicCardNameFontsReady.then(applyClassicCardNames);
}

function renderCards() {
  grantDailyPackIfDue();
  const query = ($('#global-search')?.value || '').trim().toLocaleLowerCase('fr');
  const clubSelect = $('#collection-club');
  const editionSelect = $('#collection-edition');
  const competitionSelected = activeCardEdition !== 'all' && activeCardEdition !== 'mvp';
  const previousClub = activeClubFilter;
  if (clubSelect) {
    const knownClubs = collectionTeams.filter((team) => team.competitionId === activeCardEdition);
    const clubsLoaded = competitionSelected && collectionTeamsLoaded.has(activeCardEdition);
    if (!competitionSelected || !knownClubs.some((team) => `${team.competitionId}:${team.id}` === previousClub)) activeClubFilter = 'all';
    const placeholder = !competitionSelected
      ? 'Choisis une compétition'
      : !clubsLoaded
        ? 'Chargement des clubs…'
        : knownClubs.length ? 'Tous les clubs' : 'Aucun club disponible';
    clubSelect.innerHTML = `<option value="all">${placeholder}</option>${knownClubs.map((team) => `<option value="${escapeHtml(`${team.competitionId}:${team.id}`)}">${escapeHtml(team.name)}</option>`).join('')}`;
    activeClubFilter = [...clubSelect.options].some((option) => option.value === previousClub) ? previousClub : 'all';
    clubSelect.value = activeClubFilter;
    clubSelect.disabled = !competitionSelected || !clubsLoaded || knownClubs.length === 0;
  }
  if (editionSelect) editionSelect.value = activeCardEdition;
  const sortSelect = $('#collection-sort');
  if (sortSelect) sortSelect.value = activeCardSort;
  const activeFilters = Number(activeCardEdition !== 'all') + Number(activeClubFilter !== 'all') + Number(activeCardFilter !== 'all');
  const filterCount = $('#collection-filter-count');
  if (filterCount) filterCount.textContent = activeFilters ? `${activeFilters} actif${activeFilters > 1 ? 's' : ''}` : 'Aucun';
  const clearFiltersButton = $('#clear-collection-filters');
  if (clearFiltersButton) clearFiltersButton.classList.toggle('hidden', activeFilters === 0);

  let cards = [...state.cards];
  if (activeClubFilter !== 'all') {
    const [competitionId, teamId] = activeClubFilter.split(':');
    const team = collectionTeams.find((item) => item.competitionId === competitionId && String(item.id) === teamId);
    const cacheKey = `${competitionId}:${teamId}`;
    const knownPlayers = [...playerCatalog.values()].filter((player) => player.competitionId === competitionId && String(player.teamId) === teamId);
    const roster = rosterCache.get(cacheKey) || knownPlayers;
    const isChampionsLeague = competitionId === 'uefa.champions';
    cards = roster.flatMap((player) => {
      const ownedCards = state.cards.filter((card) => String(card.playerId) === String(player.id));
      const baseCards = ownedCards.filter((card) => String(card.competitionId || player.competitionId) === competitionId && card.rarity === 'common');
      const otherVersions = ownedCards.filter((card) => !baseCards.includes(card)
        && (card.rarity !== 'common' || String(card.competitionId || '') !== competitionId));
      const missingBase = {
        playerId: player.id,
        player,
        rarity: 'common',
        isLocked: true,
        editionLabel: isChampionsLeague ? 'LDC' : 'CHAMPIONNAT',
        matchShort: isChampionsLeague ? 'UCL' : 'BASE',
        matchDate: '—',
        matchLabel: team?.competitionName || 'Carte de championnat',
        competitionId,
        competitionName: team?.competitionName
      };
      return [...(baseCards.length ? baseCards : [missingBase]), ...otherVersions];
    });
    $('#collection-status').textContent = roster.length
      ? `${roster.length} joueurs · ${cards.filter((card) => !card.isLocked).length} cartes obtenues`
      : 'Chargement de l’effectif du club…';
  } else {
    $('#collection-status').textContent = `${state.cards.length} cartes obtenues dans ta collection.`;
  }
  if (activeCardEdition !== 'all') {
    cards = cards.filter((card) => activeCardEdition === 'mvp'
      ? isMvpRecord(card)
      : !isMvpRecord(card) && collectionCardCompetitionId(card) === activeCardEdition);
  }
  if (activeCardFilter === 'rare') cards = cards.filter((card) => ['rare', 'special', 'legendary'].includes(card.rarity));
  if (query) cards = cards.filter((card) => `${cardDetails(card).name} ${cardDetails(card).club}`.toLocaleLowerCase('fr').includes(query));
  cards.sort(compareCollectionCards);
  classicCardNameResizeObserver?.disconnect();
  $('#cards-grid').innerHTML = cards.map(playerCardMarkup).join('');
  observeClassicCardNames();
  $('#cards-empty').classList.toggle('hidden', cards.length > 0);
  const visibleOwnedCards = cards.filter((card) => !card.isLocked).length;
  const hasCollectionFilter = activeClubFilter !== 'all' || activeCardEdition !== 'all' || activeCardFilter !== 'all' || Boolean(query);
  $('.collection-total').textContent = `· ${hasCollectionFilter ? visibleOwnedCards : state.cards.length}`;
  if (activeClubFilter === 'all' && hasCollectionFilter) {
    $('#collection-status').textContent = `${visibleOwnedCards} carte${visibleOwnedCards > 1 ? 's' : ''} affichée${visibleOwnedCards > 1 ? 's' : ''} sur ${state.cards.length}.`;
  }
  $('.collection-count').textContent = state.cards.length;
  $('#points-total').textContent = state.points;
  $('#profile-points').textContent = state.points;
  $('#profile-cards').textContent = state.cards.length;
  renderPackVisual();
  if (activePage === 'cards' && competitionSelected && !collectionTeamsLoaded.has(activeCardEdition)) loadCollectionClubs(activeCardEdition);
  if ($('#collection-club') && activePage === 'cards' && activeClubFilter !== 'all' && !rosterCache.has(activeClubFilter)) {
    loadCollectionClubRoster(activeClubFilter);
  }
  renderPackAvailability();
}

function renderPackVisual() {
  const stack = $('#pack-preview-stack');
  if (!stack) return;
  const colors = ['graphite', 'blue', 'orange', 'green', 'graphite'];
  stack.innerHTML = colors.map((color) => `<div class="card-wrap pack-preview-card" aria-hidden="true"><article class="player-card pack-card-back" data-pack-back="${color}" data-digits="3"><span class="brand pack-back-logo"><span class="brand-mark">T</span><span>TRIBUNE<span class="brand-period">.</span></span></span><span class="classic-card-number">90+</span></article></div>`).join('');
}

function renderCardPreview() {
  const ownedPlayer = state.cards.find((card) => card.player)?.player;
  const player = playerCatalog.values().next().value || playerPool[0] || ownedPlayer || {
    id: 'preview-player',
    name: 'Joueur de test',
    club: 'Club de démonstration',
    position: 'Midfielder',
    country: 'FRA',
    jersey: '10',
    clubLogo: ''
  };
  const competitionCards = window.TribuneSports.competitions.map((competition) => ({
    player,
    playerId: player.id,
    competitionId: competition.id,
    competitionName: competition.name,
    rarity: 'common',
    editionLabel: competitionEditionLabel(competition.id),
    matchShort: competition.short,
    matchLabel: competition.name,
    matchDate: '—',
    isPreview: true
  }));
  const specialCards = [
    { rarity: 'rare', editionLabel: 'RARE', matchShort: 'PL', matchLabel: 'Performance de championnat', competitionId: 'eng.1', competitionName: 'Premier League' },
    { rarity: 'special', editionLabel: 'SPÉCIALE', matchShort: 'UEL', matchLabel: 'Performance de coupe', competitionId: 'uefa.europa', competitionName: 'Ligue Europa' }
  ].map((card) => ({ ...card, player, playerId: player.id, matchDate: '—', isPreview: true }));
  const cachedMvpCards = [...matchDetailsCache.entries()].flatMap(([matchId, details]) => {
    const match = getMatch(matchId);
    const award = details.playerOfMatch || details.award;
    if (!match || !award) return [];
    const awardPlayer = (details.rosters || []).flatMap((team) => (team.players || []).map((member) => ({
      ...member,
      club: team.team.name,
      clubLogo: team.team.logo
    }))).find((member) => String(member.id) === String(award.athleteId)) || {
      id: award.athleteId,
      name: award.name || 'Joueur',
      club: award.club || '',
      position: award.position || 'Joueur',
      jersey: award.jersey || '',
      clubLogo: award.clubLogo || ''
    };
    const snapshot = matchSnapshot(match);
    return [{
      player: awardPlayer,
      playerId: awardPlayer.id || award.athleteId,
      rarity: 'legendary',
      editionLabel: 'HOMME DU MATCH',
      isMvp: true,
      matchShort: 'MVP',
      matchLabel: `${match.home} – ${match.away}`,
      matchDate: match.date ? window.TribuneSports.formatDate(match.date.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' }) : '—',
      matchId,
      match: snapshot,
      home: match.home,
      away: match.away,
      homeScore: snapshot.homeScore,
      awayScore: snapshot.awayScore,
      date: match.date,
      stadium: match.venue,
      competitionId: match.competitionId,
      competitionName: match.competitionLabel || match.competition,
      awardSource: award.source || 'Homme du match',
      isPreview: true
    }];
  });
  const previewMvpCards = cachedMvpCards.length ? cachedMvpCards : [{
    player: { id: '245243', name: 'Nayef Aguerd', club: 'Marseille', position: 'D', jersey: '21', number: '21' },
    playerId: '245243',
    rarity: 'legendary',
    editionLabel: 'HOMME DU MATCH',
    isMvp: true,
    matchShort: 'MVP',
    matchLabel: 'Marseille – Nice',
    matchDate: '6 déc. 2026',
    matchId: 'fra.1-401876383',
    match: {
      id: 'fra.1-401876383',
      eventId: '401876383',
      competitionId: 'fra.1',
      competition: 'Ligue 1',
      competitionLabel: 'Ligue 1',
      date: '2026-12-06T19:45:00Z',
      home: 'Marseille',
      away: 'Nice',
      homeScore: '1',
      awayScore: '0',
      score: '1 – 0',
      venue: 'Stade Vélodrome',
      homeTeam: { name: 'Marseille', score: '1' },
      awayTeam: { name: 'Nice', score: '0' }
    },
    home: 'Marseille',
    away: 'Nice',
    homeScore: '1',
    awayScore: '0',
    date: '2026-12-06T19:45:00Z',
    stadium: 'Stade Vélodrome',
    competitionId: 'fra.1',
    competitionName: 'Ligue 1',
    awardSource: 'Homme du match',
    isPreview: true
  }];
  $('#card-preview-grid').innerHTML = [...competitionCards, ...specialCards, ...previewMvpCards].map(playerCardMarkup).join('');
}

function renderPackAvailability() {
  unlockCompletedMatchPacks();
  const availableMatchPacks = state.matchPacks;
  const nextPack = availableMatchPacks[0];
  const nextMatch = nextPack && (getMatch(nextPack.matchId) || nextPack.match);
  const matchLabel = nextMatch ? `${nextMatch.home} – ${nextMatch.away}` : '';
  $('#open-pack').classList.toggle('hidden', !nextPack);
  $('#open-pack').disabled = !nextPack;
  $('#open-pack').querySelector('span:first-child').textContent = nextPack ? `Pack · ${matchLabel}` : 'Pack spécial du match';
  $('#pack-count').textContent = availableMatchPacks.length > 1 ? `Ouvrir · ${availableMatchPacks.length} disponibles` : 'Ouvrir →';
  renderDailyPackAvailability();
  const europePackAction = $('#europe-pack-action');
  if (europePackAction) {
    europePackAction.disabled = !state.europePacks && state.points < EUROPE_PACK_COST;
    europePackAction.innerHTML = state.europePacks
      ? `Ouvrir le pack Europe <span>${state.europePacks} disponible${state.europePacks > 1 ? 's' : ''}</span>`
      : `${EUROPE_PACK_COST} points fan`;
  }
  const bonusPackAction = $('#bonus-pack-action');
  if (bonusPackAction) {
    bonusPackAction.disabled = !state.bonusPacks && state.points < BONUS_PACK_COST;
    bonusPackAction.innerHTML = state.bonusPacks
      ? `Ouvrir le pack bonus <span>${state.bonusPacks} disponible${state.bonusPacks > 1 ? 's' : ''}</span>`
      : `${BONUS_PACK_COST} points fan`;
  }
  renderNotifications();
}

function renderNotifications() {
  const notifications = state.notifications || [];
  const unreadCount = notifications.filter((notification) => !notification.read).length;
  const notificationButton = $('.notification-button');
  $('.notification-dot').classList.toggle('hidden', unreadCount === 0);
  notificationButton.setAttribute('aria-label', unreadCount ? `Notifications · ${unreadCount} non lue${unreadCount > 1 ? 's' : ''}` : 'Notifications');
  $('#notification-list').innerHTML = notifications.map((notification) => {
    const pack = notification.type === 'match-pack-ready' && state.matchPacks.find((entry) => entry.id === notification.packId);
    const match = pack && (getMatch(pack.matchId) || pack.match);
    const title = match ? `Pack prêt · ${match.home} – ${match.away}` : notification.title;
    const prefix = match ? `${match.home} – ${match.away} · ` : '';
    const message = prefix && notification.message.startsWith(prefix) ? notification.message.slice(prefix.length) : notification.message;
    return `<button class="notification-item ${notification.read ? '' : 'is-unread'}" type="button" data-notification-id="${escapeHtml(notification.id)}"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(message)}</span></button>`;
  }).join('');
  $('#notifications-empty').classList.toggle('hidden', notifications.length > 0);
  $('#mark-notifications-read').disabled = unreadCount === 0;
}

function renderProfile() {
  $$('.profile-name h2').forEach((element) => { element.textContent = state.profileName; });
  $$('.user-mini-copy strong').forEach((element) => { element.textContent = state.profileName; });
  $$('.avatar-you').forEach((element) => { element.textContent = getUserInitials(); });
  $('.profile-bio').textContent = state.profileBio;
  $('#profile-points').textContent = state.points;
  $('#profile-cards').textContent = state.cards.length;
}

function renderAll() {
  renderScoreStrip();
  renderFeaturedMatch();
  renderPosts();
  renderCompetitionViews();
  renderMatches();
  renderTonight();
  renderFinishedMatchResults();
  renderCards();
  renderPlayers();
  renderMatchPage();
  renderProfile();
}

function setPage(page) {
  if (page === 'feed' && activeDate !== window.TribuneSports.localDateString()) {
    loadMatchesForDate(window.TribuneSports.localDateString());
  }
  activePage = page;
  $$('.page-view').forEach((view) => view.classList.toggle('is-visible', view.id === `page-${page}`));
  $$('[data-page]').forEach((button) => {
    const selected = button.dataset.page === page || (page === 'match' && button.dataset.page === 'matches');
    button.classList.toggle('is-active', selected);
    if (button.closest('.mobile-nav')) button.classList.toggle('is-active', selected);
  });
  const headings = { feed: ['Le fil', window.TribuneSports.formatDate(activeDate).toLocaleUpperCase('fr-FR')], matches: ['Les matchs', 'CALENDRIERS ET RÉSULTATS'], match: ['La rencontre', 'TRIBUNE · DISCUSSION DU MATCH'], players: ['Les joueurs', 'EFFECTIFS DES CLUBS'], cards: ['Ma collection', 'LE CLUB DES FANS'], profile: ['Mon profil', 'TON ESPACE'] };
  $('#page-title').textContent = headings[page][0];
  if (page === 'feed') renderFeedDateStamp(activeDate);
  else {
    $('#page-eyebrow').classList.remove('is-date-stamp');
    $('#page-eyebrow').textContent = headings[page][1];
  }
  renderPosts();
  renderCompetitionViews();
  renderMatches();
  if (page === 'matches' && activeCompetitionView === 'standings') loadCompetitionStandings();
  if (page === 'matches' && activeCompetitionView === 'clubs') loadCompetitionClubs();
  if (page === 'feed') {
    renderScoreStrip();
    renderFeaturedMatch();
    renderTonight();
  }
  if (page === 'match') renderMatchPage();
  if (page === 'cards') renderCards();
  if (page === 'players') loadTeamsForCompetition($('#players-competition').value);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2800);
}

function listComposerMatches() {
  const knownMatches = [...matches, ...matchCatalog.values(), ...Array.from(composerDateCache.values()).flat()];
  return [...new Map(knownMatches.map((match) => [match.id, match])).values()];
}

function renderComposerSearchResults() {
  const query = $('#compose-match-search').value.trim().toLocaleLowerCase('fr');
  const results = $('#compose-match-results');
  if (!query) {
    results.innerHTML = '<div class="compose-search-empty">Recherche un club, une rencontre ou une compétition.</div>';
    return;
  }
  const today = new Date(`${window.TribuneSports.localDateString()}T12:00:00`).getTime();
  const matchesFound = listComposerMatches().filter((match) => `${match.home} ${match.away} ${match.competitionLabel || match.competition}`.toLocaleLowerCase('fr').includes(query)).sort((first, second) => {
    const priority = { live: 0, scheduled: 1, finished: 2 };
    return priority[first.status] - priority[second.status] || Math.abs(new Date(first.date).getTime() - today) - Math.abs(new Date(second.date).getTime() - today);
  }).slice(0, 10);
  results.innerHTML = matchesFound.length ? matchesFound.map((match) => `<button type="button" class="compose-match-result ${composeMatchId === match.id ? 'is-selected' : ''}" role="option" aria-selected="${composeMatchId === match.id}" data-compose-search-match="${escapeHtml(match.id)}"><strong>${escapeHtml(match.home)} – ${escapeHtml(match.away)}</strong><span>${escapeHtml(window.TribuneSports.formatDate(match.date.slice(0, 10), { day: 'numeric', month: 'short' }))} · ${escapeHtml(match.competitionLabel || match.competition)}</span></button>`).join('') : '<div class="compose-search-empty">Aucun résultat parmi les rencontres chargées. Essaie par date.</div>';
}

function setComposerMode(mode) {
  const searchMode = mode === 'search';
  $$('[data-compose-mode]').forEach((button) => {
    const selected = button.dataset.composeMode === mode;
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-selected', String(selected));
  });
  $('#compose-date-mode').classList.toggle('hidden', searchMode);
  $('#compose-search-mode').classList.toggle('hidden', !searchMode);
  if (searchMode) renderComposerSearchResults();
}

function selectComposerMatch(matchId) {
  const match = getMatch(matchId);
  composeMatchId = match?.id || '';
  selectedMatchMentions = [];
  hideMentionSuggestions();
  $('#compose-selected-match').textContent = match ? `${match.home} – ${match.away} · ${window.TribuneSports.formatDate(match.date.slice(0, 10), { day: 'numeric', month: 'short' })}` : 'Choisis un match pour publier';
  updateComposerRequirements();
  renderComposerSearchResults();
  if (!match) return;
  const matchDate = match.date.slice(0, 10);
  const dateInput = $('#compose-match-date');
  const matchSelect = $('#compose-match-select');
  const hasOption = [...matchSelect.options].some((option) => option.value === match.id);
  if (dateInput.value !== matchDate || !hasOption) {
    dateInput.value = matchDate;
    if (!composerDateCache.has(matchDate)) composerDateCache.set(matchDate, listComposerMatches().filter((item) => item.date.slice(0, 10) === matchDate));
    loadComposerMatchesForDate(matchDate, match.id);
  } else {
    matchSelect.value = match.id;
  }
  if (matchDetailsCache.has(match.id)) renderMentionSuggestions();
  else loadMatchAward(match.id);
}

function updateComposerRequirements() {
  const text = $('#post-text').value.trim();
  $('#char-count').textContent = `${text.length} / 280`;
  $('#publish-post').disabled = !text || !composeMatchId;
  const hint = $('#compose-pack-requirement');
  if (hint) {
    hint.classList.toggle('is-ready', Boolean(composeMatchId && text));
    hint.textContent = !composeMatchId
      ? 'Choisis un match pour progresser vers son pack.'
      : text
        ? 'Cette publication comptera vers le pack de ce match.'
        : 'Écris une publication pour progresser vers le pack de ce match.';
  }
}

async function loadComposerMatchesForDate(date, preferredMatchId = '') {
  const requestId = ++composerDateRequestId;
  const matchSelect = $('#compose-match-select');
  matchSelect.disabled = true;
  matchSelect.innerHTML = '<option value="">Chargement des rencontres…</option>';
  try {
    let dateMatches = composerDateCache.get(date);
    if (!composerDateCache.has(date)) {
      const result = await window.TribuneSports.fetchMatches(date);
      dateMatches = result.matches;
      composerDateCache.set(date, dateMatches);
      dateMatches.forEach((match) => matchCatalog.set(match.id, match));
    }
    if (requestId !== composerDateRequestId) return;
    dateMatches = (dateMatches || []).filter((match) => match.date.slice(0, 10) === date);
    if (unlockCompletedMatchPacks()) renderPackAvailability();
    loadPendingMatchPackAwards();
    matchSelect.innerHTML = `<option value="">${dateMatches.length ? 'Sélectionne un match…' : 'Aucun match à cette date'}</option>${dateMatches.map((match) => `<option value="${escapeHtml(match.id)}">${escapeHtml(match.home)} – ${escapeHtml(match.away)} · ${escapeHtml(match.competitionLabel || match.competition)}</option>`).join('')}`;
    matchSelect.disabled = !dateMatches.length;
    const selectedId = dateMatches.some((match) => match.id === preferredMatchId) ? preferredMatchId : '';
    matchSelect.value = selectedId;
    selectComposerMatch(selectedId);
  } catch (error) {
    if (requestId !== composerDateRequestId) return;
    matchSelect.innerHTML = '<option value="">Rencontres indisponibles</option>';
    $('#compose-selected-match').textContent = 'Impossible de charger cette date';
    $('#publish-post').disabled = true;
  }
}

function openComposerModal(matchId = '') {
  const presetMatch = getMatch(matchId || (activePage === 'match' ? activeMatchId : ''));
  const date = presetMatch?.date.slice(0, 10) || window.TribuneSports.localDateString();
  composeMatchId = '';
  selectedMatchMentions = [];
  hideMentionSuggestions();
  $('#compose-modal').classList.remove('hidden');
  $('#compose-match-search').value = '';
  $('#compose-match-date').value = date;
  $('#compose-selected-match').textContent = 'Choisis un match pour publier';
  updateComposerRequirements();
  setComposerMode('date');
  loadComposerMatchesForDate(date, presetMatch?.id || '');
  window.requestAnimationFrame(() => $('#post-text').focus());
}

function focusMatchDiscussion(matchId) {
  openComposerModal(matchId);
}

function openMatchPage(matchId) {
  const match = getMatch(matchId);
  if (!match) return;
  activeMatchId = match.id;
  selectedMatchMentions = [];
  hideMentionSuggestions();
  activeMatchPanel = 'discussion';
  matchFeedFilter = 'recent';
  $('#match-page-lineup').classList.add('hidden');
  ['discussion', 'lineups', 'stats', 'standings'].forEach((name) => { $(`#match-panel-${name}`).classList.toggle('hidden', name !== activeMatchPanel); });
  setPage('match');
  loadMatchAward(match.id);
}

function publishPost() {
  const textarea = $('#post-text');
  const matchId = composeMatchId;
  const text = textarea.value.trim();
  if (!text) {
    textarea.focus();
    showToast('Écris quelques mots avant de publier.');
    return;
  }
  if (!matchId) {
    showToast('Choisis un match pour lier ta publication.');
    return;
  }
  const match = getMatch(matchId);
  const mentions = selectedMatchMentions.filter((mention) => text.includes(mention.handle));
  state.posts.unshift({ id: `post-${Date.now()}`, author: state.profileName, handle: '@alexmartin', initials: getUserInitials(), avatarClass: 'avatar-you', matchId, text, mentions, likes: 0, replies: 0, time: "à l'instant", createdAt: Date.now(), isMine: true });
  state.points += 15;
  let progress = state.matchPostProgress[matchId];
  if (!progress) progress = state.matchPostProgress[matchId] = { count: 0 };
  if (match) progress.match = matchSnapshot(match);
  const previousMilestone = Math.floor(progress.count / POSTS_PER_MATCH_PACK);
  const awardedPacksBefore = state.matchPackAwards[matchId] || 0;
  progress.count += 1;
  const reachedPackMilestone = Math.floor(progress.count / POSTS_PER_MATCH_PACK) > previousMilestone;
  const unlockedPacks = match ? unlockFinishedMatchPacks(match) : 0;
  state.packMatchId = matchId;
  state.postsSincePack = progress.count % POSTS_PER_MATCH_PACK;
  const progressCount = progress.count;
  saveState();
  textarea.value = '';
  selectedMatchMentions = [];
  hideMentionSuggestions();
  $('#compose-modal').classList.add('hidden');
  composeMatchId = '';
  updateComposerRequirements();
  renderAll();
  openMatchPage(matchId);
  const newlyUnlocked = (state.matchPackAwards[matchId] || 0) > awardedPacksBefore;
  const hasReadyMatchPack = Boolean(match && hasMatchAward(match) && state.matchPacks.some((pack) => pack.matchId === matchId));
  const progressMessage = reachedPackMilestone && (unlockedPacks || newlyUnlocked)
      ? 'Pack spécial débloqué après la désignation de l’Homme du match !'
      : reachedPackMilestone
        ? `Pack spécial de ${match?.home || 'ce match'} – ${match?.away || ''} en attente de la fin du match et de la désignation de l’Homme du match.`
        : progressCount >= POSTS_PER_MATCH_PACK
          ? hasReadyMatchPack
            ? 'Un pack spécial est prêt à être ouvert.'
            : progressCount % POSTS_PER_MATCH_PACK
              ? `${progressCount % POSTS_PER_MATCH_PACK} / ${POSTS_PER_MATCH_PACK} nouvelles publications vers le prochain pack spécial.`
              : 'Publication ajoutée. Le pack spécial attend la fin du match et la désignation de l’Homme du match.'
          : `${progressCount} / ${POSTS_PER_MATCH_PACK} publications sur ce match.`;
  showToast(`Publication en ligne : +15 points fan. ${progressMessage}`);
}

function openPackModal(type = 'match', preferredPackId = '') {
  currentPackType = type;
  currentMatchPackId = '';
  currentPackMatch = null;
  currentPackAward = null;
  if (type === 'daily' && state.dailyPacks < 1) {
    showToast('Ton pack quotidien a déjà été ouvert. Reviens demain.');
    return;
  }
  if (type === 'europe' && state.europePacks < 1) {
    showToast(`Il te faut ${EUROPE_PACK_COST} points fan pour ouvrir le pack Europe.`);
    return;
  }
  if (type === 'bonus' && state.bonusPacks < 1) {
    showToast(`Il te faut ${BONUS_PACK_COST} points fan pour ouvrir le pack bonus.`);
    return;
  }
  if (type === 'match') {
    const pack = state.matchPacks.find((entry) => !preferredPackId || entry.id === preferredPackId);
    if (!pack) {
      showToast('Aucun pack spécial n’est prêt pour le moment.');
      return;
    }
    currentMatchPackId = pack.id;
    currentPackMatch = getMatch(pack.matchId) || pack.match;
  }
  revealedCards = [];
  revealCount = 0;
  $('#revealed-cards').innerHTML = '';
  $('#revealed-cards').classList.remove('is-complete');
  $('#pack-modal .section-overline').textContent = { daily: 'TRIBUNE · PACK DU JOUR', europe: 'TRIBUNE · PACK EUROPE', bonus: 'TRIBUNE · PACK BONUS', match: 'TRIBUNE · PACK SPÉCIAL DU MATCH', test: 'TRIBUNE · TEST D’OUVERTURE' }[type];
  $('#pack-modal-title').textContent = type === 'match' ? 'Les joueurs de cette rencontre.' : type === 'test' ? 'Aperçu de cinq cartes.' : 'Cinq cartes à découvrir.';
  $('#pack-modal-subtitle').textContent = type === 'match'
    ? `${currentPackMatch.home} – ${currentPackMatch.away} · ${currentPackMatch.competitionLabel || currentPackMatch.competition} · 0 / 5 cartes`
    : `${type === 'test' ? 'Aucune carte ne sera ajoutée à ta collection' : type === 'europe' ? 'Coupes européennes uniquement' : 'Les cinq grands championnats européens'} · 0 / 5 cartes`;
  $('#reveal-pack').innerHTML = 'Révéler la première carte <span>→</span>';
  $('#reveal-pack').disabled = false;
  $('#pack-modal').classList.remove('hidden');
}

async function revealPack() {
  const revealButton = $('#reveal-pack');
  if (revealedCards.length && revealCount >= revealedCards.length) {
    if (currentPackType === 'test') {
      $('#pack-modal').classList.add('hidden');
      revealedCards = [];
      revealCount = 0;
      showToast('Test terminé. Aucune carte n’a été ajoutée à ta collection.');
      return;
    }
    state.cards.push(...revealedCards);
    if (currentPackType === 'daily') state.dailyPacks = Math.max(0, state.dailyPacks - 1);
    else if (currentPackType === 'europe') state.europePacks = Math.max(0, state.europePacks - 1);
    else if (currentPackType === 'bonus') state.bonusPacks = Math.max(0, state.bonusPacks - 1);
    else {
      state.matchPacks = state.matchPacks.filter((pack) => pack.id !== currentMatchPackId);
      const notification = state.notifications.find((item) => item.id === `match-pack-ready:${currentMatchPackId}`);
      if (notification) {
        notification.type = 'match-pack-opened';
        notification.title = `Pack ouvert · ${currentPackMatch.home} – ${currentPackMatch.away}`;
        notification.message = 'Cinq cartes ajoutées à ta collection.';
        notification.read = true;
      }
    }
    saveState();
    $('#pack-modal').classList.add('hidden');
    revealedCards = [];
    revealCount = 0;
    renderAll();
    showToast('Cinq cartes ajoutées à ta collection.');
    return;
  }
  if (!revealedCards.length) {
    revealButton.disabled = true;
    revealButton.textContent = 'Préparation du paquet…';
    try {
      if (currentPackType === 'daily' || currentPackType === 'test') await loadDailyPackPlayerPool();
      else if (currentPackType === 'bonus') await loadDailyPackPlayerPool();
      else if (currentPackType === 'europe') await loadEuropePackPlayerPool();
      else await loadPackPlayerPool();
    } catch (error) {
      revealButton.disabled = false;
      revealButton.innerHTML = 'Réessayer <span>→</span>';
      showToast(error.message);
      return;
    }
    const shuffled = [...playerPool].sort(() => Math.random() - 0.5);
    const awardPlayer = currentPackAward && shuffled.find((player) => String(player.id) === String(currentPackAward.athleteId) || player.name === currentPackAward.name);
    let draw;
    if (currentPackType === 'daily' || currentPackType === 'europe' || currentPackType === 'bonus' || currentPackType === 'test') {
      const competitionPools = new Map();
      shuffled.forEach((player) => {
        const competitionId = player.competitionId || 'unknown';
        if (!competitionPools.has(competitionId)) competitionPools.set(competitionId, []);
        competitionPools.get(competitionId).push(player);
      });
      const firstFromEachCompetition = [...competitionPools.values()]
        .sort(() => Math.random() - 0.5)
        .slice(0, 5)
        .map((competitionPlayers) => competitionPlayers[Math.floor(Math.random() * competitionPlayers.length)]);
      const selectedPlayerIds = new Set(firstFromEachCompetition.map((player) => String(player.id)));
      draw = [...firstFromEachCompetition, ...shuffled.filter((player) => !selectedPlayerIds.has(String(player.id))).slice(0, 5 - firstFromEachCompetition.length)];
    } else {
      draw = awardPlayer ? [awardPlayer, ...shuffled.filter((player) => player !== awardPlayer).slice(0, 4)] : shuffled.slice(0, 5);
    }
    revealedCards = draw.map((player, index) => ({
      playerId: player.id,
      player,
      isMvp: Boolean(player.isMvp),
      competitionId: player.competitionId,
      competitionName: player.competitionName,
      rarity: player.rarity,
      editionLabel: player.editionLabel,
      matchLabel: player.matchLabel,
      matchDate: player.matchDate,
      matchId: player.matchId,
      match: player.match,
      matchShort: player.isMvp ? 'MVP' : player.matchShort,
      opponent: player.opponent,
      awardSource: player.awardSource,
      instanceId: `${Date.now()}-${index}`
    }));
    $('#pack-modal-title').textContent = currentPackType === 'match'
      ? 'Le match a livré ses cartes.'
      : currentPackType === 'test' ? 'Aperçu de cinq cartes.' : 'Le tirage commence.';
  }
  $('#revealed-cards').insertAdjacentHTML('beforeend', playerCardMarkup(revealedCards[revealCount], revealCount));
  revealCount += 1;
  const matchContext = currentPackType === 'daily'
    ? 'Pack quotidien'
    : currentPackType === 'test'
      ? 'Test d’ouverture'
    : currentPackType === 'europe'
      ? 'Pack Europe · Coupes européennes'
      : currentPackType === 'bonus'
        ? 'Pack bonus · cinq grands championnats'
        : `${currentPackMatch.home} – ${currentPackMatch.away} · ${currentPackMatch.competitionLabel || currentPackMatch.competition}`;
  $('#pack-modal-subtitle').textContent = `${matchContext} · ${revealCount} / 5 cartes révélées`;
  if (revealCount === revealedCards.length) {
    const lastCard = $('#revealed-cards').lastElementChild;
    revealButton.disabled = true;
    revealButton.textContent = 'Réorganisation des cartes…';
    await new Promise((resolve) => {
      let timeoutId;
      const finish = (event) => {
        if (event && (event.target !== lastCard || event.animationName !== 'card-reveal')) return;
        window.clearTimeout(timeoutId);
        lastCard.removeEventListener('animationend', finish);
        resolve();
      };
      lastCard.addEventListener('animationend', finish);
      timeoutId = window.setTimeout(finish, 500);
    });
    $('#revealed-cards').classList.add('is-complete');
    revealButton.disabled = false;
  }
  revealButton.disabled = false;
  revealButton.innerHTML = revealCount < revealedCards.length
    ? `Révéler la carte ${revealCount + 1} <span>→</span>`
    : currentPackType === 'test' ? 'Terminer le test <span>→</span>' : 'Ajouter les cartes à ma collection <span>→</span>';
}

function handleEuropePackAction() {
  if (state.europePacks > 0) {
    openPackModal('europe');
    return;
  }
  if (state.points < EUROPE_PACK_COST) {
    showToast(`Il te faut ${EUROPE_PACK_COST} points fan pour ouvrir le pack Europe.`);
    return;
  }
  state.points -= EUROPE_PACK_COST;
  state.europePacks += 1;
  saveState();
  renderAll();
  showToast('Pack Europe ajouté à tes packs disponibles.');
}

function handleBonusPackAction() {
  if (state.bonusPacks < 1) {
    if (state.points < BONUS_PACK_COST) {
      showToast(`Il te faut ${BONUS_PACK_COST} points fan pour ouvrir le pack bonus.`);
      return;
    }
    state.points -= BONUS_PACK_COST;
    state.bonusPacks += 1;
    saveState();
    renderAll();
  }
  openPackModal('bonus');
}

function handlePostAction(button) {
  const { action, postId } = button.dataset;
  const post = allPosts().find((item) => item.id === postId);
  if (!post) return;
  if (action === 'like') {
    if (state.likes.includes(postId)) state.likes = state.likes.filter((id) => id !== postId);
    else state.likes.push(postId);
    saveState();
    renderPosts();
    renderMatchPosts();
  }
  if (action === 'reply') {
    if (expandedPostReplies.has(postId)) expandedPostReplies.delete(postId);
    else expandedPostReplies.add(postId);
    renderPosts();
    renderMatchPosts();
  }
  if (action === 'share') {
    const shareText = `${post.text} — Tribune`;
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(shareText).then(() => showToast('Texte copié pour le partager.')).catch(() => showToast(shareText));
    else showToast(shareText);
  }
}

function setLeagueFilter(filter) {
  activeLeague = filter;
  activeCompetitionView = 'calendar';
  $$('.competition-tab').forEach((button) => button.classList.toggle('is-active', button.dataset.filter === filter));
  $$('.league-link').forEach((button) => button.classList.toggle('is-active', button.dataset.league === filter));
  renderCompetitionViews();
  setPage('matches');
  renderMatches();
}

function toggleMatchFollow(matchId) {
  const match = getMatch(matchId);
  if (!match) return;
  const wasFollowing = state.followedMatches.includes(matchId);
  if (wasFollowing) {
    state.followedMatches = state.followedMatches.filter((id) => id !== matchId);
    delete state.followedMatchDetails[matchId];
    if (state.packMatchId === matchId) state.packMatchId = state.followedMatches[0] || '';
  } else {
    state.followedMatches.push(matchId);
    state.followedMatchDetails[matchId] = match;
    state.packMatchId = matchId;
  }
  const followedToday = getFollowedTodayMatches();
  followedMatchIndex = Math.max(0, followedToday.findIndex((item) => item.id === matchId));
  saveState();
  renderMatches();
  renderScoreStrip();
  renderTonight();
  renderFeaturedMatch();
  renderCards();
  showToast(wasFollowing ? 'Match retiré de tes suivis.' : 'Match suivi : il alimentera ton prochain pack.');
}

function editProfile() {
  const name = window.prompt('Quel nom afficher sur ton profil ?', state.profileName);
  if (name === null) return;
  if (name.trim()) state.profileName = name.trim().slice(0, 40);
  const bio = window.prompt('Ta bio de supporter', state.profileBio);
  if (bio !== null) state.profileBio = bio.trim().slice(0, 180);
  saveState();
  renderAll();
  showToast('Profil mis à jour.');
}

renderMatchOptions();
renderAll();

if (import.meta.env.DEV) $('#open-card-preview').classList.remove('hidden');
$('#open-card-preview').addEventListener('click', () => {
  renderCardPreview();
  $('#card-preview-modal').classList.remove('hidden');
});
$('#close-card-preview').addEventListener('click', () => $('#card-preview-modal').classList.add('hidden'));
$('#card-preview-modal').addEventListener('click', (event) => {
  if (event.target.id === 'card-preview-modal') $('#card-preview-modal').classList.add('hidden');
});

$('#post-text').addEventListener('input', (event) => {
  updateComposerRequirements();
  renderMentionSuggestions();
});
$('#mention-suggestions').addEventListener('mousedown', (event) => event.preventDefault());
$('#mention-suggestions').addEventListener('click', (event) => {
  const option = event.target.closest('[data-mention-player]');
  if (option) insertMatchPlayerMention(option.dataset.mentionPlayer);
});
$('#publish-post').addEventListener('click', publishPost);
$('#compose-match-date').addEventListener('change', (event) => {
  if (event.target.value) loadComposerMatchesForDate(event.target.value);
});
$('#compose-match-select').addEventListener('change', (event) => selectComposerMatch(event.target.value));
$('#compose-match-search').addEventListener('input', renderComposerSearchResults);
$$('[data-compose-mode]').forEach((button) => button.addEventListener('click', () => setComposerMode(button.dataset.composeMode)));
$('#compose-match-results').addEventListener('click', (event) => {
  const result = event.target.closest('[data-compose-search-match]');
  if (result) selectComposerMatch(result.dataset.composeSearchMatch);
});
$('#close-compose').addEventListener('click', () => $('#compose-modal').classList.add('hidden'));
$('#compose-modal').addEventListener('click', (event) => {
  if (event.target.id === 'compose-modal') $('#compose-modal').classList.add('hidden');
});
$$('[data-match-panel-tab]').forEach((button) => button.addEventListener('click', () => {
  activeMatchPanel = button.dataset.matchPanelTab;
  renderMatchPanelTabs();
}));
$('#match-rating-choice').addEventListener('click', (event) => {
  const button = event.target.closest('[data-match-rating-value]');
  if (!button) return;
  const match = getMatch(activeMatchId);
  const rating = Number(button.dataset.matchRatingValue);
  if (!canRateMatch(match) || !Number.isInteger(rating) || rating < 1 || rating > 10) return;
  state.matchRatings[match.id] ||= {};
  state.matchRatings[match.id][state.ratingVoterId] = rating;
  saveState();
  renderMatchRating(match);
  renderFinishedMatchResults();
  showToast(`Votre note de ${rating}/10 a été enregistrée.`);
});
$('#open-pack').addEventListener('click', () => openPackModal('match'));
$('#open-match-pack').addEventListener('click', () => {
  let pack = state.matchPacks.find((entry) => entry.matchId === activeMatchId);
  const notification = state.notifications.find((entry) => entry.type === 'match-pack-ready' && entry.matchId === activeMatchId);
  if (!pack && notification) {
    const match = getMatch(activeMatchId) || state.matchPostProgress[activeMatchId]?.match;
    if (match) {
      pack = { id: notification.packId, matchId: activeMatchId, match: matchSnapshot(match) };
      state.matchPacks.push(pack);
      saveState();
    }
  }
  if (pack) openPackModal('match', pack.id);
});
$('#open-daily-pack').addEventListener('click', () => openPackModal('daily'));
$('#open-pack-test').addEventListener('click', () => openPackModal('test'));
$('#europe-pack-action').addEventListener('click', handleEuropePackAction);
$('#bonus-pack-action').addEventListener('click', handleBonusPackAction);
$('#reveal-pack').addEventListener('click', revealPack);
document.addEventListener('pointermove', (event) => {
  const card = event.target.closest('.player-card');
  if (!card) return;
  const bounds = card.getBoundingClientRect();
  const horizontal = ((event.clientX - bounds.left) / bounds.width) * 100;
  const vertical = ((event.clientY - bounds.top) / bounds.height) * 100;
  card.style.setProperty('--foil-x', `${horizontal}%`);
  card.style.setProperty('--foil-y', `${vertical}%`);
  card.dataset.foilActive = 'true';
});
document.addEventListener('pointerout', (event) => {
  const card = event.target.closest('.player-card');
  if (card && !card.contains(event.relatedTarget)) card.removeAttribute('data-foil-active');
});
$('#revealed-cards').addEventListener('click', (event) => {
  const card = event.target.closest('.player-card');
  if (!card) return;
  event.preventDefault();
  event.stopPropagation();
  const copy = card.closest('.card-wrap')?.cloneNode(true) || card.cloneNode(true);
  copy.querySelectorAll('[data-player-details]').forEach((element) => {
    element.removeAttribute('data-player-details');
    element.removeAttribute('role');
    element.removeAttribute('tabindex');
  });
  $('#card-zoom-content').replaceChildren(copy);
  $('#card-zoom-modal').classList.remove('hidden');
  $('#close-card-zoom').focus();
});
$('#close-pack').addEventListener('click', () => $('#pack-modal').classList.add('hidden'));
$('#pack-modal').addEventListener('click', (event) => {
  if (event.target.id === 'pack-modal') $('#pack-modal').classList.add('hidden');
});
$('#close-player').addEventListener('click', () => $('#player-modal').classList.add('hidden'));
$('#player-modal').addEventListener('click', (event) => {
  if (event.target.id === 'player-modal') $('#player-modal').classList.add('hidden');
});
$('#close-card-zoom').addEventListener('click', () => $('#card-zoom-modal').classList.add('hidden'));
$('#card-zoom-modal').addEventListener('click', (event) => {
  if (event.target.id === 'card-zoom-modal') $('#card-zoom-modal').classList.add('hidden');
});
$('#edit-profile').addEventListener('click', editProfile);
$('#global-search').addEventListener('input', () => { renderPosts(); renderMatches(); renderCards(); renderPlayers(); });
$('#global-search').addEventListener('focus', () => $('.search-box').classList.add('is-open'));
$('#global-search').addEventListener('blur', () => $('.search-box').classList.remove('is-open'));
$('#sort-posts').addEventListener('click', () => {
  showMostLiked = !showMostLiked;
  $('#sort-posts').innerHTML = showMostLiked ? 'Les plus aimés <span>⌄</span>' : 'Les plus récents <span>⌄</span>';
  renderPosts();
});
$('.notification-button').addEventListener('click', () => {
  const panel = $('#notifications-panel');
  const isOpen = panel.classList.toggle('hidden') === false;
  $('.notification-button').setAttribute('aria-expanded', String(isOpen));
});
$('#close-notifications').addEventListener('click', () => {
  $('#notifications-panel').classList.add('hidden');
  $('.notification-button').setAttribute('aria-expanded', 'false');
});
$('#mark-notifications-read').addEventListener('click', () => {
  state.notifications.forEach((notification) => { notification.read = true; });
  saveState();
  renderNotifications();
});
$('#notification-list').addEventListener('click', (event) => {
  const item = event.target.closest('[data-notification-id]');
  if (!item) return;
  const notification = state.notifications.find((entry) => entry.id === item.dataset.notificationId);
  if (!notification) return;
  notification.read = true;
  saveState();
  renderNotifications();
  $('#notifications-panel').classList.add('hidden');
  $('.notification-button').setAttribute('aria-expanded', 'false');
  if (notification.type === 'match-pack-ready') {
    const pack = state.matchPacks.find((entry) => entry.id === notification.packId);
    if (pack) openPackModal('match', pack.id);
    else {
      setPage('cards');
      showToast('Ce pack est déjà ouvert. Retrouve ses cartes dans ta collection.');
    }
  } else if (notification.matchId) {
    setPage('cards');
  }
});
$('#match-date').addEventListener('change', (event) => { if (event.target.value) loadMatchesForDate(event.target.value); });
$$('[data-date-offset]').forEach((button) => button.addEventListener('click', () => {
  const date = new Date(`${activeDate}T12:00:00`);
  date.setDate(date.getDate() + Number(button.dataset.dateOffset));
  loadMatchesForDate(window.TribuneSports.localDateString(date));
}));
$('#date-today').addEventListener('click', () => loadMatchesForDate(window.TribuneSports.localDateString()));
$('#refresh-scores').addEventListener('click', () => loadMatchesForDate(activeDate));
$('#players-competition').innerHTML = window.TribuneSports.competitions.map((competition) => `<option value="${escapeHtml(competition.id)}">${escapeHtml(competition.name)}</option>`).join('');
$('#players-competition').addEventListener('change', (event) => loadTeamsForCompetition(event.target.value));
$('#players-team').addEventListener('change', () => loadRoster($('#players-competition').value));
$('#collection-club').addEventListener('change', (event) => {
  activeClubFilter = event.target.value;
  renderCards();
});
$('#collection-edition').addEventListener('change', (event) => {
  activeCardEdition = event.target.value;
  activeClubFilter = 'all';
  renderCards();
});
$('#collection-sort').addEventListener('change', (event) => {
  activeCardSort = event.target.value;
  renderCards();
});
$('#clear-collection-filters').addEventListener('click', () => {
  activeCardEdition = 'all';
  activeClubFilter = 'all';
  activeCardFilter = 'all';
  $$('[data-card-filter]').forEach((button) => {
    const selected = button.dataset.cardFilter === 'all';
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  $('.collection-filter-menu').open = false;
  renderCards();
});
document.addEventListener('click', (event) => {
  const filterMenu = $('.collection-filter-menu');
  if (filterMenu?.open && !filterMenu.contains(event.target)) filterMenu.open = false;
});

$$('[data-page]').forEach((button) => button.addEventListener('click', () => setPage(button.dataset.page)));
$$('[data-focus-composer]').forEach((button) => button.addEventListener('click', () => {
  openComposerModal(activePage === 'match' ? activeMatchId : '');
}));
$$('[data-league]').forEach((button) => button.addEventListener('click', () => setLeagueFilter(button.dataset.league)));
$$('.competition-tab').forEach((button) => button.addEventListener('click', () => setLeagueFilter(button.dataset.filter)));
$$('[data-competition-view]').forEach((button) => button.addEventListener('click', () => {
  activeCompetitionView = button.dataset.competitionView;
  renderCompetitionViews();
  if (activeCompetitionView === 'standings') loadCompetitionStandings();
  if (activeCompetitionView === 'clubs') loadCompetitionClubs();
}));
$('#competition-clubs-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-open-roster]');
  if (!button) return;
  const { competitionId, teamId } = button.dataset;
  $('#players-competition').value = competitionId;
  setPage('players');
  loadTeamsForCompetition(competitionId, teamId);
});
$$('[data-feed-tab]').forEach((button) => button.addEventListener('click', () => {
  feedTab = button.dataset.feedTab;
  $$('[data-feed-tab]').forEach((tab) => tab.classList.toggle('is-active', tab === button));
  renderPosts();
}));
$$('[data-card-filter]').forEach((button) => button.addEventListener('click', () => {
  activeCardFilter = button.dataset.cardFilter;
  $$('[data-card-filter]').forEach((filter) => {
    const selected = filter === button;
    filter.classList.toggle('is-active', selected);
    filter.setAttribute('aria-pressed', String(selected));
  });
  renderCards();
}));
$$('[data-match-feed-filter]').forEach((button) => button.addEventListener('click', () => {
  matchFeedFilter = button.dataset.matchFeedFilter;
  renderMatchPosts();
}));
$('#match-back').addEventListener('click', () => setPage('matches'));

document.addEventListener('click', (event) => {
  const timelineToggle = event.target.closest('#match-timeline-toggle');
  if (timelineToggle) {
    const content = $('#match-events-content');
    const expanded = content.classList.toggle('hidden') === false;
    timelineToggle.setAttribute('aria-expanded', String(expanded));
    timelineToggle.querySelector('.match-timeline-toggle-arrow').textContent = expanded ? '⌃' : '⌄';
    timelineToggle.closest('.match-events-inline').classList.toggle('is-open', expanded);
    return;
  }
  const followedMatchStep = event.target.closest('[data-followed-match-step]');
  if (followedMatchStep) {
    const followedToday = getFollowedTodayMatches();
    if (followedToday.length > 1) {
      followedMatchIndex = (followedMatchIndex + Number(followedMatchStep.dataset.followedMatchStep) + followedToday.length) % followedToday.length;
      renderFeaturedMatch();
    }
    return;
  }
  const browseTodayButton = event.target.closest('[data-open-todays-matches]');
  if (browseTodayButton) {
    setPage('matches');
    loadMatchesForDate(window.TribuneSports.localDateString());
    return;
  }
  const playerEntry = event.target.closest('[data-player-details]');
  if (playerEntry) {
    openPlayerDetails(playerEntry.dataset.playerDetails);
    return;
  }
  const actionButton = event.target.closest('[data-action]');
  if (actionButton) {
    handlePostAction(actionButton);
    return;
  }
  const lineupButton = event.target.closest('[data-lineup-toggle]');
  if (lineupButton) {
    toggleLineup(lineupButton.dataset.lineupToggle);
    return;
  }
  const followButton = event.target.closest('[data-follow-match]');
  if (followButton) {
    toggleMatchFollow(followButton.dataset.followMatch);
    return;
  }
  const composeButton = event.target.closest('[data-compose-match]');
  if (composeButton) {
    focusMatchDiscussion(composeButton.dataset.composeMatch);
    return;
  }
  const discussionButton = event.target.closest('[data-open-match]');
  if (discussionButton) {
    openMatchPage(discussionButton.dataset.openMatch);
    return;
  }
  const scoreItem = event.target.closest('.score-item');
  if (scoreItem) {
    openMatchPage(scoreItem.dataset.matchId);
    return;
  }
  const featuredButton = event.target.closest('.featured-discuss');
  if (featuredButton) {
    openMatchPage(featuredButton.dataset.openMatch);
    return;
  }
  const matchCard = event.target.closest('[data-match-open]');
  if (matchCard && !event.target.closest('button')) {
    openMatchPage(matchCard.dataset.matchOpen);
    return;
  }
  const bookmark = event.target.closest('.bookmark-button');
  if (bookmark) {
    toggleMatchFollow(bookmark.closest('[data-match-id]').dataset.matchId);
  }
});

document.addEventListener('submit', (event) => {
  const form = event.target.closest('.reply-form');
  if (!form) return;
  event.preventDefault();
  const postId = form.dataset.replyPost;
  const post = allPosts().find((item) => item.id === postId);
  const text = $('input', form).value.trim();
  if (!post || !text) return;
  state.postReplies ||= {};
  const replies = state.postReplies[postId] ||= Array.isArray(post.replyItems) ? [...post.replyItems] : [];
  replies.push({
    id: `reply-${Date.now()}`,
    author: state.profileName,
    handle: '@alexmartin',
    initials: getUserInitials(),
    avatarClass: 'avatar-you',
    text,
    time: 'à l’instant',
    isMine: true
  });
  post.replies = (Number(post.replies) || 0) + 1;
  expandedPostReplies.add(postId);
  saveState();
  renderPosts();
  renderMatchPosts();
  showToast('Réponse ajoutée à la discussion.');
});

const featuredBookmark = $('.bookmark-button');
if (featuredBookmark && state.followedMatches.includes('pl-ars-liv')) {
  featuredBookmark.classList.add('is-following');
  featuredBookmark.textContent = '✓';
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    $('#pack-modal').classList.add('hidden');
    $('#player-modal').classList.add('hidden');
    $('#compose-modal').classList.add('hidden');
    $('#card-preview-modal').classList.add('hidden');
    $('#card-zoom-modal').classList.add('hidden');
  }
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-player-details]')) {
    event.preventDefault();
    openPlayerDetails(event.target.dataset.playerDetails);
  }
});

loadMatchesForDate(activeDate);
renderDailyPackAvailability();
window.setInterval(renderDailyPackAvailability, 1000);
window.setInterval(() => {
  if (activeDate === window.TribuneSports.localDateString()) loadMatchesForDate(activeDate);
}, 60000);
window.setInterval(() => {
  if (document.hidden || activePage !== 'feed') return;
  const followedToday = getFollowedTodayMatches();
  if (followedToday.length < 2) return;
  followedMatchIndex = (followedMatchIndex + 1) % followedToday.length;
  renderFeaturedMatch();
}, 8000);
