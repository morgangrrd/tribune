(function attachTribuneSports(global) {
  const API_ROOT = import.meta.env.DEV ? '/api/espn' : 'https://site.api.espn.com/apis/site/v2/sports/soccer';
  const competitions = [
    { id: 'eng.1', key: 'Premier League', name: 'Premier League', short: 'PL', group: 'league' },
    { id: 'esp.1', key: 'La Liga', name: 'La Liga', short: 'LL', group: 'league' },
    { id: 'ita.1', key: 'Serie A', name: 'Serie A', short: 'SA', group: 'league' },
    { id: 'ger.1', key: 'Bundesliga', name: 'Bundesliga', short: 'BL', group: 'league' },
    { id: 'fra.1', key: 'Ligue 1', name: 'Ligue 1', short: 'L1', group: 'league' },
    { id: 'uefa.champions', key: 'Europe', name: 'Ligue des champions', short: 'UCL', group: 'europe' },
    { id: 'uefa.europa', key: 'Europe', name: 'Ligue Europa', short: 'UEL', group: 'europe' },
    { id: 'uefa.europa.conf', key: 'Europe', name: 'Ligue Europa Conférence', short: 'UECL', group: 'europe' }
  ];
  const communityAwards = {
    '401876383': { athleteId: '245243', name: 'Nayef Aguerd', title: 'Homme du match', source: 'Indication de la communauté', competitionId: 'fra.1', matchLabel: 'Marseille – Nice', opponent: 'Nice', date: '2026-12-06' }
  };

  function localDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function formatDate(dateString, options = { weekday: 'long', day: 'numeric', month: 'long' }) {
    return new Intl.DateTimeFormat('fr-FR', options).format(new Date(`${dateString}T12:00:00`));
  }

  function localTime(isoDate) {
    return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(isoDate));
  }

  async function getJson(url) {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Le fournisseur de données a répondu ${response.status}.`);
    return response.json();
  }

  function getLogo(team) {
    return team?.logos?.find((logo) => logo.rel?.includes('default'))?.href
      || team?.logos?.[0]?.href
      || team?.logo
      || '';
  }

  function normalizeEvent(event, competition) {
    const contest = event.competitions?.[0];
    const competitors = contest?.competitors || [];
    const home = competitors.find((competitor) => competitor.homeAway === 'home') || competitors[0];
    const away = competitors.find((competitor) => competitor.homeAway === 'away') || competitors[1];
    if (!home?.team || !away?.team) return null;

    const state = event.status?.type?.state || 'pre';
    const status = state === 'in' ? 'live' : state === 'post' ? 'finished' : 'scheduled';
    const score = status === 'scheduled' ? '— : —' : `${home.score ?? '0'} – ${away.score ?? '0'}`;
    const teamData = (competitor) => ({
      id: competitor.team.id,
      name: competitor.team.displayName || competitor.team.name,
      abbreviation: competitor.team.abbreviation || competitor.team.shortDisplayName || '',
      logo: getLogo(competitor.team),
      score: competitor.score ?? ''
    });
    const redCards = { home: 0, away: 0 };
    (contest.details || []).forEach((detail) => {
      if (!detail.redCard && !/red card/i.test(detail.type?.text || '')) return;
      const teamId = String(detail.team?.id || detail.athletesInvolved?.find((athlete) => athlete.team?.id)?.team?.id || '');
      if (teamId === String(home.team.id)) redCards.home += 1;
      if (teamId === String(away.team.id)) redCards.away += 1;
    });

    return {
      id: `${competition.id}-${event.id}`,
      eventId: event.id,
      competitionId: competition.id,
      competition: competition.key,
      competitionLabel: competition.name,
      competitionLogo: competition.logo || '',
      short: competition.short,
      date: event.date,
      homeTeam: teamData(home),
      awayTeam: teamData(away),
      home: teamData(home).name,
      away: teamData(away).name,
      homeCode: teamData(home).abbreviation,
      awayCode: teamData(away).abbreviation,
      homeInitial: (teamData(home).abbreviation || teamData(home).name).slice(0, 1),
      awayInitial: (teamData(away).abbreviation || teamData(away).name).slice(0, 1),
      homeLogo: teamData(home).logo,
      awayLogo: teamData(away).logo,
      homeClass: '',
      awayClass: '',
      status,
      statusDetail: event.status?.type?.shortDetail || event.status?.type?.detail || '',
      time: status === 'live' ? (event.status?.displayClock || event.status?.type?.shortDetail || '') : status === 'finished' ? 'Terminé' : localTime(event.date),
      score,
      homeRedCards: redCards.home,
      awayRedCards: redCards.away,
      venue: contest?.venue?.fullName || '',
      round: event.season?.slug || ''
    };
  }

  async function fetchMatches(dateString) {
    const date = (dateString || localDateString()).replaceAll('-', '');
    const responses = await Promise.allSettled(competitions.map(async (competition) => {
      const data = await getJson(`${API_ROOT}/${competition.id}/scoreboard?dates=${date}`);
      const league = data.leagues?.[0];
      const logo = getLogo(league);
      return { competition: { ...competition, logo }, events: data.events || [], logo };
    }));
    const matches = [];
    const failedCompetitions = [];
    const competitionLogos = {};
    responses.forEach((result, index) => {
      if (result.status === 'rejected') {
        failedCompetitions.push(competitions[index].name);
        return;
      }
      competitionLogos[competitions[index].id] = result.value.logo;
      result.value.events.forEach((event) => {
        const normalized = normalizeEvent(event, result.value.competition);
        if (normalized) matches.push(normalized);
      });
    });
    if (failedCompetitions.length === competitions.length) throw new Error('Les calendriers sont momentanément inaccessibles.');
    matches.sort((first, second) => {
      const priority = { live: 0, scheduled: 1, finished: 2 };
      return priority[first.status] - priority[second.status] || new Date(first.date) - new Date(second.date);
    });
    return { matches, failedCompetitions, competitionLogos, date: dateString || localDateString() };
  }

  async function fetchTeams(competitionId) {
    const data = await getJson(`${API_ROOT}/${competitionId}/teams?limit=100`);
    const groups = data.sports?.[0]?.leagues?.[0]?.teams || [];
    return groups.map((row) => row.team).filter(Boolean).map((team) => ({
      id: team.id,
      name: team.displayName || team.name,
      abbreviation: team.abbreviation || team.shortDisplayName || '',
      logo: getLogo(team),
      competitionId
    })).sort((first, second) => first.name.localeCompare(second.name, 'fr'));
  }

  async function fetchRoster(competitionId, team) {
    const data = await getJson(`${API_ROOT}/${competitionId}/teams/${team.id}/roster`);
    return (data.athletes || []).filter((athlete) => athlete.fullName).map((athlete) => ({
      id: athlete.id,
      name: athlete.fullName,
      jersey: athlete.jersey || '',
      position: athlete.position?.displayName || athlete.position?.name || 'Joueur',
      country: athlete.citizenshipCountry?.abbreviation || athlete.citizenship || '',
      teamId: team.id,
      club: team.name,
      clubLogo: team.logo,
      competitionId,
      photo: athlete.headshot?.href || ''
    })).sort((first, second) => first.position.localeCompare(second.position, 'fr') || first.name.localeCompare(second.name, 'fr'));
  }

  function normalizeStandings(standingsData) {
    return (standingsData?.groups || []).flatMap((group) => (group.standings?.entries || []).map((entry) => {
      const value = (name) => entry.stats?.find((stat) => stat.name === name)?.displayValue || '';
      const rank = Number(value('rank'));
      return {
        rank: Number.isFinite(rank) ? rank : 0,
        team: { id: entry.team?.id || entry.id, name: entry.team?.displayName || entry.team?.name || entry.team, logo: getLogo(entry.team) || getLogo(entry) },
        played: value('gamesPlayed'),
        wins: value('wins'),
        draws: value('ties'),
        losses: value('losses'),
        goalDifference: value('pointDifferential'),
        points: value('points')
      };
    })).sort((first, second) => first.rank - second.rank);
  }

  async function fetchCompetitionStandings(competitionId) {
    const scoreboard = await getJson(`${API_ROOT}/${competitionId}/scoreboard`);
    const event = scoreboard.events?.find((item) => item.id);
    if (!event) return [];
    const summary = await getJson(`${API_ROOT}/${competitionId}/summary?event=${encodeURIComponent(event.id)}`);
    return normalizeStandings(summary.standings);
  }

  async function fetchMatchDetails(competitionId, eventId) {
    const data = await getJson(`${API_ROOT}/${competitionId}/summary?event=${encodeURIComponent(eventId)}`);
    const competitors = data.header?.competitions?.[0]?.competitors || [];
    const leaderPoints = new Map();
    const leaderWeights = { totalGoals: 10, goalAssists: 7, shotsOnTarget: 2, totalShots: 0.45, saves: 1.8, defensiveInterventions: 0.3, accuratePasses: 0.02 };
    (data.leaders || []).forEach((teamGroup) => {
      (teamGroup.leaders || []).forEach((statGroup) => {
        const weight = leaderWeights[statGroup.name] || 0;
        (statGroup.leaders || []).forEach((leader) => {
          const athleteId = leader.athlete?.id;
          if (!athleteId || !weight) return;
          const points = Number(leader.value ?? leader.displayValue ?? 0) * weight;
          leaderPoints.set(String(athleteId), (leaderPoints.get(String(athleteId)) || 0) + points);
        });
      });
    });
    const rosters = (data.rosters || []).map((group) => {
      const team = group.team || {};
      const competitor = competitors.find((item) => item.team?.id === team.id);
      const opponent = competitors.find((item) => item.homeAway !== group.homeAway);
      const players = (group.roster || []).map((row) => {
        const athlete = row.athlete || {};
        const stat = (name) => Number(row.stats?.find((item) => item.name === name)?.value || 0);
        const position = row.position?.displayName || row.position?.name || athlete.position?.displayName || 'Joueur';
        const goals = stat('totalGoals');
        const assists = stat('goalAssists');
        const saves = stat('saves');
        const shots = stat('totalShots');
        const shotsOnTarget = stat('shotsOnTarget');
        const cleanSheet = Boolean(row.starter && opponent?.score === '0' && /goalkeeper|defender|back/i.test(position));
        const score = Number(competitor?.score || 0);
        const opponentScore = Number(opponent?.score || 0);
        const performanceScore = goals * 10 + assists * 7 + shotsOnTarget * 2 + Math.min(shots, 6) * 0.45 + saves * 1.8 + (cleanSheet ? 3 : 0) + (leaderPoints.get(String(athlete.id)) || 0) + (score > opponentScore ? 1 : 0) - stat('yellowCards') - stat('redCards') * 6 - stat('ownGoals') * 5;
        return {
          id: athlete.id,
          name: athlete.displayName || athlete.fullName || athlete.shortName || 'Joueur',
          position,
          jersey: row.jersey || athlete.jersey || '',
          photo: athlete.headshot?.href || row.media?.images?.[0]?.href || '',
          starter: Boolean(row.starter),
          active: Boolean(row.active),
          subbedIn: Boolean(row.subbedIn),
          subbedOut: Boolean(row.subbedOut),
          goals,
          assists,
          shots,
          shotsOnTarget,
          saves,
          cleanSheet,
          performanceScore
        };
      }).filter((player) => player.id && player.name !== 'Joueur');
      return {
        homeAway: group.homeAway,
        formation: group.formation || '',
        team: { id: team.id, name: team.displayName || team.name, logo: getLogo(team) },
        players
      };
    });
    const matchEvents = (data.keyEvents || []).map((event) => ({
      type: event.type?.text || '',
      text: event.text || '',
      clock: event.clock?.displayValue || '',
      teamId: event.team?.id || '',
      teamName: event.team?.displayName || '',
      side: String(event.team?.id || '') === String(competitors.find((team) => team.homeAway === 'home')?.team?.id || '') ? 'home' : String(event.team?.id || '') === String(competitors.find((team) => team.homeAway === 'away')?.team?.id || '') ? 'away' : '',
      players: (event.participants || []).map((participant) => ({
        id: participant.athlete?.id,
        name: participant.athlete?.displayName || participant.athlete?.fullName || ''
      })).filter((player) => player.name)
    }));
    const teamStatistics = (data.boxscore?.teams || []).map((team) => ({
      team: { id: team.team?.id, name: team.team?.displayName || team.team?.name, logo: getLogo(team.team) },
      statistics: (team.statistics || []).map((stat) => ({
        name: stat.name,
        label: stat.displayName || stat.name,
        value: stat.displayValue || String(stat.value ?? '')
      }))
    }));
    const odds = (data.odds || []).map((item) => ({
      provider: item.provider?.name || 'ESPN',
      details: item.details || '',
      home: Number(item.homeTeamOdds?.moneyLine),
      draw: Number(item.drawOdds?.moneyLine),
      away: Number(item.awayTeamOdds?.moneyLine),
      totalGoals: Number(item.overUnder)
    })).filter((item) => Number.isFinite(item.home) || Number.isFinite(item.draw) || Number.isFinite(item.away));
    const standings = normalizeStandings(data.standings);
    const award = communityAwards[eventId] || null;
    const allPlayers = rosters.flatMap((team) => team.players.map((player) => ({ ...player, club: team.team.name, clubLogo: team.team.logo })));
    const candidate = allPlayers.filter((player) => player.performanceScore >= 3).sort((first, second) => second.performanceScore - first.performanceScore)[0];
    const isFinished = data.header?.competitions?.[0]?.status?.type?.state === 'post' || data.header?.competitions?.[0]?.isFinal;
    const homeTeam = competitors.find((competitor) => competitor.homeAway === 'home')?.team?.displayName || '';
    const awayTeam = competitors.find((competitor) => competitor.homeAway === 'away')?.team?.displayName || '';
    const matchDate = data.header?.competitions?.[0]?.date?.slice(0, 10) || '';
    const competitionName = competitions.find((competition) => competition.id === competitionId)?.name || '';
    const opponentForPlayer = (playerId) => {
      const playerTeam = rosters.find((team) => team.players.some((player) => String(player.id) === String(playerId)));
      return rosters.find((team) => team !== playerTeam)?.team.name || '';
    };
    const playerOfMatch = award
      ? { ...award, opponent: award.opponent || opponentForPlayer(award.athleteId), competitionId, competitionName, isMvp: true, kind: 'community', rarity: 'legendary' }
      : isFinished && candidate
        ? { athleteId: candidate.id, name: candidate.name, title: 'MVP', source: 'Estimation Tribune · statistiques ESPN', kind: 'estimated', rarity: 'special', isMvp: true, club: candidate.club, clubLogo: candidate.clubLogo, position: candidate.position, performanceScore: candidate.performanceScore, matchLabel: `${homeTeam} – ${awayTeam}`, opponent: opponentForPlayer(candidate.id), competitionId, competitionName, date: matchDate }
        : null;
    return {
      eventId,
      rosters,
      events: matchEvents,
      teamStatistics,
      odds,
      standings,
      award,
      playerOfMatch,
      hasLineup: rosters.some((team) => team.players.some((player) => player.starter))
    };
  }

  function getPlayerAwards(playerId) {
    return Object.values(communityAwards).filter((award) => String(award.athleteId) === String(playerId));
  }

  global.TribuneSports = Object.freeze({ competitions, fetchMatches, fetchTeams, fetchRoster, fetchCompetitionStandings, fetchMatchDetails, getPlayerAwards, localDateString, formatDate });
})(window);
