const STORAGE_KEY = 'tribune-demo-v1';
const MIN_MATCH_POST_LENGTH = 40;
const POSTS_PER_MATCH_PACK = 3;
const EMPTY_STATE = {
  points: 0,
  packs: 0,
  dailyPacks: 0,
  dailyPackDate: '',
  matchPostProgress: {},
  matchPackAwards: {},
  matchPacks: [],
  postsSincePack: 0,
  cards: [],
  posts: [],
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
const composerDateCache = new Map();
const competitionStandingsCache = new Map();
let collectionTeams = [];
const collectionRosterRequests = new Set();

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
let revealedCards = [];
let revealCount = 0;
let currentPackType = 'daily';
let currentMatchPackId = '';
let selectedRoster = [];
let selectedMatchMentions = [];
let activeMentionRange = null;
let activeDate = window.TribuneSports.localDateString();
let selectedPackMatchId = state.packMatchId || '';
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
      if (!Array.isArray(stored.matchPacks)) savedState.matchPacks = [];
      if (!stored.matchPostProgress) {
        savedState.matchPostProgress = (stored.posts || []).reduce((progress, post) => {
          if (!post.matchId || String(post.text || '').trim().length < MIN_MATCH_POST_LENGTH) return progress;
          progress[post.matchId] ||= { count: 0 };
          progress[post.matchId].count += 1;
          return progress;
        }, {});
      }
      if (!stored.matchPackAwards) savedState.matchPackAwards = {};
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
  return { ...EMPTY_STATE, cards: [], posts: [], likes: [], followedMatches: [] };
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

function matchSnapshot(match) {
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
    status: match.status
  };
}

function unlockFinishedMatchPacks(match) {
  const progress = state.matchPostProgress[match.id];
  if (!progress || match.status !== 'finished') return 0;
  const earnedPacks = Math.floor(progress.count / POSTS_PER_MATCH_PACK);
  let awardedPacks = state.matchPackAwards[match.id] || 0;
  let unlocked = 0;
  while (awardedPacks < earnedPacks) {
    awardedPacks += 1;
    state.matchPacks.push({ id: `${match.id}:${awardedPacks}`, matchId: match.id, match: matchSnapshot(match) });
    unlocked += 1;
  }
  state.matchPackAwards[match.id] = awardedPacks;
  return unlocked;
}

