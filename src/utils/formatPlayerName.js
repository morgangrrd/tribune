const surnameParticles = new Set([
  'de', 'da', 'do', 'dos', 'van', 'von', 'der', 'den', 'le', 'la', 'el', 'al',
  'di', 'del', 'della', 'ben', 'bin', 'ter', 'ten', 'mac', 'mc'
]);

let canvasContext;

function measureAnton(text, fontSize) {
  if (typeof document === 'undefined') return text.length * fontSize * 0.6;
  canvasContext ||= document.createElement('canvas').getContext('2d');
  if (!canvasContext) return text.length * fontSize * 0.6;
  canvasContext.font = `400 ${fontSize}px Anton`;
  return canvasContext.measureText(text).width;
}

function groupSurnameWords(words) {
  const groups = [];
  let attachedParticles = [];

  words.forEach((word) => {
    if (surnameParticles.has(word.toLocaleLowerCase('fr-FR'))) {
      attachedParticles.push(word);
      return;
    }
    groups.push([...attachedParticles, word].join(' '));
    attachedParticles = [];
  });

  if (attachedParticles.length) groups.push(attachedParticles.join(' '));
  return groups;
}

export function formatPlayerName(fullName, availableWidth, fontSizeOverride) {
  const name = String(fullName || 'Joueur').trim().replace(/\s+/g, ' ');
  const uppercaseName = name.toLocaleUpperCase('fr-FR');
  const width = Math.max(0, Number(availableWidth) || 0);
  const fontSize = Number(fontSizeOverride) || width * (10.5 / 56);
  const fits = (text) => measureAnton(text, fontSize) <= width;
  const result = (text, rule, scaleX = 1) => ({ text, rule, scaleX });

  if (fits(uppercaseName)) return result(uppercaseName, 'Nom complet');

  const words = name.split(' ');
  if (words.length < 2) {
    const candidateWidth = measureAnton(uppercaseName, fontSize);
    const scaleX = candidateWidth ? width / candidateWidth : 1;
    return scaleX >= 0.85
      ? result(uppercaseName, 'Compression', scaleX)
      : result(uppercaseName, 'Ellipse', 0.85);
  }

  const initial = `${Array.from(words[0])[0]}.`;
  const surnameGroups = groupSurnameWords(words.slice(1));
  const initialAndSurname = `${initial} ${surnameGroups.join(' ')}`.toLocaleUpperCase('fr-FR');
  if (fits(initialAndSurname)) return result(initialAndSurname, 'Initiale + nom');

  const lastSurnameGroup = surnameGroups.at(-1) || words.at(-1);
  const initialAndLastGroup = `${initial} ${lastSurnameGroup}`.toLocaleUpperCase('fr-FR');
  if (surnameGroups.length > 1 && fits(initialAndLastGroup)) {
    return result(initialAndLastGroup, 'Initiale + dernier groupe du nom');
  }

  const compressionCandidate = surnameGroups.length > 1 ? initialAndLastGroup : initialAndSurname;
  const candidateWidth = measureAnton(compressionCandidate, fontSize);
  const scaleX = candidateWidth ? width / candidateWidth : 1;
  return scaleX >= 0.85
    ? result(compressionCandidate, 'Compression', scaleX)
    : result(compressionCandidate, 'Ellipse', 0.85);
}