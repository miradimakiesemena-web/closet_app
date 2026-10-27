# closet v3.0 – étapes 1 et 2

Nouveau design branché sur vos données : tableau de bord, annonces, profil, équipe, rôles.

## Fichiers
- `index.html`, `app.js`, `config.js`, `sw.js`, `manifest.json`, `icon.svg` : l’application (même organisation qu’avant).
- `v3.js` : tableau de bord, annonces, profil, équipe, notifications (nouveau).
- `supabase.sql`, `migration-v2.2.sql`, `migration-v3.0.sql` : base de données.

## Mise à jour d’une installation existante
1. Supabase > SQL Editor : lancer `migration-v3.0.sql` (si `migration-v2.2.sql` n’a pas encore été lancé, le faire avant).
2. GitHub : remplacer les fichiers par ceux de ce dossier (tous à la racine), en ajoutant `v3.js`.
3. Garder votre `config.js` actuel si l’URL et la clé sont déjà corrects.
4. Se connecter en administrateur, ouvrir Paramètres et renseigner le taux du jour.

## Devises (étape 2)
- Dépenses et Ration : saisie et calculs en FC. Boutons « FC / $ » en haut de la page, et un toucher sur un montant le convertit ligne par ligne.
- Catalogue (et Commandes à venir) : prix en $ par défaut, convertibles en FC.
- Tableau de bord : les deux devises sont affichées.
- Le taux du jour est saisi par un administrateur dans Paramètres.

## Droits
| Section | Administrateur | Employé |
|---|---|---|
| Dépenses, Ration | tout | aucun accès (aussi côté serveur) |
| Annonces, taux du jour | publier / modifier | lecture seule |
| Profil | le sien | le sien |
| Rôle | donné dans Supabase (table `profiles`) | jamais modifiable |

## À venir
Étape 3 : sélection, modification, copie des lignes et page Commandes.