function unlockCompletedMatchPacks() {
  const knownMatches = [...matches, ...matchCatalog.values(), ...Array.from(composerDateCache.values()).flat()];
  const uniqueMatches = new Map(knownMatches.map((match) => [match.id, match]));
  Object.entries(state.matchPostProgress).forEach(([matchId, progress]) => {
    const match = uniqueMatches.get(matchId) || progress.match;
    if (match) uniqueMatches.set(matchId, match);
  });
  const unlocked = [...uniqueMatches.values()].reduce((total, match) => total + unlockFinishedMatchPacks(match), 0);
  if (unlocked) saveState();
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

function teamLogoMarkup(team, sizeClass = '') {
  const name = team?.name || '?';
  const initial = (team?.abbreviation || name).slice(0, 1);
  const image = team?.logo ? `<img src="${escapeHtml(team.logo)}" alt="" loading="lazy" onerror="this.hidden=true">` : '';
  return `<span class="team-logo ${sizeClass}"><span class="team-logo-fallback">${escapeHtml(initial)}</span>${image}</span>`;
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

function isMvpRecord(record) {
  const awardDescription = [record.awardSource, record.source, record.title].filter(Boolean).join(' ');
  return Boolean(record.isMvp || record.rarity === 'legendary' || record.matchShort === 'MVP'
    || ['community', 'estimated', 'mvp'].includes(record.kind)
    || /homme du match|estimation tribune/i.test(awardDescription));
}

function playerCardMarkup(card, index = 0) {
  const player = cardDetails(card);
  const isMvp = isMvpRecord(card);
  const rarityClass = { legendary: 'rarity-legendary', special: 'rarity-special', rare: 'rarity-rare' }[isMvp ? 'legendary' : card.rarity] || '';
  const competitionId = String(card.competitionId || '').toLowerCase();
  // Les anciennes cartes restent identifiables grâce à leur code court ou leur libellé.
  const matchShort = String(card.matchShort || '').toUpperCase();
  const matchLabel = String(card.matchLabel || '');
  const isChampionsLeague = competitionId === 'uefa.champions'
    || matchShort === 'UCL'
    || /ligue des champions|champions league/i.test(matchLabel);
  const competitionClass = isChampionsLeague ? 'player-card--champions-league' : 'player-card--league';
  const awardClass = isMvp ? 'player-card--man-of-the-match' : '';
  const lockedClass = card.isLocked ? 'is-locked' : '';
  const interactionAttributes = card.isLocked
    ? 'aria-disabled="true"'
    : `data-player-details="${escapeHtml(player.id || card.playerId || '')}" role="button" tabindex="0"`;
  const rarityLabel = isMvp ? 'MVP' : card.editionLabel || { common: 'COMMUNE', legendary: 'HOMME DU MATCH', special: 'SPÉCIALE', rare: 'RARE', fan: 'FAN' }[card.rarity] || 'FAN';
  const competitionName = card.competitionName || window.TribuneSports.competitions.find((competition) => competition.id === competitionId)?.name || '';
  const matchTeams = matchLabel.split(/\s+[–—]\s+/);
  const opponent = card.opponent || matchTeams.find((team) => normalizeTeamName(team) !== normalizeTeamName(player.club)) || '';
  const cardSecondaryLabel = isMvp
    ? [opponent ? `vs ${opponent}` : card.matchLabel, competitionName].filter(Boolean).join(' · ') || card.awardSource || 'MVP'
    : card.awardSource || card.matchLabel || 'Effectif';
  const cardTooltip = [card.matchLabel, card.matchDate, card.awardSource].filter(Boolean).join(' · ');
  const jersey = player.jersey ? `#${player.jersey}` : '—';
  return `<article class="player-card ${rarityClass} ${competitionClass} ${awardClass} ${lockedClass}" ${interactionAttributes} style="animation-delay:${index * 55}ms" aria-label="${card.isLocked ? `Carte ${rarityLabel} de ${escapeHtml(player.name)} · à obtenir` : `Voir les cartes de ${escapeHtml(player.name)} · ${rarityLabel}`} ">
    <div class="player-card-art">
      <div class="card-art-top"><div><span class="player-rating">${escapeHtml(jersey)}</span><span class="player-position">${escapeHtml(player.position)}${player.country ? ` · ${escapeHtml(player.country)}` : ''}</span></div><span class="card-rarity">${rarityLabel}</span></div>
      <span class="player-silhouette" aria-hidden="true"></span>
      <div class="player-card-bottom"><div><div class="player-card-name">${escapeHtml(player.name)}</div><div class="player-card-club">${escapeHtml(player.club)}</div></div>${teamLogoMarkup({ name: player.club, abbreviation: player.club.slice(0, 1), logo: player.clubLogo }, 'team-logo-card')}</div>
    </div>
    <div class="player-card-info"><span>${isMvp ? 'MVP' : escapeHtml(card.matchShort || 'MATCH')} <strong>${escapeHtml(card.matchDate || '—')}</strong></span><span title="${escapeHtml(cardTooltip)}">${escapeHtml(cardSecondaryLabel)}</span></div>
  </article>`;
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
  const author = post.isMine ? state.profileName : post.author;
  const handle = post.isMine ? '@alexmartin' : post.handle;
  const initials = post.isMine ? getUserInitials() : post.initials;
  const avatarClass = post.isMine ? 'avatar-you' : post.avatarClass;
  return `<article class="post-card" data-post-card="${escapeHtml(post.id)}">
    <div class="post-top"><span class="avatar ${avatarClass}">${escapeHtml(initials)}</span><div class="post-author"><strong>${escapeHtml(author)}</strong><span>${escapeHtml(handle)}</span><span>·</span><span>${escapeHtml(post.time)}</span></div><span class="post-time">···</span></div>
    ${match ? `<div class="post-match-tag"><span class="tag-live">${match.status === 'live' ? '● LIVE' : escapeHtml(match.short)}</span><span>${escapeHtml(match.home)} – ${escapeHtml(match.away)}</span></div>` : ''}
    <p class="post-copy">${postTextMarkup(post)}</p>
    <div class="post-actions"><button class="post-action ${isLiked ? 'is-liked' : ''}" data-action="like" data-post-id="${escapeHtml(post.id)}" aria-label="${isLiked ? 'Retirer le j’aime' : 'J’aime cette publication'}"><span>${isLiked ? '♥' : '♡'}</span>${likeCount}</button><button class="post-action" data-action="reply" data-post-id="${escapeHtml(post.id)}" aria-label="Répondre"><span>↩</span>${post.replies}</button><button class="post-action" data-action="share" data-post-id="${escapeHtml(post.id)}" aria-label="Partager"><span>↗</span>Partager</button></div>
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
  const details = matchDetailsCache.get(match.id);
  if (details) renderMatchPanels(details);
  else renderMatchPanelsLoading();
  renderMatchPanelTabs();
  renderMatchPosts();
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
  panel.innerHTML = `<span class="match-award-kicker">${title}</span><button class="match-award-player" data-player-details="${escapeHtml(award.athleteId)}">${teamLogoMarkup({ name: player.club || award.club || '', abbreviation: (player.club || award.club || '?').slice(0, 1), logo: player.clubLogo || award.clubLogo }, 'team-logo-award')}<span><strong>${escapeHtml(award.name)}</strong><small>${escapeHtml(player.club || award.club || '')}</small></span><span class="match-award-arrow">↗</span></button><span class="match-award-source">${escapeHtml(award.source)}${award.performanceScore ? ` · Indice ${Math.round(award.performanceScore)}` : ''}</span>`;
}

async function loadMatchAward(matchId) {
  const match = getMatch(matchId);
  if (!match) return;
  const renderActiveMatchPage = activePage === 'match' && activeMatchId === matchId;
  const cached = matchDetailsCache.get(matchId);
  if (cached) {
    cached.rosters.flatMap((team) => team.players.map((player) => ({ ...player, club: team.team.name, clubLogo: team.team.logo }))).forEach(registerPlayer);
    if (renderActiveMatchPage) {
      renderMatchAward(match);
      renderMatchPanels(cached);
    }
    if (composeMatchId === matchId) renderMentionSuggestions();
    return;
  }
  if (renderActiveMatchPage) {
    renderMatchAward(match);
    renderMatchPanelsLoading();
  }
  try {
    const details = await window.TribuneSports.fetchMatchDetails(match.competitionId, match.eventId);
    matchDetailsCache.set(matchId, details);
    details.rosters.flatMap((team) => team.players.map((player) => ({ ...player, club: team.team.name, clubLogo: team.team.logo }))).forEach(registerPlayer);
    if (renderActiveMatchPage) {
      renderMatchAward(match);
      renderMatchPanels(details);
    }
    if (composeMatchId === matchId) renderMentionSuggestions();
  } catch (error) {
    if (renderActiveMatchPage) {
      renderMatchAward(match, 'Indisponible');
      $('#match-events-list').innerHTML = '<div class="match-panel-empty">Le suivi du match est indisponible pour le moment.</div>';
      $('#match-page-lineup').innerHTML = '<div class="match-panel-empty">Compositions indisponibles pour le moment.</div>';
      $('#match-statistics').innerHTML = '<div class="match-panel-empty">Statistiques indisponibles pour le moment.</div>';
      $('#match-standings').innerHTML = '<div class="match-panel-empty">Classement indisponible pour le moment.</div>';
    }
    if (composeMatchId === matchId && !$('#mention-suggestions').classList.contains('hidden')) $('#mention-suggestions').innerHTML = '<div class="mention-empty">Feuille de match indisponible.</div>';
  }
}

function renderMatches() {
  const query = ($('#global-search')?.value || '').trim().toLocaleLowerCase('fr');
  let visibleMatches = activeLeague === 'all' ? matches : matches.filter((match) => activeLeague === 'Europe' ? match.competition === 'Europe' : match.competition === activeLeague);
  if (query) visibleMatches = visibleMatches.filter((match) => `${match.home} ${match.away} ${match.competition} ${match.competitionLabel || ''}`.toLocaleLowerCase('fr').includes(query));
  $('#all-matches').innerHTML = visibleMatches.map((match) => {
    const statusClass = match.status === 'live' ? 'row-live' : '';
    const statusText = match.status === 'live' ? `EN DIRECT · ${match.time}` : match.status === 'finished' ? 'TERMINÉ' : match.time;
    const followed = state.followedMatches.includes(match.id);
    return `<article class="match-row" data-match-id="${match.id}" data-match-open="${escapeHtml(match.id)}">
      <div class="match-row-team">${teamLogoMarkup(match.homeTeam, 'team-logo-row')}<span>${escapeHtml(match.home)}</span></div>
      <div class="match-row-score"><strong>${matchScoreMarkup(match)}</strong><small class="${statusClass}">${statusText}</small></div>
      <div class="match-row-team away"><span>${escapeHtml(match.away)}</span>${teamLogoMarkup(match.awayTeam, 'team-logo-row')}</div>
      <div class="match-row-meta"><span class="match-row-league">${escapeHtml(match.competitionLabel || match.competition)}</span><div class="match-row-actions"><button class="match-row-action" data-lineup-toggle="${escapeHtml(match.id)}">Compos</button><button class="match-row-action ${followed ? 'is-followed' : ''}" data-follow-match="${escapeHtml(match.id)}">${followed ? 'Suivi ✓' : 'Suivre +'}</button><button class="match-row-action" data-open-match="${escapeHtml(match.id)}">Discussion ↗</button></div></div>
      <div class="match-lineup hidden" data-lineup-panel="${escapeHtml(match.id)}"></div>
    </article>`;
  }).join('');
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
  if (!details) {
    panel.innerHTML = '<p class="lineup-status">Chargement des compositions…</p>';
    try {
      details = await window.TribuneSports.fetchMatchDetails(match.competitionId, match.eventId);
      matchDetailsCache.set(matchId, details);
    } catch (error) {
      panel.innerHTML = `<p class="lineup-status">Compositions indisponibles : ${escapeHtml(error.message)}</p>`;
      return;
    }
  }
  renderMatchAward(match);
  panel.innerHTML = renderLineup(match, details);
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
    renderPackMatchOptions();
    renderAll();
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
  const cachedAwards = [...matchDetailsCache.values()].map((details) => details.playerOfMatch).filter((award) => award && String(award.athleteId) === String(player.id));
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
      opponent: award.opponent,
      competitionId: award.competitionId,
      competitionName: award.competitionName,
      awardSource: award.source
    };
  });

  const renderVersions = (hasChampionsLeague, status = '') => {
    if (requestId !== playerDetailsRequestId) return;
    const championshipCard = {
      player,
      isLocked: !state.cards.some((card) => String(card.playerId) === playerIdValue
        && String(card.competitionId || '') === String(player.competitionId || '')
        && !isMvpRecord(card)),
      rarity: 'common',
      editionLabel: 'CHAMPIONNAT',
      matchLabel: 'Carte de championnat',
      matchDate: '—',
      matchShort: 'BASE'
    };
    const championsLeagueCard = {
      player,
      isLocked: !state.cards.some((card) => String(card.playerId) === playerIdValue && String(card.competitionId || '') === 'uefa.champions'),
      rarity: 'common',
      editionLabel: 'LDC',
      competitionId: 'uefa.champions',
      matchLabel: 'Ligue des champions',
      matchDate: '—',
      matchShort: 'UCL'
    };
    const cards = [championshipCard, ...(hasChampionsLeague ? [championsLeagueCard] : []), ...specialCards];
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
  const teamResults = await Promise.allSettled(window.TribuneSports.competitions.map(async (competition) => {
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
  const uniquePlayers = [...new Map(players.map((player) => [String(player.id), player])).values()];
  if (uniquePlayers.length < 5) throw new Error('Les effectifs ne sont pas disponibles pour créer le pack du jour. Réessaie plus tard.');
  const dailyPlayers = uniquePlayers.map((player) => ({
    ...player,
    rarity: 'fan',
    isMvp: false,
    matchLabel: player.competitionName,
    matchDate: '—',
    matchShort: player.short,
    awardSource: 'Pack quotidien'
  }));
  playerPool.splice(0, playerPool.length, ...dailyPlayers);
  playerPool.forEach(registerPlayer);
}

async function loadPackPlayerPool() {
  const pack = state.matchPacks.find((entry) => entry.id === currentMatchPackId);
  const match = getMatch(selectedPackMatchId) || pack?.match;
  if (!match || !pack) throw new Error('Ce pack de match n’est plus disponible.');
  currentPackMatch = match;
  let details = matchDetailsCache.get(match.id);
  if (!details) {
    details = await window.TribuneSports.fetchMatchDetails(match.competitionId, match.eventId);
    matchDetailsCache.set(match.id, details);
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
    const rarity = awarded ? currentPackAward.rarity || (currentPackAward.kind === 'estimated' ? 'special' : 'legendary') : goals >= 2 || (goals > 0 && assists > 0) ? 'special' : goals > 0 || assists > 0 || player.cleanSheet ? 'rare' : 'fan';
    return {
      ...player,
      club: group.team.name,
      clubLogo: group.team.logo,
      rarity,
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

async function loadCollectionClubs() {
  if (collectionTeamsRequestId && collectionTeams.length) return;
  const requestId = ++collectionTeamsRequestId;
  const results = await Promise.allSettled(window.TribuneSports.competitions.map(async (competition) => {
    let teams = teamCache.get(competition.id);
    if (!teams) {
      teams = await window.TribuneSports.fetchTeams(competition.id);
      teamCache.set(competition.id, teams);
    }
    return teams.map((team) => ({ ...team, competitionName: competition.name, short: competition.short }));
  }));
  if (requestId !== collectionTeamsRequestId) return;
  collectionTeams = results.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
  renderCards();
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

function renderCards() {
  grantDailyPackIfDue();
  const query = ($('#global-search')?.value || '').trim().toLocaleLowerCase('fr');
  const clubSelect = $('#collection-club');
  const previousClub = activeClubFilter;
  if (clubSelect) {
    const knownClubs = [...new Map(collectionTeams.map((team) => [`${team.competitionId}:${team.id}`, team])).values()];
    clubSelect.innerHTML = `<option value="all">Tous les clubs</option>${knownClubs.map((team) => `<option value="${escapeHtml(`${team.competitionId}:${team.id}`)}">${escapeHtml(team.name)} · ${escapeHtml(team.competitionName)}</option>`).join('')}`;
    activeClubFilter = [...clubSelect.options].some((option) => option.value === previousClub) ? previousClub : 'all';
    clubSelect.value = activeClubFilter;
  }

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
      const baseCards = ownedCards.filter((card) => String(card.competitionId || player.competitionId) === competitionId && !isMvpRecord(card));
      const otherVersions = ownedCards.filter((card) => isMvpRecord(card) || (card.competitionId === 'uefa.champions' && !baseCards.includes(card)));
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
  if (activeCardFilter === 'rare') cards = cards.filter((card) => ['rare', 'special', 'legendary'].includes(card.rarity));
  if (query) cards = cards.filter((card) => `${cardDetails(card).name} ${cardDetails(card).club}`.toLocaleLowerCase('fr').includes(query));
  $('#cards-grid').innerHTML = cards.map(playerCardMarkup).join('');
  $('#cards-empty').classList.toggle('hidden', cards.length > 0);
  $('.collection-total').textContent = `· ${activeClubFilter === 'all' ? state.cards.length : cards.length}`;
  $('.collection-count').textContent = state.cards.length;
  $('#points-total').textContent = state.points;
  $('#profile-points').textContent = state.points;
  $('#profile-cards').textContent = state.cards.length;
  if (activePage === 'cards' && !collectionTeamsRequestId) loadCollectionClubs();
  if ($('#collection-club') && activePage === 'cards' && activeClubFilter !== 'all' && !rosterCache.has(activeClubFilter)) {
    loadCollectionClubRoster(activeClubFilter);
  }
  renderPackMatchOptions();
}

function renderPackMatchOptions() {
  unlockCompletedMatchPacks();
  const select = $('#pack-match');
  if (!select) return;
  const matchesById = new Map(listComposerMatches().map((match) => [match.id, match]));
  state.followedMatches.map(getMatch).filter(Boolean).forEach((match) => matchesById.set(match.id, match));
  Object.entries(state.matchPostProgress).forEach(([matchId, progress]) => {
    const match = getMatch(matchId) || progress.match;
    if (match) matchesById.set(match.id, match);
  });
  state.matchPacks.forEach((pack) => {
    const match = getMatch(pack.matchId) || pack.match;
    if (match) matchesById.set(match.id, match);
  });
  const availableMatches = [...matchesById.values()];
  const previousSelection = selectedPackMatchId || state.packMatchId || select.value;
  select.innerHTML = `<option value="">Choisir un match</option>${availableMatches.map((match) => {
    const date = window.TribuneSports.formatDate(match.date.slice(0, 10), { day: 'numeric', month: 'short' });
    return `<option value="${escapeHtml(match.id)}">${escapeHtml(match.home)} – ${escapeHtml(match.away)} · ${escapeHtml(date)}</option>`;
  }).join('')}`;
  select.value = availableMatches.some((match) => match.id === previousSelection) ? previousSelection : '';
  selectedPackMatchId = select.value;
  const matchPacks = state.matchPacks.filter((pack) => pack.matchId === selectedPackMatchId);
  const progressCount = state.matchPostProgress[selectedPackMatchId]?.count || 0;
  const progressStep = matchPacks.length || (progressCount >= POSTS_PER_MATCH_PACK && getMatch(selectedPackMatchId)?.status !== 'finished')
    ? POSTS_PER_MATCH_PACK
    : progressCount % POSTS_PER_MATCH_PACK;
  $('#pack-progress-fill').style.width = `${Math.min(100, progressStep / POSTS_PER_MATCH_PACK * 100)}%`;
  $('#pack-progress-copy').textContent = matchPacks.length
    ? `${matchPacks.length} pack${matchPacks.length > 1 ? 's' : ''} prêt${matchPacks.length > 1 ? 's' : ''}`
    : progressCount >= POSTS_PER_MATCH_PACK
      ? '3 / 3 · en attente de la fin du match'
      : `${progressStep} / 3 · ${MIN_MATCH_POST_LENGTH} caractères minimum`;
  $('#pack-count').textContent = `${state.matchPacks.length} disponible${state.matchPacks.length > 1 ? 's' : ''}`;
  $('#open-pack').disabled = !matchPacks.length;
  $('#open-pack').querySelector('span:first-child').textContent = matchPacks.length ? 'Ouvrir le pack de match' : 'Pack après le match';
  if ($('#daily-pack-count')) $('#daily-pack-count').textContent = `${state.dailyPacks} disponible${state.dailyPacks > 1 ? 's' : ''}`;
  if ($('#open-daily-pack')) $('#open-daily-pack').disabled = state.dailyPacks < 1;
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
  const remaining = Math.max(0, MIN_MATCH_POST_LENGTH - text.length);
  $('#char-count').textContent = `${text.length} / 280`;
  $('#publish-post').disabled = !text || !composeMatchId;
  const hint = $('#compose-pack-requirement');
  if (hint) {
    hint.classList.toggle('is-ready', Boolean(composeMatchId && !remaining));
    hint.textContent = !composeMatchId
      ? 'Choisis un match pour progresser vers son pack.'
      : remaining
        ? `${remaining} caractères de plus pour compter vers le pack de ce match.`
        : 'Cette publication comptera vers le pack de ce match.';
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
    if (unlockCompletedMatchPacks()) renderPackMatchOptions();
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
  const countsForPack = text.length >= MIN_MATCH_POST_LENGTH;
  const match = getMatch(matchId);
  const mentions = selectedMatchMentions.filter((mention) => text.includes(mention.handle));
  state.posts.unshift({ id: `post-${Date.now()}`, author: state.profileName, handle: '@alexmartin', initials: getUserInitials(), avatarClass: 'avatar-you', matchId, text, mentions, likes: 0, replies: 0, time: "à l'instant", createdAt: Date.now(), isMine: true });
  state.points += 15;
  let progress = state.matchPostProgress[matchId];
  if (!progress) progress = state.matchPostProgress[matchId] = { count: 0 };
  if (match) progress.match = matchSnapshot(match);
  if (countsForPack) progress.count += 1;
  const unlockedPacks = match ? unlockFinishedMatchPacks(match) : 0;
  selectedPackMatchId = matchId;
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
  const progressMessage = !countsForPack
    ? `Texte publié, mais ${MIN_MATCH_POST_LENGTH} caractères minimum pour compter vers un pack.`
    : unlockedPacks
      ? 'Pack du match débloqué ! Ouvre-le après la fin de la rencontre.'
      : progressCount >= POSTS_PER_MATCH_PACK
        ? 'Publication ajoutée. Le pack sera disponible après la fin du match.'
        : `${progressCount} / ${POSTS_PER_MATCH_PACK} publications valides sur ce match.`;
  showToast(`Publication en ligne : +15 points fan. ${progressMessage}`);
}

function openPackModal(type = 'match') {
  currentPackType = type;
  currentMatchPackId = '';
  currentPackMatch = null;
  currentPackAward = null;
  if (type === 'daily' && state.dailyPacks < 1) {
    showToast('Ton pack quotidien a déjà été ouvert. Reviens demain.');
    return;
  }
  if (type === 'match') {
    const pack = state.matchPacks.find((entry) => entry.matchId === selectedPackMatchId);
    if (!pack) {
      showToast('Publie 3 phrases valides sur ce match et attends sa fin pour débloquer le pack.');
      return;
    }
    currentMatchPackId = pack.id;
    currentPackMatch = getMatch(selectedPackMatchId) || pack.match;
  }
  revealedCards = [];
  revealCount = 0;
  $('#revealed-cards').innerHTML = '';
  $('#pack-modal .section-overline').textContent = type === 'daily' ? 'TRIBUNE · PACK DU JOUR' : 'TRIBUNE · PACK DE MATCH';
  $('#pack-modal-title').textContent = type === 'daily' ? 'Cinq cartes à découvrir.' : 'Les joueurs de cette rencontre.';
  $('#pack-modal-subtitle').textContent = type === 'daily'
    ? 'Un tirage parmi plusieurs clubs et compétitions. · 0 / 5 cartes'
    : `${currentPackMatch.home} – ${currentPackMatch.away} · ${currentPackMatch.competitionLabel || currentPackMatch.competition} · 0 / 5 cartes`;
  $('#reveal-pack').innerHTML = 'Révéler la première carte <span>→</span>';
  $('#reveal-pack').disabled = false;
  $('#pack-modal').classList.remove('hidden');
}

async function revealPack() {
  const revealButton = $('#reveal-pack');
  if (revealedCards.length && revealCount >= revealedCards.length) {
    state.cards.push(...revealedCards);
    if (currentPackType === 'daily') state.dailyPacks = Math.max(0, state.dailyPacks - 1);
    else state.matchPacks = state.matchPacks.filter((pack) => pack.id !== currentMatchPackId);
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
      if (currentPackType === 'daily') await loadDailyPackPlayerPool();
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
    if (currentPackType === 'daily') {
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
      matchLabel: player.matchLabel,
      matchDate: player.matchDate,
      matchShort: player.isMvp ? 'MVP' : player.matchShort,
      opponent: player.opponent,
      awardSource: player.awardSource,
      instanceId: `${Date.now()}-${index}`
    }));
    $('#pack-modal-title').textContent = currentPackType === 'daily' ? 'Le tirage commence.' : 'Le match a livré ses cartes.';
  }
  $('#revealed-cards').insertAdjacentHTML('beforeend', playerCardMarkup(revealedCards[revealCount], revealCount));
  revealCount += 1;
  const matchContext = currentPackType === 'daily'
    ? 'Pack quotidien'
    : `${currentPackMatch.home} – ${currentPackMatch.away} · ${currentPackMatch.competitionLabel || currentPackMatch.competition}`;
  $('#pack-modal-subtitle').textContent = `${matchContext} · ${revealCount} / 5 cartes révélées`;
  revealButton.disabled = false;
  revealButton.innerHTML = revealCount < revealedCards.length
    ? `Révéler la carte ${revealCount + 1} <span>→</span>`
    : 'Ajouter les cartes à ma collection <span>→</span>';
}

function handlePostAction(button) {
  const { action, postId } = button.dataset;
  const postCard = button.closest('.post-card');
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
    const oldForm = $('.reply-form', postCard);
    if (oldForm) { oldForm.remove(); return; }
    const form = document.createElement('form');
    form.className = 'reply-form';
    form.innerHTML = '<input maxlength="160" placeholder="Écrire une réponse…" aria-label="Votre réponse"><button type="submit">Répondre</button>';
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const input = $('input', form);
      if (!input.value.trim()) return;
      post.replies += 1;
      if (post.isMine) state.posts.find((item) => item.id === postId).replies = post.replies;
      saveState();
      renderPosts();
      renderMatchPosts();
      showToast('Réponse ajoutée à la discussion.');
    });
    postCard.append(form);
    $('input', form).focus();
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
  selectedPackMatchId = state.packMatchId;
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
$('#open-pack').addEventListener('click', () => openPackModal('match'));
$('#open-daily-pack').addEventListener('click', () => openPackModal('daily'));
$('#reveal-pack').addEventListener('click', revealPack);
$('#close-pack').addEventListener('click', () => $('#pack-modal').classList.add('hidden'));
$('#pack-modal').addEventListener('click', (event) => {
  if (event.target.id === 'pack-modal') $('#pack-modal').classList.add('hidden');
});
$('#close-player').addEventListener('click', () => $('#player-modal').classList.add('hidden'));
$('#player-modal').addEventListener('click', (event) => {
  if (event.target.id === 'player-modal') $('#player-modal').classList.add('hidden');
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
$('.notification-button').addEventListener('click', () => showToast('Aucune nouvelle notification pour le moment.'));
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
$('#pack-match').addEventListener('change', (event) => {
  selectedPackMatchId = event.target.value;
  state.packMatchId = selectedPackMatchId;
  saveState();
  renderCards();
});
$('#collection-club').addEventListener('change', (event) => {
  activeClubFilter = event.target.value;
  renderCards();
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
  $$('[data-card-filter]').forEach((filter) => filter.classList.toggle('is-active', filter === button));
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
  }
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-player-details]')) {
    event.preventDefault();
    openPlayerDetails(event.target.dataset.playerDetails);
  }
});

loadMatchesForDate(activeDate);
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
