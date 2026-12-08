# Tribune

Prototype web autonome d'un réseau social de football : fil de discussions, calendriers, résultats passés, effectifs et cartes de joueurs.

## Installation et lancement

Prérequis : Node.js 20.19+ ou 22.12+.

```sh
npm install
npm run dev
```

Vite affiche l'URL locale à ouvrir. Pour vérifier le build de production :

```sh
npm run build
npm run preview
```

Les publications, préférences, points et cartes restent dans le stockage local du navigateur.

## Structure

- `src/pages/` contient les écrans et le document historique de Tribune.
- `src/components/` contient les composants React partagés.
- `src/data/` contient l'accès aux données sportives ESPN.
- `src/styles/` contient les styles globaux.
- `src/utils/` contient le chargeur de compatibilité.
- `src/legacy/` contient la logique impérative de l'application existante.

Le point d'entrée est React/Vite. La page et ses interactions historiques sont montées depuis un document de compatibilité afin de préserver les fonctionnalités pendant leur extraction progressive en composants React.

## Données sportives

Les calendriers et scores proviennent des endpoints publics ESPN via `sports.js` : Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Ligue des champions, Ligue Europa et Ligue Europa Conférence. Le sélecteur de date permet de charger des rencontres à venir ou des résultats passés. La page Joueurs charge les clubs, écussons et effectifs à la demande. L'action « Compos » charge les titulaires, remplaçants, formations et buteurs d'un match.

Ces endpoints sont non officiels et peuvent changer, limiter ou interrompre leur accès. Les scores se rafraîchissent chaque minute pour la journée courante. L'accès aux données requiert une connexion Internet.

## Fonctionnalités

- Publier en associant une rencontre pour gagner 15 points fan.
- Débloquer un pack après trois publications associées à des matchs.
- Suivre une rencontre, puis ouvrir un pack composé de cinq joueurs de ses deux effectifs.
- Attribuer des raretés selon les performances du match : buts, passes décisives, clean sheets et distinction d'homme du match.
- Garder les matchs suivis et les cartes obtenues dans le navigateur, même en changeant de journée.
- Filtrer les matchs par compétition et consulter des journées historiques.
- Cliquer sur un match pour lire uniquement les publications qui lui sont associées, puis trier par récence, popularité ou abonnements.
- Publier directement depuis la page du match en gardant la rencontre sélectionnée.
- Voir le meilleur joueur estimé sur la page de chaque match terminé, avec la distinction communautaire lorsqu’elle existe.
- Ouvrir la fiche d’un joueur depuis son effectif, une carte ou le bandeau du joueur du match.
- Parcourir les compositions officielles quand le fournisseur les publie.
- Rechercher des rencontres, joueurs et clubs.
- Aimer, répondre et partager des publications.

ESPN ne fournit pas de champ officiel homme du match dans les résumés consultés. Pour les matchs terminés, Tribune affiche donc un meilleur joueur estimé à partir des statistiques ESPN et l’identifie comme estimation. La carte de Nayef Aguerd pour OM–Nice du 6 décembre 2026 reste une distinction signalée par la communauté, et non une attribution officielle d’ESPN. Les cartes et estimations dépendent des statistiques réellement retournées par le fournisseur.

Le prototype n'inclut pas encore de comptes partagés, de backend, de base de données centralisée, de modération serveur ni de portraits joueurs garantis. Les publications sociales affichées sont des exemples de conversation, pas des messages de personnes réelles.
