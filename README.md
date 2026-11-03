# closet v3.0 – étapes 1, 2 et 3

Nouveau design branché sur vos données : tableau de bord, annonces, profil, équipe, rôles.

## Fichiers
- `index.html`, `app.js`, `config.js`, `sw.js`, `manifest.json`, `icon.svg` : l’application (même organisation qu’avant).
- `v3.js` : tableau de bord, annonces, profil, équipe, notifications.
- `actions.js` : sélection de lignes (modifier, copier, supprimer).
- `orders.js` : commandes (liste, nouvelle commande, grilles de livraison et de coût).
- `supabase.sql`, `migration-v2.2.sql`, `migration-v3.0.sql` : base de données.

## Mise à jour d’une installation existante
1. Supabase > SQL Editor : lancer `migration-v3.0.sql` (si `migration-v2.2.sql` n’a pas encore été lancé, le faire avant).
2. GitHub : remplacer les fichiers par ceux de ce dossier (tous à la racine), en ajoutant les nouveaux fichiers `v3.js`, `actions.js` et `orders.js`.
3. Garder votre `config.js` actuel si l’URL et la clé sont déjà corrects.
4. Se connecter en administrateur, ouvrir Paramètres et renseigner le taux du jour.

## Devises (étape 2)
- Dépenses et Ration : saisie et calculs en FC. Boutons « FC / $ » en haut de la page, et un toucher sur un montant le convertit ligne par ligne.
- Catalogue et Commandes : prix en $ par défaut, convertibles en FC.
- Tableau de bord : les deux devises sont affichées.
- Le taux du jour est saisi par un administrateur dans Paramètres.

## Sélection de lignes et Commandes (étape 3)
- Appui long sur une ligne (ou bouton « ☑️ Sélectionner »), puis touchez les lignes : barre Modifier / Copier / Supprimer. Disponible pour Dépenses, Ration, Livraisons, Notes, Catalogue et Commandes.
- Copier crée une nouvelle ligne identique datée d’aujourd’hui. Supprimer demande confirmation.
- Bouton « + » du menu : nouvelle commande (informations, livraison, coût de livraison). « Commandes » : liste, bilan mensuel et grille des livraisons.
- Fichiers ajoutés : `actions.js`, `orders.js`.

## Améliorations (v3.1)
- Flèche de retour agrandie, effet de survol sur les blocs du tableau de bord, photo de profil devant la cloche.
- Paramètres > Apparence : mode sombre ou éclairé.
- Chat : bouton d’envoi en icône bleue, vos messages en bleu, sélection (appui long), modification et suppression de ses propres messages, nom et photo cliquables pour voir le profil.
- Équipe : le rôle « employe » s’affiche « Technicien » (la valeur dans Supabase ne change pas).
- Commandes : couleur du produit (sélecteur, nom, code hexadécimal), export PDF.
- Services > Paiement (administrateurs) : acomptes, soldes et reste à encaisser par commande (`payments.js`).
- Mise à jour : lancer `migration-v3.1.sql` dans Supabase, puis remplacer les fichiers sur GitHub (ajouter `payments.js`).

## Mesures par photo (module <mesure-photo>)
- `mesure-photo.js` : le composant autonome (calibration avec carte bancaire ou feuille A4, puis deux points par mesure).
- `mesures.js` : la page Mesures de l’application (Services > Mesures) : enregistre les mesures et la photo annotée, éventuellement rattachées à une commande, visibles sur la page Commandes.
- Pas de nouvelle commande SQL : les photos utilisent le stockage « catalogue » existant.
- Mise à jour : ajouter `mesure-photo.js` et `mesures.js`, remplacer les autres fichiers.

## Droits
| Section | Administrateur | Employé |
|---|---|---|
| Dépenses, Ration, Paiement | tout | aucun accès (aussi côté serveur) |
| Annonces, taux du jour | publier / modifier | lecture seule |
| Profil | le sien | le sien |
| Messages du chat | supprimer ceux des autres | modifier/supprimer les siens |
| Rôle | donné dans Supabase (table `profiles`) | jamais modifiable |

## À venir
Tout est livré. Idées pour la suite : export PDF des commandes, bons de livraison imprimables.
